/*
 * OpenAI behind the seam (spec 11, part 1; decision 0367): its Chat Completions API, which is the wire format of
 * openaiCompatible.ts, with what is OpenAI's own.
 *
 * Written from OpenAI's public documentation as read on 2026-11-30 and from what its host answers a request with a
 * key it does not take. It has not been tried with a real key: tests/unit/assistant-openai.test.mjs holds it against
 * answers written from that documentation.
 *
 *  - the list of models says a model's id and who owns it, and nothing of what it can do or costs: every ability is
 *    "not said", never "can", and there is no price, so a conversation is held to a limit in tokens (decision 0348);
 *  - the most an answer may be long is named as `max_completion_tokens` (`max_tokens` is deprecated there and refused
 *    by the reasoning models), and the app names none of its own: it does not know a model's maximum;
 *  - research is not built: in this API a web search belongs to models made for it, which search with every request,
 *    and its citations carry an address and a title but no passage;
 *  - the host repeats the start and the end of a key it does not take, around a row of stars. A caller may learn a
 *    key's last four characters and nothing more (decision 0345), so that word is blotted out here.
 */
import type { ModelInfo, ProviderModule } from './seam'
import { ProviderError } from './seam'
import { chatTurn, listWireModels, type Dialect, type ReadsFailure } from './openaiCompatible'

const BASE_URL = 'https://api.openai.com/v1'

type Json = Record<string, unknown>

/** A key as OpenAI repeats it: its start, a row of stars, its end */
const STARRED_KEY = /[\w-]*\*{3,}[\w-]*/g

/**
 * What a failed answer of OpenAI means beyond its status. A spending limit that is reached, or credit that is used
 * up, comes as "too many requests" (429) with a word of its own: said as what it is, the provider wants credit.
 */
export const openaiFailure: ReadsFailure = ({ message, code }) => {
  const words = message.replace(STARRED_KEY, '[key]')
  const credit = code !== null && (code === 'insufficient_quota' || code.endsWith('_spend_limit_exceeded'))
  return { ...(credit ? { kind: 'payment' as const } : {}), ...(words !== message ? { message: words } : {}) }
}

/** One entry of OpenAI's list as the seam's model: the list says nothing of what a model can do, so nothing is said */
export function modelInfoOf(m: Json): ModelInfo {
  return {
    id: String(m.id),
    name: String(m.id),
    abilities: {
      tools: null, images: null, pdf: null,
      // not built through this API (see above): research is not offered with these models
      webResearch: false,
      cachedStart: null,
      // an answer says its tokens, never its cost
      reportsCost: false
    },
    price: null,
    contextTokens: null,
    maxOutputTokens: null
  }
}

const dialect: Dialect = {
  provider: 'openai',
  baseUrl: BASE_URL,
  maxOutputTokens: () => null,
  outputLimit: 'max_completion_tokens',
  failure: openaiFailure
}

export const openai: ProviderModule = {
  async listModels(ctx, signal) {
    const list = (await listWireModels(ctx, BASE_URL, signal, openaiFailure)).map(modelInfoOf)
    if (!list.length) throw new ProviderError('unexpected-answer', 'OpenAI listed no models')
    return list.sort((a, b) => a.id.localeCompare(b.id))
  },
  runTurn: (ctx, request, emit, signal) => chatTurn(dialect, ctx, request, emit, signal)
}
