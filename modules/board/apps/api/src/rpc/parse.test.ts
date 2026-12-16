import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { parse } from "./parse";

const schema = z.object({ width: z.number().int() });

describe("parse", () => {
  test("returns data on success", () => {
    expect(parse(schema.safeParse({ width: 3 }))).toEqual({ width: 3 });
  });

  test("throws naming the field on failure", () => {
    expect(() => parse(schema.safeParse({ width: "x" }))).toThrow(/^Invalid width: /);
  });
});
