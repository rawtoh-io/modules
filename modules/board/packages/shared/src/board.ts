import { z } from "zod"

export const boardSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  isDefault: z.boolean(),
  image: z.string().nullable(),
  color: z.string().nullable(),
  objectFit: z.string().nullable(),
  objectPosition: z.string().nullable(),
  customCss: z.string().nullable(),
  width: z.number().int(),
  height: z.number().int(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})

export const boardInsertSchema = boardSchema.extend({
  description: z.string().default(""),
  isDefault: z.boolean().default(false),
  image: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  objectFit: z.string().nullable().default("cover"),
  objectPosition: z.string().nullable().default("center"),
  customCss: z.string().nullable().optional(),
  width: z.number().int().default(5),
  height: z.number().int().default(5),
  createdAt: z.coerce.date().optional(),
  updatedAt: z.coerce.date().optional(),
})

export type Board = z.infer<typeof boardSchema>
export type BoardInsert = z.infer<typeof boardInsertSchema>
