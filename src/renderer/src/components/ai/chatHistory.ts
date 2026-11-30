import type { ContentPart, ConversationMessage, Source, ToolAnswer, ToolCall, Usage } from '../../../../shared/assistant/seam'
import { NO_USAGE } from '../../../../shared/assistant/seam'

/** A message of the AI chat as the panel shows and keeps it */
export interface DisplayMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  /** A picture the person sent with the message, as a data: address: a sketch, a photo, or the view they were looking at */
  image?: string
  /** What that picture is, where the app made it (a picture of the model: spec 11 part 4) */
  imageCaption?: string
  /** The name of a PDF the person attached */
  file?: string
  /** An answer: the pictures of the model its tools were handed, each with the line that says what it is. Every
   *  picture that leaves is shown; `src` is gone once the chat was kept (a picture is not kept between starts) */
  pictures?: { caption: string; src?: string }[]
  /** An answer: what it used, in tokens and in money where the price is known (spec 11, part 10) */
  usage?: Usage
  /** An answer: the model that wrote it, when a provider's fallback made it another than the chosen one */
  model?: string
  /** An answer: where its statements from the web are from */
  sources?: Source[]
  /** An answer: the tools it called, and how each ended */
  tools?: { name: string; state: 'running' | 'ok' | 'failed' }[]
  /** An answer: what the provider searched and read on the web, every address shown */
  research?: { action: 'search' | 'read'; query?: string; url?: string; failed?: string }[]
  /** A note of the app that says something went wrong (a refusal, a failure, a limit reached) */
  alert?: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

function usageOf(v: unknown): Usage | undefined {
  if (!isRecord(v)) return undefined
  return {
    inputTokens: num(v.inputTokens), outputTokens: num(v.outputTokens), cachedInputTokens: num(v.cachedInputTokens), cacheWriteTokens: num(v.cacheWriteTokens),
    webSearches: num(v.webSearches), costUsd: typeof v.costUsd === 'number' && Number.isFinite(v.costUsd) ? v.costUsd : null,
    costFrom: v.costFrom === 'provider' || v.costFrom === 'price-list' ? v.costFrom : null
  }
}

const sourcesOf = (v: unknown): Source[] => (Array.isArray(v) ? v : []).filter(isRecord).filter((s) => typeof s.url === 'string')
  .map((s) => ({ url: s.url as string, title: typeof s.title === 'string' ? s.title : (s.url as string), passage: typeof s.passage === 'string' ? s.passage : '', ...(typeof s.readAt === 'string' ? { readAt: s.readAt } : {}) }))

/** A message of the conversation as it was kept: of this build's shape, or of the one before spec 11 ({ role, content }) */
function historyEntry(v: unknown): ConversationMessage | null {
  if (!isRecord(v)) return null
  if (v.role === 'user') {
    if (Array.isArray(v.parts)) {
      const parts = v.parts.filter(isRecord).filter((p) => p.type === 'text' && typeof p.text === 'string').map((p): ContentPart => ({ type: 'text', text: p.text as string }))
      return parts.length ? { role: 'user', parts } : null
    }
    return typeof v.content === 'string' ? { role: 'user', parts: [{ type: 'text', text: v.content }] } : null
  }
  if (v.role === 'assistant') {
    const text = typeof v.text === 'string' ? v.text : typeof v.content === 'string' ? v.content : null
    if (text === null) return null
    const toolCalls = (Array.isArray(v.toolCalls) ? v.toolCalls : []).filter(isRecord).filter((c) => typeof c.id === 'string' && typeof c.name === 'string')
      .map((c): ToolCall => ({ id: c.id as string, name: c.name as string, input: c.input ?? null, ...(typeof c.invalid === 'string' ? { invalid: c.invalid } : {}) }))
    return { role: 'assistant', text, toolCalls, sources: sourcesOf(v.sources) }
  }
  if (v.role === 'tool' && Array.isArray(v.answers)) {
    const answers = v.answers.filter(isRecord).filter((a) => typeof a.callId === 'string' && typeof a.name === 'string')
      .map((a): ToolAnswer => ({ callId: a.callId as string, name: a.name as string, ok: a.ok === true, text: typeof a.text === 'string' ? a.text : '' }))
    return answers.length ? { role: 'tool', answers } : null
  }
  return null
}

/**
 * The chat as it was kept (localStorage). A chat kept before spec 11 (its history as { role, content }) is read as the
 * conversation it was. Until spec 11 part 2 an answer could hold boards as a JSON block, which the chat offered to add
 * ("Apply"); a change is a proposal now, so such an answer is shown as the text it is, and what the chat kept about
 * the block (`actions`, `actionsApplied`) is not read.
 */
export function restoreChat(data: unknown): { messages: DisplayMessage[]; history: ConversationMessage[] } {
  const d = (typeof data === 'object' && data !== null ? data : {}) as { messages?: unknown; history?: unknown }
  const messages = (Array.isArray(d.messages) ? d.messages : []).filter((m): m is DisplayMessage =>
    typeof m === 'object' && m !== null && typeof (m as DisplayMessage).content === 'string' && ['user', 'assistant', 'system'].includes((m as DisplayMessage).role))
  return {
    messages: messages.map((m) => {
      const { actions: _actions, actionsApplied: _applied, ...kept } = m as DisplayMessage & { actions?: unknown; actionsApplied?: unknown }
      const pictures = (Array.isArray(kept.pictures) ? kept.pictures : []).filter((p) => isRecord(p) && typeof p.caption === 'string').map((p) => ({ caption: p.caption }))
      return { ...kept, ...(pictures.length ? { pictures } : { pictures: undefined }) }
    }),
    history: (Array.isArray(d.history) ? d.history : []).map(historyEntry).filter((m): m is ConversationMessage => m !== null)
  }
}

/** What the kept conversation used so far (spec 11, part 10): its total goes on where it stopped */
export function restoreUsage(data: unknown): Usage {
  return usageOf(isRecord(data) ? data.usage : null) ?? NO_USAGE
}

const NOT_KEPT = '(An attachment was here; it is not kept between starts.)'

/**
 * The chat as it is kept: without pictures and files (too large for the window's storage: a note stands where one
 * was, and a picture of the model keeps its line), without what a provider's module keeps beside an answer, and with
 * what the conversation used.
 */
export function storedChat(messages: readonly DisplayMessage[], history: readonly ConversationMessage[], usage: Usage): unknown {
  return {
    messages: messages.map((m) => ({
      ...m, image: undefined, pictures: m.pictures?.map((p) => ({ caption: p.caption })),
      tools: m.tools?.map((t) => ({ ...t, state: t.state === 'running' ? 'failed' as const : t.state }))
    })),
    history: history.map((m): ConversationMessage => {
      if (m.role === 'user') {
        const text = m.parts.filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
        return { role: 'user', parts: text.length === m.parts.length ? text : [...text, { type: 'text', text: NOT_KEPT }] }
      }
      if (m.role === 'assistant') return { role: 'assistant', text: m.text, toolCalls: m.toolCalls, sources: m.sources }
      return { role: 'tool', answers: m.answers.map(({ images: _images, ...a }) => a) }
    }),
    usage
  }
}
