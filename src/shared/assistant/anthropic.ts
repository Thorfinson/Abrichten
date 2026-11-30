/*
 * Anthropic behind the seam (spec 11, part 1), through the official SDK and the Messages API. The conversation loop
 * is the app's own, with the person's key: the project runs no server, so the answers are asked for here.
 *
 * What this module holds to:
 *  - the request is streamed, and thinking and effort are left at the model's default;
 *  - the app's tools go out with eager input streaming, so a long input arrives as it is written; their inputs are
 *    therefore checked against their schema by the loop before a tool runs, and a stream that breaks is asked again;
 *  - research is Anthropic's own web search and web fetch, which reads only addresses already in the conversation;
 *  - the unchanged start of a conversation is marked for reuse, and the growing rest is reused by itself;
 *  - a request the safety classifiers decline is run again on the model Anthropic names for it, in the same call
 *    (server-side fallbacks); what still ends declined is handed on as a refusal, never as an answer;
 *  - an answer goes back in the next request block for block as it came. A thinking block is good only for the start
 *    it was written after: where the start has changed since (the project did), the thinking of the earlier answers
 *    is left out, as the API asks, and nothing else of them.
 */
import Anthropic from '@anthropic-ai/sdk'
import type { AssistantMessage, ModelInfo, ProviderContext, ProviderModule, Source, StopReason, ToolCall, TurnEvent, TurnRequest, TurnResult, Usage } from './seam'
import { ProviderError, errorKindOfStatus, modelOf, plainCallId } from './seam'
import { anthropicPrice, costAt, type UsedTokens } from './prices'
import { startModelInfo } from './providers'

type Block = Anthropic.Beta.BetaContentBlock
type BlockParam = Anthropic.Beta.BetaContentBlockParam

const BASE_URL = 'https://api.anthropic.com'
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'
/** The models a declined request is run again for on another model, by the provider itself */
const WITH_FALLBACK = new Set(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-1', 'claude-mythos-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])
/** The models that take the web tools which filter what they found before it reaches the conversation */
const FILTERING_WEB_TOOLS = /^claude-(fable|mythos)-|^claude-opus-(5|4-[678])|^claude-sonnet-(5|4-6)/
/** Searches and pages one answer may use */
const WEB_USES = 8
/** A page read is cut at this many tokens, so one page cannot fill the conversation */
const PAGE_TOKENS = 40_000
/** A streamed answer is given room: its thinking counts toward it */
const OUTPUT_TOKENS = 64_000
/** A stream that broke, or a tool input that was no JSON, is asked for again this often */
const RETRIES = 2

function client(ctx: ProviderContext): Anthropic {
  return new Anthropic({
    apiKey: ctx.apiKey,
    // the address is this one, whatever the environment says: the key goes nowhere else (and the host's fetch refuses)
    baseURL: BASE_URL,
    fetch: ctx.fetch,
    // in a web page's worker: the key is the person's own and never in the page's hands (decision 0345)
    ...(ctx.browser ? { dangerouslyAllowBrowser: true } : {}),
    // nothing of a request is logged: its header holds the key
    logLevel: 'off'
  })
}

/** An SDK error as the seam's: by its class, most specific first */
function failure(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err
  const said = (e: InstanceType<typeof Anthropic.APIError>): string => {
    const body = e.error as { error?: { message?: unknown } } | undefined
    return typeof body?.error?.message === 'string' ? `${e.status ?? ''} ${body.error.message}`.trim() : e.message
  }
  if (err instanceof Anthropic.AuthenticationError) return new ProviderError('key-refused', said(err), 401)
  if (err instanceof Anthropic.PermissionDeniedError) return new ProviderError('not-allowed', said(err), 403)
  if (err instanceof Anthropic.NotFoundError) return new ProviderError('not-found', said(err), 404)
  if (err instanceof Anthropic.RateLimitError) return new ProviderError('rate-limit', said(err), 429)
  if (err instanceof Anthropic.BadRequestError) return new ProviderError('bad-request', said(err), 400)
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError('network', err.message)
  if (err instanceof Anthropic.APIError) return new ProviderError(typeof err.status === 'number' ? errorKindOfStatus(err.status) : 'provider', said(err), err.status)
  return new ProviderError('unexpected-answer', err instanceof Error ? err.message : String(err))
}

function infoOf(m: Anthropic.ModelInfo): ModelInfo {
  const caps = m.capabilities
  return {
    id: m.id,
    name: m.display_name || m.id,
    abilities: {
      tools: true,
      images: caps ? caps.image_input.supported : null,
      pdf: caps ? caps.pdf_input.supported : null,
      webResearch: caps ? caps.server_tools.web_search.supported : null,
      cachedStart: true,
      // the answer says its tokens, not its cost: the cost is worked out from the published prices (prices.ts)
      reportsCost: false
    },
    price: anthropicPrice(m.id),
    contextTokens: m.max_input_tokens,
    maxOutputTokens: m.max_tokens
  }
}

