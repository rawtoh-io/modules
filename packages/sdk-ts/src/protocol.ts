// Every method the hub itself knows, both directions (rawtoh-io/app:
// `apps/rpc/src/protocol.rs`). A module's own methods (`chat.say`, ...) are
// not here: the hub forwards them without knowing them.

/** Calls a module makes on the hub, request → answer. */
export interface HubMethods {
  ping: { params: Record<string, never> | null; result: "pong" }
  "session.challenge": {
    params: { instance_id: string }
    result: { nonce: string; expires_in: number }
  }
  "session.register": {
    params: { instance_id: string; signature: string }
    result: true
  }
}

/** Notifications a module sends the hub. */
export interface HubNotifications {
  "event.subscription": {
    subscription: string
    result: unknown
    /** Rawtoh user id behind the event, when a human is in the loop. */
    emitted_by?: string
  }
}

/**
 * Calls the hub makes on a module. Params are positional. `event.subscribe`
 * answers a subscription id, anything else (`null`) refuses the event.
 */
export interface ModuleMethods {
  ping: { params: unknown; result: unknown }
  "event.subscribe": { params: [event: string]; result: string | null }
  "event.unsubscribe": { params: [subscription: string]; result: unknown }
}

export type HubMethod = keyof HubMethods
export type ModuleMethod = keyof ModuleMethods
