import { Hono } from "hono";
import { randomState } from "openid-client";
import { authRoutes } from "@rawtoh/module-sdk/hono";
import { requireAuth, resolveOrg } from "../middleware/auth";
import type { AuthEnv, SessionData } from "../middleware/auth";
import { createAccount, getAccountByGuildId, updateGuildName } from "../db";
import { exchangeCode, inviteUrl } from "../discord";

const APP_URL = process.env.APP_URL || "http://localhost:11001";

const auth = new Hono<AuthEnv>();

auth.route("/", authRoutes<SessionData>(APP_URL));

// ── Add the Rawtoh bot to a server (OAuth2 `bot` scope) ──

auth.get("/api/orgs/:orgId/discord/connect", requireAuth, resolveOrg("owner"), async (c) => {
  const state = randomState();
  await c.get("session").update((prev) => ({ ...prev, discord_oauth: { state, orgId: c.req.param("orgId") } }));
  return c.json({ url: inviteUrl(state) });
});

auth.get("/callback/discord", requireAuth, async (c) => {
  const session = c.get("session");
  const data = await session.get();

  const code = c.req.query("code");
  const state = c.req.query("state");
  const error = c.req.query("error");

  if (error) return c.redirect(`${APP_URL}?error=${encodeURIComponent(error)}`);
  if (!code || !state) return c.redirect(`${APP_URL}?error=missing_params`);

  const discordOauth = data?.discord_oauth;
  if (!discordOauth || discordOauth.state !== state) return c.redirect(`${APP_URL}?error=invalid_state`);

  const { orgId } = discordOauth;
  await session.update((prev) => ({ ...prev, discord_oauth: undefined }));

  try {
    const guild = await exchangeCode(code);
    const existing = await getAccountByGuildId(guild.id);
    if (existing && existing.orgId !== orgId) return c.redirect(`${APP_URL}?error=guild_taken`);

    if (existing) {
      await updateGuildName(existing.id, guild.name);
    } else {
      await createAccount({ id: crypto.randomUUID(), orgId, guildId: guild.id, guildName: guild.name });
    }

    return c.redirect(APP_URL);
  } catch (err) {
    console.error("[discord-oauth] Error:", err instanceof Error ? err.message : String(err));
    return c.redirect(`${APP_URL}?error=discord_exchange`);
  }
});

export default auth;
