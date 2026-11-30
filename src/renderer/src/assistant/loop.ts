/*
 * The conversation loop (spec 11, parts 1 and 10): it runs in the window. One run answers one message of the person:
 * the conversation goes to the provider through the transport, the answer is shown as it is written, the tools it
 * names are run and answered, and so on until an answer ends. It stops when the person stops it, when the
 * conversation reaches its limit, and when a provider declines or fails; it says which.
 *
 * What it holds to:
 *  - a tool runs only on an input its schema allows (validateInput.ts); an input that is no JSON, a tool that is not
 *    there and a tool that fails are each answered as an error, never dropped;
 *  - several calls in one answer are run in their order and answered together, in one message;
 *  - the tools of an answer that was cut off, declined or stopped are never run. Where the conversation must still
 *    name an answer for each call, it says "not run" and why;
 *  - what the assistant is told before the conversation is taken once per run, so every request of a run has the
 *    same start (a provider reuses it, and an answer's thinking stays good for it);
 *  - a limit is looked at before every request: a run never starts a request over its limit;
 *  - what the conversation read from outside the project is kept beside it (./sources.ts): every source with the day
 *    it was read, every address a provider read, the files the person handed over. It is data: nothing of it is run.
 *
 * Nothing here knows a provider, a key or the window: the unit tests run it in Node against the stand-in provider.
 */
import type { AssistantTool, AssistantToolResult } from './toolTypes'
import type { ConversationMessage, ModelInfo, ToolAnswer, ToolCall, TurnEvent, TurnRequest, TurnResult, Usage } from '../../../shared/assistant/seam'
import { NO_USAGE, ProviderError, addUsage } from '../../../shared/assistant/seam'
import type { AssistantTransport } from '../../../shared/assistant/transport'
import type { ProviderId } from '../../../shared/assistant/providers'
import { inputProblems } from './validateInput'
import { assistantRefusal, priceKnown } from './modelUse'
import { beginRun, noteEvent, readAnswer } from './sources'

/** The limits of a conversation (part 10): in money where the model's price is known, else in tokens */
export interface Limits {
  /** US dollars; null: none set */
  spendUsd: number | null
  /** Tokens in and out together; null: none set */
  tokens: number | null
}

/**
 * Why a run ended.
 *  end: the answer ended · aborted: the person stopped it · spend-limit / token-limit: the conversation reached its
 *  limit · needs-token-limit: the model's price is not known and no limit in tokens is set, so nothing was sent ·
 *  model-refused: the model cannot be used for the assistant, nothing was sent (`reason` names the sentence) ·
 *  refusal: the provider declined · max-tokens: the answer was cut off at its length limit · too-many-turns ·
 *  error: the request failed (`error`).
 */
export type RunEnd = 'end' | 'aborted' | 'spend-limit' | 'token-limit' | 'needs-token-limit' | 'model-refused' | 'refusal' | 'max-tokens' | 'too-many-turns' | 'error'

export interface RunInput {
  transport: Pick<AssistantTransport, 'send'>
  provider: ProviderId
  /** The chosen model as the provider's list names it; null: the list does not name it */
  model: ModelInfo | null
  /** What the assistant is told before the conversation (context.ts): taken once, the same for every request of the run */
  system: TurnRequest['system']
  /** The conversation so far, the person's new message last */
  history: readonly ConversationMessage[]
  tools: readonly AssistantTool[]
  /** The provider's own web search and reading, where the model has them */
  research: boolean
  limits: Limits
  /** What the conversation used before this run */
  spent: Usage
  signal?: AbortSignal
  /** A piece of the answer being written */
  onEvent?(event: TurnEvent): void
  /** An answer is whole: its message is part of the conversation from here on (not after a refusal) */
  onAnswer?(result: TurnResult): void
  /** A request used this, whatever became of its answer (a refusal and a stopped answer are paid for too) */
  onUsage?(usage: Usage): void
  /** A message joined the conversation: an answer, or the answers to its tool calls */
  onAdded?(message: ConversationMessage): void
  /** A tool ran, or was answered without running (`result.ok` false) */
  onTool?(call: ToolCall, result: AssistantToolResult): void
}

export interface RunResult {
  end: RunEnd
  /** What the run added to the conversation, in order */
  added: ConversationMessage[]
  /** What the run used */
  usage: Usage
  error?: ProviderError
  /** model-refused: the key of the sentence that says why */
  reason?: string
  refusal?: TurnResult['refusal']
  /** The model that answered last, when a provider's fallback made it another */
  model?: string
}

/** Requests one message of the person may take: an answer that keeps calling tools ends here */
export const MAX_TURNS = 30
/** How often in a row a provider's paused turn is sent again */
const MAX_PAUSES = 5

/** Whether what a conversation used has reached a limit */
export function limitReached(used: Usage, limits: Limits): 'spend-limit' | 'token-limit' | null {
  if (limits.spendUsd !== null && used.costUsd !== null && used.costUsd >= limits.spendUsd) return 'spend-limit'
  if (limits.tokens !== null && used.inputTokens + used.outputTokens >= limits.tokens) return 'token-limit'
  return null
}

