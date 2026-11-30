/*
 * The seam between the assistant and a provider (spec 11, part 1; decision 0345). The assistant sends a conversation
 * with tools through it and gets text, tool calls, sources and usage back, streamed. Each provider is one module
 * behind it (ProviderModule); nothing else in the app knows a provider's wire format.
 *
 * Who is on which side:
 *  - the window (src/renderer/src/assistant): the conversation loop, the tools, what a person sees. It never holds a
 *    key. It talks to the host through a transport: IPC in the desktop app, a worker of the page elsewhere;
 *  - the host (host.ts): holds the keys, loads a provider's module when it is first used, makes the requests, and
 *    lets nothing out that holds a key. It runs in the desktop app's main process, or in the page's worker;
 *  - a provider's module (anthropic.ts, openrouter.ts, custom.ts, standIn.ts): one request and its streamed answer,
 *    in that provider's wire format, and the list of its models with what each can do.
 *
 * Both tsconfigs include this folder: nothing here may use Node or the DOM. The unit tests import these files in
 * Node as they are, so a type is always imported with `import type`.
 */
import type { ProviderId } from './providers'

/** What a model can do. null: the provider does not say (a custom endpoint); never read as "can" */
export type Ability = boolean | null

/** What a kind of work needs of the chosen model (spec 11, part 1): said per model where it differs */
export interface ModelAbilities {
  /** Call tools: the assistant needs it */
  tools: Ability
  /** Read images */
  images: Ability
  /** Read a PDF */
  pdf: Ability
  /** Search and read the web with the provider's own tools: research needs it */
  webResearch: Ability
  /** Reuse an unchanged start of the conversation at a lower price */
  cachedStart: Ability
  /** Report what a request cost, in money, with its answer */
  reportsCost: Ability
}

/** A model's price in US dollars per million tokens, and where it is from */
export interface ModelPrice {
  input: number
  output: number
  /** Input read from an unchanged start that was kept; missing: priced as input */
  cacheRead?: number
  /** Input written to be kept; missing: priced as input */
  cacheWrite?: number
  /** One search of the provider's own web search, in US dollars */
  webSearch?: number
  /** Other prices for a request whose prompt is longer than `above` tokens */
  tier?: { above: number; input: number; output: number; cacheRead?: number; cacheWrite?: number }
  /** Where the price is from: the provider's own list, or the page the app's table was read from */
  source: string
  /** The day a price of the app's table was read (ISO); null: read from the provider's list with the models */
  asOf: string | null
}

export interface ModelInfo {
  id: string
  name: string
  abilities: ModelAbilities
  /** null: the app does not know this model's price, so a limit in money cannot be held for it (part 10) */
  price: ModelPrice | null
  contextTokens: number | null
  maxOutputTokens: number | null
}

export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'

/** What a person or a tool hands over: text, an image, a PDF. Data is base64 without a `data:` prefix */
export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: ImageType; dataBase64: string }
  | { type: 'pdf'; dataBase64: string; name?: string }

/** A tool as a provider is told it (the assistant's AssistantTool gives name, description and schema) */
export interface ToolSpec {
  name: string
  description: string
  /** JSON Schema of the input */
  inputSchema: Record<string, unknown>
}

export interface ToolCall {
  /** The provider's id of this call: its answer names it */
  id: string
  name: string
  /** The input as parsed; null when it could not be read */
  input: unknown
  /** The input's text as the provider sent it, when it was no JSON: answered as an error, never run */
  invalid?: string
}

/** What a tool handed back, for the model */
export interface ToolAnswer {
  callId: string
  name: string
  ok: boolean
  text: string
  images?: { mediaType: 'image/png'; dataBase64: string }[]
}

/** Where a statement from the web is from (part 5): without one it is the assistant's own words */
export interface Source {
  /** The address */
  url: string
  title: string
  /** The passage the statement rests on */
  passage: string
  /** When the provider read it (ISO), where it says so */
  readAt?: string
}

export interface UserMessage { role: 'user'; parts: ContentPart[] }
export interface AssistantMessage {
  role: 'assistant'
  text: string
  toolCalls: ToolCall[]
  sources: Source[]
  /**
   * What the provider's module needs to send this answer back as it came (a provider's own blocks, which the next
   * request must carry unchanged). Only that module reads it; another provider's module builds the answer again from
   * the fields above. Never kept between starts.
   */
  opaque?: { provider: ProviderId; data: unknown }
}
/** The answers to every tool call of the assistant's message before it, together */
export interface ToolMessage { role: 'tool'; answers: ToolAnswer[] }
export type ConversationMessage = UserMessage | AssistantMessage | ToolMessage

/** One request to a provider: the conversation so far, and one answer to it */
export interface TurnRequest {
  provider: ProviderId
  model: string
  /**
   * What the assistant is told before the conversation. `stable` is the same for every request of a conversation: a
   * provider that prices an unchanged start lower reuses it. `changing` follows the project.
   */
  system: { stable: string; changing: string }
  messages: ConversationMessage[]
  tools: ToolSpec[]
  /** The provider's own web search and reading (part 5), where the model has them */
  research: boolean
  /** The most the answer may be long, in tokens; missing: the provider's module chooses */
  maxOutputTokens?: number
}

/** What arrives while an answer is written */
export type TurnEvent =
  | { type: 'text'; delta: string }
  /** A tool call, whole */
  | { type: 'tool-call'; call: ToolCall }
  | { type: 'source'; source: Source }
  /** The provider searched or read the web: every address read is shown. `failed`: the provider's word for why not */
  | { type: 'research'; action: 'search' | 'read'; query?: string; url?: string; failed?: string }
  /** Another model than the one asked answers (a provider's own fallback) */
  | { type: 'model'; model: string }
  /** The answer starts again from its beginning (a broken stream was asked for again): what came so far is dropped */
  | { type: 'restart' }