// ── the conversation as Anthropic reads it ──────────────────────────────────

/** What an answer of this module keeps beside the seam's fields: its blocks as they came, and the start they belong to */
interface Kept { content: Block[]; start: string }

/** A short mark of the start of a conversation: the model, what the assistant is told, and its tools */
function startMark(request: TurnRequest): string {
  const text = JSON.stringify([request.model, request.system.stable, request.system.changing, request.tools, request.research])
  let h1 = 0x811c9dc5, h2 = 0x1b873593
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) + 0x27d4eb2f
  }
  return `${text.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`
}

const isThinking = (b: { type: string }): boolean => b.type === 'thinking' || b.type === 'redacted_thinking'

/**
 * An answer's blocks as they go back. After a fallback inside the answer, what the declining model wrote before the
 * last switch goes back without its thinking, its tool calls and any call of a server tool that has no result; the
 * switch itself stays where it was. Thinking written after another start is left out (`sameStart` false).
 */
function echo(content: readonly Block[], sameStart: boolean): BlockParam[] {
  let lastSwitch = -1
  content.forEach((b, i) => { if (b.type === 'fallback') lastSwitch = i })
  const answered = new Set(content.flatMap((b) => (b.type === 'web_search_tool_result' || b.type === 'web_fetch_tool_result' ? [b.tool_use_id] : [])))
  const out: BlockParam[] = []
  content.forEach((b, i) => {
    if (b.type === 'text' && !b.text) return
    if (isThinking(b) && (!sameStart || i < lastSwitch)) return
    if (i < lastSwitch) {
      if (b.type === 'tool_use') return
      if (b.type === 'server_tool_use' && !answered.has(b.id)) return
      if (!['text', 'fallback', 'server_tool_use', 'web_search_tool_result', 'web_fetch_tool_result'].includes(b.type)) return
    }
    // a block of an answer is a block of a request: the SDK's types for the two differ in what may be left out
    out.push(b as unknown as BlockParam)
  })
  return out
}

/** The tool calls of an answer that count: those written after the last switch of models */
function callsOf(content: readonly Block[]): ToolCall[] {
  let lastSwitch = -1
  content.forEach((b, i) => { if (b.type === 'fallback') lastSwitch = i })
  return content.flatMap((b, i) => (b.type === 'tool_use' && i > lastSwitch ? [{ id: b.id, name: b.name, input: b.input }] : []))
}

function toMessages(request: TurnRequest, mark: string): Anthropic.Beta.BetaMessageParam[] {
  const out: Anthropic.Beta.BetaMessageParam[] = []
  /** The calls an answer went back without: their answers are left out too */
  let dropped = new Set<string>()
  for (const m of request.messages) {
    if (m.role === 'user') {
      // what is looked at comes before what is asked about it
      const order = { pdf: 0, image: 1, text: 2 } as const
      const content: BlockParam[] = [...m.parts].sort((a, b) => order[a.type] - order[b.type]).flatMap((p): BlockParam[] => {
        if (p.type === 'text') return p.text ? [{ type: 'text', text: p.text }] : []
        if (p.type === 'image') return [{ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.dataBase64 } }]
        return [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.dataBase64 }, ...(p.name ? { title: p.name } : {}) }]
      })
      if (content.length) out.push({ role: 'user', content })
    } else if (m.role === 'assistant') {
      const kept = m.opaque?.provider === 'anthropic' ? (m.opaque.data as Kept) : null
      let content: BlockParam[]
      if (kept && Array.isArray(kept.content)) {
        content = echo(kept.content, kept.start === mark)
        const sent = new Set(content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : [])))
        dropped = new Set(kept.content.flatMap((b) => (b.type === 'tool_use' && !sent.has(b.id) ? [b.id] : [])))
      } else {
        // an answer of another provider, or one kept between starts: built again from what the seam holds
        dropped = new Set()
        content = [
          ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
          ...m.toolCalls.map((c): BlockParam => ({ type: 'tool_use', id: plainCallId(c.id), name: c.name, input: c.input ?? {} }))
        ]
      }
      if (content.length) out.push({ role: 'assistant', content })
    } else {
      const content: BlockParam[] = m.answers.filter((a) => !dropped.has(a.callId)).map((a): BlockParam => ({
        type: 'tool_result',
        tool_use_id: plainCallId(a.callId),
        is_error: !a.ok,
        content: [
          { type: 'text', text: a.text || (a.ok ? '(no text)' : 'failed') },
          ...(a.images ?? []).map((image) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: image.mediaType, data: image.dataBase64 } }))
        ]
      }))
      // every answer of one message of the assistant in one message: answered together
      if (content.length) out.push({ role: 'user', content })
    }
  }
  return out
}

