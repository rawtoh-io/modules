import { beforeEach, expect, spyOn, test } from "bun:test";
import * as agents from "./agents";
import { registerMethods } from "./rpc";

const callObs = spyOn(agents, "callObs").mockImplementation(async (...args) => args);
const setDesiredEvents = spyOn(agents, "setDesiredEvents").mockImplementation(() => {});

const methods = new Map<string, (params: unknown) => unknown>();
const conn = { accountId: "a1", subscriptions: new Map<string, string>() };
registerMethods({ rpc: { addMethod: (name: string, fn: (p: unknown) => unknown) => methods.set(name, fn) } } as never, conn);
const call = (name: string, params: unknown = {}) => methods.get(name)!(params) as Promise<unknown>;

beforeEach(() => {
  callObs.mockClear();
  setDesiredEvents.mockClear();
  conn.subscriptions.clear();
});

test("params reach OBS under their own names, object or single positional object", async () => {
  const args = ["a1", "SetSceneItemEnabled", { sceneName: "Live", sceneItemId: 0, sceneItemEnabled: false }];
  const params = { sceneName: "Live", sceneItemId: 0, sceneItemEnabled: false, extra: 1 };
  expect(await call("scene_item.set_enabled", params)).toEqual(args);
  expect(await call("scene_item.set_enabled", [params])).toEqual(args);
});

test("a missing or mistyped param is refused before OBS is called", async () => {
  await expect(call("scene.set_current")).rejects.toMatchObject({ code: -32602, message: "Missing parameter 'sceneName'" });
  await expect(call("input.set_mute", { inputName: "Mic", inputMuted: "false" })).rejects.toThrow("inputMuted");
  await expect(call("input.set_volume", { inputName: "Mic" })).rejects.toThrow("inputVolumeDb");
  await expect(call("obs.call", {})).rejects.toThrow("requestType");
  expect(callObs).not.toHaveBeenCalled();
});

test("optional params are left out, not sent as undefined; zero is a value", async () => {
  expect(await call("input.set_volume", { inputName: "Mic", inputVolumeDb: 0 })).toEqual([
    "a1", "SetInputVolume", { inputName: "Mic", inputVolumeDb: 0 },
  ]);
  const [, , data] = (await call("input.set_settings", { inputName: "Mic", inputSettings: {} })) as [string, string, object];
  expect(Object.keys(data)).toEqual(["inputName", "inputSettings"]);
});

test("obs.call passes any request through", async () => {
  expect(await call("obs.call", { requestType: "GetX", requestData: { a: 1 } })).toEqual(["a1", "GetX", { a: 1 }]);
});

test("subscribing is limited to known events, once each, and drives the agent", () => {
  const id = methods.get("event.subscribe")!(["scene.created"]) as string;
  expect(typeof id).toBe("string");
  expect(methods.get("event.subscribe")!(["scene.created"])).toBeNull();
  expect(methods.get("event.subscribe")!(["nope"])).toBeNull();
  expect(setDesiredEvents.mock.calls).toEqual([["a1", new Set(["scene.created"])]]);
  methods.get("event.unsubscribe")!([id]);
  expect(setDesiredEvents).toHaveBeenLastCalledWith("a1", new Set());
});
