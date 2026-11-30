/*
 * The provider that stands in for the real ones in every test (spec 11, acceptance criteria): it speaks the seam from
 * a script of answers and asks no one. A test hands the host a script (the window's door `__assistantStandIn`, or the
 * host call 'stand-in'); each request is answered with the script's next step, streamed in pieces, and kept as it
 * came, so a test can read what was sent (host call 'stand-in-log').
 *
 * It is behind the seam like any provider, and is never listed in the settings.
 */
import type { ModelInfo, ProviderModule, Source, StopReason, ToolCall, TurnRequest, TurnResult, ProviderErrorKind } from './seam'
import { ProviderError } from './seam'
import { pricedUsage } from './prices'
import type { UsedTokens } from './prices'

/** One answer of the stand-in: what the provider would send for one request */
export interface StandInStep {
  /** The answer's text, streamed in pieces of a few characters */
  text?: string
  /** Tool calls of this answer; it then ends with `tool-calls` */
  toolCalls?: { name: string; input: unknown; id?: string; invalid?: string }[]
  /** Sources of statements from the (stand-in) web, and what the provider says it searched or read */
  sources?: Source[]
  research?: { action: 'search' | 'read'; query?: string; url?: string; failed?: string }[]
  /** Tokens this request used (default: 1000 in, 100 out); the cost follows from the model's price */
  usage?: Partial<UsedTokens>
  /** Why the answer ends, where the default is not meant: `tool-calls` with tool calls, else `end` */
  stop?: StopReason
  refusal?: { category: string | null; explanation: string | null }
  /** The request fails with this instead of an answer */
  error?: { kind: ProviderErrorKind; message: string; status?: number }
  /** After its text the answer never ends: it waits until the request is aborted */
  hang?: boolean
  /** Milliseconds between two pieces of text (default 0) */
  delayMs?: number
  /** Another model than the one asked answered (a provider's fallback) */
  model?: string
}

/** The stand-in's models: one that can do everything, and one for each thing a model may lack */
export const STAND_IN_MODELS: readonly ModelInfo[] = Object.freeze([
  model('stand-in/tools', 'Stand-in (everything)', {}),
  model('stand-in/no-tools', 'Stand-in without tool calls', { tools: false }),
  model('stand-in/no-research', 'Stand-in without web research', { webResearch: false }),
  model('stand-in/no-pictures', 'Stand-in without images and PDF', { images: false, pdf: false }),
  model('stand-in/no-price', 'Stand-in without a price', {}, false)
])

function model(id: string, name: string, lacks: Partial<ModelInfo['abilities']>, priced = true): ModelInfo {
  return {
    id, name, contextTokens: 200_000, maxOutputTokens: 8_000,
    abilities: { tools: true, images: true, pdf: true, webResearch: true, cachedStart: true, reportsCost: false, ...lacks },
    // 2 and 10 US dollars per million tokens: 1000 tokens in and 100 out cost 0.003
    price: priced ? { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5, webSearch: 0.01, source: 'stand-in', asOf: null } : null
  }
}

export interface StandIn {
  module: ProviderModule
  /** The answers to come, in order; replaces what was left and empties the log */
  setScript(steps: readonly StandInStep[]): void
  /** Every request as it came, oldest first */
  log(): TurnRequest[]
}

const pause = (ms: number, signal: AbortSignal): Promise<void> => new Promise((resolve) => {
  if (signal.aborted) { resolve(); return }
  const timer = setTimeout(done, ms)
  function done(): void { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }
  signal.addEventListener('abort', done)
})

/** A stand-in with its own script and log (one per host) */
export function createStandIn(): StandIn {
  let script: StandInStep[] = []
  let requests: TurnRequest[] = []
  let calls = 0

  const module: ProviderModule = {
    listModels: async () => STAND_IN_MODELS.map((m) => ({ ...m, abilities: { ...m.abilities } })),

    async runTurn(ctx, request, emit, signal): Promise<TurnResult> {
      requests.push(structuredClone(request))
      const step = script.shift()
      if (!step) throw new ProviderError('unexpected-answer', 'the stand-in provider has no answer left in its script')
      if (step.error) throw new ProviderError(step.error.kind, step.error.message, step.error.status)
      const info = ctx.models.find((m) => m.id === request.model) ?? STAND_IN_MODELS.find((m) => m.id === request.model)
      const said = { text: '' }
      const result = (stop: StopReason, toolCalls: ToolCall[]): TurnResult => ({
        message: { role: 'assistant', text: said.text, toolCalls, sources: stop === 'aborted' ? [] : step.sources ?? [] },
        stop,
        ...(step.refusal ? { refusal: step.refusal } : {}),
        usage: pricedUsage({ inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, ...step.usage }, info?.price),
        model: step.model ?? request.model
      })
      if (step.model) emit({ type: 'model', model: step.model })
      for (const r of step.research ?? []) emit({ type: 'research', ...r })
      const text = step.text ?? ''
      for (let i = 0; i < text.length; i += 12) {
        if (signal.aborted) return result('aborted', [])
        const delta = text.slice(i, i + 12)
        said.text += delta
        emit({ type: 'text', delta })
        if (step.delayMs) await pause(step.delayMs, signal)
      }
      if (step.hang) await new Promise<void>((resolve) => { if (signal.aborted) resolve(); else signal.addEventListener('abort', () => resolve()) })
      if (signal.aborted) return result('aborted', [])
      for (const source of step.sources ?? []) emit({ type: 'source', source })
      const toolCalls: ToolCall[] = (step.toolCalls ?? []).map((c) => ({ id: c.id ?? `standin_${++calls}`, name: c.name, input: c.input, ...(c.invalid !== undefined ? { invalid: c.invalid } : {}) }))
      for (const call of toolCalls) emit({ type: 'tool-call', call })
      return result(step.stop ?? (toolCalls.length ? 'tool-calls' : 'end'), toolCalls)
    }
  }

  return {
    module,
    setScript(steps) { script = steps.map((s) => structuredClone(s) as StandInStep); requests = [] },
    log: () => requests.map((r) => structuredClone(r))
  }
}
