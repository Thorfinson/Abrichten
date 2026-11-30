/*
 * The host: the one part of the app that holds a provider's key and asks a provider (spec 11, part 1; decision 0345).
 * It runs where the window's own code cannot reach in: in the desktop app's main process (src/main/assistant.ts), and
 * on the web page and in the browser harness in a worker of the page (src/renderer/src/assistant/assistant.worker.ts).
 * The window sends it a call and gets an answer; an answer's pieces arrive as events while it is written.
 *
 * What it holds to, whoever calls:
 *  - a key comes in and never goes out. A caller can learn that a key is set and its last four characters. Every
 *    answer, event and error text that leaves is searched for the keys it holds, and a key found is blotted out;
 *  - a key goes to its provider's own hosts and to no other address: every request of a provider's module passes
 *    `guard`, which refuses any other origin and follows no redirect. A caller names a provider, never an address.
 *    The one address a person enters, a custom endpoint in the desktop app, forgets its key when it changes;
 *  - nothing is asked of a provider that needs a key while none is set;
 *  - a provider's module, and with it Anthropic's SDK, is loaded when that provider is first asked.
 */
import type { ModelInfo, ProviderContext, ProviderErrorKind, ProviderModule, TurnEvent, TurnRequest, TurnResult } from './seam'
import { ProviderError } from './seam'
import { endpointAddress, isProviderId, providerInfo, type ProviderId } from './providers'
import { createStandIn, type StandInStep } from './standIn'

/** Where a key is kept: the system's key store, this run of the app only, or the open tab only */
export type KeyKept = 'key-store' | 'session' | 'tab'

/** All a caller can learn of a key */
export interface KeyState {
  set: boolean
  /** The key's last four characters; null: none set, or a key too short to show part of */
  lastFour: string | null
  kept: KeyKept
}

export interface KeyStore {
  kept(): KeyKept
  get(provider: ProviderId): Promise<string | null>
  set(provider: ProviderId, key: string): Promise<void>
  clear(provider: ProviderId): Promise<void>
}

/** Keys held in memory only: for the open tab (the web page's worker), or where the system has no key store */
export function memoryKeyStore(kept: KeyKept): KeyStore {
  const keys = new Map<ProviderId, string>()
  return {
    kept: () => kept,
    get: async (provider) => keys.get(provider) ?? null,
    set: async (provider, key) => { keys.set(provider, key) },
    clear: async (provider) => { keys.delete(provider) }
  }
}

/** What a caller can ask of the host */
export type HostCall =
  | { op: 'key-state'; provider: ProviderId }
  | { op: 'set-key'; provider: ProviderId; key: string }
  | { op: 'clear-key'; provider: ProviderId }
  /** The address of the custom endpoint (desktop app only) */
  | { op: 'endpoint' }
  | { op: 'set-endpoint'; address: string }
  | { op: 'models'; provider: ProviderId; refresh?: boolean }
  /** One request; its events carry `id` */
  | { op: 'send'; id: string; request: TurnRequest }
  | { op: 'abort'; id: string }
  /** For tests: the stand-in provider's answers to come, and the requests it got */
  | { op: 'stand-in'; script: StandInStep[] }
  | { op: 'stand-in-log' }

/** What each call answers with */
export interface HostValues {
  'key-state': KeyState
  'set-key': KeyState
  'clear-key': KeyState
  'endpoint': string
  'set-endpoint': { address: string; key: KeyState }
  'models': ModelInfo[]
  'send': TurnResult
  'abort': null
  'stand-in': null
  'stand-in-log': TurnRequest[]
}

export interface HostFailure { kind: ProviderErrorKind | 'bad-call'; message: string; status?: number }
export type HostReply<Op extends HostCall['op'] = HostCall['op']> = { ok: true; value: HostValues[Op] } | { ok: false; error: HostFailure }
export interface HostEvent { id: string; event: TurnEvent }

export interface HostOptions {
  keys: KeyStore
  /** The desktop app: every provider, and a custom endpoint. false: a web page's worker */
  desktop: boolean
  /** The address of the custom endpoint, kept by the desktop app; missing: there is none here */
  endpoint?: { get(): Promise<string>; set(address: string): Promise<void> }
  /** The way out to the network (tests hand in one that plays recorded answers) */
  fetch?: typeof fetch
}

