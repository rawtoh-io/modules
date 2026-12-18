import { spyOn } from "bun:test";
import { testHubConnection } from "../../../../../packages/test-utils/hub-connection";
import * as db from "./db";

spyOn(db, "clearTmpData").mockResolvedValue(undefined);

await testHubConnection(async () => {
	const c = await import("./connections");
	return {
		reconnect: (identity) => c.reconnectOrg("o1", identity),
		disconnect: () => c.disconnectOrg("o1"),
		isConnected: () => c.isConnected("o1"),
		reason: () => c.getDisconnectReason("o1"),
	};
});
