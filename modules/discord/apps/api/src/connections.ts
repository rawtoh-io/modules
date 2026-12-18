import { EventEmitter } from "events";
import { HubConnection, type DisconnectReason } from "@rawtoh/module-sdk";
import { registerMethods } from "./rpc";
import { listAllAccounts, type Account } from "./db";

// The hub this module is deployed against. A module talks to exactly one, so
// this is deployment config rather than something discovered per instance.
const RAWTOH_WS_URL = process.env.RAWTOH_WS_URL || "ws://127.0.0.1:10006";

export const connectionEvents = new EventEmitter();

const byAccount = new Map<string, HubConnection>();
const byGuild = new Map<string, HubConnection>();

/** Gateway dispatch → the hub connection of the server it came from. */
export function emitToGuild(guildId: string, name: string, data: unknown): void {
  byGuild.get(guildId)?.emit(name, data);
}

async function connectAccount(account: Account): Promise<void> {
  if (byAccount.has(account.id)) return;
  if (!account.instanceId || !account.privateKey) return;

  const hub = new HubConnection({
    url: RAWTOH_WS_URL,
    identity: { instanceId: account.instanceId, privateKey: account.privateKey },
    label: account.guildName,
    onOpen: (client, hub) => registerMethods(client, hub, account.guildId),
    onStatus: (connected, reason) => connectionEvents.emit("status", { accountId: account.id, connected, reason }),
  });
  byAccount.set(account.id, hub);
  byGuild.set(account.guildId, hub);

  try {
    await hub.start();
  } catch (err) {
    // A newer connection may have replaced this one while it was failing.
    if (byAccount.get(account.id) === hub) disconnectAccount(account.id);
    throw err;
  }
}

export function isAccountConnected(accountId: string): boolean {
  return byAccount.get(accountId)?.connected ?? false;
}

export function getDisconnectReason(accountId: string): DisconnectReason | null {
  return byAccount.get(accountId)?.reason ?? null;
}

export function getAccountWsClient(accountId: string) {
  return byAccount.get(accountId)?.client ?? null;
}

export function disconnectAccount(accountId: string): void {
  const hub = byAccount.get(accountId);
  if (!hub) return;
  hub.stop();
  byAccount.delete(accountId);
  for (const [guildId, h] of byGuild) if (h === hub) byGuild.delete(guildId);
  connectionEvents.emit("status", { accountId, connected: false, reason: null });
}

export async function reconnectAccount(account: Account): Promise<void> {
  disconnectAccount(account.id);
  await connectAccount(account);
}

export async function startAllConnections(): Promise<void> {
  const accounts = await listAllAccounts();
  const enrolled = accounts.filter((a) => a.instanceId && a.privateKey);
  console.log(`[ws] Starting connections for ${enrolled.length} server(s)...`);
  for (const account of enrolled) {
    connectAccount(account).catch((err) => {
      console.error(`[ws:${account.guildName}] Initial connection failed: ${err instanceof Error ? err.message : err}`);
    });
  }
}
