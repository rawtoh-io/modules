import { describe, expect, mock, test } from "bun:test";
import { requireBoard } from "./require-board";

const boards: Record<string, { id: string; slug: string }> = { main: { id: "b1", slug: "main" } };
mock.module("../db", () => ({
  getBoardBySlug: async (_orgId: string, slug: string) => boards[slug] ?? null,
}));

describe("requireBoard", () => {
  test("returns the board", async () => {
    expect(await requireBoard("org", "main")).toMatchObject({ id: "b1", slug: "main" });
  });

  test("rejects a missing slug", async () => {
    await expect(requireBoard("org", undefined)).rejects.toThrow("board_slug is required");
    await expect(requireBoard("org", "")).rejects.toThrow("board_slug is required");
  });

  test("rejects an unknown board", async () => {
    await expect(requireBoard("org", "nope")).rejects.toThrow('Board "nope" not found');
  });
});
