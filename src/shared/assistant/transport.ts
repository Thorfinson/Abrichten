/*
 * The window's way to the host (host.ts), whatever lies between them: IPC to the desktop app's main process, or
 * messages to a worker of the page (src/renderer/src/assistant/transport.ts chooses). A channel carries a call and
 * its answer, and the events of a running request; this file turns that into the functions the conversation loop and
 * the settings use. A test puts a host directly behind it (directChannel).
 *
 * Nothing here keeps a key: `setKey` hands it to the channel and holds on to nothing.
 */
import type { ModelInfo, TurnEvent, TurnRequest, TurnResult } from './seam'
import { ProviderError } from './seam'
import type { AssistantHost, HostCall, HostEvent, HostReply, HostValues, KeyState } from './host'
import type { ProviderId } from './providers'
import type { StandInStep } from './standIn'

export interface HostChannel {
  call(call: HostCall): Promise<HostReply>
  /** Events of running requests; returns the unsubscribe */
  onEvent(handler: (event: HostEvent) => void): () => void
}

export interface AssistantTransport {
  /** Whether a key is set for the provider, and its last four characters: all the window can learn of it */
  keyState(provider: ProviderId): Promise<KeyState>
  /** Hands a key to the host, which keeps it; the caller keeps nothing of it */
  setKey(provider: ProviderId, key: string): Promise<KeyState>
  clearKey(provider: ProviderId): Promise<KeyState>
  /** The address of the custom endpoint (desktop app only; '' where there is none) */
  endpoint(): Promise<string>
  /** A new address forgets the key that was entered for the one before */
  setEndpoint(address: string): Promise<{ address: string; key: KeyState }>
  /** The provider's models with what each can do; asked of the provider once and kept by the host until the key changes */
  models(provider: ProviderId, refresh?: boolean): Promise<ModelInfo[]>
  /** One request: its events as they come, its answer whole. An abort ends it with what came (`stop: 'aborted'`) */
  send(request: TurnRequest, onEvent: (event: TurnEvent) => void, signal?: AbortSignal): Promise<TurnResult>
  /** For tests: the stand-in provider's answers to come, and the requests it got */
  standIn(script: StandInStep[]): Promise<void>
  standInLog(): Promise<TurnRequest[]>
}

let sends = 0

export function transportOver(channel: HostChannel): AssistantTransport {
  const listeners = new Map<string, (event: TurnEvent) => void>()
  let unsubscribe: (() => void) | null = null
  const listen = (): void => {
    unsubscribe ??= channel.onEvent(({ id, event }) => listeners.get(id)?.(event))
  }
  async function ask<Op extends HostCall['op']>(call: Extract<HostCall, { op: Op }>): Promise<HostValues[Op]> {
    const reply = await channel.call(call)
    if (reply.ok) return reply.value as HostValues[Op]
    throw new ProviderError(reply.error.kind === 'bad-call' ? 'bad-request' : reply.error.kind, reply.error.message, reply.error.status)
  }
  return {
    keyState: (provider) => ask<'key-state'>({ op: 'key-state', provider }),
    setKey: (provider, key) => ask<'set-key'>({ op: 'set-key', provider, key }),
    clearKey: (provider) => ask<'clear-key'>({ op: 'clear-key', provider }),
    endpoint: () => ask<'endpoint'>({ op: 'endpoint' }),
    setEndpoint: (address) => ask<'set-endpoint'>({ op: 'set-endpoint', address }),
    models: (provider, refresh) => ask<'models'>({ op: 'models', provider, ...(refresh ? { refresh } : {}) }),
    async send(request, onEvent, signal) {
      const id = `send-${++sends}-${Date.now().toString(36)}`
      listen()
      listeners.set(id, onEvent)
      const abort = (): void => { void channel.call({ op: 'abort', id }) }
      signal?.addEventListener('abort', abort)
      try {
        const sent = ask<'send'>({ op: 'send', id, request })
        if (signal?.aborted) abort()
        return await sent
      } finally {
        signal?.removeEventListener('abort', abort)
        listeners.delete(id)
      }
    },
    standIn: async (script) => { await ask<'stand-in'>({ op: 'stand-in', script }) },
    standInLog: () => ask<'stand-in-log'>({ op: 'stand-in-log' })
  }
}

/** A host in the same thread, for tests: what is sent and what comes back is copied, as between two threads */
export function directChannel(host: AssistantHost): HostChannel {
  const handlers = new Set<(event: HostEvent) => void>()
  return {
    call: async (call) => structuredClone(await host.call(structuredClone(call), (event) => handlers.forEach((h) => h(structuredClone(event))))),
    onEvent: (handler) => { handlers.add(handler); return () => { handlers.delete(handler) } }
  }
}
