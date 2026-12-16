import { useEffect, useRef } from 'react'

type SSEHandlers = Record<string, (data: unknown) => void>

export function useSSE(orgId: string | undefined, boardId: string | undefined, handlers: SSEHandlers) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    if (!orgId || !boardId) return

    const sse = new EventSource(`/api/orgs/${orgId}/boards/${boardId}/events`, {
      withCredentials: true,
    })

    for (const event of Object.keys(handlersRef.current)) {
      sse.addEventListener(event, (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data)
          handlersRef.current[event]?.(data)
        } catch {
          handlersRef.current[event]?.(e.data)
        }
      })
    }

    return () => sse.close()
  }, [orgId, boardId])
}
