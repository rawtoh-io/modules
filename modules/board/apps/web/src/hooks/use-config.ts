import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { query } from '@/api/client'
import { useOrg } from '@/hooks/use-auth'

export function useConnectionStatus() {
  const org = useOrg()
  return useQuery({
    queryKey: ['connection-status', org.id],
    queryFn: () => query.get(`api/orgs/${org.id}/connection/status`).json<{ connected: boolean; reason: string | null }>(),
    refetchInterval: 5000,
  })
}

export function usePing() {
  const org = useOrg()
  return useMutation({
    mutationFn: () => query.post(`api/orgs/${org.id}/connection/ping`).json<{ latency: number }>(),
  })
}

export function useDisconnect() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => query.post(`api/orgs/${org.id}/connection/disconnect`).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connection-status', org.id] }),
  })
}

export function useReconnect() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => query.post(`api/orgs/${org.id}/connection/reconnect`).json(),
    onSuccess: () => {
      setTimeout(() => queryClient.invalidateQueries({ queryKey: ['connection-status', org.id] }), 1000)
    },
  })
}

export function useGetConfig() {
  const org = useOrg()
  return useQuery({
    queryKey: ['config', org.id],
    queryFn: () => query.get(`api/orgs/${org.id}/config`).json<{ instanceId: string | null; hasKey: boolean }>(),
  })
}

export function useInstall() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      query.post(`api/orgs/${org.id}/install`).json<{ ok: boolean; warning?: string; error?: string }>(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['config', org.id] }),
  })
}

export function useSaveConfig() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { enrollmentToken: string }) =>
      query.put(`api/orgs/${org.id}/config`, { json: payload }).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['config', org.id] }),
  })
}

export function useDeleteConfig() {
  const org = useOrg()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => query.delete(`api/orgs/${org.id}/config`).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['config', org.id] }),
  })
}
