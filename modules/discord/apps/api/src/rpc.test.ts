import { expect, mock, test } from "bun:test";

const posted: string[] = [];
const patched: string[] = [];
mock.module("./discord", () => ({
  DISCORD_CLIENT_ID: "app",
  rest: {
    delete: async (route: string) => {
      patched.push(route);
      return {};
    },
    put: async (route: string) => {
      patched.push(route);
      return {};
    },
    patch: async (route: string) => {
      patched.push(route);
      return { id: "c1", name: "stats", description: "Stats 2" };
    },
    get: async (route: string) => {
      if (route === "/channels/mine") return { id: "mine", guild_id: "g1" };
      if (route === "/channels/theirs") return { id: "theirs", guild_id: "g2" };
      if (route === "/applications/app/guilds/g1/commands") return [{ id: "c1", name: "stats", description: "Stats" }];
      throw new Error(`unexpected GET ${route}`);
    },
    post: async (route: string) => {
      posted.push(route);
      return { id: route.endsWith("/commands") ? "c2" : "m1", channel_id: "mine" };
    },
  },
}));

const { registerMethods } = await import("./rpc");

const methods = new Map<string, (params: unknown) => Promise<unknown>>();
const client = { rpc: { addMethod: (name: string, fn: (params: unknown) => Promise<unknown>) => methods.set(name, fn) } };
const hub = { subscriptions: new Map<string, string>() };
registerMethods(client as never, hub as never, "g1");

test("message.send only reaches channels of the instance's own server", async () => {
  expect(await methods.get("message.send")!({ channel_id: "mine", content: "hi" })).toEqual({ id: "m1", channel_id: "mine" });
  await expect(methods.get("message.send")!({ channel_id: "theirs", content: "hi" })).rejects.toThrow("Channel is not in this server");
  expect(posted).toContain("/channels/mine/messages");
});

test("event.subscribe accepts known events once", async () => {
  const sub = await methods.get("event.subscribe")!(["message.create"]);
  expect(typeof sub).toBe("string");
  expect(await methods.get("event.subscribe")!(["message.create"])).toBeNull();
  expect(await methods.get("event.subscribe")!(["nope"])).toBeNull();
});

test("command.reply edits the deferred interaction response", async () => {
  expect(await methods.get("command.reply")!({ token: "tok", content: "hi" })).toEqual({ ok: true });
  expect(patched).toEqual(["/webhooks/app/tok/messages/@original"]);
  await expect(methods.get("command.reply")!({ content: "hi" })).rejects.toThrow("Missing required param: token");
});

test("command.list/get read this server's commands", async () => {
  expect(await methods.get("command.list")!({})).toEqual([{ id: "c1", name: "stats", description: "Stats", options: [] }]);
  expect(await methods.get("command.get")!({ name: "stats" })).toMatchObject({ id: "c1" });
  await expect(methods.get("command.get")!({ name: "nope" })).rejects.toThrow("No command named nope");
});

test("command.create/update/delete hit this server's command routes", async () => {
  expect(await methods.get("command.create")!({ name: "stats", description: "Stats" })).toMatchObject({ id: "c2" });
  expect(posted).toContain("/applications/app/guilds/g1/commands");
  await expect(methods.get("command.create")!({ name: "stats" })).rejects.toThrow("Missing required param: description");

  expect(await methods.get("command.update")!({ name: "stats", description: "Stats 2" })).toMatchObject({ description: "Stats 2" });
  expect(await methods.get("command.delete")!({ name: "stats" })).toEqual({ ok: true });
  expect(patched.filter((r) => r === "/applications/app/guilds/g1/commands/c1")).toHaveLength(2);
});
