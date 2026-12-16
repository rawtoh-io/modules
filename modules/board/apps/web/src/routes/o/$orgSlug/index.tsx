import { createFileRoute, Navigate, useParams } from '@tanstack/react-router'
import { useAuth } from '@/hooks/use-auth'
import { RequireAuth } from '@/components/require-auth'

export const Route = createFileRoute('/o/$orgSlug/')({
  component: () => (
    <RequireAuth>
      <OrgHome />
    </RequireAuth>
  ),
})

// Owners land in the admin, everyone else on the default board.
function OrgHome() {
  const { orgSlug } = useParams({ strict: false })
  const { user } = useAuth()
  const org = user?.organizations?.find((o) => o.slug === orgSlug)

  if (!org) return <p className="text-muted-foreground p-8">Organization not found.</p>
  return org.role === 'owner' ? (
    <Navigate to="/o/$orgSlug/boards" params={{ orgSlug: org.slug }} replace />
  ) : (
    <Navigate to="/o/$orgSlug/board" params={{ orgSlug: org.slug }} replace />
  )
}
