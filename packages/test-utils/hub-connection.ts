// Shared by the API tests of every deployed module: how it connects to the
// hub, and above all that no socket outlives the connection the user stopped.
// A stray socket keeps the instance "online" and answering on the hub.
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { RawtohIdentity } from "../sdk-ts/src/identity";
import type { ServerWebSocket } from "bun";

export interface HubAdapter {
  /** Drop any current connection, then connect (the module's reconnect function). */
  reconnect: (identity: RawtohIdentity) => Promise<void>;
  disconnect: () => void;
  isConnected: () => boolean;
  reason: () => string | null;
}

async function newIdentity(): Promise<RawtohIdentity> {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  return { instanceId: "inst-1", privateKey: Buffer.from(pkcs8).toString("base64url") };
}

async function until(what: string, condition: () => boolean, ms = 3500): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting: ${what}`);
    await Bun.sleep(5);
  }
}

/** `load` runs once RAWTOH_WS_URL points at the fake hub: modules read it at import. */
export async function testHubConnection(load: () => Promise<HubAdapter>): Promise<void> {
  const open = new Set<ServerWebSocket<unknown>>();
  let registered = 0;
  let held: Array<() => void> | null = null; // non-null: registrations wait for release()

  const hub = Bun.serve({
    port: 0,
    fetch: (req, server) => (server.upgrade(req) ? undefined : new Response(null, { status: 400 })),
    websocket: {
      open: (ws) => void open.add(ws),
      close: (ws) => void open.delete(ws),
      message(ws, raw) {
        const { id, method } = JSON.parse(String(raw)) as { id?: number; method?: string };
        const reply = (result: unknown) => ws.send(JSON.stringify({ jsonrpc: "2.0", id, result }));
        if (method === "session.challenge") reply({ nonce: "bm9uY2U" });
        if (method === "session.register") {
          const accept = () => {
            registered++;
            reply(true);
          };
          if (held) held.push(accept);
          else accept();
        }
      },
    },
  });
  process.env.RAWTOH_WS_URL = `ws://localhost:${hub.port}`;
  const release = () => {
    const waiting = held ?? [];
    held = null;
    for (const accept of waiting) accept();
  };
  const drop = (code: number) => {
    for (const ws of open) ws.close(code);
  };

  const adapter = await load();
  const identity = await newIdentity();

  describe("hub connection", () => {
    beforeEach(() => {
      registered = 0;
    });
    afterEach(async () => {
      release();
      adapter.disconnect();
      drop(4000);
      await until("sockets closed", () => open.size === 0);
    });
    afterAll(() => hub.stop(true));

    test("registers, then disconnects on demand", async () => {
      await adapter.reconnect(identity);
      expect(adapter.isConnected()).toBe(true);
      expect(registered).toBe(1);

      adapter.disconnect();
      expect(adapter.isConnected()).toBe(false);
      await until("socket closed", () => open.size === 0);
    });

    test.each([
      [4000, "disconnect-requested"],
      [4001, "key-rotated"],
    ])("close code %d stops for good", async (code, reason) => {
      await adapter.reconnect(identity);
      drop(code);
      await until("disconnected", () => !adapter.isConnected());
      expect(adapter.reason()).toBe(reason);
      await Bun.sleep(1200); // past the first retry delay
      expect(registered).toBe(1);
    });

    test("any other drop reconnects", async () => {
      await adapter.reconnect(identity);
      drop(1011);
      await until("disconnected", () => !adapter.isConnected());
      await until("reconnected", () => adapter.isConnected());
      expect(registered).toBe(2);
      expect(open.size).toBe(1);
    });

    test("disconnecting during the first handshake leaves no socket", async () => {
      held = [];
      const attempt = adapter.reconnect(identity).catch(() => {});
      await until("registration pending", () => held!.length === 1);
      adapter.disconnect();
      release();
      await attempt;
      await until("socket closed", () => open.size === 0, 500);
      expect(adapter.isConnected()).toBe(false);
    });

    test("disconnecting during a reconnection leaves no socket", async () => {
      await adapter.reconnect(identity);
      held = [];
      drop(1011);
      await until("registration pending", () => held!.length === 1);
      adapter.disconnect();
      release();
      await until("socket closed", () => open.size === 0, 500);
      expect(adapter.isConnected()).toBe(false);
    });

    test("two overlapping connects keep exactly one, tracked, socket", async () => {
      held = [];
      const first = adapter.reconnect(identity).catch(() => {});
      await until("first pending", () => held!.length === 1);
      const second = adapter.reconnect(identity);
      await until("second pending", () => held!.length === 2);
      release();
      await Promise.all([first, second]);
      await until("one socket left", () => open.size === 1, 500);
      expect(adapter.isConnected()).toBe(true);
    });
  });
}
