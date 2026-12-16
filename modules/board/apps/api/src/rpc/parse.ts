import type { z } from "zod";

/** Unwrap a zod safeParse; a failure becomes an Error naming the first bad field (surfaced as the JSON-RPC error message). */
export function parse<T>(r: z.ZodSafeParseResult<T>): T {
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new Error(`Invalid ${i.path.join(".")}: ${i.message}`);
}
