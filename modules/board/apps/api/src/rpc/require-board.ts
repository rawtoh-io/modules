import { type Board, getBoardBySlug } from "../db";

/** Board of this org by slug, or an Error the caller can let bubble to the RPC client. */
export async function requireBoard(orgId: string, slug: unknown): Promise<Board> {
  if (typeof slug !== "string" || !slug) throw new Error("board_slug is required");
  const b = await getBoardBySlug(orgId, slug);
  if (!b) throw new Error(`Board "${slug}" not found`);
  return b;
}
