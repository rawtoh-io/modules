import { z } from "zod"

export const tmpElementSchema = z.object({
  orgId: z.string(),
  slug: z.string(),
  text: z.string().nullable(),
  color: z.string().nullable(),
  image: z.string().nullable(),
})

export type TmpElement = z.infer<typeof tmpElementSchema>
