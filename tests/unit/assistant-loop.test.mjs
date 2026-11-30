// The conversation loop and the cost in view (spec 11, parts 1 and 10, acceptance criterion 14): assistant/loop.ts,
// run against the stand-in provider through the host and the transport, as the window runs it.
//  - every answer says what it used, the run its total; where the model has a price, in money;
//  - a limit set in money stops a run that reaches it, before the next request, and the tools of the last answer are
//    not run; a run that starts at its limit sends nothing;
//  - for a model without a known price nothing is sent until a limit in tokens is set, and that limit then holds;
//  - an answer cut off at its length runs none of its tools; a paused turn is sent again, a few times;
//  - a stop by the person ends the run with what came; a failure is said by its kind;
//  - what the assistant is told before the conversation is the same for every request of a run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { createAssistantHost, memoryKeyStore } = await import('../../src/shared/assistant/host.ts')
const { transportOver, directChannel } = await import('../../src/shared/assistant/transport.ts')
const { runAssistant, limitReached, MAX_TURNS } = await import('../../src/renderer/src/assistant/loop.ts')
const { NO_USAGE, addUsage } = await import('../../src/shared/assistant/seam.ts')
const { priceKnown } = await import('../../src/renderer/src/assistant/modelUse.ts')

const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal.' }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })
const CALL = { name: 'count_parts', input: { assembly: 'Musterregal' } }

async function standIn(script, modelId = 'stand-in/tools') {
  const transport = transportOver(directChannel(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false })))
  await transport.standIn(script)
  const model = (await transport.models('stand-in')).find((m) => m.id === modelId)
  const ran = []
  const tools = [{ name: 'count_parts', kind: 'read', description: 'Counts the parts.', inputSchema: { type: 'object', additionalProperties: false, properties: { assembly: { type: 'string' } } }, run: async (input) => { ran.push(input); return { ok: true, text: 'Musterregal: 4 parts' } } }]
  const run = (more = {}) => runAssistant({ transport, provider: 'stand-in', model, system: SYSTEM, history: [ask('Wie viele Teile?')], tools, research: false, limits: { spendUsd: null, tokens: null }, spent: NO_USAGE, ...more })
  return { transport, model, tools, ran, run }
}
const near = (a, b) => Math.abs(a - b) < 1e-12
/** The stand-in's price: 2 and 10 US dollars per million tokens; a step uses 1000 in and 100 out unless it says more */
const STEP_COST = (1000 * 2 + 100 * 10) / 1e6

test('every answer says what it used, in tokens and in money, and the run its total', async () => {
  const { run } = await standIn([{ text: 'Ich sehe nach.', toolCalls: [CALL] }, { text: 'Vier.', usage: { inputTokens: 1600, outputTokens: 40, cachedInputTokens: 1000 } }])
  const answers = []
  const used = []
  const result = await run({ onAnswer: (a) => answers.push(a), onUsage: (u) => used.push(u) })
  assert.equal(result.end, 'end')
  assert.deepEqual(answers.map((a) => [a.usage.inputTokens, a.usage.outputTokens]), [[1000, 100], [1600, 40]])
  assert.ok(near(answers[0].usage.costUsd, STEP_COST))
  // the second: 600 plain and 1000 reused in, 40 out
  assert.ok(near(answers[1].usage.costUsd, (600 * 2 + 1000 * 0.2 + 40 * 10) / 1e6))
  assert.equal(answers[0].usage.costFrom, 'price-list')
  assert.deepEqual(used, answers.map((a) => a.usage))
  assert.equal(result.usage.inputTokens, 2600)
  assert.equal(result.usage.outputTokens, 140)
  assert.ok(near(result.usage.costUsd, answers[0].usage.costUsd + answers[1].usage.costUsd))
  // the conversation's total goes on from what it used before
  assert.equal(addUsage({ ...NO_USAGE, inputTokens: 10, costUsd: 1 }, result.usage).inputTokens, 2610)
  assert.equal(addUsage({ ...NO_USAGE, inputTokens: 10, costUsd: null }, result.usage).costUsd, null, 'a cost that is not known for one part is not known for the sum')
})

