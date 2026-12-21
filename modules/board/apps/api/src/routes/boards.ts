import { boardInsertSchema } from "@module-board/shared/board";
import { Hono } from "hono";
import { z } from "zod";
import { emitEvent } from "../connections";
import type { Board } from "../db";
import {
	createBoard,
	deleteBoard,
	getBoard,
	getDefaultBoard,
	getTmpBoardData,
	getTmpData,
	listBoards,
	listElements,
	updateBoard,
} from "../db";
import type { AuthEnv } from "../middleware/auth";
import { requireAuth, resolveOrg } from "../middleware/auth";
import { broadcast, subscribe } from "../sse";

const clickSchema = z.object({
	id: z.string(),
	slug: z.string().nullable().optional(),
	type: z.string(),
	text: z.string(),
});

const boards = new Hono<AuthEnv>();

// --- View routes (all members) ---

boards.get(
	"/api/orgs/:orgId/default-board",
	requireAuth,
	resolveOrg(),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getDefaultBoard(orgId);
		if (!board) return c.json({ error: "No board configured" }, 404);
		return c.json({ boardId: board.id });
	},
);

boards.get(
	"/api/orgs/:orgId/boards/:boardId/view",
	requireAuth,
	resolveOrg(),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const elements = await listElements(board.id);
		const tmpData = await getTmpData(orgId);
		const tmpBoardData = await getTmpBoardData(orgId);

		// Convert Maps to objects for JSON
		const tmpObj: Record<string, unknown> = {};
		for (const [k, v] of tmpData) tmpObj[k] = v;
		const tmpBoardObj: Record<string, unknown> = {};
		for (const [k, v] of tmpBoardData) tmpBoardObj[k] = v;

		return c.json({
			board,
			elements,
			tmpData: tmpObj,
			tmpBoardData: tmpBoardObj,
		});
	},
);

boards.get(
	"/api/orgs/:orgId/boards/:boardId/events",
	requireAuth,
	resolveOrg(),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		// broadcast() is keyed by board alone, so the org is checked here.
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const stream = new ReadableStream({
			start(controller) {
				const encoder = new TextEncoder();
				const send = (event: string, data: string) => {
					controller.enqueue(
						encoder.encode(`event: ${event}\ndata: ${data}\n\n`),
					);
				};
				send("connected", "{}");
				const unsubscribe = subscribe(orgId, board.id, send);
				const keepalive = setInterval(() => {
					controller.enqueue(encoder.encode(": keepalive\n\n"));
				}, 15000);
				c.req.raw.signal.addEventListener("abort", () => {
					clearInterval(keepalive);
					unsubscribe();
				});
			},
		});

		return new Response(stream, {
			headers: {
				"Content-Type": "text/event-stream",
				"Cache-Control": "no-cache",
				Connection: "keep-alive",
			},
		});
	},
);

boards.post(
	"/api/orgs/:orgId/boards/:boardId/click",
	requireAuth,
	resolveOrg(),
	async (c) => {
		const orgId = c.req.param("orgId");
		const user = c.get("user");
		if (user.organizations?.find((o) => o.id === orgId)?.role === "viewer")
			return c.json({ error: "Access denied" }, 403);
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const body = await c.req.json();
		const result = clickSchema.safeParse(body);
		if (!result.success) {
			return c.json(
				{ error: "Invalid click data", issues: result.error.issues },
				400,
			);
		}
		const elem = result.data;
		emitEvent(
			orgId,
			"board.click",
			{
				board_id: board.id,
				board_slug: board.slug,
				element_id: elem.id,
				element_slug: elem.slug || null,
				element_type: elem.type,
				element_text: elem.text,
			},
			user.sub,
		);
		return c.json({ ok: true });
	},
);

// --- Admin routes (owner only) ---

boards.get(
	"/api/orgs/:orgId/boards",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const items = await listBoards(orgId);
		return c.json(items);
	},
);

boards.get(
	"/api/orgs/:orgId/boards/:boardId",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);
		return c.json(board);
	},
);

boards.get(
	"/api/orgs/:orgId/boards/:boardId/layout",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const elements = await listElements(board.id);
		return c.json({ board, elements });
	},
);

boards.post(
	"/api/orgs/:orgId/boards",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const body = await c.req.json();

		const result = boardInsertSchema.safeParse({
			...body,
			id: crypto.randomUUID(),
			orgId,
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid board data", issues: result.error.issues },
				400,
			);
		}

		await createBoard(result.data);
		return c.json(result.data, 201);
	},
);

boards.put(
	"/api/orgs/:orgId/boards/:boardId",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const existing = await getBoard(c.req.param("boardId"));
		if (!existing || existing.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const body = await c.req.json();
		// Server-owned fields (id, orgId) are forced AFTER the client body spread:
		// a malicious body must not be able to repoint this update at another
		// board/org (updateBoard() targets WHERE id only).
		const result = boardInsertSchema.safeParse({
			...existing,
			...body,
			id: existing.id,
			orgId,
		});
		if (!result.success) {
			return c.json(
				{ error: "Invalid board data", issues: result.error.issues },
				400,
			);
		}

		const board: Board = {
			...existing,
			...result.data,
			id: existing.id,
			orgId,
		};
		await updateBoard(board);
		broadcast(orgId, board.id, "board.updated", board);
		return c.json(board);
	},
);

boards.delete(
	"/api/orgs/:orgId/boards/:boardId",
	requireAuth,
	resolveOrg("owner"),
	async (c) => {
		const orgId = c.req.param("orgId");
		const board = await getBoard(c.req.param("boardId"));
		if (!board || board.orgId !== orgId)
			return c.json({ error: "Board not found" }, 404);

		const all = await listBoards(orgId);
		if (all.length <= 1) {
			return c.json({ error: "Cannot delete the last board" }, 400);
		}

		await deleteBoard(board.id);
		return c.json({ ok: true });
	},
);

export default boards;
