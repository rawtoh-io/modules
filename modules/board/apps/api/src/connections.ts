import { WsClient } from "@rawtoh/module-sdk";
import { boardInsertSchema } from "@module-board/shared/board";
import { elementInsertSchema } from "@module-board/shared/element";
import {
  listAllConfigs, setTmpField, setTmpBoardField, clearTmpData, getBoardBySlug, listElements, listBoards,
  createBoard, deleteBoard, createElement, updateElement, deleteElement, type RawtohIdentity,
} from "./db";
import { signChallenge } from "@rawtoh/module-sdk";
import { parse } from "./rpc/parse";
import { requireBoard } from "./rpc/require-board";
import { requireElement } from "./rpc/require-element";
import { broadcast, broadcastTmp, broadcastBoardTmp } from "./sse";

// The hub this module is deployed against. A module talks to exactly one, so
// this is deployment config rather than something discovered per instance.
const RAWTOH_WS_URL = process.env.RAWTOH_WS_URL || "ws://127.0.0.1:10006";

// Close codes sent by the Rawtoh hub — do NOT reconnect on these
// (4000: disconnect requested, 4001: instance re-enrolled against another key).
const NO_RECONNECT_CODES = new Set([4000, 4001]);

export type DisconnectReason = "disconnect-requested" | "key-rotated";

// Why the hub last refused reconnection, per org (in-memory, best effort —
// surfaced in the UI so a rotated key doesn't look like a mere "offline").
const disconnectReasons = new Map<string, DisconnectReason>();

export function getDisconnectReason(orgId: string): DisconnectReason | null {
  return disconnectReasons.get(orgId) ?? null;
}

const KNOWN_EVENTS = new Set([
  "board.click",
]);

interface OrgConnection {
  orgId: string;
  client: WsClient | null;
  stopping: boolean;
  subscriptions: Map<string, string>;
  identity: RawtohIdentity;
}

const connections = new Map<string, OrgConnection>();

