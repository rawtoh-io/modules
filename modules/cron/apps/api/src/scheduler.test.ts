import { expect, mock, test } from "bun:test";

const emitted: Array<{ accountId: string; event: string; data: { name: string; schedule: string } }> = [];
mock.module("./connections", () => ({
  emitEvent: (accountId: string, event: string, data: { name: string; schedule: string }) =>
    emitted.push({ accountId, event, data }),
}));
mock.module("./db", () => ({ listAllCrons: async () => [] }));

const { scheduleCron, unscheduleAccount } = await import("./scheduler");

test("same schedule, two names → two ticks told apart by name; unscheduleAccount silences them", async () => {
  const base = { accountId: "a1", schedule: "* * * * * *", timezone: "Europe/Paris", createdAt: new Date() };
  scheduleCron({ ...base, id: "c1", name: "twitch" });
  scheduleCron({ ...base, id: "c2", name: "obs" });
  await Bun.sleep(1100);
  unscheduleAccount("a1");

  // 1.1 s may hold one or two ticks of each.
  expect([...new Set(emitted.map((e) => e.data.name))].sort()).toEqual(["obs", "twitch"]);
  expect(emitted.every((e) => e.accountId === "a1" && e.event === "cron.tick" && e.data.schedule === "* * * * * *")).toBe(true);

  const count = emitted.length;
  await Bun.sleep(1100);
  expect(emitted.length).toBe(count);
});
