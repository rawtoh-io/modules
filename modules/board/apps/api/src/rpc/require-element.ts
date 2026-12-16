import { type Board, type Element, listElements } from "../db";
import { requireBoard } from "./require-board";

/** Element by slug on a board of this org; element slugs are only unique by convention, the first match wins. */
export async function requireElement(
  orgId: string,
  boardSlug: unknown,
  elementSlug: unknown,
): Promise<{ b: Board; e: Element }> {
  const b = await requireBoard(orgId, boardSlug);
  if (typeof elementSlug !== "string" || !elementSlug) throw new Error("element_slug is required");
  const e = (await listElements(b.id)).find((x) => x.slug === elementSlug);
  if (!e) throw new Error(`Element "${elementSlug}" not found on board "${b.slug}"`);
  return { b, e };
}
