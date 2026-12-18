import { expect, spyOn, test } from "bun:test";
import { TwitchClient } from "./twitch";
import { testHubConnection } from "../../../../../packages/test-utils/hub-connection";
import type { Account } from "./db";

// The hub side works without Twitch: a failed Twitch login is only logged.
spyOn(TwitchClient, "create").mockRejectedValue(new Error("no Twitch in tests"));

await testHubConnection(async () => {
  const c = await import("./connections");
  return {
    reconnect: (identity) => c.reconnectAccount({ id: "a1", orgId: "o1", ...identity } as Account),
    disconnect: () => c.disconnectAccount("a1"),
    isConnected: () => c.isAccountConnected("a1"),
    reason: () => c.getDisconnectReason("a1"),
  };
});

test("a failed hub connection also closes the Twitch one", async () => {
  const c = await import("./connections");
  let closed = 0;
  const twitch = { onEvent: () => {}, connect: async () => {}, disconnect: () => void closed++ };
  spyOn(TwitchClient, "create").mockResolvedValue(twitch as never);
  // Not a valid key: signing the hub's challenge fails.
  await expect(c.reconnectAccount({ id: "a2", instanceId: "i", privateKey: "bad" } as Account)).rejects.toThrow();
  expect(closed).toBe(1);
});
