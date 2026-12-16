import { z } from "zod"

export const orgSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().optional(),
  role: z.string(),
})

export const userInfoSchema = z.object({
  sub: z.string(),
  name: z.string().optional(),
  email: z.string().optional(),
  picture: z.string().optional(),
  email_verified: z.boolean().optional(),
  activeOrganizationId: z.string().optional(),
  organizations: z.array(orgSchema).optional(),
})

export type Org = z.infer<typeof orgSchema>
export type UserInfo = z.infer<typeof userInfoSchema>
