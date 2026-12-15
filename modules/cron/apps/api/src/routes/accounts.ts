import { Hono } from "hono";
import { hubAuthHeaders, requireAuth, resolveOrg } from "../middleware/auth";
import type { AuthEnv } from "../middleware/auth";
import { getRawtohApiUrl } from "@rawtoh/module-sdk";
import { enroll, InstallError, installInstance } from "@rawtoh/module-sdk";
import {
  listAccounts,
  getAccount,
  createAccount,
  deleteAccount,
  listCrons,
  getCron,
  createCron,
  updateCron,
  deleteCron,
  setAccountIdentity,
  deleteAccountIdentity,
  type Account,
} from "../db";
import {
  reconnectAccount,
  disconnectAccount,
  isAccountConnected,
  getAccountWsClient,
  getDisconnectReason,
  connectionEvents,
} from "../connections";
import { scheduleCron, unscheduleAccount, unscheduleCron } from "../scheduler";
import { createAccountBody, cronBody, setCredentialsBody } from "@module-cron/shared/validation";

// Override to install a second copy (e.g. a local dev build) under another slug
const MODULE_SLUG = process.env.RAWTOH_MODULE_SLUG || "cron";

const CONNECT_TIMEOUT_MS = 10_000;

/** Race a connection attempt against a timeout so HTTP requests never hang. */
function withConnectTimeout(promise: Promise<void>): Promise<void> {
  return Promise.race([
    promise,
    new Promise<void>((_, reject) =>
      setTimeout(() => reject(new Error("Connection timeout")), CONNECT_TIMEOUT_MS),
    ),
  ]);
}

/** Postgres unique_violation (cron name already used in this org). Bun SQL puts it in `cause.errno`. */
function isUniqueViolation(e: unknown): boolean {
  return (e as { cause?: { errno?: string } })?.cause?.errno === "23505";
}

/** Public account shape — never leaks the private key. */
async function publicAccount(a: Account) {
  const crons = await listCrons(a.id);
  return {
    id: a.id,
    name: a.name,
    crons: crons.map(({ id, name, schedule, timezone }) => ({ id, name, schedule, timezone })),
    instanceId: a.instanceId,
    hasCredentials: !!(a.instanceId && a.privateKey),
    createdAt: a.createdAt,
  };
}

const accounts = new Hono<AuthEnv>();

// List all cron accounts for an org
accounts.get("/api/orgs/:orgId/accounts", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const rows = await listAccounts(orgId);
  return c.json(await Promise.all(rows.map(publicAccount)));
});

// Create the org's cron config (one per org = one hub instance)
accounts.post("/api/orgs/:orgId/accounts", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const parsed = createAccountBody.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0].message }, 400);
  }

  if ((await listAccounts(orgId)).length > 0) {
    return c.json({ error: "This organization already has its crons" }, 409);
  }

  const id = crypto.randomUUID();
  await createAccount({ id, orgId, ...parsed.data });
  const account = await getAccount(id);
  return c.json(await publicAccount(account!), 201);
});

// ── Crons (owner only) — each change is (re)scheduled immediately ──

accounts.post("/api/orgs/:orgId/accounts/:accountId/crons", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  const parsed = cronBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0].message }, 400);

  try {
    const row = await createCron({ id: crypto.randomUUID(), accountId: account.id, ...parsed.data });
    scheduleCron(row);
    return c.json(row, 201);
  } catch (err) {
    if (isUniqueViolation(err)) return c.json({ error: `Cron "${parsed.data.name}" already exists` }, 409);
    throw err;
  }
});

accounts.put("/api/orgs/:orgId/accounts/:accountId/crons/:cronId", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);
  const existing = await getCron(account.id, c.req.param("cronId"));
  if (!existing) return c.json({ error: "Cron not found" }, 404);

  const parsed = cronBody.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0].message }, 400);

  try {
    const row = await updateCron(existing.id, parsed.data);
    scheduleCron(row);
    return c.json(row);
  } catch (err) {
    if (isUniqueViolation(err)) return c.json({ error: `Cron "${parsed.data.name}" already exists` }, 409);
    throw err;
  }
});

accounts.delete("/api/orgs/:orgId/accounts/:accountId/crons/:cronId", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);
  const existing = await getCron(account.id, c.req.param("cronId"));
  if (!existing) return c.json({ error: "Cron not found" }, 404);

  unscheduleCron(existing.id);
  await deleteCron(existing.id);
  return c.json({ ok: true });
});

// Remove a cron account
accounts.delete("/api/orgs/:orgId/accounts/:accountId", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  disconnectAccount(account.id);
  unscheduleAccount(account.id);
  await deleteAccount(account.id);

  return c.json({ ok: true });
});

