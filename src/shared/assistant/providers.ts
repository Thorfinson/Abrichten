/*
 * The providers the assistant can talk to (spec 11, part 1), as the window needs to know them without loading a
 * provider's module: the name, the hosts its requests may go to, where a key and a spending limit are set, the model
 * it starts with, and where it is offered. The module of each is loaded by the host when it is first used (host.ts).
 *
 * To add a provider: its entry here, its module in this folder (a ProviderModule, seam.ts), its line in MODULES of
 * host.ts, and — when it is offered on the web page — its host in the list of scripts/build-pages.mjs, which refuses
 * to publish a page whose policy and this file disagree. tests/unit/assistant-providers.test.mjs holds the rest.
 */
import type { ModelInfo } from './seam'
import { anthropicPrice } from './prices'

export interface ProviderInfo {
  id: string
  /** The provider's own name, shown as it is in both languages */
  name: string
  /** The origins a request with this provider's key may go to, and no other (host.ts guards it) */
  hosts: readonly string[]
  /** Where a person makes a key */
  keyPage: string | null
  /** Where a spending limit is set at the provider: the key field links to it */
  limitPage: string | null
  /** What a key of this provider looks like, as the field's hint */
  keyHint: string
  /** false: a request works without a key (a local endpoint, the stand-in) */
  needsKey: boolean
  /**
   * Offered on the web page: its host takes a request from a browser (tried without a key, decision 0346). A provider
   * that does not is offered in the desktop app only, and the page says so.
   */
  web: boolean
  /** Shown to a person in the settings. The stand-in is for tests and is never listed */
  listed: boolean
  /** The address is the person's own (a custom endpoint): entered in the settings, desktop app only */
  ownAddress: boolean
  /**
   * The model the provider starts with (the owner settled the names, spec 11): its id where the provider's ids are
   * fixed; where they are a list's, the name it is found by in that list (startModel below).
   */
  start: { id: string | null; name: RegExp | null; label: string }
}

const info = <T extends ProviderInfo>(p: T): Readonly<T> => Object.freeze(p)

export const PROVIDERS = Object.freeze([
  info({
    id: 'anthropic' as const, name: 'Anthropic', hosts: ['https://api.anthropic.com'],
    keyPage: 'https://platform.claude.com/settings/keys', limitPage: 'https://platform.claude.com/settings/limits',
    keyHint: 'sk-ant-…', needsKey: true, web: true, listed: true, ownAddress: false,
    start: { id: 'claude-opus-5-5', name: null, label: 'Claude Opus 5.5' }
  }),
  info({
    id: 'openrouter' as const, name: 'OpenRouter', hosts: ['https://openrouter.ai'],
    // a key of OpenRouter carries its own credit limit, set where the key is made
    keyPage: 'https://openrouter.ai/settings/keys', limitPage: 'https://openrouter.ai/settings/keys',
    keyHint: 'sk-or-…', needsKey: true, web: true, listed: true, ownAddress: false,
    // found in OpenRouter's list by its name ("Anthropic: Claude Opus 5.5"), never one of its variants ("… (batch)")
    start: { id: null, name: /\bClaude Opus 5\.5$/i, label: 'Claude Opus 5.5' }
  }),
  info({
    id: 'custom' as const, name: 'OpenAI-compatible endpoint', hosts: [],
    keyPage: null, limitPage: null, keyHint: '', needsKey: false, web: false, listed: true, ownAddress: true,
    start: { id: null, name: null, label: '' }
  }),
  info({
    id: 'stand-in' as const, name: 'Stand-in', hosts: [],
    keyPage: null, limitPage: null, keyHint: '', needsKey: false, web: true, listed: false, ownAddress: false,
    start: { id: 'stand-in/tools', name: null, label: 'Stand-in' }
  })
])

export type ProviderId = (typeof PROVIDERS)[number]['id']

export const PROVIDER_IDS: readonly ProviderId[] = Object.freeze(PROVIDERS.map((p) => p.id))

export const isProviderId = (value: unknown): value is ProviderId => typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value)

export function providerInfo(id: ProviderId): ProviderInfo & { id: ProviderId } {
  return PROVIDERS.find((p) => p.id === id)!
}

/** The providers a person may choose where the app runs: on the web page those whose host takes a browser */
export const providersOffered = (webPage: boolean): ProviderId[] =>
  PROVIDERS.filter((p) => p.listed && (!webPage || p.web)).map((p) => p.id)

/** The providers the desktop app has and the web page has not, for the sentence that says so */
export const desktopOnlyProviders = (): ProviderId[] => PROVIDERS.filter((p) => p.listed && !p.web).map((p) => p.id)

/** Every host a request from the web page may go to: the page's policy names these and no other */
export const webPageHosts = (): string[] => PROVIDERS.filter((p) => p.web).flatMap((p) => [...p.hosts]).filter((h, i, all) => all.indexOf(h) === i).sort()

/**
 * The model a provider starts with, from its list: the fixed id when the list has it (or is not read yet), else the
 * model found by its name. null: the list names no such model, and the person chooses one.
 */
export function startModel(id: ProviderId, models: readonly ModelInfo[]): string | null {
  const { start } = providerInfo(id)
  if (start.id && (models.length === 0 || models.some((m) => m.id === start.id))) return start.id
  if (start.name) {
    const found = models.find((m) => start.name!.test(m.name) && !m.id.includes(':'))
    if (found) return found.id
  }
  return null
}

/**
 * What the app knows of a provider's start model before its list is read (no request is made before a key is
 * entered): shown in the settings as the model in use. null where the model is only known from the list.
 */
export function startModelInfo(id: ProviderId): ModelInfo | null {
  if (id !== 'anthropic') return null
  const start = providerInfo(id).start
  return {
    id: start.id!, name: start.label, price: anthropicPrice(start.id!), contextTokens: 1_000_000, maxOutputTokens: 128_000,
    abilities: { tools: true, images: true, pdf: true, webResearch: true, cachedStart: true, reportsCost: false }
  }
}

/**
 * The address of a custom endpoint as requests use it, without a trailing slash; '' when it is no address the app
 * asks. A key travels with every request, so the address is https, or http on this machine, and names no user.
 */
export function endpointAddress(value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { return '' }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return ''
  if (url.username || url.password) return ''
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}