test('a limit set in money stops a run that reaches it, and says so', async () => {
  // three answers that each call a tool; the limit is reached with the second
  const script = [{ text: 'eins', toolCalls: [CALL] }, { text: 'zwei', toolCalls: [CALL, CALL] }, { text: 'drei' }]
  const { run, ran, transport } = await standIn(script)
  const tools = []
  const result = await run({ limits: { spendUsd: STEP_COST * 1.5, tokens: null }, onTool: (call, r) => tools.push(r) })
  assert.equal(result.end, 'spend-limit')
  assert.equal((await transport.standInLog()).length, 2, 'the third request was never sent')
  assert.ok(near(result.usage.costUsd, STEP_COST * 2))
  assert.equal(ran.length, 1, 'the tool of the first answer ran; those of the answer that reached the limit did not')
  // the conversation stays one a provider takes: every call of the last answer is answered, as not run
  assert.deepEqual(result.added.map((m) => m.role), ['assistant', 'tool', 'assistant', 'tool'])
  assert.deepEqual(result.added[3].answers.map((a) => [a.ok, a.text]), [[false, 'Not run: the conversation reached its spending limit.'], [false, 'Not run: the conversation reached its spending limit.']])
  assert.deepEqual(tools.map((t) => t.ok), [true, false, false])
  assert.equal(limitReached(result.usage, { spendUsd: STEP_COST * 1.5, tokens: null }), 'spend-limit')
  assert.equal(limitReached(result.usage, { spendUsd: STEP_COST * 3, tokens: null }), null)
  assert.equal(limitReached(result.usage, { spendUsd: null, tokens: null }), null, 'no limit, nothing reached')

  // a conversation that is at its limit already sends nothing
  const again = await standIn([{ text: 'x' }])
  const none = await again.run({ limits: { spendUsd: 1, tokens: null }, spent: { ...NO_USAGE, inputTokens: 5, costUsd: 1 } })
  assert.equal(none.end, 'spend-limit')
  assert.deepEqual(none.added, [])
  assert.deepEqual(await again.transport.standInLog(), [])
  // an answer that ends under the limit ends as an answer
  const under = await standIn([{ text: 'Vier.' }])
  assert.equal((await under.run({ limits: { spendUsd: 1, tokens: null } })).end, 'end')
})

test('for a model without a known price nothing is sent until a limit in tokens is set, and that limit holds', async () => {
  const { run, model, transport } = await standIn([{ text: 'eins', toolCalls: [CALL] }, { text: 'zwei', toolCalls: [CALL] }, { text: 'drei' }], 'stand-in/no-price')
  assert.equal(priceKnown(model), false)
  // a limit in money cannot be held for it: the app asks for one in tokens before the first request
  const first = await run({ limits: { spendUsd: 5, tokens: null } })
  assert.equal(first.end, 'needs-token-limit')
  assert.deepEqual(first.added, [])
  assert.deepEqual(await transport.standInLog(), [], 'nothing was sent')
  // with one: each answer says its tokens, no cost, and the run stops at the limit
  const answers = []
  const result = await run({ limits: { spendUsd: 5, tokens: 2000 }, onAnswer: (a) => answers.push(a) })
  assert.equal(result.end, 'token-limit')
  assert.deepEqual(answers.map((a) => [a.usage.inputTokens + a.usage.outputTokens, a.usage.costUsd]), [[1100, null], [1100, null]])
  assert.equal(result.usage.costUsd, null)
  assert.equal((await transport.standInLog()).length, 2)
  assert.equal(result.added.at(-1).answers[0].text, 'Not run: the conversation reached its limit in tokens.')
  // a model whose provider reports the cost of each request has a price to hold a limit by
  assert.equal(priceKnown({ ...model, abilities: { ...model.abilities, reportsCost: true } }), true)
  assert.equal(priceKnown(null), false)
})

