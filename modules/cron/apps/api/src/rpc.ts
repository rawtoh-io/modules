import { Cron } from "croner";
import type { WsClient } from "@rawtoh/module-sdk";
import { listCrons } from "./db";

const EVENTS = new Set(["cron.tick"]);

interface AccountLike {
  accountId: string;
  subscriptions: Map<string, string>; // subId → rpc event name
}

export function registerMethods(client: WsClient, conn: AccountLike): void {
  client.rpc.addMethod("ping", () => "pong");

  client.rpc.addMethod("cron.list", async () => {
    const crons = await listCrons(conn.accountId);
    return crons.map(({ name, schedule, timezone }) => ({
      name,
      schedule,
      timezone,
      next_run: new Cron(schedule, { timezone, paused: true }).nextRun()?.getTime() ?? null,
    }));
  });

  // Hub-driven event subscriptions (positional: [eventName] → subId | null)
  client.rpc.addMethod("event.subscribe", (params: unknown) => {
    const name = Array.isArray(params) && typeof params[0] === "string" ? params[0] : null;
    if (!name || !EVENTS.has(name)) return null;
    for (const existing of conn.subscriptions.values()) {
      if (existing === name) return null;
    }
    const subId = crypto.randomUUID();
    conn.subscriptions.set(subId, name);
    return subId;
  });

  client.rpc.addMethod("event.unsubscribe", (params: unknown) => {
    const subId = Array.isArray(params) && typeof params[0] === "string" ? params[0] : null;
    if (subId) conn.subscriptions.delete(subId);
    return true;
  });
}