/**
 * Why an answer ended. `tool-calls`: the tools it names are to be run and answered. `paused`: the provider stopped a
 * long turn of its own tools; the same conversation with this answer is sent again. `refusal`: the provider declined;
 * what came is no answer. `max-tokens`: cut off at the output limit; tool calls of such an answer are never run.
 */
export type StopReason = 'end' | 'tool-calls' | 'max-tokens' | 'paused' | 'refusal' | 'aborted'

export interface Usage {
  /** Every token of the prompt, those read from a kept start included */
  inputTokens: number
  outputTokens: number
  /** Of the input: read from an unchanged start that was kept */
  cachedInputTokens: number
  /** Of the input: written to be kept */
  cacheWriteTokens: number
  /** Searches of the provider's own web search */
  webSearches: number
  /** US dollars; null: not known (no price for the model, or an answer that broke off before it said its usage) */
  costUsd: number | null
  /** 'provider': the provider reported the cost; 'price-list': tokens times the model's listed price */
  costFrom: 'provider' | 'price-list' | null
}

export const NO_USAGE: Usage = Object.freeze({ inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0, costFrom: null })

/** Usage summed: a cost that is not known for one part is not known for the sum */
export function addUsage(a: Usage, b: Usage): Usage {
  const none = (u: Usage): boolean => u.inputTokens === 0 && u.outputTokens === 0 && u.webSearches === 0
  const costUsd = a.costUsd === null || b.costUsd === null ? null : a.costUsd + b.costUsd
  // reported by the provider only where every part was; a sum with a part from the price list is from the price list
  const costFrom = costUsd === null ? null : none(a) ? b.costFrom : none(b) || a.costFrom === b.costFrom ? a.costFrom : 'price-list'
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    webSearches: a.webSearches + b.webSearches,
    costUsd,
    costFrom
  }
}

export interface TurnResult {
  message: AssistantMessage
  stop: StopReason
  /** refusal: the provider's category and words, where it gives them. Informational: `stop` says that it declined */
  refusal?: { category: string | null; explanation: string | null }
  usage: Usage
  /** The model that answered: another than the one asked for after a provider's own fallback */
  model: string
}

/**
 * Why a request failed, in a word the window has a sentence for (i18n ai.error.<kind>):
 * no-key: none is set · key-refused: the provider does not take it (401) · payment: the provider wants credit (402) ·
 * not-allowed: 403 · not-found: no such model or address · bad-request: the provider read the request and refused it ·
 * too-large · rate-limit · overloaded · provider: its own failure (5xx) · network: no answer at all ·
 * unexpected-answer: the answer no longer fits what this module reads · refused-host: an address that is not the
 * provider's own, never asked · not-here: this provider is not offered where the app runs (the web page).
 */
export type ProviderErrorKind = 'no-key' | 'key-refused' | 'payment' | 'not-allowed' | 'not-found' | 'bad-request' | 'too-large' | 'rate-limit'
  | 'overloaded' | 'provider' | 'network' | 'unexpected-answer' | 'refused-host' | 'not-here'

export class ProviderError extends Error {
  kind: ProviderErrorKind
  /** The HTTP status, where there was one */
  status: number | undefined
  constructor(kind: ProviderErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'ProviderError'
    this.kind = kind
    this.status = status
  }
}

/** The kind of failure an HTTP status says */
export function errorKindOfStatus(status: number): ProviderErrorKind {
  if (status === 401) return 'key-refused'
  if (status === 402) return 'payment'
  if (status === 403) return 'not-allowed'
  if (status === 404) return 'not-found'
  if (status === 413) return 'too-large'
  if (status === 429) return 'rate-limit'
  if (status === 503 || status === 529) return 'overloaded'
  if (status >= 500) return 'provider'
  return 'bad-request'
}

/** What a provider's module is handed for a request */
export interface ProviderContext {
  /** '' where a provider needs none and none is set */
  apiKey: string
  /** The one way out: it asks the provider's own hosts and refuses every other address (host.ts) */
  fetch: typeof fetch
  /** The request comes from a web page's worker: a provider that wants that said is told */
  browser: boolean
  /** The address of a custom endpoint (desktop app only) */
  baseUrl?: string
  /** The provider's models as last listed, for prices and limits; empty while not listed */
  models: readonly ModelInfo[]
}

/** One provider behind the seam. A module holds no state: the host hands it everything with each call */
export interface ProviderModule {
  /** The provider's models, with what each can do and its price where the provider or the app's table gives one */
  listModels(ctx: ProviderContext, signal?: AbortSignal): Promise<ModelInfo[]>
  /**
   * One request: the conversation goes out, the answer is handed to `emit` piece by piece and returned whole. An
   * abort ends it with what came so far and `stop: 'aborted'`; a failure throws a ProviderError.
   */
  runTurn(ctx: ProviderContext, request: TurnRequest, emit: (event: TurnEvent) => void, signal: AbortSignal): Promise<TurnResult>
}

/** The model's entry of a list, by id */
export const modelOf = (models: readonly ModelInfo[], id: string): ModelInfo | undefined => models.find((m) => m.id === id)

/** A provider's id of a tool call as every provider takes it back: letters, digits, "_" and "-" */
export const plainCallId = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '_') || 'call'