// SSE stream for hub connection status changes
accounts.get("/api/orgs/:orgId/accounts/events", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const rows = await listAccounts(orgId);

  const snapshot = (accountId: string) => ({
    accountId,
    hub: { connected: isAccountConnected(accountId), reason: getDisconnectReason(accountId) },
  });

  return c.body(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        const send = (data: string) => controller.enqueue(encoder.encode(`data: ${data}\n\n`));

        // Send initial state
        send(JSON.stringify({ type: "init", accounts: rows.map((a) => snapshot(a.id)) }));

        const onStatus = (event: { accountId: string; orgId: string }) => {
          if (event.orgId !== orgId) return;
          send(JSON.stringify({ type: "status", ...snapshot(event.accountId) }));
        };
        connectionEvents.on("status", onStatus);

        // Keepalive
        const keepalive = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": keepalive\n\n"));
          } catch {
            clearInterval(keepalive);
          }
        }, 30000);

        // Cleanup on close
        c.req.raw.signal.addEventListener("abort", () => {
          connectionEvents.off("status", onStatus);
          clearInterval(keepalive);
        });
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    },
  );
});

// Self-service install: provisions the module instance in Rawtoh using the
// user's own hub credentials (forwarded session cookie, or an OIDC token
// with the module:install scope) — no copy/paste.
accounts.post("/api/orgs/:orgId/accounts/:accountId/install", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  if (account.instanceId && account.privateKey) {
    return c.json({ error: "Module already installed" }, 400);
  }

  const authHeaders = await hubAuthHeaders(c);
  if (!authHeaders) {
    return c.json({ error: "No Rawtoh credentials in session" }, 401);
  }

  // Rawtoh resolves the slug: the org's own definition first, then the global catalog.
  let identity;
  try {
    identity = await installInstance(getRawtohApiUrl(), authHeaders, orgId, { slug: MODULE_SLUG, name: account.name });
  } catch (err) {
    const status = err instanceof InstallError && err.code === "session_expired" ? 401 : 502;
    return c.json({ error: err instanceof Error ? err.message : "Install failed" }, status);
  }
  await setAccountIdentity(account.id, identity);

  const updated = await getAccount(account.id);
  if (updated) {
    try {
      await withConnectTimeout(reconnectAccount(updated));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      return c.json({ ok: true, warning: msg });
    }
  }

  return c.json({ ok: true });
});

// Enroll manually with a token pasted from Rawtoh (advanced)
accounts.put("/api/orgs/:orgId/accounts/:accountId/credentials", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  const parsed = setCredentialsBody.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ error: "Invalid enrollment data", issues: parsed.error.issues }, 400);
  }

  // The token is single-use: a failure here needs a fresh one, not a retry.
  let identity;
  try {
    identity = await enroll(getRawtohApiUrl(), parsed.data.enrollmentToken);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Enrollment failed" }, 400);
  }
  await setAccountIdentity(account.id, identity);
  const updated = await getAccount(account.id);
  if (updated) {
    try {
      await withConnectTimeout(reconnectAccount(updated));
      return c.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      return c.json({ ok: true, warning: msg });
    }
  }

  return c.json({ ok: true });
});

// Forget the signing key (module can no longer connect)
accounts.delete("/api/orgs/:orgId/accounts/:accountId/credentials", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  await deleteAccountIdentity(account.id);
  disconnectAccount(account.id);

  return c.json({ ok: true });
});

// Disconnect the hub connection
accounts.post("/api/orgs/:orgId/accounts/:accountId/disconnect", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  disconnectAccount(account.id);
  return c.json({ ok: true });
});

// Reconnect the hub connection
accounts.post("/api/orgs/:orgId/accounts/:accountId/reconnect", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);
  if (!account.instanceId || !account.privateKey) return c.json({ error: "Account not enrolled" }, 400);

  try {
    await withConnectTimeout(reconnectAccount(account));
    return c.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Connection failed";
    return c.json({ error: msg }, 502);
  }
});

// Ping the hub connection
accounts.post("/api/orgs/:orgId/accounts/:accountId/ping", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const account = await getAccount(c.req.param("accountId"));
  if (!account || account.orgId !== orgId) return c.json({ error: "Account not found" }, 404);

  const client = getAccountWsClient(account.id);
  if (!client) {
    return c.json({ error: "Not connected" }, 400);
  }

  const start = performance.now();
  try {
    await Promise.race([
      client.request("ping", {}),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 5000)),
    ]);
    const latency = Math.round(performance.now() - start);
    return c.json({ latency });
  } catch {
    return c.json({ error: "Ping failed" }, 500);
  }
});

export default accounts;
