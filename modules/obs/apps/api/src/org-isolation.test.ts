import { spyOn } from "bun:test";
import { Hono } from "hono";
import { forbidAll, MY_ORG, OTHER_ORG, testOrgIsolation } from "../../../../../packages/test-utils/org-isolation";
import * as connections from "./connections";
import * as db from "./db";
import * as agents from "./agents";
import accounts from "./routes/accounts";
import agent from "./routes/agent";
import auth from "./routes/auth";

forbidAll(db);
forbidAll(connections);
forbidAll(agents);
spyOn(db, "getAccount").mockImplementation(
  async (id) => ({ id, orgId: id === "theirs" ? OTHER_ORG : MY_ORG }) as db.Account,
);

testOrgIsolation({
  app: new Hono().route("/", auth).route("/", accounts).route("/", agent),
  resourceParam: "accountId",
  mine: "mine",
  theirs: "theirs",
});
