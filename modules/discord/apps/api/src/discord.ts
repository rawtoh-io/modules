import { REST } from "@discordjs/rest";
import { WebSocketManager, WebSocketShardEvents } from "@discordjs/ws";
import {
  ApplicationCommandType,
  GatewayDispatchEvents,
  GatewayIntentBits,
  InteractionResponseType,
  InteractionType,
  Routes,
  type APIUser,
} from "discord-api-types/v10";

// One global Rawtoh application: the bot token reaches every server it was added to.
export const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID ?? "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET ?? "";
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN ?? "";
export const DISCORD_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI || "http://localhost:11000/callback/discord";
// View channels, send/manage messages, embed links, read history, add reactions, manage roles.
const DISCORD_PERMISSIONS = process.env.DISCORD_PERMISSIONS || "268528704";

export function assertDiscordConfigured(): void {
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET || !DISCORD_BOT_TOKEN) {
    throw new Error("DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and DISCORD_BOT_TOKEN are required");
  }
}

export const rest = new REST({ version: "10" }).setToken(DISCORD_BOT_TOKEN);

export function inviteUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    // applications.commands lets the bot register slash commands in the server.
    scope: "bot applications.commands",
    permissions: DISCORD_PERMISSIONS,
    response_type: "code",
    redirect_uri: DISCORD_REDIRECT_URI,
    state,
  });
  return `https://discord.com/oauth2/authorize?${params}`;
}

/**
 * Redeem the code Discord hands back after the bot is added. The server comes
 * from the token response, never from the `guild_id` query param, which the
 * caller controls.
 */
export async function exchangeCode(code: string): Promise<{ id: string; name: string }> {
  const res = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: DISCORD_REDIRECT_URI,
      client_id: DISCORD_CLIENT_ID,
      client_secret: DISCORD_CLIENT_SECRET,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { guild?: { id: string; name: string }; error_description?: string };
  if (!res.ok || !data.guild) {
    throw new Error(`Discord token request failed (${res.status}): ${data.error_description ?? "no guild"}`);
  }
  return { id: data.guild.id, name: data.guild.name };
}

const user = (u: APIUser) => ({ id: u.id, username: u.username, global_name: u.global_name, bot: u.bot ?? false });

/**
 * One gateway session for every server. Dispatches are flattened to the
 * payloads declared in manifest.json `x-events` and handed over with their guild.
 */
export async function startGateway(onEvent: (guildId: string, name: string, data: unknown) => void): Promise<void> {
  const gateway = new WebSocketManager({
    rest,
    token: DISCORD_BOT_TOKEN,
    // GuildMembers and MessageContent are privileged: enable them in the Developer Portal.
    intents:
      GatewayIntentBits.Guilds |
      GatewayIntentBits.GuildMembers |
      GatewayIntentBits.GuildMessages |
      GatewayIntentBits.GuildMessageReactions |
      GatewayIntentBits.MessageContent,
  });

  let botId = "";

  gateway.on(WebSocketShardEvents.Dispatch, (payload) => {
    switch (payload.t) {
      case GatewayDispatchEvents.Ready:
        botId = payload.d.user.id;
        console.log(`[gateway] Ready as ${payload.d.user.username} in ${payload.d.guilds.length} server(s)`);
        break;
      case GatewayDispatchEvents.MessageCreate: {
        const m = payload.d;
        // Our own messages would loop straight back into automations that sent them.
        if (!m.guild_id || m.author.id === botId) return;
        onEvent(m.guild_id, "message.create", {
          id: m.id,
          channel_id: m.channel_id,
          author: user(m.author),
          content: m.content,
          timestamp: m.timestamp,
          reply_to: m.message_reference?.message_id ?? null,
        });
        break;
      }
      case GatewayDispatchEvents.MessageDelete:
        if (payload.d.guild_id) onEvent(payload.d.guild_id, "message.delete", { id: payload.d.id, channel_id: payload.d.channel_id });
        break;
      case GatewayDispatchEvents.MessageReactionAdd: {
        const r = payload.d;
        if (!r.guild_id || r.user_id === botId) return;
        onEvent(r.guild_id, "reaction.add", {
          message_id: r.message_id,
          channel_id: r.channel_id,
          user_id: r.user_id,
          emoji: r.emoji.id ? `${r.emoji.name}:${r.emoji.id}` : r.emoji.name,
        });
        break;
      }
      case GatewayDispatchEvents.InteractionCreate: {
        const i = payload.d;
        if (i.type !== InteractionType.ApplicationCommand || i.data.type !== ApplicationCommandType.ChatInput || !i.guild_id) return;
        // Discord drops the interaction after 3s: acknowledge now, the automation answers with command.reply.
        rest
          .post(Routes.interactionCallback(i.id, i.token), { body: { type: InteractionResponseType.DeferredChannelMessageWithSource } })
          .catch((err) => console.error(`[gateway] Failed to ack /${i.data.name}: ${err instanceof Error ? err.message : err}`));
        onEvent(i.guild_id, "command.invoke", {
          name: i.data.name,
          // ponytail: top-level options only, no subcommand groups.
          options: Object.fromEntries((i.data.options ?? []).flatMap((o) => ("value" in o ? [[o.name, o.value]] : []))),
          user: user(i.member?.user ?? i.user!),
          channel_id: i.channel.id,
          token: i.token,
        });
        break;
      }
      case GatewayDispatchEvents.GuildMemberAdd:
        onEvent(payload.d.guild_id, "member.join", { user: user(payload.d.user), joined_at: payload.d.joined_at });
        break;
      case GatewayDispatchEvents.GuildMemberRemove:
        onEvent(payload.d.guild_id, "member.leave", { user: user(payload.d.user) });
        break;
    }
  });

  await gateway.connect();
}