// ── an answer as the seam reads it ──────────────────────────────────────────

/** The sources of an answer: every citation of its text, with the address it was read at */
function sourcesOf(content: readonly Block[]): Source[] {
  const pages = content.flatMap((b) => (b.type === 'web_fetch_tool_result' && b.content.type === 'web_fetch_result'
    ? [{ url: b.content.url, title: b.content.content.title ?? '', readAt: b.content.retrieved_at ?? undefined }] : []))
  const out: Source[] = []
  const seen = new Set<string>()
  const add = (s: Source): void => {
    const key = `${s.url}\n${s.passage}`
    if (!seen.has(key)) { seen.add(key); out.push(s) }
  }
  for (const b of content) {
    if (b.type !== 'text') continue
    for (const c of b.citations ?? []) {
      if (c.type === 'web_search_result_location') {
        add({ url: c.url, title: c.title ?? c.url, passage: c.cited_text })
      } else if (c.type === 'char_location' || c.type === 'page_location' || c.type === 'content_block_location') {
        // a passage of a page that was read: the page is found by its title, or is the only one read
        const page = pages.find((p) => p.title && p.title === c.document_title) ?? (pages.length === 1 ? pages[0] : undefined)
        if (page) add({ url: page.url, title: c.document_title ?? page.title ?? page.url, passage: c.cited_text, ...(page.readAt ? { readAt: page.readAt } : {}) })
      }
    }
  }
  return out
}

const STOP: Record<string, StopReason> = { end_turn: 'end', stop_sequence: 'end', tool_use: 'tool-calls', max_tokens: 'max-tokens', model_context_window_exceeded: 'max-tokens', pause_turn: 'paused', refusal: 'refusal', compaction: 'paused' }

/** What an answer used. Where several models ran for it (a fallback), each attempt is priced as its own model's */
function usageOf(usage: Anthropic.Beta.BetaUsage | undefined, served: string, asked: ModelInfo | undefined): Usage {
  const none: Usage = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: null, costFrom: null }
  if (!usage) return none
  const priceOf = (model: string | null): ReturnType<typeof anthropicPrice> => anthropicPrice(model ?? served) ?? (model === null || model === asked?.id ? asked?.price ?? null : null)
  const tokens = (u: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number | null; cache_creation_input_tokens: number | null }): UsedTokens => ({
    inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens,
    cachedInputTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    webSearches: 0
  })
  const attempts = (usage.iterations ?? []).flatMap((it) => (it.type === 'message' || it.type === 'fallback_message' ? [{ used: tokens(it), model: it.model as string | null }] : []))
  const parts = attempts.length ? attempts : [{ used: tokens(usage), model: served as string | null }]
  const total: UsedTokens = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: usage.server_tool_use?.web_search_requests ?? 0 }
  let cost: number | null = 0
  for (const part of parts) {
    total.inputTokens += part.used.inputTokens
    total.outputTokens += part.used.outputTokens
    total.cachedInputTokens += part.used.cachedInputTokens
    total.cacheWriteTokens += part.used.cacheWriteTokens
    const price = priceOf(part.model)
    cost = cost === null || !price ? null : cost + costAt(price, part.used)
  }
  const searchPrice = priceOf(served)
  if (cost !== null && total.webSearches) cost = searchPrice ? cost + total.webSearches * (searchPrice.webSearch ?? 0) : null
  return { ...total, costUsd: cost, costFrom: cost === null ? null : 'price-list' }
}

// ── the module ──────────────────────────────────────────────────────────────

