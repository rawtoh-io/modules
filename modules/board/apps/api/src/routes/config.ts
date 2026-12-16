import { Hono } from "hono";
import { z } from "zod";
import { hubAuthHeaders, requireAuth, resolveOrg } from "../middleware/auth";
import type { AuthEnv } from "../middleware/auth";
import { getRawtohApiUrl } from "@rawtoh/module-sdk";
import { getIdentity, setIdentity, deleteIdentity, clearTmpData } from "../db";
import { enroll, InstallError, installInstance } from "@rawtoh/module-sdk";
import { reconnectOrg, disconnectOrg, isConnected, getConnection, getDisconnectReason } from "../connections";

// Override to install a second copy (e.g. a local dev build) under another slug
const MODULE_SLUG = process.env.RAWTOH_MODULE_SLUG || "board";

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

const configSchema = z.object({
  enrollmentToken: z.string().trim().min(1, "Enrollment token required"),
});

const config = new Hono<AuthEnv>();

config.get("/api/orgs/:orgId/config", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const identity = await getIdentity(orgId);
  return c.json({ instanceId: identity ? identity.instanceId : null, hasKey: !!identity });
});

// Manual install: the operator pastes the enrollment token shown by Rawtoh.
// Redeeming it mints a key pair here — the token is single-use, so a failure
// after this point needs a fresh token rather than a retry.
config.put("/api/orgs/:orgId/config", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const body = await c.req.json();
  const result = configSchema.safeParse(body);
  if (!result.success) {
    return c.json({ error: "Invalid config data", issues: result.error.issues }, 400);
  }

	let identity;
	try {
		identity = await enroll(getRawtohApiUrl(), result.data.enrollmentToken);
	} catch (err) {
		return c.json({ error: err instanceof Error ? err.message : "Enrollment failed" }, 400);
	}

	await setIdentity(orgId, identity);
	try {
		await withConnectTimeout(reconnectOrg(orgId, identity));
		return c.json({ ok: true });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "Connection failed";
		return c.json({ ok: true, warning: msg });
	}
});

config.delete("/api/orgs/:orgId/config", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  await deleteIdentity(orgId);
  disconnectOrg(orgId);
  return c.json({ ok: true });
});

// Self-service install: provisions the module instance in Rawtoh using the
// user's own hub credentials (forwarded session cookie, or an OIDC token
// with the module:install scope) — no copy/paste.
config.post("/api/orgs/:orgId/install", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");

  const existing = await getIdentity(orgId);
  if (existing) {
    return c.json({ error: "Module already installed" }, 400);
  }

  const authHeaders = await hubAuthHeaders(c);
  if (!authHeaders) {
    return c.json({ error: "No Rawtoh credentials in session" }, 401);
  }

  // Rawtoh resolves the slug: the org's own definition first, then the global catalog.
  let identity;
  try {
    identity = await installInstance(getRawtohApiUrl(), authHeaders, orgId, { slug: MODULE_SLUG, name: "default" });
  } catch (err) {
    const status = err instanceof InstallError && err.code === "session_expired" ? 401 : 502;
    return c.json({ error: err instanceof Error ? err.message : "Install failed" }, status);
  }

	await setIdentity(orgId, identity);

	try {
		await withConnectTimeout(reconnectOrg(orgId, identity));
	} catch (err) {
		const msg = err instanceof Error ? err.message : "Connection failed";
		return c.json({ ok: true, warning: msg });
	}

	return c.json({ ok: true });
});

config.get("/api/orgs/:orgId/connection/status", requireAuth, resolveOrg("owner"), (c) => {
  const orgId = c.req.param("orgId");
  return c.json({ connected: isConnected(orgId), reason: getDisconnectReason(orgId) });
});

config.post("/api/orgs/:orgId/connection/ping", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const client = getConnection(orgId);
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

config.post("/api/orgs/:orgId/connection/disconnect", requireAuth, resolveOrg("owner"), (c) => {
  const orgId = c.req.param("orgId");
  disconnectOrg(orgId);
  return c.json({ ok: true });
});

config.post("/api/orgs/:orgId/connection/reconnect", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  const identity = await getIdentity(orgId);
  if (!identity) {
    return c.json({ error: "Module not enrolled" }, 400);
  }
	try {
		await withConnectTimeout(reconnectOrg(orgId, identity));
		return c.json({ ok: true });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "Connection failed";
		return c.json({ error: msg }, 502);
	}
});

config.post("/api/orgs/:orgId/clear-tmp", requireAuth, resolveOrg("owner"), async (c) => {
  const orgId = c.req.param("orgId");
  await clearTmpData(orgId);
  return c.json({ ok: true });
});

export default config;
