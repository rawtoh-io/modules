import { spyOn } from "bun:test";
import { Hono } from "hono";
import { forbidAll, MY_ORG, OTHER_ORG, testOrgIsolation } from "../../../../../packages/test-utils/org-isolation";
import * as connections from "./connections";
import * as db from "./db";
import { rest } from "./discord";
import accounts from "./routes/accounts";
import auth from "./routes/auth";

forbidAll(db);
forbidAll(connections);
// Never reach Discord from a test.
for (const method of ["get", "put", "delete"] as const) {
  spyOn(rest, method).mockRejectedValue(new Error("unexpected Discord call"));
}
spyOn(db, "getAccount").mockImplementation(
  async (id) => ({ id, orgId: id === "theirs" ? OTHER_ORG : MY_ORG }) as db.Account,
);

testOrgIsolation({
  app: new Hono().route("/", auth).route("/", accounts),
  resourceParam: "accountId",
  mine: "mine",
  theirs: "theirs",
});
