import { randomUUID } from "crypto";
import { JSONRPCErrorException } from "json-rpc-2.0";
import type { HubConnection, WsClient } from "@rawtoh/module-sdk";
import { Routes, type APIApplicationCommand, type APIChannel, type APIMessage } from "discord-api-types/v10";
import { DISCORD_CLIENT_ID, rest } from "./discord";

export const KNOWN_EVENTS = new Set(["message.create", "message.delete", "reaction.add", "member.join", "member.leave", "command.invoke"]);

// No @everyone/@here from automations; user and role mentions still ping.
const ALLOWED_MENTIONS = { parse: ["users", "roles"] };

function rpcWrap<T>(fn: () => Promise<T>, errorPrefix: string): Promise<T> {
  return fn().catch((err) => {
    if (err instanceof JSONRPCErrorException) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new JSONRPCErrorException(`${errorPrefix}: ${msg}`, -32000);
  });
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined || value === null || value === "") {
    throw new JSONRPCErrorException(`Missing required param: ${name}`, -32602);
  }
  return value;
}

// A channel never moves between servers, so this cache needs no invalidation.
// ponytail: unbounded, fill it from GUILD_CREATE / bound it if memory ever matters.
const channelGuild = new Map<string, string | null>();

export function registerMethods(client: WsClient, hub: HubConnection, guildId: string) {
  const add = <P>(name: string, errorPrefix: string, fn: (params: P) => Promise<unknown>) =>
    client.rpc.addMethod(name, (params: P) => rpcWrap(() => fn(params ?? ({} as P)), errorPrefix));

  // The bot token reaches every server, so every ID coming from the hub is
  // checked against this instance's server before it is used.
  const channel = async (channelId?: string) => {
    const id = required(channelId, "channel_id");
    let owner = channelGuild.get(id);
    if (owner === undefined) {
      owner = ((await rest.get(Routes.channel(id))) as APIChannel & { guild_id?: string }).guild_id ?? null;
      channelGuild.set(id, owner);
    }
    if (owner !== guildId) throw new JSONRPCErrorException("Channel is not in this server", -32602);
    return id;
  };
  const member = async (userId?: string) => {
    const id = required(userId, "user_id");
    await rest.get(Routes.guildMember(guildId, id));
    return id;
  };

  client.rpc.addMethod("ping", () => ({ pong: true }));

  // ── Event subscription ──
  client.rpc.addMethod("event.subscribe", (params: unknown) => {
    const name = Array.isArray(params) && typeof params[0] === "string" ? params[0] : null;
    if (!name || !KNOWN_EVENTS.has(name)) return null;
    if ([...hub.subscriptions.values()].includes(name)) return null;
    const subscriptionId = randomUUID();
    hub.subscriptions.set(subscriptionId, name);
    return subscriptionId;
  });

  client.rpc.addMethod("event.unsubscribe", (params: unknown) => {
    if (Array.isArray(params) && typeof params[0] === "string") hub.subscriptions.delete(params[0]);
    return true;
  });

  // ── Server ──
  add("guild.get", "Failed to get server", () => rest.get(Routes.guild(guildId), { query: new URLSearchParams({ with_counts: "true" }) }));
  add("channel.list", "Failed to list channels", () => rest.get(Routes.guildChannels(guildId)));
  add("role.list", "Failed to list roles", () => rest.get(Routes.guildRoles(guildId)));

  // ── Messages ──
  add<{ channel_id?: string; content?: string; reply_to?: string }>("message.send", "Failed to send message", async ({ channel_id, content, reply_to }) => {
    const message = (await rest.post(Routes.channelMessages(await channel(channel_id)), {
      body: {
        content: required(content, "content"),
        allowed_mentions: ALLOWED_MENTIONS,
        ...(reply_to ? { message_reference: { message_id: reply_to, fail_if_not_exists: false } } : {}),
      },
    })) as APIMessage;
    return { id: message.id, channel_id: message.channel_id };
  });

  add<{ channel_id?: string; message_id?: string; content?: string }>("message.edit", "Failed to edit message", async ({ channel_id, message_id, content }) => {
    await rest.patch(Routes.channelMessage(await channel(channel_id), required(message_id, "message_id")), {
      body: { content: required(content, "content"), allowed_mentions: ALLOWED_MENTIONS },
    });
    return { ok: true };
  });

  add<{ channel_id?: string; message_id?: string }>("message.delete", "Failed to delete message", async ({ channel_id, message_id }) => {
    await rest.delete(Routes.channelMessage(await channel(channel_id), required(message_id, "message_id")));
    return { ok: true };
  });

  add<{ channel_id?: string; message_id?: string; emoji?: string }>("message.react", "Failed to react", async ({ channel_id, message_id, emoji }) => {
    await rest.put(
      Routes.channelMessageOwnReaction(await channel(channel_id), required(message_id, "message_id"), encodeURIComponent(required(emoji, "emoji"))),
    );
    return { ok: true };
  });

  // ── Slash commands ──
  const commands = () => rest.get(Routes.applicationGuildCommands(DISCORD_CLIENT_ID, guildId)) as Promise<APIApplicationCommand[]>;
  const pick = ({ id, name, description, options }: APIApplicationCommand) => ({ id, name, description, options: options ?? [] });
  const findCommand = async (name?: string) => {
    const wanted = required(name, "name");
    const cmd = (await commands()).find((c) => c.name === wanted);
    if (!cmd) throw new JSONRPCErrorException(`No command named ${wanted}`, -32602);
    return cmd;
  };

  add("command.list", "Failed to list commands", async () => (await commands()).map(pick));
  add<{ name?: string }>("command.get", "Failed to get command", async ({ name }) => pick(await findCommand(name)));

  // Discord upserts on name: creating an existing command overwrites it.
  add<{ name?: string; description?: string; options?: unknown[] }>("command.create", "Failed to create command", async ({ name, description, options }) => {
    const cmd = (await rest.post(Routes.applicationGuildCommands(DISCORD_CLIENT_ID, guildId), {
      body: { name: required(name, "name"), description: required(description, "description"), ...(options ? { options } : {}) },
    })) as APIApplicationCommand;
    return pick(cmd);
  });

  add<{ name?: string; description?: string; options?: unknown[] }>("command.update", "Failed to update command", async ({ name, description, options }) => {
    const cmd = await findCommand(name);
    const updated = (await rest.patch(Routes.applicationGuildCommand(DISCORD_CLIENT_ID, guildId, cmd.id), {
      body: { ...(description !== undefined ? { description } : {}), ...(options !== undefined ? { options } : {}) },
    })) as APIApplicationCommand;
    return pick(updated);
  });

  add<{ name?: string }>("command.delete", "Failed to delete command", async ({ name }) => {
    await rest.delete(Routes.applicationGuildCommand(DISCORD_CLIENT_ID, guildId, (await findCommand(name)).id));
    return { ok: true };
  });

  // The token only exists in a command.invoke event this instance received, so
  // it already proves the interaction happened in this server. Valid 15 minutes.
  add<{ token?: string; content?: string }>("command.reply", "Failed to reply to command", async ({ token, content }) => {
    await rest.patch(Routes.webhookMessage(DISCORD_CLIENT_ID, required(token, "token")), {
      body: { content: required(content, "content"), allowed_mentions: ALLOWED_MENTIONS },
    });
    return { ok: true };
  });

  // ── Members ──
  add<{ user_id?: string }>("member.get", "Failed to get member", ({ user_id }) =>
    rest.get(Routes.guildMember(guildId, required(user_id, "user_id"))),
  );

  add<{ user_id?: string; role_id?: string }>("member.add_role", "Failed to add role", async ({ user_id, role_id }) => {
    await rest.put(Routes.guildMemberRole(guildId, required(user_id, "user_id"), required(role_id, "role_id")));
    return { ok: true };
  });

  add<{ user_id?: string; role_id?: string }>("member.remove_role", "Failed to remove role", async ({ user_id, role_id }) => {
    await rest.delete(Routes.guildMemberRole(guildId, required(user_id, "user_id"), required(role_id, "role_id")));
    return { ok: true };
  });

  // ── Direct messages (members of this server only) ──
  add<{ user_id?: string; content?: string }>("dm.send", "Failed to send DM", async ({ user_id, content }) => {
    const text = required(content, "content");
    const dm = (await rest.post(Routes.userChannels(), { body: { recipient_id: await member(user_id) } })) as APIChannel;
    const message = (await rest.post(Routes.channelMessages(dm.id), { body: { content: text, allowed_mentions: ALLOWED_MENTIONS } })) as APIMessage;
    return { id: message.id, channel_id: message.channel_id };
  });
}
