import { spyOn } from "bun:test";
import { Hono } from "hono";
import { forbidAll, MY_ORG, OTHER_ORG, testOrgIsolation } from "../../../../../packages/test-utils/org-isolation";
import * as connections from "./connections";
import * as db from "./db";
import auth from "./routes/auth";
import boards from "./routes/boards";
import config from "./routes/config";
import elements from "./routes/elements";

forbidAll(db);
forbidAll(connections);
spyOn(db, "getBoard").mockImplementation(
	async (id) => ({ id, orgId: id === "theirs" ? OTHER_ORG : MY_ORG }) as db.Board,
);

testOrgIsolation({
	app: new Hono().route("/", auth).route("/", boards).route("/", elements).route("/", config),
	resourceParam: "boardId",
	mine: "mine",
	theirs: "theirs",
	memberRoutes: [
		"GET /api/orgs/:orgId/default-board",
		"GET /api/orgs/:orgId/boards/:boardId/view",
		"GET /api/orgs/:orgId/boards/:boardId/events",
		"POST /api/orgs/:orgId/boards/:boardId/click",
	],
});
