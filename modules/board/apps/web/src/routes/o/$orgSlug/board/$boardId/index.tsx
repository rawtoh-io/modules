import { createFileRoute } from '@tanstack/react-router'
import { BoardView } from '@/components/board-view'
import { RequireAuth } from '@/components/require-auth'

export const Route = createFileRoute('/o/$orgSlug/board/$boardId/')({
  component: () => (
    <RequireAuth>
      <BoardView />
    </RequireAuth>
  ),
})