function registerMethods(client: WsClient, conn: OrgConnection) {
  client.rpc.addMethod("ping", () => "pong");

  client.rpc.addMethod("event.subscribe", (params: unknown) => {
    console.log(`[ws:${conn.orgId}] event.subscribe received:`, JSON.stringify(params));
    if (!Array.isArray(params)) return null;
    const name = typeof params[0] === "string" ? params[0] : null;
    if (!name || !KNOWN_EVENTS.has(name)) {
      console.log(`[ws:${conn.orgId}] event.subscribe rejected: unknown event "${name}"`);
      return null;
    }

    for (const [, existing] of conn.subscriptions) {
      if (existing === name) return null;
    }

    const subId = crypto.randomUUID();
    conn.subscriptions.set(subId, name);
    console.log(`[ws:${conn.orgId}] Subscribed to "${name}" -> ${subId}`);
    return subId;
  });

  client.rpc.addMethod("element.update_text", (params: unknown) => {
    const { slug, text } = params as { slug?: string; text?: string };
    if (!slug) return { ok: false };
    broadcastTmp(conn.orgId, slug, { text });
    setTmpField(conn.orgId, slug, "text", text); // fire-and-forget
    return { ok: true };
  });

  client.rpc.addMethod("element.update_color", (params: unknown) => {
    const { slug, color } = params as { slug?: string; color?: string };
    if (!slug) return { ok: false };
    broadcastTmp(conn.orgId, slug, { color });
    setTmpField(conn.orgId, slug, "color", color);
    return { ok: true };
  });

  client.rpc.addMethod("element.update_image", (params: unknown) => {
    const { slug, image } = params as { slug?: string; image?: string };
    if (!slug) return { ok: false };
    broadcastTmp(conn.orgId, slug, { image });
    setTmpField(conn.orgId, slug, "image", image);
    return { ok: true };
  });

  client.rpc.addMethod("board.update_color", (params: unknown) => {
    const { slug, color } = params as { slug?: string; color?: string };
    if (!slug) return { ok: false };
    broadcastBoardTmp(conn.orgId, slug, { color });
    setTmpBoardField(conn.orgId, slug, "color", color);
    return { ok: true };
  });

  client.rpc.addMethod("board.update_image", (params: unknown) => {
    const { slug, image } = params as { slug?: string; image?: string };
    if (!slug) return { ok: false };
    broadcastBoardTmp(conn.orgId, slug, { image });
    setTmpBoardField(conn.orgId, slug, "image", image);
    return { ok: true };
  });

  client.rpc.addMethod("board.list_elements", async (params: unknown) => {
    const { slug, element_type: elementType } = params as { slug?: string; element_type?: string };
    if (!slug) return [];
    const b = await getBoardBySlug(conn.orgId, slug);
    if (!b) return [];
    const elements = await listElements(b.id);
    return elements
      .filter((e) => !elementType || e.type === elementType)
      .map((e) => ({
        board_id: b.id,
        board_slug: b.slug,
        element_id: e.id,
        element_slug: e.slug,
        element_text: e.text,
        element_type: e.type,
      }));
  });

  // ── Persistent CRUD (what the admin UI does), by slug. Thrown errors reach the caller as JSON-RPC errors. ──
  client.rpc.addMethod("board.list", () => listBoards(conn.orgId));

  client.rpc.addMethod("board.create", async (params: unknown) => {
    const p = (params ?? {}) as Record<string, unknown>;
    if (await getBoardBySlug(conn.orgId, String(p.slug))) throw new Error(`Board "${p.slug}" already exists`);
    const b = parse(boardInsertSchema.safeParse({ ...p, id: crypto.randomUUID(), orgId: conn.orgId }));
    await createBoard(b);
    return b;
  });

  client.rpc.addMethod("board.delete", async (params: unknown) => {
    const b = await requireBoard(conn.orgId, (params as { slug?: unknown })?.slug);
    if ((await listBoards(conn.orgId)).length <= 1) throw new Error("Cannot delete the last board");
    await deleteBoard(b.id);
    return { ok: true };
  });

  client.rpc.addMethod("element.create", async (params: unknown) => {
    const { board_slug, ...p } = (params ?? {}) as Record<string, unknown>;
    const b = await requireBoard(conn.orgId, board_slug);
    const e = parse(elementInsertSchema.safeParse({ ...p, id: crypto.randomUUID(), boardId: b.id }));
    await createElement(e);
    broadcast(conn.orgId, b.id, "layout.changed", { boardId: b.id });
    return e;
  });

  client.rpc.addMethod("element.update", async (params: unknown) => {
    const { board_slug, element_slug, ...p } = (params ?? {}) as Record<string, unknown>;
    const { b, e } = await requireElement(conn.orgId, board_slug, element_slug);
    const next = { ...e, ...parse(elementInsertSchema.safeParse({ ...e, ...p, id: e.id, boardId: b.id })) };
    await updateElement(next);
    broadcast(conn.orgId, b.id, "layout.changed", { boardId: b.id });
    return next;
  });

  client.rpc.addMethod("element.delete", async (params: unknown) => {
    const { board_slug, element_slug } = (params ?? {}) as Record<string, unknown>;
    const { b, e } = await requireElement(conn.orgId, board_slug, element_slug);
    await deleteElement(e.id);
    broadcast(conn.orgId, b.id, "layout.changed", { boardId: b.id });
    return { ok: true };
  });

  client.rpc.addMethod("event.unsubscribe", (params: unknown) => {
    console.log(`[ws:${conn.orgId}] event.unsubscribe received:`, JSON.stringify(params));
    const subId = Array.isArray(params) && typeof params[0] === "string" ? params[0] : null;
    if (subId) {
      conn.subscriptions.delete(subId);
      console.log(`[ws:${conn.orgId}] Unsubscribed ${subId}`);
    }
    return true;
  });
}

async function connectOrg(orgId: string, identity: RawtohIdentity): Promise<void> {
  if (connections.has(orgId)) return;

  const conn: OrgConnection = {
    orgId,
    client: null,
    stopping: false,
    subscriptions: new Map(),
    identity,
  };
  connections.set(orgId, conn);

  // First connection attempt runs in-band so callers get immediate
  // feedback; the reconnect loop continues in background.
  try {
    await tryConnect(conn);
  } catch (err) {
    // A newer connection may have replaced this one while it was failing.
    if (connections.get(orgId) === conn) connections.delete(orgId);
    throw err;
  }
  disconnectReasons.delete(orgId);

  void connectLoop(conn);
}

