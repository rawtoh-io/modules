import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from "bun:test";
import type { ServerToAgent } from "@module-obs/shared/obs";
import {
  agentEvents,
  callObs,
  closeAgent,
  createSession,
  destroySession,
  getObsState,
  handleAgentMessage,
  isAgentConnected,
  pushObsConfig,
  setDesiredEvents,
  type AgentSession,
} from "./agents";
import * as db from "./db";

const account = (id: string) =>
  ({ id, orgId: id === "theirs" ? "org-other" : "org-mine", name: id, host: "localhost", port: 4455, password: "pw" }) as db.Account;
spyOn(db, "getAccount").mockImplementation(async (id) => account(id));

/** A browser tab: what it received, and a way to talk back. */
function openTab() {
  const sent: ServerToAgent[] = [];
  const ws = { send: (data: string) => void sent.push(JSON.parse(data)), close: () => {} };
  const session: AgentSession = createSession("org-mine", ws);
  return {
    sent,
    say: (msg: object) => handleAgentMessage(session, JSON.stringify(msg)),
    raw: (data: string) => handleAgentMessage(session, data),
    close: () => destroySession(session, ws),
    lastCall: () => sent.findLast((m) => m.type === "call") as Extract<ServerToAgent, { type: "call" }>,
  };
}

async function connectedTab(accountId = "mine") {
  const tab = openTab();
  await tab.say({ type: "attach", accountId });
  await tab.say({ type: "obs-state", accountId, state: "connected" });
  return tab;
}

let tabs: Array<{ close: () => void }> = [];
const track = <T extends { close: () => void }>(tab: T): T => (tabs.push(tab), tab);

beforeEach(() => {
  tabs = [];
});
afterEach(() => {
  for (const tab of tabs) tab.close();
  setDesiredEvents("mine", new Set());
  agentEvents.removeAllListeners();
});

describe("attachment", () => {
  test("only accounts of the session's own org attach", async () => {
    const tab = track(openTab());
    await tab.say({ type: "attach", accountId: "theirs" });
    expect(isAgentConnected("theirs")).toBe(false);
    expect(tab.sent).toEqual([]); // the OBS password of the other org never leaves
  });

  test("attaching sends the OBS settings, then the events already wanted", async () => {
    setDesiredEvents("mine", new Set(["scene.created"]));
    const tab = track(openTab());
    await tab.say({ type: "attach", accountId: "mine" });
    expect(tab.sent).toEqual([
      { type: "connect", accountId: "mine", host: "localhost", port: 4455, password: "pw" },
      { type: "set-events", accountId: "mine", events: ["scene.created"] },
    ]);
    setDesiredEvents("mine", new Set());
    expect(tab.sent.at(-1)).toEqual({ type: "set-events", accountId: "mine", events: [] });
  });

  test("malformed or unknown messages are ignored", async () => {
    const tab = track(await connectedTab());
    await tab.raw("not json");
    await tab.say({ type: "nope" });
    await tab.say({ type: "result", accountId: "mine", id: "unknown", ok: true });
    expect(getObsState("mine")).toBe("connected");
  });

  test("edited settings are pushed live; a deleted account is dropped", async () => {
    const tab = track(await connectedTab());
    pushObsConfig({ ...account("mine"), port: 4456 });
    expect(tab.sent.at(-1)).toMatchObject({ type: "connect", port: 4456 });
    closeAgent("mine");
    expect(tab.sent.at(-1)).toEqual({ type: "disconnect", accountId: "mine" });
    expect(isAgentConnected("mine")).toBe(false);
  });
});

describe("two tabs", () => {
  test("the latest tab wins, and the old one's calls fail at once", async () => {
    const old = track(await connectedTab());
    const pending = callObs("mine", "GetVersion");
    const latest = track(openTab());
    await latest.say({ type: "attach", accountId: "mine" });

    await expect(pending).rejects.toThrow("Agent replaced by a newer connection");
    expect(old.sent.at(-1)).toEqual({ type: "disconnect", accountId: "mine" });
    expect(getObsState("mine")).toBe("disconnected"); // until the new tab reports
  });

  test("the replaced tab can no longer speak for the account, nor detach it by closing", async () => {
    const old = track(await connectedTab());
    const latest = track(await connectedTab());
    const events: unknown[] = [];
    agentEvents.on("obs-event", (e) => events.push(e));

    await old.say({ type: "obs-state", accountId: "mine", state: "error" });
    await old.say({ type: "event", accountId: "mine", event: "scene.created", data: {} });
    const call = callObs("mine", "GetVersion");
    await old.say({ type: "result", accountId: "mine", id: latest.lastCall().id, ok: true, data: "forged" });
    await old.say({ type: "detach", accountId: "mine" });
    old.close();

    expect(events).toEqual([]);
    expect(getObsState("mine")).toBe("connected");
    await latest.say({ type: "result", accountId: "mine", id: latest.lastCall().id, ok: true, data: "real" });
    expect(await call).toBe("real");
  });
});

describe("calls", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test("need an attached tab whose OBS is connected", async () => {
    await expect(callObs("mine", "GetVersion")).rejects.toThrow("No browser agent connected");
    const tab = track(openTab());
    await tab.say({ type: "attach", accountId: "mine" });
    await expect(callObs("mine", "GetVersion")).rejects.toThrow("OBS not connected (state: disconnected)");
  });

  test("answers go to the matching call, whatever their order", async () => {
    const tab = track(await connectedTab());
    const a = callObs("mine", "GetVersion");
    const idA = tab.lastCall().id;
    const b = callObs("mine", "SetX", { x: 1 });
    expect(tab.lastCall()).toMatchObject({ requestType: "SetX", requestData: { x: 1 } });
    await tab.say({ type: "result", accountId: "mine", id: tab.lastCall().id, ok: false, error: "no such scene" });
    await tab.say({ type: "result", accountId: "mine", id: idA, ok: true, data: { v: 1 } });
    expect(await a).toEqual({ v: 1 });
    await expect(b).rejects.toThrow("no such scene");
  });

  test("closing the tab fails the pending calls and reports the account offline", async () => {
    const tab = await connectedTab();
    const statuses: unknown[] = [];
    agentEvents.on("status", (s) => statuses.push(s));
    const pending = callObs("mine", "GetVersion");
    tab.close();
    await expect(pending).rejects.toThrow("Agent disconnected");
    expect(statuses).toEqual([{ accountId: "mine", orgId: "org-mine", obs: "disconnected" }]);
  });

  test("time out after 10 s, and a late answer is harmless", async () => {
    const tab = track(await connectedTab());
    jest.useFakeTimers();
    const pending = callObs("mine", "GetVersion");
    const outcome = pending.then(() => "resolved", (err: Error) => err.message);
    jest.advanceTimersByTime(10_001);
    expect(await outcome).toBe("OBS call timed out");
    await tab.say({ type: "result", accountId: "mine", id: tab.lastCall().id, ok: true });
  });
});
