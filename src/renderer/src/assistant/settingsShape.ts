/*
 * The assistant's settings as they are kept (spec 11, parts 1 and 10), and how settings of before are read. Kept in
 * the window's local storage under 'abrichten-settings', beside the CSV delimiter: the provider, the model chosen per
 * provider, the conversation's limit in money, a limit in tokens per model whose price is not known. Never a key: a
 * key is the host's (src/shared/assistant/host.ts). Settings of before spec 11 held one — `apiKey`, in plain text —
 * and a model; they are read here, and the key is handed on to be moved once (assistantSettings.ts moveOldKey).
 *
 * Nothing here touches the window: the unit tests read old settings with it in Node.
 */
import { isProviderId, providerInfo, type ProviderId } from '../../../shared/assistant/providers'

export type CsvDelimiter = ';' | ',' | '\t'
export const CSV_DELIMITERS: readonly CsvDelimiter[] = [';', ',', '\t']

export interface AssistantSettings {
  provider: ProviderId
  /** The model chosen per provider; none: the provider's start model */
  models: Partial<Record<ProviderId, string>>
  /** A conversation's limit in US dollars (the providers' prices are in dollars); null: none */
  spendLimitUsd: number | null
  /** A conversation's limit in tokens, per "<provider>/<model>" whose price is not known */
  tokenLimits: Record<string, number>
}

export interface AppSettings {
  csvDelimiter: CsvDelimiter
  assistant: AssistantSettings
}

/** A conversation may cost this much unless the person sets another limit, or none */
export const DEFAULT_SPEND_LIMIT_USD = 5
/** The limit in tokens the app proposes for a model without a known price */
export const DEFAULT_TOKEN_LIMIT = 500_000

/** What the build's environment says about the assistant (config/env.ts) */
export interface EnvHints {
  /** A key for the dev server; never part of a build */
  apiKey: string
  modelId: string
  /** '' when it is OpenRouter's own address: any other is a custom endpoint */
  customBaseUrl: string
}

const NO_ENV: EnvHints = { apiKey: '', modelId: '', customBaseUrl: '' }

/** The provider settings of before spec 11 belonged to: OpenRouter, or the endpoint the build named instead */
const oldProvider = (env: EnvHints): ProviderId => (env.customBaseUrl ? 'custom' : 'openrouter')

/** The provider a first start begins with: Anthropic, unless the build's environment names another */
function firstProvider(env: EnvHints): ProviderId {
  if (env.customBaseUrl) return 'custom'
  return env.apiKey || env.modelId ? 'openrouter' : 'anthropic'
}

const positive = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null)

/**
 * The settings from what was kept (the parsed JSON of 'abrichten-settings', or null), each field checked.
 * `webPage`: a provider that is not offered on the web page is not chosen there.
 * `oldKey`: a key in the place of before spec 11, with the provider it belongs to, to be moved to the host once.
 */
export function readSettings(kept: unknown, env: EnvHints = NO_ENV, webPage = false): { settings: AppSettings; oldKey: { provider: ProviderId; key: string } | null } {
  const raw = (typeof kept === 'object' && kept !== null ? kept : {}) as Record<string, unknown>
  const a = (typeof raw.assistant === 'object' && raw.assistant !== null ? raw.assistant : null) as Record<string, unknown> | null
  const before = !a && (typeof raw.apiKey === 'string' || typeof raw.modelId === 'string')
  const offered = (id: ProviderId): ProviderId => (providerInfo(id).listed && webPage && !providerInfo(id).web ? 'anthropic' : id)

  const models: AssistantSettings['models'] = {}
  if (a && typeof a.models === 'object' && a.models !== null) {
    for (const [id, model] of Object.entries(a.models as Record<string, unknown>)) {
      if (isProviderId(id) && typeof model === 'string' && model) models[id] = model
    }
  }
  // the model of before spec 11 was the one provider's
  if (before && typeof raw.modelId === 'string' && raw.modelId) models[oldProvider(env)] = raw.modelId
  // the build's model fills in where none is chosen, as before
  const envProvider = oldProvider(env)
  if (env.modelId && !models[envProvider]) models[envProvider] = env.modelId

  const tokenLimits: Record<string, number> = {}
  if (a && typeof a.tokenLimits === 'object' && a.tokenLimits !== null) {
    for (const [model, limit] of Object.entries(a.tokenLimits as Record<string, unknown>)) {
      const n = positive(limit)
      if (n !== null) tokenLimits[model] = Math.round(n)
    }
  }

  const provider = a && isProviderId(a.provider) ? a.provider : before ? oldProvider(env) : firstProvider(env)
  const settings: AppSettings = {
    csvDelimiter: CSV_DELIMITERS.includes(raw.csvDelimiter as CsvDelimiter) ? (raw.csvDelimiter as CsvDelimiter) : ';',
    assistant: {
      provider: offered(provider),
      models,
      // null is the person's "no limit"; a missing field is a first start, which begins with the default
      spendLimitUsd: a && a.spendLimitUsd === null ? null : positive(a?.spendLimitUsd) ?? DEFAULT_SPEND_LIMIT_USD,
      tokenLimits
    }
  }
  const key = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
  return { settings, oldKey: key ? { provider: oldProvider(env), key } : null }
}

/** What is kept: the settings, and a key of before only until it is moved */
export function keptSettings(settings: AppSettings, oldKey?: string | null): Record<string, unknown> {
  return { csvDelimiter: settings.csvDelimiter, assistant: settings.assistant, ...(oldKey ? { apiKey: oldKey } : {}) }
}

/** The name a model's limit in tokens is kept under */
export const tokenLimitKey = (provider: ProviderId, model: string): string => `${provider}/${model}`