async function tryConnect(conn: OrgConnection): Promise<void> {
  const { instanceId } = conn.identity;
  console.log(`[ws:${conn.orgId}] Connecting to ${RAWTOH_WS_URL}...`);
  const client = await WsClient.connect(RAWTOH_WS_URL);
  registerMethods(client, conn);

  // Challenge/response: the hub issues a nonce, we sign it with the private
  // key generated at enrollment. The whole exchange must finish within the
  // hub's 5s registration window.
  const challenge = (await client.request("session.challenge", { instance_id: instanceId })) as {
    nonce?: string;
  };
  if (!challenge?.nonce) {
    client.close();
    throw new Error("Hub returned no challenge");
  }

  const result = await client.request("session.register", {
    instance_id: instanceId,
    signature: await signChallenge(conn.identity, challenge.nonce),
  });

  if (result !== true && !(result as { accepted?: boolean })?.accepted) {
    client.close();
    throw new Error(`Registration rejected`);
  }

  // Stopped during the handshake: nobody tracks this socket any more, and left
  // open it would keep the instance online on the hub.
  if (conn.stopping) {
    client.terminate();
    throw new Error("Stopped while connecting");
  }

  console.log(`[ws:${conn.orgId}] Registered successfully`);
  conn.client = client;
}

async function connectLoop(conn: OrgConnection): Promise<void> {
  let delaySecs = 1;

  while (!conn.stopping) {
    // Wait for the active connection to drop
    const client = conn.client;
    if (!client) break;

    const closeCode = await client.waitClosed();
    console.log(`[ws:${conn.orgId}] Disconnected (code: ${closeCode})`);
    conn.client = null;
    conn.subscriptions.clear();
    await clearTmpData(conn.orgId);

    if (closeCode != null && NO_RECONNECT_CODES.has(closeCode)) {
      const reason: DisconnectReason = closeCode === 4001 ? "key-rotated" : "disconnect-requested";
      disconnectReasons.set(conn.orgId, reason);
      console.log(`[ws:${conn.orgId}] Close code ${closeCode} — not reconnecting`);
      break;
    }

    // Reconnect with exponential backoff until success or stop
    while (!conn.stopping) {
      console.log(`[ws:${conn.orgId}] Reconnecting in ${delaySecs}s...`);
      await new Promise((r) => setTimeout(r, delaySecs * 1000));
      delaySecs = Math.min(delaySecs * 2, 64);
      if (conn.stopping) break;

      try {
        await tryConnect(conn);
        delaySecs = 1;
        disconnectReasons.delete(conn.orgId);
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[ws:${conn.orgId}] Connection error: ${msg}`);
        conn.client = null;
      }
    }
  }

  // Only delete if this conn is still the active one (avoid deleting a newer connection from reconnectOrg)
  if (connections.get(conn.orgId) === conn) {
    connections.delete(conn.orgId);
  }
}

export function disconnectOrg(orgId: string): void {
  const conn = connections.get(orgId);
  if (!conn) return;
  conn.stopping = true;
  if (conn.client) conn.client.close();
  connections.delete(orgId);
  disconnectReasons.delete(orgId);
  console.log(`[ws:${orgId}] Stopped`);
}

export async function reconnectOrg(orgId: string, identity: RawtohIdentity): Promise<void> {
  disconnectOrg(orgId);
  await connectOrg(orgId, identity);
}

export function getConnection(orgId: string): WsClient | null {
  return connections.get(orgId)?.client ?? null;
}

export function isConnected(orgId: string): boolean {
  const conn = connections.get(orgId);
  return !!conn?.client;
}

export function emitEvent(orgId: string, eventName: string, payload: unknown, emittedBy?: string): void {
  const conn = connections.get(orgId);
  if (!conn?.client) return;

  for (const [subId, name] of conn.subscriptions) {
    if (name === eventName) {
      conn.client.notify("event.subscription", {
        subscription: subId,
        result: payload,
        ...(emittedBy ? { emitted_by: emittedBy } : {}),
      });
      return;
    }
  }
  console.warn(`[ws:${orgId}] No subscription found for event "${eventName}"`);
}

export async function startAllConnections(): Promise<void> {
  const instances = await listAllConfigs();
  console.log(`[ws] Starting connections for ${instances.length} org(s)...`);
  for (const { orgId, ...identity } of instances) {
    connectOrg(orgId, identity).catch((err) => {
      console.error(`[ws:${orgId}] Initial connection failed: ${err instanceof Error ? err.message : err}`);
    });
  }
}
