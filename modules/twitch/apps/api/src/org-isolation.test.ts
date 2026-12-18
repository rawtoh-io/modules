import { spyOn } from "bun:test";
import { Hono } from "hono";
import { forbidAll, MY_ORG, OTHER_ORG, testOrgIsolation } from "../../../../../packages/test-utils/org-isolation";
import * as connections from "./connections";
import * as db from "./db";
import accounts from "./routes/accounts";

// Read when the route file loads, hence the late import.
process.env.TWITCH_CLIENT_ID = "test";
const { default: auth } = await import("./routes/auth");

forbidAll(db);
forbidAll(connections);

spyOn(db, "getAccount").mockImplementation(
  async (id) => ({ id, orgId: id === "theirs" ? OTHER_ORG : MY_ORG }) as db.Account,
);

testOrgIsolation({
  app: new Hono().route("/", auth).route("/", accounts),
  resourceParam: "accountId",
  mine: "mine",
  theirs: "theirs",
});
