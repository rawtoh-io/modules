import { useEffect, useState } from 'react'
import { createFileRoute, useParams, useNavigate } from '@tanstack/react-router'
import { useAuth } from '@/hooks/use-auth'
import { query } from '@/api/client'
import { Spinner } from '@/components/ui/spinner'
import { RequireAuth } from '@/components/require-auth'

export const Route = createFileRoute('/o/$orgSlug/board/')({
  component: () => (
    <RequireAuth>
      <RouteComponent />
    </RequireAuth>
  ),
})

function RouteComponent() {
  const { orgSlug } = useParams({ strict: false })
  const { user } = useAuth()
  const navigate = useNavigate()
  const org = user?.organizations?.find((o) => o.slug === orgSlug)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!org) return
    query
      .get(`api/orgs/${org.id}/default-board`)
      .json<{ boardId: string }>()
      .then((res) =>
        navigate({
          to: '/o/$orgSlug/board/$boardId',
          params: { orgSlug: orgSlug!, boardId: res.boardId },
          replace: true,
        })
      )
      .catch(() => setError('No default board'))
  }, [org, orgSlug, navigate])

  const message = !org ? 'Organization not found' : error
  return (
    <div className="flex items-center justify-center min-h-screen text-muted-foreground">
      {message ?? <Spinner />}
    </div>
  )
}
