import { elementInsertSchema } from "@module-board/shared/element";
import { Hono } from "hono";
import type { Element } from "../db";
import {
	createElement,
	deleteElement,
	getBoard,
	getElement,
	listElements,
	updateElement,
} from "../db";
import type { AuthEnv } from "../middleware/auth";
import { requireAuth, resolveOrg } from "../middleware/auth";
import { broadcast } from "../sse";

const elements = new Hono<AuthEnv>();

elements.post(
	"/api/orgs/:orgId/boards/:boardId/elements",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const body = await c.req.json();
		const result = elementInsertSchema.safeParse({
			...body,
			id: crypto.randomUUID(),
			boardId: board.id,
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid element data", issues: result.error.issues },
				400,
			);
		}

		await createElement(result.data);
		broadcast(orgId, board.id, "layout.changed", { boardId: board.id });
		const all = await listElements(board.id);
		return c.json(all, 201);
	},
);

elements.put(
	"/api/orgs/:orgId/boards/:boardId/elements/:elementId",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const existing = await getElement(c.req.param("elementId"));
		if (!existing || existing.boardId !== board.id)
			return c.json({ error: "Element not found" }, 404);

		const body = await c.req.json();
		// Server-owned fields (id, boardId) are forced AFTER the client body
		// spread: a malicious body must not be able to repoint this update at
		// another element/board (updateElement() targets WHERE id only).
		const result = elementInsertSchema.safeParse({
			...existing,
			...body,
			id: existing.id,
			boardId: board.id,
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid element data", issues: result.error.issues },
				400,
			);
		}

		const el: Element = {
			...existing,
			...result.data,
			id: existing.id,
			boardId: board.id,
		};
		await updateElement(el);
		broadcast(orgId, board.id, "layout.changed", { boardId: board.id });
		const all = await listElements(board.id);
		return c.json(all);
	},
);

elements.delete(
	"/api/orgs/:orgId/boards/:boardId/elements/:elementId",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const elem = await getElement(c.req.param("elementId"));
		if (!elem || elem.boardId !== board.id)
			return c.json({ error: "Element not found" }, 404);

		await deleteElement(elem.id);
		broadcast(orgId, board.id, "layout.changed", { boardId: board.id });
		return c.json({ ok: true });
	},
);

export default elements;
