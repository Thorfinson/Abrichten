/*
 * The chat-completions wire format ("OpenAI-compatible"), behind the seam: one request with the conversation, its
 * tools as functions, and the answer as a stream of server-sent events with text, tool calls and usage. OpenRouter
 * speaks it (openrouter.ts) and so does a custom endpoint (custom.ts); each adds what is its own through `Dialect`.
 * Before spec 11 this was services/openrouter.ts in the window, with the key in the window's hands.
 */
import type { AssistantMessage, ContentPart, ModelInfo, ProviderContext, Source, StopReason, ToolCall, TurnEvent, TurnRequest, TurnResult, Usage } from './seam'
import { ProviderError, errorKindOfStatus, modelOf, plainCallId } from './seam'
import type { ProviderId } from './providers'
import { pricedUsage } from './prices'

/** What one provider of this wire format adds to it */
export interface Dialect {
  provider: ProviderId
  /** The address requests go to, without a trailing slash: ".../v1" */
  baseUrl: string
  /** The most an answer may be long when the request does not say */
  maxOutputTokens(info: ModelInfo | undefined): number
  /** Fields of the request body that are this provider's own (its usage accounting, its web search) */
  extras?(request: TurnRequest, info: ModelInfo | undefined): Record<string, unknown>
  /** The start of the conversation is marked for reuse at a lower price, for the models that want it marked */
  marksStableStart?(info: ModelInfo | undefined, request: TurnRequest): boolean
}

type Json = Record<string, unknown>

const asRecord = (value: unknown): Json | null => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null)
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

export function authHeaders(ctx: ProviderContext): Record<string, string> {
  return ctx.apiKey ? { Authorization: `Bearer ${ctx.apiKey}` } : {}
}

/** A failed answer as the seam's error: the provider's own sentence where it gives one */
export async function failed(res: Response): Promise<ProviderError> {
  let message = `${res.status}`
  try {
    const body = asRecord(JSON.parse(await res.text()))
    const error = asRecord(body?.error)
    const said = typeof error?.message === 'string' ? error.message : typeof body?.error === 'string' ? body.error : typeof body?.message === 'string' ? body.message : ''
    if (said) message = `${res.status} ${said}`
  } catch { /* no JSON: the status says it */ }
  return new ProviderError(errorKindOfStatus(res.status), message, res.status)
}

/** fetch, with a failure of the network said as one */
export async function ask(ctx: ProviderContext, url: string, init: RequestInit): Promise<Response> {
  try {
    return await ctx.fetch(url, init)
  } catch (err) {
    if (err instanceof ProviderError || (err as { name?: string })?.name === 'AbortError') throw err
    throw new ProviderError('network', err instanceof Error ? err.message : String(err))
  }
}

