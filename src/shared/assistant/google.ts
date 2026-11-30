/*
 * Google behind the seam (spec 11, part 1; decision 0367): the Gemini API through its OpenAI-compatible interface,
 * which is the wire format of openaiCompatible.ts, with what is Google's own.
 *
 * Written from Google's public documentation as read on 2026-11-30 and from what its host answers a request with a
 * key it does not take. It has not been tried with a real key: tests/unit/assistant-google.test.mjs holds it against
 * answers written from that documentation.
 *
 *  - the key travels as the request's credential (`Authorization: Bearer`), as this interface asks, never in the
 *    address;
 *  - the list of models says a model's id and nothing of what it can do or costs: every ability is "not said", never
 *    "can", and there is no price, so a conversation is held to a limit in tokens (decision 0348). The list may name
 *    a model "models/<id>"; a request names it by the id alone, as the documentation's requests do;
 *  - the app names no limit for an answer's length: it does not know a model's maximum;
 *  - a tool call of the newer models comes with the signature of the thinking that led to it (`extra_content`), which
 *    the next request must carry back in its place: the wire keeps what stands beside a call and hands it back to the
 *    same provider as it came (openaiCompatible.ts);
 *  - research is not built: this interface documents Google's search for one image model only, and not how what was
 *    found comes back;
 *  - a key the host does not take is answered as a bad request (400), in words: said as a key that is refused.
 */
import type { ModelInfo, ProviderModule } from './seam'
import { ProviderError } from './seam'
import { chatTurn, listWireModels, type Dialect, type ReadsFailure } from './openaiCompatible'

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai'

type Json = Record<string, unknown>

/** What a failed answer of Google means beyond its status: a key it does not take is a bad request there */
export const googleFailure: ReadsFailure = ({ status, message }) => (status === 400 && /valid API key/i.test(message) ? { kind: 'key-refused' } : null)

/** One entry of Google's list as the seam's model: the list says nothing of what a model can do, so nothing is said */
export function modelInfoOf(m: Json): ModelInfo {
  const id = String(m.id).replace(/^models\//, '')
  return {
    id,
    name: id,
    abilities: {
      tools: null, images: null, pdf: null,
      // not built through this interface (see above): research is not offered with these models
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
  provider: 'google',
  baseUrl: BASE_URL,
  maxOutputTokens: () => null,
  failure: googleFailure
}

export const google: ProviderModule = {
  async listModels(ctx, signal) {
    const list = (await listWireModels(ctx, BASE_URL, signal, googleFailure)).map(modelInfoOf)
    if (!list.length) throw new ProviderError('unexpected-answer', 'Google listed no models')
    return list.sort((a, b) => a.id.localeCompare(b.id))
  },
  runTurn: (ctx, request, emit, signal) => chatTurn(dialect, ctx, request, emit, signal)
}