test('an answer cut off at its length runs none of its tools; a paused turn is sent again, a few times', async () => {
  const cut = await standIn([{ text: 'Ich rufe', toolCalls: [CALL], stop: 'max-tokens' }, { text: 'nie gefragt' }])
  const result = await cut.run()
  assert.equal(result.end, 'max-tokens')
  assert.deepEqual(cut.ran, [])
  assert.equal(result.added[1].answers[0].text, 'Not run: the answer was cut off at its length limit before this call was complete.')
  assert.equal((await cut.transport.standInLog()).length, 1)

  const paused = await standIn([{ text: 'a', stop: 'paused' }, { text: 'b', stop: 'paused' }, { text: 'c' }])
  const went = await paused.run()
  assert.equal(went.end, 'end')
  const log = await paused.transport.standInLog()
  assert.deepEqual(log.map((r) => r.messages.map((m) => m.role).join()), ['user', 'user,assistant', 'user,assistant,assistant'], 'the same conversation with the answer so far, and no word added')
  // a provider that pauses without end is stopped
  const endless = await standIn(Array.from({ length: 10 }, () => ({ stop: 'paused' })))
  assert.equal((await endless.run()).end, 'too-many-turns')
  assert.equal((await endless.transport.standInLog()).length, 6)
  // and so is an answer that calls tools without end
  const calling = await standIn(Array.from({ length: MAX_TURNS + 5 }, () => ({ toolCalls: [CALL] })))
  const stopped = await calling.run()
  assert.equal(stopped.end, 'too-many-turns')
  assert.equal((await calling.transport.standInLog()).length, MAX_TURNS)
  assert.equal(stopped.added.at(-1).role, 'tool', 'the last calls are answered')
})

test('a stop by the person ends the run with what came; a declined request and a failure add nothing', async () => {
  const { run, ran } = await standIn([{ text: 'Teilantwort', toolCalls: [CALL], hang: true }])
  const controller = new AbortController()
  const result = await run({ signal: controller.signal, onEvent: (e) => { if (e.type === 'text') controller.abort() } })
  assert.equal(result.end, 'aborted')
  assert.deepEqual(result.added, [{ role: 'assistant', text: 'Teilantwort', toolCalls: [], sources: [] }])
  assert.deepEqual(ran, [], 'no tool of a stopped answer runs')
  // stopped before it began: nothing is sent
  const before = await standIn([{ text: 'x' }])
  const gone = new AbortController()
  gone.abort()
  assert.equal((await before.run({ signal: gone.signal })).end, 'aborted')
  assert.deepEqual(await before.transport.standInLog(), [])

  const declined = await standIn([{ text: 'Teil', stop: 'refusal', refusal: { category: 'cyber', explanation: 'declined' } }])
  const refused = await declined.run()
  assert.equal(refused.end, 'refusal')
  assert.deepEqual(refused.refusal, { category: 'cyber', explanation: 'declined' })
  assert.deepEqual(refused.added, [], 'a declined request is no answer')
  assert.equal(refused.usage.inputTokens, 1000, 'what it used is counted')

  const failing = await standIn([{ text: 'eins', toolCalls: [CALL] }, { error: { kind: 'rate-limit', message: 'too many requests', status: 429 } }])
  const failed = await failing.run()
  assert.equal(failed.end, 'error')
  assert.deepEqual([failed.error.kind, failed.error.message, failed.error.status], ['rate-limit', 'too many requests', 429])
  assert.deepEqual(failed.added.map((m) => m.role), ['assistant', 'tool'], 'what came before the failure stays')
})

test('every request of a run has the same start; another model that answered is named', async () => {
  const { run, transport } = await standIn([{ text: 'eins', toolCalls: [CALL] }, { text: 'zwei', model: 'stand-in/other' }])
  const added = []
  const result = await run({ research: true, onAdded: (m) => added.push(m) })
  const log = await transport.standInLog()
  assert.equal(log.length, 2)
  assert.deepEqual(log[0].system, SYSTEM)
  assert.deepEqual(log[1].system, SYSTEM)
  assert.deepEqual(log.map((r) => r.tools.map((t) => t.name)), [['count_parts'], ['count_parts']], 'the tools go with every request: name, description and schema')
  assert.deepEqual(Object.keys(log[0].tools[0]).sort(), ['description', 'inputSchema', 'name'])
  assert.deepEqual(log.map((r) => r.research), [true, true])
  assert.equal(result.model, 'stand-in/other')
  assert.deepEqual(added, result.added, 'each message is handed on as it joins the conversation')
  // research is asked for only where the model can search the web
  const cannot = await standIn([{ text: 'x' }], 'stand-in/no-research')
  await cannot.run({ research: true })
  assert.equal((await cannot.transport.standInLog())[0].research, false)
})
