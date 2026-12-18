import { expect, spyOn, test } from "bun:test";
import { createSession, handleAgentMessage, isAgentConnected } from "./agents";
import * as db from "./db";

spyOn(db, "getAccount").mockImplementation(
  async (id) =>
    ({ id, orgId: id === "theirs" ? "org-other" : "org-mine", name: id, host: "localhost", port: 4455, password: "pw" }) as db.Account,
);

test("a browser agent only attaches accounts of its own org", async () => {
  const sent: string[] = [];
  const session = createSession("org-mine", { send: (data) => sent.push(data), close: () => {} });

  await handleAgentMessage(session, JSON.stringify({ type: "attach", accountId: "theirs" }));
  expect(isAgentConnected("theirs")).toBe(false);
  expect(sent).toEqual([]); // the OBS password of the other org never leaves

  await handleAgentMessage(session, JSON.stringify({ type: "attach", accountId: "mine" }));
  expect(isAgentConnected("mine")).toBe(true);
  expect(sent).toHaveLength(1);
});
