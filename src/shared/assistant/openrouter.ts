/*
 * OpenRouter behind the seam (spec 11, part 1): the chat-completions wire format (openaiCompatible.ts) with what is
 * OpenRouter's own — its list of models with what each takes and costs, the cost it reports with every answer, its
 * web search, and the mark an Anthropic model wants on a start that is to be reused.
 */
import type { Ability, ModelInfo, ModelPrice, ProviderModule } from './seam'
import { ProviderError } from './seam'
import { ask, authHeaders, chatTurn, failed, listWireModels, type Dialect } from './openaiCompatible'

const BASE_URL = 'https://openrouter.ai/api/v1'

type Json = Record<string, unknown>
const rec = (value: unknown): Json | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null)
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

/** A price of the list (US dollars per token, as text) per million tokens; null: none, or one that is no fixed price */
function perMillion(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : typeof value === 'number' ? value : NaN
  // a router that picks a model per request lists -1: its price is not known before the answer
  return Number.isFinite(n) && n >= 0 ? Number((n * 1_000_000).toPrecision(12)) : null
}

function priceOf(pricing: Json | null): ModelPrice | null {
  const input = perMillion(pricing?.prompt)
  const output = perMillion(pricing?.completion)
  if (input === null || output === null) return null
  const cacheRead = perMillion(pricing?.input_cache_read)
  const cacheWrite = perMillion(pricing?.input_cache_write)
  const search = typeof pricing?.web_search === 'string' ? Number(pricing.web_search) : NaN
  return {
    input, output,
    ...(cacheRead !== null ? { cacheRead } : {}),
    ...(cacheWrite !== null ? { cacheWrite } : {}),
    ...(Number.isFinite(search) && search >= 0 ? { webSearch: search } : {}),
    source: 'https://openrouter.ai/api/v1/models', asOf: null
  }
}

/** One entry of OpenRouter's list as the seam's model: what it takes is read from the list, never assumed */
export function modelInfoOf(m: Json): ModelInfo {
  const takes = strings(rec(m.architecture)?.input_modalities)
  const parameters = strings(m.supported_parameters)
  const pricing = rec(m.pricing)
  const has = (list: string[], word: string): Ability => (list.length ? list.includes(word) : null)
  return {
    id: String(m.id),
    name: typeof m.name === 'string' && m.name ? m.name : String(m.id),
    abilities: {
      tools: has(parameters, 'tools'),
      images: has(takes, 'image'),
      pdf: has(takes, 'file'),
      // the model's own web search, where the list prices one or names its options
      webResearch: parameters.length ? parameters.includes('web_search_options') || typeof pricing?.web_search === 'string' : null,
      cachedStart: perMillion(pricing?.input_cache_read) !== null,
      reportsCost: true
    },
    price: priceOf(pricing),
    contextTokens: typeof m.context_length === 'number' ? m.context_length : null,
    maxOutputTokens: typeof rec(m.top_provider)?.max_completion_tokens === 'number' ? (rec(m.top_provider)!.max_completion_tokens as number) : null
  }
}

const dialect: Dialect = {
  provider: 'openrouter',
  baseUrl: BASE_URL,
  maxOutputTokens: (info) => Math.min(info?.maxOutputTokens ?? 8_192, 32_000),
  extras: (request, info) => ({
    // the cost of the request comes with its usage
    usage: { include: true },
    ...(request.research && info?.abilities.webResearch !== false ? { plugins: [{ id: 'web' }] } : {})
  }),
  // an Anthropic model reuses the start only where it is marked; the others do it by themselves or not at all
  marksStableStart: (_info, request) => request.model.startsWith('anthropic/')
}

export const openrouter: ProviderModule = {
  async listModels(ctx, signal) {
    // the list is public; the key is asked about first, so a key the provider does not take is said at once
    const key = await ask(ctx, `${BASE_URL}/key`, { headers: authHeaders(ctx), signal })
    if (!key.ok) throw await failed(key)
    const list = (await listWireModels(ctx, BASE_URL, signal)).map(modelInfoOf)
    if (!list.length) throw new ProviderError('unexpected-answer', 'OpenRouter listed no models')
    return list.sort((a, b) => a.name.localeCompare(b.name))
  },
  runTurn: (ctx, request, emit, signal) => chatTurn(dialect, ctx, request, emit, signal)
}