function userContent(parts: readonly ContentPart[]): unknown {
  if (parts.length === 1 && parts[0].type === 'text') return parts[0].text
  // what is looked at comes before what is asked about it
  const order = (p: ContentPart): number => (p.type === 'text' ? 1 : 0)
  return [...parts].sort((a, b) => order(a) - order(b)).map((p) => {
    if (p.type === 'text') return { type: 'text', text: p.text }
    if (p.type === 'image') return { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.dataBase64}` } }
    return { type: 'file', file: { filename: p.name ?? 'document.pdf', file_data: `data:application/pdf;base64,${p.dataBase64}` } }
  })
}

/** The conversation in this wire format; an answer of this same provider goes back with what it sent beside it */
export function toWire(request: TurnRequest, markStable: boolean): Json[] {
  const out: Json[] = []
  const { stable, changing } = request.system
  if (stable || changing) {
    out.push(markStable && stable
      ? { role: 'system', content: [{ type: 'text', text: stable, cache_control: { type: 'ephemeral' } }, ...(changing ? [{ type: 'text', text: changing }] : [])] }
      : { role: 'system', content: stable + changing })
  }
  for (const m of request.messages) {
    if (m.role === 'user') {
      out.push({ role: 'user', content: userContent(m.parts) })
    } else if (m.role === 'assistant') {
      const own = m.opaque?.provider === request.provider ? asRecord(m.opaque.data) : null
      out.push({
        role: 'assistant',
        content: m.text || null,
        ...(m.toolCalls.length ? { tool_calls: m.toolCalls.map((c) => ({ id: plainCallId(c.id), type: 'function', function: { name: c.name, arguments: c.invalid ?? JSON.stringify(c.input ?? {}) } })) } : {}),
        // a model's own reasoning beside its tool calls, handed back as it came: some models refuse a tool answer without it
        ...(own && asArray(own.reasoning_details).length ? { reasoning_details: own.reasoning_details } : {})
      })
    } else {
      for (const a of m.answers) out.push({ role: 'tool', tool_call_id: plainCallId(a.callId), content: a.ok ? a.text : `Error: ${a.text}` })
      // a tool's pictures: this wire format takes none in a tool's answer, so they follow as what the person shows
      const pictures = m.answers.flatMap((a) => (a.images ?? []).map((image) => ({ tool: a.name, image })))
      if (pictures.length) {
        out.push({ role: 'user', content: [
          ...pictures.map((p) => ({ type: 'image_url', image_url: { url: `data:${p.image.mediaType};base64,${p.image.dataBase64}` } })),
          { type: 'text', text: `Pictures returned by the tool${pictures.length > 1 ? 's' : ''} ${pictures.map((p) => p.tool).filter((t, i, all) => all.indexOf(t) === i).join(', ')}.` }
        ] })
      }
    }
  }
  return out
}

/** A stream of server-sent events as its `data:` payloads, in order */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        // a line that is no data (a comment the provider sends while it works, an event name) is passed over
        if (trimmed.startsWith('data:')) yield trimmed.slice(5).trim()
      }
    }
    if (buffer.trim().startsWith('data:')) yield buffer.trim().slice(5).trim()
  } finally {
    try { reader.releaseLock() } catch { /* already released */ }
  }
}

/** The pieces of a model's own reasoning, put together by their place: text grows, the rest is the last one's */
function mergeReasoning(into: Json[], pieces: unknown[]): void {
  for (const raw of pieces) {
    const piece = asRecord(raw)
    if (!piece) continue
    const placed = typeof piece.index === 'number'
    const at = placed ? (piece.index as number) : Math.max(0, into.length - 1)
    const have = into[at]
    if (!have) { into[at] = { ...piece }; continue }
    // a piece without a place that is of another kind than the last one starts a new one
    if (!placed && have.type !== piece.type) { into.push({ ...piece }); continue }
    for (const [key, value] of Object.entries(piece)) {
      if ((key === 'text' || key === 'summary' || key === 'data') && typeof value === 'string' && typeof have[key] === 'string') have[key] = (have[key] as string) + value
      else if (value !== null && value !== undefined) have[key] = value
    }
  }
}

function sourcesOf(annotations: unknown[]): Source[] {
  const out: Source[] = []
  for (const raw of annotations) {
    const a = asRecord(raw)
    const c = a?.type === 'url_citation' ? asRecord(a.url_citation) ?? a : null
    if (!c || typeof c.url !== 'string') continue
    out.push({ url: c.url, title: typeof c.title === 'string' ? c.title : c.url, passage: typeof c.content === 'string' ? c.content : '' })
  }
  return out
}

function usageOf(raw: Json | null, info: ModelInfo | undefined): Usage {
  if (!raw) return { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: null, costFrom: null }
  const details = asRecord(raw.prompt_tokens_details)
  const used = {
    inputTokens: num(raw.prompt_tokens),
    outputTokens: num(raw.completion_tokens),
    cachedInputTokens: num(details?.cached_tokens),
    cacheWriteTokens: num(details?.cache_write_tokens),
    webSearches: num(asRecord(raw.server_tool_use)?.web_search_requests)
  }
  // a provider that says what the request cost is believed; else the tokens at the model's listed price
  if (typeof raw.cost === 'number' && Number.isFinite(raw.cost)) return { ...used, costUsd: raw.cost, costFrom: 'provider' }
  return pricedUsage(used, info?.price)
}

const STOP: Record<string, StopReason> = { stop: 'end', tool_calls: 'tool-calls', function_call: 'tool-calls', length: 'max-tokens', content_filter: 'refusal' }

/** One request in the chat-completions wire format, streamed */
export async function chatTurn(dialect: Dialect, ctx: ProviderContext, request: TurnRequest, emit: (event: TurnEvent) => void, signal: AbortSignal): Promise<TurnResult> {
  const info = modelOf(ctx.models, request.model)
  const body: Json = {
    model: request.model,
    messages: toWire(request, dialect.marksStableStart?.(info, request) ?? false),
    max_tokens: request.maxOutputTokens ?? dialect.maxOutputTokens(info),
    stream: true,
    stream_options: { include_usage: true },
    ...(request.tools.length ? { tools: request.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })) } : {}),
    ...dialect.extras?.(request, info)
  }

  let text = ''
  let stop: StopReason | null = null
  let usage: Json | null = null
  let served = request.model
  const sources: Source[] = []
  const reasoning: Json[] = []
  const calls: { id: string; name: string; args: string }[] = []
  const seen = new Set<string>()
  const addSources = (found: Source[]): void => {
    for (const s of found) {
      const key = `${s.url}\n${s.passage}`
      if (seen.has(key)) continue
      seen.add(key)
      sources.push(s)
      emit({ type: 'source', source: s })
    }
  }
  const message = (): AssistantMessage => ({
    role: 'assistant', text, sources,
    toolCalls: calls.filter((c) => c.name).map((c, i): ToolCall => {
      const id = c.id || `call_${i}`
      try { return { id, name: c.name, input: c.args.trim() ? JSON.parse(c.args) : {} } } catch { return { id, name: c.name, input: null, invalid: c.args } }
    }),
    ...(reasoning.some(Boolean) ? { opaque: { provider: dialect.provider, data: { reasoning_details: reasoning.filter(Boolean) } } } : {})
  })
  const aborted = (): TurnResult => ({ message: { ...message(), toolCalls: [] }, stop: 'aborted', usage: usageOf(usage, info), model: served })

  let res: Response
  try {
    res = await ask(ctx, `${dialect.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { ...authHeaders(ctx), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    })
  } catch (err) {
    if (signal.aborted) return aborted()
    throw err
  }
  if (!res.ok) throw await failed(res)
  if (!res.body) throw new ProviderError('unexpected-answer', 'the answer has no body to read')

  try {
    for await (const data of sseData(res.body)) {
      if (data === '[DONE]') break
      let chunk: Json | null
      try { chunk = asRecord(JSON.parse(data)) } catch { continue }   // a piece that is no JSON is passed over, as before
      if (!chunk) continue
      const error = asRecord(chunk.error)
      if (error) throw new ProviderError(typeof error.code === 'number' ? errorKindOfStatus(error.code) : 'provider', String(error.message ?? 'the provider reported an error'), typeof error.code === 'number' ? error.code : undefined)
      if (typeof chunk.model === 'string' && chunk.model && chunk.model !== served) {
        // told once, when another model than the one asked for answers
        if (served === request.model) emit({ type: 'model', model: chunk.model })
        served = chunk.model
      }
      if (asRecord(chunk.usage)) usage = asRecord(chunk.usage)
      const choice = asRecord(asArray(chunk.choices)[0])
      if (!choice) continue
      const delta = asRecord(choice.delta) ?? asRecord(choice.message)
      if (delta) {
        if (typeof delta.content === 'string' && delta.content) { text += delta.content; emit({ type: 'text', delta: delta.content }) }
        for (const raw of asArray(delta.tool_calls)) {
          const t = asRecord(raw)
          if (!t) continue
          const at = typeof t.index === 'number' ? t.index : calls.length ? calls.length - 1 : 0
          const call = (calls[at] ??= { id: '', name: '', args: '' })
          const fn = asRecord(t.function)
          if (typeof t.id === 'string' && t.id) call.id = t.id
          if (typeof fn?.name === 'string' && fn.name) call.name = fn.name
          if (typeof fn?.arguments === 'string') call.args += fn.arguments
        }
        addSources(sourcesOf(asArray(delta.annotations)))
        mergeReasoning(reasoning, asArray(delta.reasoning_details))
      }
      if (typeof choice.finish_reason === 'string') stop = STOP[choice.finish_reason] ?? 'end'
    }
  } catch (err) {
    if (signal.aborted) return aborted()
    if (err instanceof ProviderError) throw err
    throw new ProviderError('network', err instanceof Error ? err.message : String(err))
  }
  if (signal.aborted) return aborted()

  const answer = message()
  // an answer that names tools is to be answered, whatever word the provider ended it with; one cut off is not run
  const ended: StopReason = stop === 'max-tokens' || stop === 'refusal' ? stop : answer.toolCalls.length ? 'tool-calls' : stop ?? 'end'
  if (ended === 'tool-calls') for (const call of answer.toolCalls) emit({ type: 'tool-call', call })
  return { message: answer, stop: ended, usage: usageOf(usage, info), model: served }
}

/** `GET <base>/models` as its entries; a provider's module reads what each can do from them */
export async function listWireModels(ctx: ProviderContext, baseUrl: string, signal?: AbortSignal): Promise<Json[]> {
  const res = await ask(ctx, `${baseUrl}/models`, { headers: authHeaders(ctx), signal })
  if (!res.ok) throw await failed(res)
  let body: unknown
  try { body = await res.json() } catch { throw new ProviderError('unexpected-answer', 'the list of models is no JSON') }
  const list = asArray(asRecord(body)?.data ?? body)
  return list.map(asRecord).filter((m): m is Json => !!m && typeof m.id === 'string')
}
