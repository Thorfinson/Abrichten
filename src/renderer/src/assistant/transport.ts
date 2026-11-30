/*
 * The window's transport to the host that holds the keys and asks the providers (spec 11, part 1; decision 0345):
 *  - in the desktop app the host is the main process, reached over IPC (the preload's assistantCall);
 *  - on the web page and in the browser harness it is a worker of the page (assistant.worker.ts).
 * Either way the window sends a call and gets its answer and an answer's pieces, and never a key
 * (src/shared/assistant/host.ts). The functions the loop and the settings use: src/shared/assistant/transport.ts.
 *
 * Nothing is started until the assistant is used: the worker, and in it a provider's module, load at the first call
 * that needs them, so the window's start pays nothing for the assistant.
 */
import { transportOver, type AssistantTransport, type HostChannel } from '../../../shared/assistant/transport'
import type { HostCall, HostEvent, HostReply } from '../../../shared/assistant/host'

/** The desktop app: the main process is the host */
function ipcChannel(api: NonNullable<Window['electronAPI']>): HostChannel {
  return {
    call: (call) => api.assistantCall!(call),
    onEvent: (handler) => api.onAssistantEvent!(handler)
  }
}

/** The web page and the browser harness: a worker of the page is the host, started with the first call that needs it */
function workerChannel(): HostChannel {
  let worker: Worker | null = null
  let n = 0
  const waiting = new Map<number, (reply: HostReply) => void>()
  const handlers = new Set<(event: HostEvent) => void>()
  const failAll = (message: string): void => {
    waiting.forEach((done) => done({ ok: false, error: { kind: 'network', message } }))
    waiting.clear()
  }
  const start = (): Worker => {
    const w = new Worker(new URL('./assistant.worker.ts', import.meta.url), { type: 'module', name: 'assistant' })
    w.onmessage = (e: MessageEvent<{ n?: number; reply?: HostReply; event?: HostEvent }>) => {
      if (e.data.event) { handlers.forEach((h) => h(e.data.event!)); return }
      const done = e.data.n === undefined ? undefined : waiting.get(e.data.n)
      if (done && e.data.reply) { waiting.delete(e.data.n!); done(e.data.reply) }
    }
    // its script did not load, or it broke down: what waits is answered, and the next call starts it again (without its keys)
    w.onerror = (e) => {
      e.preventDefault()
      w.terminate()
      if (worker === w) worker = null
      failAll('the assistant\'s worker could not be started')
    }
    return w
  }
  return {
    call: (call: HostCall) => {
      // before a key is entered there is no worker, and nothing to ask it: no key is set, no address either
      if (!worker && call.op === 'key-state') return Promise.resolve({ ok: true, value: { set: false, lastFour: null, kept: 'tab' } })
      if (!worker && call.op === 'endpoint') return Promise.resolve({ ok: true, value: '' })
      if (!worker && call.op === 'abort') return Promise.resolve({ ok: true, value: null })
      return new Promise<HostReply>((resolve) => {
        const id = ++n
        waiting.set(id, resolve)
        try {
          // the call is handed over and not kept here: a key in it is the worker's from now on
          ;(worker ??= start()).postMessage({ n: id, call })
        } catch (err) {
          waiting.delete(id)
          resolve({ ok: false, error: { kind: 'network', message: err instanceof Error ? err.message : String(err) } })
        }
      })
    },
    onEvent: (handler) => { handlers.add(handler); return () => { handlers.delete(handler) } }
  }
}

let transport: AssistantTransport | null = null

/** The one transport of this window */
export function assistantTransport(): AssistantTransport {
  if (transport) return transport
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined
  transport = transportOver(api?.assistantCall && api.onAssistantEvent ? ipcChannel(api) : workerChannel())
  return transport
}

/** The host is the desktop app's main process (else: a worker of the page, which keeps a key for the open tab only) */
export const hostIsDesktop = (): boolean => typeof window !== 'undefined' && !!window.electronAPI?.assistantCall
