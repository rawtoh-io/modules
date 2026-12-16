import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { query } from '@/api/client'
import { useOrg } from '@/hooks/use-auth'
import type { Board } from '@module-board/shared/board'

export function useGetBoards() {
  const org = useOrg()
  return useQuery({
    queryKey: ['boards', org.id],
    queryFn: () => query.get(`api/orgs/${org.id}/boards`).json<Board[]>(),
  })
}

export function useGetBoard(boardId: string | undefined, enabled = true) {
  const org = useOrg()
  return useQuery({
    queryKey: ['board', boardId],
    queryFn: () => query.get(`api/orgs/${org.id}/boards/${boardId}`).json<Board>(),
    enabled: enabled && !!boardId,
  })
}

export function useDeleteBoard() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (boardId: string) => query.delete(`api/orgs/${org.id}/boards/${boardId}`).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['boards', org.id] }),
  })
}

export function useClearTmp() {
  const org = useOrg()
  return useMutation({
    mutationFn: () => query.post(`api/orgs/${org.id}/clear-tmp`).json(),
  })
}

export function useSaveBoard(boardId: string | undefined) {
  const org = useOrg()
  return useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      boardId
        ? query.put(`api/orgs/${org.id}/boards/${boardId}`, { json: data }).json<Board>()
        : query.post(`api/orgs/${org.id}/boards`, { json: data }).json<Board>(),
  })
}
