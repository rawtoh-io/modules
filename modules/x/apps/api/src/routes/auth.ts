import { Hono } from "hono";
import { calculatePKCECodeChallenge, randomPKCECodeVerifier, randomState } from "openid-client";
import { authRoutes } from "@rawtoh/module-sdk/hono";
import { requireAuth, resolveOrg } from "../middleware/auth";
import type { AuthEnv, SessionData } from "../middleware/auth";
import { reconnectAccount } from "../connections";
import { getAccountByXUserId, createAccount, updateAccountTokens, getAccount, getApp } from "../db";
import { fetchMe, requestToken, X_AUTHORIZE_URL } from "../x";

const APP_URL = process.env.APP_URL || "http://localhost:10901";
export const X_REDIRECT_URI = process.env.X_REDIRECT_URI || "http://localhost:10900/callback/x";
// offline.access is what yields a refresh token; dm.write also requires dm.read.
const X_SCOPES = process.env.X_SCOPES || "tweet.read tweet.write users.read like.write dm.read dm.write offline.access";

const auth = new Hono<AuthEnv>();

auth.route("/", authRoutes<SessionData>(APP_URL));

// ── X OAuth 2.0 (authorization code + PKCE, with the org's own app) ──

auth.get("/api/orgs/:orgId/x/connect", requireAuth, resolveOrg("owner"), async (c) => {
  const session = c.get("session");
  const orgId = c.req.param("orgId");

  const app = await getApp(orgId);
  if (!app) return c.json({ error: "Configure your X app credentials first" }, 400);

  const state = randomState();
  const verifier = randomPKCECodeVerifier();
  await session.update((prev) => ({ ...prev, x_oauth: { state, orgId, verifier } }));

  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: X_REDIRECT_URI,
    scope: X_SCOPES,
    state,
    code_challenge: await calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
  });

  return c.json({ url: `${X_AUTHORIZE_URL}?${params.toString()}` });
});

auth.get("/callback/x", requireAuth, async (c) => {
  const session = c.get("session");
  const data = await session.get();

  const code = c.req.query("code");
  const state = c.req.query("state");
  const error = c.req.query("error");

  if (error) return c.redirect(`${APP_URL}?error=${encodeURIComponent(error)}`);
  if (!code || !state) return c.redirect(`${APP_URL}?error=missing_params`);

  const xOauth = data?.x_oauth;
  if (!xOauth || xOauth.state !== state) return c.redirect(`${APP_URL}?error=invalid_state`);

  const { orgId, verifier } = xOauth;
  await session.update((prev) => ({ ...prev, x_oauth: undefined }));

  try {
    const app = await getApp(orgId);
    if (!app) throw new Error("X app credentials missing");

    const tokens = await requestToken(app, {
      grant_type: "authorization_code",
      code,
      redirect_uri: X_REDIRECT_URI,
      code_verifier: verifier,
    });
    const xUser = await fetchMe(tokens.accessToken);

    const existing = await getAccountByXUserId(orgId, xUser.id);
    if (existing) {
      await updateAccountTokens(existing.id, tokens);
      const updated = await getAccount(existing.id);
      if (updated?.instanceId && updated.privateKey) {
        reconnectAccount(updated).catch((err) => {
          console.error(`[x-oauth] Reconnect failed: ${err instanceof Error ? err.message : err}`);
        });
      }
    } else {
      await createAccount({
        id: crypto.randomUUID(),
        orgId,
        xUserId: xUser.id,
        xUsername: xUser.username,
        xName: xUser.name,
        ...tokens,
      });
    }

    return c.redirect(APP_URL);
  } catch (err) {
    console.error("[x-oauth] Error:", err instanceof Error ? err.message : String(err));
    return c.redirect(`${APP_URL}?error=x_exchange`);
  }
});

export default auth;