export const anthropic: ProviderModule = {
  async listModels(ctx, signal) {
    try {
      const out: ModelInfo[] = []
      for await (const m of client(ctx).models.list({ limit: 1000 }, { signal })) {
        if (m.lifecycle !== 'retired') out.push(infoOf(m))
      }
      return out
    } catch (err) {
      throw failure(err)
    }
  },

  async runTurn(ctx, request, emit, signal): Promise<TurnResult> {
    const info = modelOf(ctx.models, request.model) ?? (startModelInfo('anthropic')?.id === request.model ? startModelInfo('anthropic')! : undefined)
    const mark = startMark(request)
    const web = FILTERING_WEB_TOOLS.test(request.model)
    const tools: Anthropic.Beta.BetaToolUnion[] = [
      ...request.tools.map((t): Anthropic.Beta.BetaTool => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema, eager_input_streaming: true })),
      ...(request.research && info?.abilities.webResearch !== false ? [
        web ? { type: 'web_search_20260209' as const, name: 'web_search' as const, max_uses: WEB_USES } : { type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: WEB_USES },
        web
          ? { type: 'web_fetch_20260209' as const, name: 'web_fetch' as const, max_uses: WEB_USES, citations: { enabled: true }, max_content_tokens: PAGE_TOKENS }
          : { type: 'web_fetch_20250910' as const, name: 'web_fetch' as const, max_uses: WEB_USES, citations: { enabled: true }, max_content_tokens: PAGE_TOKENS }
      ] : [])
    ]
    const { stable, changing } = request.system
    const params: Parameters<Anthropic['beta']['messages']['stream']>[0] = {
      model: request.model,
      max_tokens: request.maxOutputTokens ?? Math.min(OUTPUT_TOKENS, info?.maxOutputTokens ?? OUTPUT_TOKENS),
      // the start that stays is marked for reuse; the conversation that grows behind it is reused by itself
      cache_control: { type: 'ephemeral' },
      system: [
        ...(stable ? [{ type: 'text' as const, text: stable, cache_control: { type: 'ephemeral' as const } }] : []),
        ...(changing ? [{ type: 'text' as const, text: changing }] : [])
      ],
      messages: toMessages(request, mark),
      ...(tools.length ? { tools } : {}),
      // a request the classifiers decline is run again on the model Anthropic names for it, in this same call
      ...(WITH_FALLBACK.has(request.model) ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {})
    }

    let said = ''
    let served = request.model
    let seen: Anthropic.Beta.BetaUsage | undefined
    const aborted = (): TurnResult => ({
      message: { role: 'assistant', text: said, toolCalls: [], sources: [] },
      stop: 'aborted', usage: usageOf(seen, served, info), model: served
    })

    for (let attempt = 0; ; attempt++) {
      said = ''
      const stream = client(ctx).beta.messages.stream(params, { signal })
      const sources = new Set<string>()
      stream.on('text', (delta) => { said += delta; emit({ type: 'text', delta }) })
      stream.on('streamEvent', (event, snapshot) => {
        seen = snapshot.usage
        if (event.type === 'message_start' && event.message.model && event.message.model !== served) {
          served = event.message.model
          emit({ type: 'model', model: served })
        }
      })
      stream.on('citation', (c) => {
        if (c.type !== 'web_search_result_location') return   // a passage of a page read is placed when the answer is whole
        const key = `${c.url}\n${c.cited_text}`
        if (sources.has(key)) return
        sources.add(key)
        emit({ type: 'source', source: { url: c.url, title: c.title ?? c.url, passage: c.cited_text } })
      })
      stream.on('contentBlock', (b) => {
        // every search and every address read is shown, and so is one that failed
        if (b.type === 'server_tool_use' && b.name === 'web_search') emit({ type: 'research', action: 'search', query: String(b.input.query ?? '') })
        else if (b.type === 'server_tool_use' && b.name === 'web_fetch') emit({ type: 'research', action: 'read', url: String(b.input.url ?? '') })
        else if (b.type === 'web_fetch_tool_result' && b.content.type !== 'web_fetch_result') emit({ type: 'research', action: 'read', failed: String(b.content.error_code) })
        else if (b.type === 'web_search_tool_result' && !Array.isArray(b.content)) emit({ type: 'research', action: 'search', failed: String(b.content.error_code) })
      })

      let message: Anthropic.Beta.BetaMessage
      try {
        message = await stream.finalMessage()
      } catch (err) {
        if (signal.aborted || err instanceof Anthropic.APIUserAbortError) return aborted()
        // an error of the API is said as it is. Anything else is a stream that broke or a tool input that was no
        // JSON: there is no call to answer, so the same request is asked again, a few times
        if (err instanceof Anthropic.APIError || attempt >= RETRIES) throw failure(err)
        emit({ type: 'restart' })
        continue
      }

      const stop = STOP[message.stop_reason ?? 'end_turn'] ?? 'end'
      const found = sourcesOf(message.content)
      for (const s of found) {
        const key = `${s.url}\n${s.passage}`
        if (!sources.has(key)) { sources.add(key); emit({ type: 'source', source: s }) }
      }
      const answer: AssistantMessage = {
        role: 'assistant',
        text: message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''),
        toolCalls: stop === 'refusal' ? [] : callsOf(message.content),
        sources: found,
        opaque: { provider: 'anthropic', data: { content: message.content, start: mark } satisfies Kept }
      }
      if (stop === 'tool-calls') for (const call of answer.toolCalls) emit({ type: 'tool-call', call })
      const details = message.stop_details
      return {
        message: answer,
        // an answer that names no tool has nothing to wait for, whatever it was ended with
        stop: stop === 'tool-calls' && !answer.toolCalls.length ? 'end' : stop,
        ...(stop === 'refusal' ? { refusal: { category: details?.category ?? null, explanation: details?.explanation ?? null } } : {}),
        usage: usageOf(message.usage, message.model, info),
        model: message.model
      }
    }
  }
}

/** For the contract test: the request this module would send, without sending it */
export const anthropicRequestParts = { toMessages, echo, startMark }
