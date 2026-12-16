import { z } from "zod"

export const tmpBoardSchema = z.object({
  orgId: z.string(),
  slug: z.string(),
  color: z.string().nullable(),
  image: z.string().nullable(),
})

export type TmpBoard = z.infer<typeof tmpBoardSchema>
