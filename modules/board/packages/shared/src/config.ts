import { z } from "zod"

export const configSchema = z.object({
  orgId: z.string(),
  clientId: z.string(),
})

export type Config = z.infer<typeof configSchema>
