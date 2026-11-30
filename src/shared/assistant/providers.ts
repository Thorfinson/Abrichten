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
import { modelNamed } from './startModel'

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
   * fixed; where they are a list's, the name it is found by in that list (startChoice below): a pattern of the
   * listed name, or `words`, the words of the name as the owner gave it, which the id or the name of the listed
   * model holds (startModel.ts). `orFirstWithTools`: when the list does not name it, the first listed model that can
   * call tools stands in, and the settings say so (decision 0368).
   */
  start: { id: string | null; name: RegExp | null; words?: readonly string[]; orFirstWithTools?: boolean; label: string }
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
    // the Gemini API, through its OpenAI-compatible interface (google.ts)
    id: 'google' as const, name: 'Google', hosts: ['https://generativelanguage.googleapis.com'],
    // a key of the Gemini API is made in Google AI Studio; a spend cap is the project's, set there too
    keyPage: 'https://aistudio.google.com/api-keys', limitPage: 'https://aistudio.google.com/spend',
    keyHint: '', needsKey: true, web: true, listed: true, ownAddress: false,
    start: { id: null, name: null, words: ['gemini', 'neon'], orFirstWithTools: true, label: 'Gemini Neon' }
  }),
  info({
    id: 'openai' as const, name: 'OpenAI', hosts: ['https://api.openai.com'],
    // the limit is the organization's or the project's: a monthly amount, enforced when it is set as a hard limit
    keyPage: 'https://platform.openai.com/account/api-keys', limitPage: 'https://platform.openai.com/settings/organization/limits',
    keyHint: 'sk-…', needsKey: true, web: true, listed: true, ownAddress: false,
    start: { id: null, name: null, words: ['sol', '6.2'], orFirstWithTools: true, label: 'Sol 6.2' }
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

/** The model a provider starts with, and how it was come by */
export interface StartChoice {
  /** The model's id; null: none, the person chooses one */
  id: string | null
  /**
   * 'named': the model the owner named. 'instead': the list does not name it, and the first listed model that can
   * call tools stands in. 'none': the list does not name it, and nothing stands in. 'unread': the list is not read
   * yet, and the app knows the model by its name only.
   */
  found: 'named' | 'instead' | 'none' | 'unread'
}

/**
 * The model a provider starts with, from its list (decision 0368): the fixed id when the list has it (or is not read
 * yet), else the model found by its name. Where the list names no such model, the first listed model that can call
 * tools stands in for the providers that say so (`orFirstWithTools`); an ability the list does not state is never
 * read as "can", so a list that says nothing of its models leaves the choice to the person.
 */
export function startChoice(id: ProviderId, models: readonly ModelInfo[]): StartChoice {
  const { start } = providerInfo(id)
  if (start.id && (models.length === 0 || models.some((m) => m.id === start.id))) return { id: start.id, found: 'named' }
  if (models.length === 0) return { id: null, found: 'unread' }
  const named = start.name ? models.find((m) => start.name!.test(m.name) && !m.id.includes(':')) : start.words ? modelNamed(start.words, models) : undefined
  if (named) return { id: named.id, found: 'named' }
  const instead = start.orFirstWithTools ? models.find((m) => m.abilities.tools === true) : undefined
  return instead ? { id: instead.id, found: 'instead' } : { id: null, found: 'none' }
}

/** The id of the model a provider starts with; null: the list names no such model, and the person chooses one */
export const startModel = (id: ProviderId, models: readonly ModelInfo[]): string | null => startChoice(id, models).id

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
