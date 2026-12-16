import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { query } from '@/api/client'
import { useOrg } from '@/hooks/use-auth'
import type { Board } from '@module-board/shared/board'
import type { Element as BoardElement } from '@module-board/shared/element'
import type { ElementFormValues } from '@/components/element-form'

export function useGetBoardLayout(boardId: string | undefined) {
  const org = useOrg()
  return useQuery({
    queryKey: ['layout', org.id, boardId],
    queryFn: () =>
      query.get(`api/orgs/${org.id}/boards/${boardId}/layout`).json<{ board: Board; elements: BoardElement[] }>(),
    enabled: !!boardId,
  })
}

export function useCreateElement(boardId: string | undefined) {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ElementFormValues) =>
      query.post(`api/orgs/${org.id}/boards/${boardId}/elements`, { json: data }).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['layout', org.id, boardId] }),
  })
}

export function useUpdateElement(boardId: string | undefined) {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: ElementFormValues & { id: string }) =>
      query.put(`api/orgs/${org.id}/boards/${boardId}/elements/${id}`, { json: data }).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['layout', org.id, boardId] }),
  })
}

export function useDeleteElement(boardId: string | undefined) {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      query.delete(`api/orgs/${org.id}/boards/${boardId}/elements/${id}`).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['layout', org.id, boardId] }),
  })
}
