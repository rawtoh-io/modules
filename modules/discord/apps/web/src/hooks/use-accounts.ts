import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { query } from '@/api/client'
import type { Account } from '@module-discord/shared/validation'

export function useAccounts(orgId: string, enabled = true) {
  return useQuery({
    queryKey: ['accounts', orgId],
    queryFn: () => query.get(`api/orgs/${orgId}/accounts`).json<Account[]>(),
    enabled,
  })
}

export function useInstallAccount(orgId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (accountId: string) =>
      query.post(`api/orgs/${orgId}/accounts/${accountId}/install`).json<{ ok: boolean; warning?: string; error?: string }>(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts', orgId] }),
  })
}

export function useSetCredentials(orgId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ accountId, enrollmentToken }: { accountId: string; enrollmentToken: string }) =>
      query.put(`api/orgs/${orgId}/accounts/${accountId}/credentials`, { json: { enrollmentToken } }).json<{ ok: boolean; warning?: string; error?: string }>(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts', orgId] }),
  })
}

export function useDeleteCredentials(orgId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (accountId: string) =>
      query.delete(`api/orgs/${orgId}/accounts/${accountId}/credentials`).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts', orgId] }),
  })
}

export function useRemoveAccount(orgId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (accountId: string) =>
      query.delete(`api/orgs/${orgId}/accounts/${accountId}`).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts', orgId] }),
  })
}

export function useConnectionStatus(orgId: string, enabled = true) {
  const qc = useQueryClient()
  const eventSourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    if (!enabled) return
    const es = new EventSource(`/api/orgs/${orgId}/accounts/events`)
    eventSourceRef.current = es

    es.onmessage = (e) => {
      const data = JSON.parse(e.data)
      if (data.type === 'init') {
        for (const account of data.accounts) {
          qc.setQueryData(['account-connection', orgId, account.accountId], { connected: account.connected, reason: account.reason ?? null })
        }
      } else if (data.type === 'status') {
        qc.setQueryData(['account-connection', orgId, data.accountId], { connected: data.connected, reason: data.reason ?? null })
      }
    }

    return () => {
      es.close()
      eventSourceRef.current = null
    }
  }, [orgId, qc, enabled])
}

// Read-only subscription to the cache populated by useConnectionStatus SSE stream — no fetching needed
export function useAccountConnection(orgId: string, accountId: string) {
  return useQuery({
    queryKey: ['account-connection', orgId, accountId],
    queryFn: () => ({ connected: false, reason: null as string | null }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    enabled: false,
  })
}

export function useDisconnectAccount(orgId: string) {
  return useMutation({
    mutationFn: (accountId: string) =>
      query.post(`api/orgs/${orgId}/accounts/${accountId}/disconnect`).json(),
  })
}

export function useReconnectAccount(orgId: string) {
  return useMutation({
    mutationFn: (accountId: string) =>
      query.post(`api/orgs/${orgId}/accounts/${accountId}/reconnect`).json(),
  })
}

export function usePingAccount(orgId: string) {
  return useMutation({
    mutationFn: (accountId: string) =>
      query.post(`api/orgs/${orgId}/accounts/${accountId}/ping`).json<{ latency: number }>(),
  })
}

export type SlashCommand = { name: string; description: string; options?: unknown[] }

export function useCommands(orgId: string, accountId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['commands', orgId, accountId],
    queryFn: async () => {
      const res = await query.get(`api/orgs/${orgId}/accounts/${accountId}/commands`, { throwHttpErrors: false })
      const data = await res.json<SlashCommand[] | { error?: string }>()
      if (!res.ok || !Array.isArray(data)) throw new Error((data as { error?: string }).error ?? res.statusText)
      return data
    },
    enabled,
    retry: false,
  })
}

export function useSetCommands(orgId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ accountId, commands }: { accountId: string; commands: SlashCommand[] }) => {
      // Surface Discord's validation message instead of ky's generic "400".
      const res = await query.put(`api/orgs/${orgId}/accounts/${accountId}/commands`, { json: commands, throwHttpErrors: false })
      const data = await res.json<{ ok?: boolean; error?: string }>()
      if (!res.ok) throw new Error(data.error ?? res.statusText)
      return data
    },
    onSuccess: (_, { accountId }) => qc.invalidateQueries({ queryKey: ['commands', orgId, accountId] }),
  })
}

export function useConnectDiscord(orgId: string) {
  return useMutation({
    mutationFn: async () => {
      const res = await query.get(`api/orgs/${orgId}/discord/connect`).json<{ url: string }>()
      window.location.href = res.url
    },
  })
}