export interface AssistantHost {
  call<C extends HostCall>(call: C, emit: (event: HostEvent) => void): Promise<HostReply<C['op']>>
}

/** A key has at least this many characters: a shorter one could not be told from ordinary text when it is blotted out */
export const MIN_KEY_LENGTH = 8
const MAX_KEY_LENGTH = 1024
const BLOT = '[key]'

const MODULES: Record<Exclude<ProviderId, 'stand-in'>, () => Promise<ProviderModule>> = {
  anthropic: () => import('./anthropic').then((m) => m.anthropic),
  openrouter: () => import('./openrouter').then((m) => m.openrouter),
  google: () => import('./google').then((m) => m.google),
  openai: () => import('./openai').then((m) => m.openai),
  custom: () => import('./custom').then((m) => m.custom)
}

/**
 * The way out for one provider: the given origins and no other, no redirect followed (a header with the key would
 * travel along), no cookies, no referrer.
 */
export function guard(origins: readonly string[], out: typeof fetch): typeof fetch {
  return (input, init) => {
    let url: URL
    try {
      url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    } catch {
      return Promise.reject(new ProviderError('refused-host', 'a request without an address was refused'))
    }
    if (!origins.includes(url.origin)) {
      return Promise.reject(new ProviderError('refused-host', `a request to ${url.origin} was refused: it is not the provider's own address`))
    }
    return out(input, { ...init, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
  }
}

export function createAssistantHost(options: HostOptions): AssistantHost {
  const { keys, desktop } = options
  const out: typeof fetch = options.fetch ?? ((input, init) => fetch(input, init))
  const standIn = createStandIn()
  const listed = new Map<ProviderId, ModelInfo[]>()
  const running = new Map<string, AbortController>()
  /** Every key this host has seen: what leaves is searched for them */
  const seen = new Set<string>()

  const here = (provider: unknown): ProviderId => {
    if (!isProviderId(provider)) throw new BadCall('no such provider')
    if (!desktop && !providerInfo(provider).web) throw new ProviderError('not-here', `${providerInfo(provider).name} is offered in the desktop app only`)
    return provider
  }
  const keyOf = async (provider: ProviderId): Promise<string> => {
    const key = (await keys.get(provider)) ?? ''
    if (key) seen.add(key)
    return key
  }
  const stateOf = async (provider: ProviderId): Promise<KeyState> => {
    const key = await keyOf(provider)
    return { set: key !== '', lastFour: key.length >= 12 ? key.slice(-4) : null, kept: keys.kept() }
  }
  /** A key that is taken back or replaced is forgotten here too */
  const forget = async (provider: ProviderId): Promise<void> => {
    const old = await keys.get(provider)
    await keys.clear(provider)
    if (old) seen.delete(old)
    listed.delete(provider)
  }
  const endpoint = async (): Promise<string> => (options.endpoint ? endpointAddress(await options.endpoint.get()) : '')

  /** A provider's module with what it is handed: its key, the guarded way out, its models as last listed */
  const ready = async (provider: ProviderId): Promise<{ module: ProviderModule; ctx: ProviderContext }> => {
    const models = listed.get(provider) ?? []
    if (provider === 'stand-in') {
      const nowhere: typeof fetch = () => Promise.reject(new ProviderError('refused-host', 'the stand-in provider asks no one'))
      return { module: standIn.module, ctx: { apiKey: await keyOf(provider), fetch: nowhere, browser: !desktop, models } }
    }
    const apiKey = await keyOf(provider)
    if (!apiKey && providerInfo(provider).needsKey) throw new ProviderError('no-key', `no key is set for ${providerInfo(provider).name}`)
    const baseUrl = provider === 'custom' ? await endpoint() : undefined
    if (provider === 'custom' && !baseUrl) throw new ProviderError('refused-host', 'no address of an endpoint is entered')
    const origins = baseUrl ? [new URL(baseUrl).origin] : providerInfo(provider).hosts
    return { module: await MODULES[provider](), ctx: { apiKey, fetch: guard(origins, out), browser: !desktop, models, ...(baseUrl ? { baseUrl } : {}) } }
  }

  /** What leaves the host, with every key it holds blotted out */
  const blot = <T>(value: T): T => {
    if (!seen.size || value === null || value === undefined) return value
    let text = JSON.stringify(value)
    let found = false
    seen.forEach((key) => {
      // as it is, and as it stands inside a JSON text
      for (const form of [key, JSON.stringify(key).slice(1, -1)]) {
        if (text.includes(form)) { text = text.split(form).join(BLOT); found = true }
      }
    })
    return found ? (JSON.parse(text) as T) : value
  }

  async function answer(call: HostCall, emit: (event: HostEvent) => void): Promise<unknown> {
    switch (call.op) {
      case 'key-state':
        return stateOf(here(call.provider))
      case 'set-key': {
        const provider = here(call.provider)
        const key = typeof call.key === 'string' ? call.key.trim() : ''
        if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH || /\s/.test(key)) throw new BadCall('not a key: it has at least 8 characters and no spaces')
        await forget(provider)
        seen.add(key)
        await keys.set(provider, key)
        return stateOf(provider)
      }
      case 'clear-key': {
        const provider = here(call.provider)
        await forget(provider)
        return stateOf(provider)
      }
      case 'endpoint':
        return endpoint()
      case 'set-endpoint': {
        here('custom')
        if (!options.endpoint) throw new ProviderError('not-here', 'a custom endpoint is offered in the desktop app only')
        const address = endpointAddress(typeof call.address === 'string' ? call.address : '')
        if (address !== await endpoint()) {
          // the key was entered for the address before: it does not travel to another one
          await forget('custom')
          await options.endpoint.set(address)
        }
        return { address, key: await stateOf('custom') }
      }
      case 'models': {
        const provider = here(call.provider)
        const had = listed.get(provider)
        if (had && !call.refresh) return had
        const { module, ctx } = await ready(provider)
        const models = await module.listModels(ctx)
        listed.set(provider, models)
        return models
      }
      case 'send': {
        const request = call.request
        if (typeof call.id !== 'string' || !request || typeof request.model !== 'string' || !Array.isArray(request.messages) || !Array.isArray(request.tools) || !request.system) throw new BadCall('not a request')
        const provider = here(request.provider)
        const { module, ctx } = await ready(provider)
        const controller = new AbortController()
        running.set(call.id, controller)
        // text arrives in many small pieces: handed on a few times a second, in order with everything else
        let text = ''
        let timer: ReturnType<typeof setTimeout> | null = null
        const flush = (): void => {
          if (timer) { clearTimeout(timer); timer = null }
          if (!text) return
          const delta = text
          text = ''
          emit({ id: call.id, event: blot({ type: 'text', delta }) })
        }
        const pass = (event: TurnEvent): void => {
          if (event.type === 'text') {
            text += event.delta
            timer ??= setTimeout(flush, 30)
            return
          }
          flush()
          emit({ id: call.id, event: blot(event) })
        }
        try {
          const result = await module.runTurn(ctx, request, pass, controller.signal)
          flush()
          return result
        } finally {
          flush()
          running.delete(call.id)
        }
      }
      case 'abort':
        running.get(call.id)?.abort()
        return null
      case 'stand-in':
        if (!Array.isArray(call.script)) throw new BadCall('not a script')
        standIn.setScript(call.script)
        return null
      case 'stand-in-log':
        return standIn.log()
      default:
        throw new BadCall('no such call')
    }
  }

  return {
    async call<C extends HostCall>(call: C, emit: (event: HostEvent) => void): Promise<HostReply<C['op']>> {
      try {
        if (typeof call !== 'object' || call === null) throw new BadCall('no such call')
        return { ok: true, value: blot(await answer(call, emit)) as HostValues[C['op']] }
      } catch (err) {
        const error: HostFailure = err instanceof ProviderError ? { kind: err.kind, message: err.message, ...(err.status !== undefined ? { status: err.status } : {}) }
          : err instanceof BadCall ? { kind: 'bad-call', message: err.message }
            : { kind: 'unexpected-answer', message: err instanceof Error ? err.message : String(err) }
        return { ok: false, error: blot(error) }
      }
    }
  }
}

/** A call the host does not take as it is (a caller's mistake, not a provider's failure) */
class BadCall extends Error {}
