import { describe, expect, mock, test } from "bun:test";
import { requireElement } from "./require-element";

const board = { id: "b1", slug: "main" };
const el = { id: "e1", boardId: "b1", slug: "go-live" };
mock.module("../db", () => ({
  getBoardBySlug: async (_orgId: string, slug: string) => (slug === "main" ? board : null),
  listElements: async (boardId: string) => (boardId === "b1" ? [el] : []),
}));

describe("requireElement", () => {
  test("returns the board and the element", async () => {
    expect(await requireElement("org", "main", "go-live")).toMatchObject({ b: board, e: el });
  });

  test("rejects a missing element slug", async () => {
    await expect(requireElement("org", "main", null)).rejects.toThrow("element_slug is required");
  });

  test("rejects an unknown element", async () => {
    await expect(requireElement("org", "main", "nope")).rejects.toThrow('Element "nope" not found on board "main"');
  });

  test("propagates an unknown board", async () => {
    await expect(requireElement("org", "nope", "go-live")).rejects.toThrow('Board "nope" not found');
  });
});
