import { z } from "zod"

// Shape of the hub's /api/o/:orgId/media rows; the board never stores media itself.
export const mediaSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number().int(),
  tags: z.array(z.string()),
  url: z.string(),
  createdAt: z.string(),
})

export type Media = z.infer<typeof mediaSchema>
