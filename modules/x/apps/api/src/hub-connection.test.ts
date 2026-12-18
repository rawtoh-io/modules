import { testHubConnection } from "../../../../../packages/test-utils/hub-connection";
import type { Account } from "./db";

await testHubConnection(async () => {
  const c = await import("./connections");
  return {
    reconnect: (identity) => c.reconnectAccount({ id: "a1", orgId: "o1", ...identity } as Account),
    disconnect: () => c.disconnectAccount("a1"),
    isConnected: () => c.isAccountConnected("a1"),
    reason: () => c.getDisconnectReason("a1"),
  };
});