const NOT_RUN: Record<'max-tokens' | 'spend-limit' | 'token-limit' | 'aborted', string> = {
  'max-tokens': 'Not run: the answer was cut off at its length limit before this call was complete.',
  'spend-limit': 'Not run: the conversation reached its spending limit.',
  'token-limit': 'Not run: the conversation reached its limit in tokens.',
  aborted: 'Not run: the person stopped the answer.'
}

/** One call of a tool, answered: run where its input is allowed, else answered with what is wrong */
async function answerCall(call: ToolCall, tools: readonly AssistantTool[]): Promise<AssistantToolResult> {
  if (call.invalid !== undefined) return { ok: false, text: JSON.stringify({ INVALID_JSON: call.invalid }) }
  const tool = tools.find((t) => t.name === call.name)
  if (!tool) return { ok: false, text: `There is no tool "${call.name}". The tools are: ${tools.map((t) => t.name).join(', ') || 'none'}.` }
  const problems = inputProblems(tool.inputSchema, call.input)
  if (problems.length) return { ok: false, text: `The input does not fit the tool's schema, so the tool was not run:\n${problems.map((p) => `- ${p}`).join('\n')}` }
  try {
    return await tool.run(call.input)
  } catch (err) {
    return { ok: false, text: `The tool failed: ${err instanceof Error ? err.message : String(err)}` }
  }
}

const answerOf = (call: ToolCall, result: AssistantToolResult): ToolAnswer => ({
  // a picture's caption is for the person (the conversation shows it): the model gets the picture and the tool's text
  callId: call.id, name: call.name, ok: result.ok, text: result.text, ...(result.images?.length ? { images: result.images.map(({ mediaType, dataBase64 }) => ({ mediaType, dataBase64 })) } : {})
})

export async function runAssistant(input: RunInput): Promise<RunResult> {
  const { transport, provider, model, tools, limits, signal } = input
  const added: ConversationMessage[] = []
  let usage: Usage = NO_USAGE
  let served: string | undefined
  const result = (end: RunEnd, more: Partial<RunResult> = {}): RunResult => ({ end, added, usage, ...(served && served !== model?.id ? { model: served } : {}), ...more })
  const total = (): Usage => addUsage(input.spent, usage)
  const add = (message: ConversationMessage): void => { added.push(message); input.onAdded?.(message) }

  // before anything is sent: a model the assistant cannot use, and a model without a known price and without a limit
  const refused = assistantRefusal(model)
  if (refused || !model) return result('model-refused', { reason: refused ?? 'ai.model.notListed' })
  if (!priceKnown(model) && limits.tokens === null) return result('needs-token-limit')
  // what the conversation read so far, for the tools that take a result over (spec 11 part 5)
  beginRun(input.history)

  /** Every call of an answer named "not run", so the conversation stays one a provider takes */
  const notRun = (calls: readonly ToolCall[], why: keyof typeof NOT_RUN): void => {
    if (!calls.length) return
    const none: AssistantToolResult = { ok: false, text: NOT_RUN[why] }
    for (const call of calls) input.onTool?.(call, none)
    add({ role: 'tool', answers: calls.map((c) => answerOf(c, none)) })
  }

  let pauses = 0
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (signal?.aborted) return result('aborted')
    const over = limitReached(total(), limits)
    if (over) return result(over)

    let answer: TurnResult
    try {
      // every source of the answer carries the day it was read (./sources.ts)
      answer = readAnswer(await transport.send({
        provider, model: model.id, system: input.system, messages: [...input.history, ...added],
        tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
        research: input.research && model.abilities.webResearch !== false
      }, (event) => input.onEvent?.(noteEvent(event)), signal))
    } catch (err) {
      return result('error', { error: err instanceof ProviderError ? err : new ProviderError('unexpected-answer', err instanceof Error ? err.message : String(err)) })
    }
    usage = addUsage(usage, answer.usage)
    input.onUsage?.(answer.usage)
    served = answer.model

    // a declined request is no answer: nothing of it joins the conversation, and none of its tools is run
    if (answer.stop === 'refusal') return result('refusal', { refusal: answer.refusal })

    const calls = answer.message.toolCalls
    if (answer.message.text || calls.length || answer.stop !== 'aborted') add(answer.message)
    input.onAnswer?.(answer)

    if (answer.stop === 'aborted') return result('aborted')
    if (answer.stop === 'max-tokens') { notRun(calls, 'max-tokens'); return result('max-tokens') }
    if (answer.stop === 'paused') {
      // the provider stopped a long turn of its own tools: the same conversation, with this answer, is sent again
      if (++pauses > MAX_PAUSES) return result('too-many-turns')
      continue
    }
    pauses = 0
    if (answer.stop === 'end' || !calls.length) return result('end')

    // the answer names tools: at a limit they are not run, else each is run and all are answered together
    const stop = limitReached(total(), limits)
    if (stop) { notRun(calls, stop); return result(stop) }
    const answers: ToolAnswer[] = []
    for (const call of calls) {
      const ran: AssistantToolResult = signal?.aborted ? { ok: false, text: NOT_RUN.aborted } : await answerCall(call, tools)
      input.onTool?.(call, ran)
      answers.push(answerOf(call, ran))
    }
    add({ role: 'tool', answers })
  }
  return result('too-many-turns')
}
