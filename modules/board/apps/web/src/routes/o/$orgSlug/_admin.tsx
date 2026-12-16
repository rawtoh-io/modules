import { createFileRoute, Link, Outlet, useNavigate, useParams, useRouterState } from '@tanstack/react-router'
import { ModuleShell } from '@rawtoh/module-ui'
import { useAuth } from '@/hooks/use-auth'
import { RequireAuth } from '@/components/require-auth'
import { LayoutDashboardIcon, ImageIcon, CableIcon, TriangleAlertIcon, ExternalLinkIcon } from 'lucide-react'
import { useGetConfig } from '@/hooks/use-config'
import { Button } from '@/components/ui/button'

export const Route = createFileRoute('/o/$orgSlug/_admin')({
  component: RouteComponent,
})

const navItems = [
  { path: 'boards' as const, label: 'Boards', icon: LayoutDashboardIcon },
  { path: 'media' as const, label: 'Media', icon: ImageIcon },
  { path: 'rawtoh' as const, label: 'Rawtoh', icon: CableIcon },
]

function RouteComponent() {
  return (
    <RequireAuth>
      <AdminLayout />
    </RequireAuth>
  )
}

function AdminLayout() {
  const { orgSlug } = useParams({ strict: false })
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const currentPath = useRouterState({ select: (s) => s.location.pathname })
  const org = user?.organizations?.find((o) => o.slug === orgSlug)


  return (
    <ModuleShell
      user={user ?? {}}
      orgs={user?.organizations ?? []}
      orgSlug={orgSlug}
      nav={navItems.map((item) => {
        const to = `/o/${orgSlug}/${item.path}`
        return { ...item, to, active: currentPath === to || currentPath.startsWith(to + '/') }
      })}
      onSelectOrg={(o) => navigate({ to: '/o/$orgSlug/boards', params: { orgSlug: o.slug } })}
      onLogout={logout}
      resource="the board settings"
      accessDeniedAction={
        org && (
          <Button asChild variant="outline">
            <Link to="/o/$orgSlug/board" params={{ orgSlug: org.slug }}>
              <ExternalLinkIcon /> Open the boards
            </Link>
          </Button>
        )
      }
      headerEnd={org && <RawtohWarning orgSlug={org.slug} />}
    >
      <Outlet />
    </ModuleShell>
  )
}

function RawtohWarning({ orgSlug }: { orgSlug: string }) {
  const { data } = useGetConfig()
  if (!data || data.hasKey) return null
  return (
    <Link to="/o/$orgSlug/rawtoh" params={{ orgSlug }} className="ml-auto flex items-center gap-1.5 text-sm text-yellow-700 dark:text-yellow-400">
      <TriangleAlertIcon className="size-4" />
      Not connected to Rawtoh — install the module
    </Link>
  )
}
