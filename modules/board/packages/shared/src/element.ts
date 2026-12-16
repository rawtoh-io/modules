import { z } from "zod"

export const elementSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  slug: z.string().nullable(),
  type: z.string(),
  text: z.string(),
  image: z.string().nullable(),
  color: z.string().nullable(),
  columnStart: z.number().int(),
  columnEnd: z.number().int(),
  rowStart: z.number().int(),
  rowEnd: z.number().int(),
  objectFit: z.string().nullable(),
  objectPosition: z.string().nullable(),
  customCss: z.string().nullable(),
  targetBoardId: z.string().nullable(),
})

export const elementInsertSchema = elementSchema.extend({
  slug: z.string().nullable().optional(),
  type: z.string().default("button"),
  text: z.string().default(""),
  image: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  objectFit: z.string().nullable().default("cover"),
  objectPosition: z.string().nullable().default("center"),
  customCss: z.string().nullable().optional(),
  targetBoardId: z.string().nullable().optional(),
})

export type Element = z.infer<typeof elementSchema>
export type ElementInsert = z.infer<typeof elementInsertSchema>
