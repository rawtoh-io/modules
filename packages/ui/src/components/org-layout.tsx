import { Outlet, useNavigate, useParams } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"
import { useAuth } from "../auth"
import { ModuleShell } from "./module-shell"

export interface OrgLayoutProps {
  /** Sidebar entry for the module's single page, e.g. "Twitch accounts". */
  label: string
  icon: LucideIcon
  /** Named in the access-denied message; defaults to `label`. */
  resource?: string
}

/** `/o/$orgSlug` route component: the admin shell around the org's page. */
export function OrgLayout({ label, icon, resource = label }: OrgLayoutProps) {
  const { orgSlug } = useParams({ strict: false })
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <ModuleShell
      user={user ?? {}}
      orgs={user?.organizations ?? []}
      orgSlug={orgSlug}
      nav={[{ label, icon, to: `/o/${orgSlug}`, active: true }]}
      onSelectOrg={(o) =>
        navigate({ to: "/o/$orgSlug", params: { orgSlug: o.slug } })
      }
      onLogout={logout}
      resource={resource}
    >
      <Outlet />
    </ModuleShell>
  )
}
