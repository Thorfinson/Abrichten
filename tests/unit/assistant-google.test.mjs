// Google behind the seam (spec 11, part 1; decision 0367): the module's contract, for the Gemini API through its
// OpenAI-compatible interface.
//
// The answers here are written from Google's public documentation as read on 2026-11-30 (assistant-wire.mjs), and
// the answers to a key the host does not take are the host's own, as it answered an obviously invalid key on that
// day. Nothing here was recorded from a conversation: the module has not been tried with a real key. Only `fetch` is
// stood in for; no request leaves the machine and no key is real. If Google changes its interface, these are the
// tests to look at.
//  - the request: Google's address of that interface, streamed, the tools as functions, the usage asked for, no
//    limit of the app's own for an answer's length, no web search;
//  - the key is the request's credential, in its own header, never in the address, and nowhere else;
//  - the list of models says nothing of what a model can do or costs: every ability is "not said", never "can", and
//    the price is not known; an id comes with or without "models/" before it and is used without;
//  - what stands beside a tool call (the signature of the thinking that led to it) goes back with that call, as it
//    came, and to Google only;
//  - a failure is said by its kind: a key that is not taken is a bad request there, and is said as a refused key; a
//    failure worded as a list of one is read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { googleWire, googleRefusesKey } from './assistant-wire.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { google, modelInfoOf, googleFailure } = await import('../../src/shared/assistant/google.ts')
const { toWire } = await import('../../src/shared/assistant/openaiCompatible.ts')
const { ProviderError } = await import('../../src/shared/assistant/seam.ts')
const { startChoice } = await import('../../src/shared/assistant/providers.ts')
const { createAssistantHost, memoryKeyStore } = await import('../../src/shared/assistant/host.ts')
const { transportOver, directChannel } = await import('../../src/shared/assistant/transport.ts')
const { assistantRefusal, modelNotes, priceKnown } = await import('../../src/renderer/src/assistant/modelUse.ts')

const KEY = 'test-google-0123456789-invented-MNOP'
const BASE = 'https://generativelanguage.googleapis.com/v1beta/openai'
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal, 4 Teile.' }
const TOOL = { name: 'count_parts', description: 'Counts the parts of an assembly.', inputSchema: { type: 'object', additionalProperties: false, required: ['assembly'], properties: { assembly: { type: 'string' } } } }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })
const request = (more = {}) => ({ provider: 'google', model: 'gemini-4-neon', system: SYSTEM, messages: [ask('Wie viele Teile hat das Musterregal?')], tools: [TOOL], research: false, ...more })

async function setup(script, options) {
  const wire = googleWire(script, options)
  const base = { apiKey: KEY, fetch: wire.fetch, browser: true, models: [] }
  const models = await google.listModels(base)
  const listed = wire.requests.splice(0)
  return { wire, listed, ctx: { ...base, models } }
}
const turn = (ctx, req, events = [], signal = new AbortController().signal) => google.runTurn(ctx, req, (e) => events.push(e), signal)
/** A streamed answer made by hand, chunk for chunk */
const streamed = (chunks) => async () => {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`)); c.enqueue(encoder.encode('data: [DONE]\n\n')); c.close() } }), { status: 200 })
}

test('the request: the address of Google\'s OpenAI-compatible interface, streamed, tools as functions, usage asked for', async () => {
  const { wire, ctx } = await setup([{ text: 'Vier.' }, { text: 'Vier.' }])
  await turn(ctx, request())
  const [sent] = wire.requests
  assert.equal(sent.url, `${BASE}/chat/completions`)
  assert.equal(sent.method, 'POST')
  const body = sent.body
  assert.equal(body.model, 'gemini-4-neon', 'the id alone, as the documentation\'s requests name a model')
  assert.equal(body.stream, true)
  assert.deepEqual(body.stream_options, { include_usage: true })
  assert.deepEqual(body.tools, [{ type: 'function', function: { name: 'count_parts', description: TOOL.description, parameters: TOOL.inputSchema } }])
  assert.deepEqual(body.messages, [{ role: 'system', content: SYSTEM.stable + SYSTEM.changing }, { role: 'user', content: 'Wie viele Teile hat das Musterregal?' }])
  // the app names no limit for the answer's length, and nothing that is another provider's
  assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'stream', 'stream_options', 'tools'])
  // research is not built through this interface: asking for it adds nothing, and no model is said to search
  await turn(ctx, request({ research: true, tools: [] }))
  assert.deepEqual(Object.keys(wire.requests[1].body).sort(), ['messages', 'model', 'stream', 'stream_options'])
  assert.equal(ctx.models.every((m) => m.abilities.webResearch === false), true)
})

test('the key is the request\'s credential, in its own header: never in the address, and nowhere else', async () => {
  const { wire, listed, ctx } = await setup([{ text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }] }, { text: 'Vier.' }])
  const first = await turn(ctx, request())
  await turn(ctx, request({ messages: [ask('Wie viele?'), first.message, { role: 'tool', answers: [{ callId: first.message.toolCalls[0].id, name: 'count_parts', ok: true, text: '4 parts' }] }] }))
  assert.deepEqual([...listed, ...wire.requests].map((r) => `${r.method} ${r.url}`), [`GET ${BASE}/models`, `POST ${BASE}/chat/completions`, `POST ${BASE}/chat/completions`])
  for (const sent of [...listed, ...wire.requests]) {
    assert.equal(sent.headers.authorization, `Bearer ${KEY}`)
    const { authorization: _key, ...others } = sent.headers
    assert.equal(JSON.stringify(others).includes(KEY), false)
    assert.equal(sent.url.includes(KEY), false)
    assert.equal(new URL(sent.url).search, '', 'no key in the address, as a query or otherwise')
    assert.equal(JSON.stringify(sent.body).includes(KEY), false)
    assert.equal(new URL(sent.url).origin, 'https://generativelanguage.googleapis.com')
  }
})

test('the list says nothing of what a model can do or costs; an id is used without "models/" before it', async () => {
  const { ctx, listed } = await setup([])
  assert.equal(listed.length, 1)
  assert.deepEqual(ctx.models.map((m) => m.id), ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-embedding-2', 'muster-flash-1'], 'sorted by id, each as a request names it')
  for (const m of ctx.models) {
    assert.deepEqual(m, { id: m.id, name: m.id, price: null, contextTokens: null, maxOutputTokens: null, abilities: { tools: null, images: null, pdf: null, webResearch: false, cachedStart: null, reportsCost: false } })
    assert.equal(assistantRefusal(m), null, 'used, and said to be not known')
    assert.deepEqual(modelNotes(m), ['ai.model.toolsUnknown', 'ai.model.noResearch', 'ai.model.imagesUnknown', 'ai.model.pdfUnknown', 'ai.model.noPrice'])
    assert.equal(priceKnown(m), false, 'no price: a conversation is held to a limit in tokens')
  }
  assert.equal(modelInfoOf({ id: 'models/muster-1' }).id, 'muster-1')
  assert.equal(modelInfoOf({ id: 'muster-models/1' }).id, 'muster-models/1', 'only at the start')
  // the start model the owner named, found in this list by its name
  assert.deepEqual(startChoice('google', ctx.models), { id: 'gemini-4-neon', found: 'named' })
  // a list without the named model: the list says of none that it can call tools, so none stands in
  const other = googleWire([], { models: { object: 'list', data: [{ id: 'models/gemini-4-hydrogen', object: 'model', owned_by: 'google' }] } })
  const models = await google.listModels({ apiKey: KEY, fetch: other.fetch, browser: true, models: [] })
  assert.deepEqual(startChoice('google', models), { id: null, found: 'none' })
  const empty = googleWire([], { models: { object: 'list', data: [] } })
  await assert.rejects(google.listModels({ apiKey: KEY, fetch: empty.fetch, browser: true, models: [] }), (err) => err instanceof ProviderError && err.kind === 'unexpected-answer')
})

test('what stands beside a tool call goes back with that call as it came, and to Google only', async () => {
  const { wire, ctx } = await setup([
    { text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }, { name: 'count_parts', input: { assembly: 'Musterschrank' } }], usage: { inputTokens: 1200, outputTokens: 80 } },
    { text: 'Vier und sechs.' }
  ])
  const events = []
  const first = await turn(ctx, request(), events)
  assert.equal(first.stop, 'tool-calls')
  assert.deepEqual(first.message.toolCalls, [{ id: 'call_1_0', name: 'count_parts', input: { assembly: 'Musterregal' } }, { id: 'call_1_1', name: 'count_parts', input: { assembly: 'Musterschrank' } }])
  // of several calls of one answer only the first carries a signature
  assert.deepEqual(first.message.opaque, { provider: 'google', data: { call_extras: { call_1_0: { google: { thought_signature: 'signature-1' } } } } })
  assert.deepEqual(events.filter((e) => e.type === 'tool-call').map((e) => e.call.id), ['call_1_0', 'call_1_1'])
  assert.deepEqual(first.usage, { inputTokens: 1200, outputTokens: 80, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: null, costFrom: null })

  const answers = { role: 'tool', answers: [{ callId: 'call_1_0', name: 'count_parts', ok: true, text: '4 parts' }, { callId: 'call_1_1', name: 'count_parts', ok: true, text: '6 parts' }] }
  const again = await turn(ctx, request({ messages: [ask('Wie viele?'), first.message, answers] }))
  assert.equal(again.message.text, 'Vier und sechs.')
  // the answer with both calls, the signature in its place, then both tool answers in their order
  assert.deepEqual(wire.requests[1].body.messages.slice(2), [
    { role: 'assistant', content: 'Ich sehe nach.', tool_calls: [
      { id: 'call_1_0', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":"Musterregal"}' }, extra_content: { google: { thought_signature: 'signature-1' } } },
      { id: 'call_1_1', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":"Musterschrank"}' } }
    ] },
    { role: 'tool', tool_call_id: 'call_1_0', content: '4 parts' },
    { role: 'tool', tool_call_id: 'call_1_1', content: '6 parts' }
  ])
  // another provider's module builds the answer again from what the seam holds: nothing of Google's goes to it
  const elsewhere = toWire({ ...request({ provider: 'openai', messages: [ask('Wie viele?'), first.message, answers] }) }, false)
  assert.equal(JSON.stringify(elsewhere).includes('signature-1'), false)
  assert.equal('extra_content' in elsewhere[2].tool_calls[0], false)

  // a signature that comes in a later piece of the call, and one beside the answer itself, are kept and handed back too
  const pieces = streamed([
    { choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'fc-1', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":' } }] }, finish_reason: null }] },
    { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"Musterregal"}' }, extra_content: { google: { thought_signature: 'sig-late' } } }] }, finish_reason: null }] },
    { choices: [{ index: 0, delta: { extra_content: { google: { thought_signature: 'sig-answer' } } }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }
  ])
  const late = await turn({ ...ctx, fetch: pieces }, request())
  assert.deepEqual(late.message.opaque, { provider: 'google', data: { call_extras: { 'fc-1': { google: { thought_signature: 'sig-late' } } }, extra_content: { google: { thought_signature: 'sig-answer' } } } })
  const back = toWire(request({ messages: [ask('a'), late.message] }), false)[2]
  assert.deepEqual(back.tool_calls[0].extra_content, { google: { thought_signature: 'sig-late' } })
  assert.deepEqual(back.extra_content, { google: { thought_signature: 'sig-answer' } })
  // an answer without anything beside it keeps nothing
  const plain = await turn({ ...ctx, fetch: streamed([{ choices: [{ index: 0, delta: { content: 'Vier.' }, finish_reason: 'stop' }] }]) }, request())
  assert.equal('opaque' in plain.message, false)
})

test('a key the host does not take is a bad request there: said as a refused key, for the list and for an answer', async () => {
  // the host's own answers to an invalid key: 400, for the list as one error and for an answer as a list of one
  const wire = googleWire([], { refused: googleRefusesKey })
  const ctx = { apiKey: KEY, fetch: wire.fetch, browser: true, models: [] }
  for (const failing of [() => google.listModels(ctx), () => turn(ctx, request())]) {
    await assert.rejects(failing(), (err) => err instanceof ProviderError && err.kind === 'key-refused' && err.status === 400 && err.message === '400 Please pass a valid API key')
  }
  // through the host of a web page's worker, as the window gets it
  const host = createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: wire.fetch })
  const transport = transportOver(directChannel(host))
  await transport.setKey('google', KEY)
  await assert.rejects(transport.models('google'), (err) => err.kind === 'key-refused' && !err.message.includes(KEY))
  // the reading itself: only a bad request that speaks of the key
  assert.deepEqual(googleFailure({ status: 400, message: 'API key not valid. Please pass a valid API key.', code: 'INVALID_ARGUMENT' }), { kind: 'key-refused' })
  assert.equal(googleFailure({ status: 400, message: 'Unknown name "muster": Cannot find field.', code: 'INVALID_ARGUMENT' }), null)
  assert.equal(googleFailure({ status: 429, message: 'Please pass a valid API key', code: 'RESOURCE_EXHAUSTED' }), null)
})

test('a failure is said by its kind, also one worded as a list of one, and one in the middle of an answer', async () => {
  const cases = [
    [{ status: 400, message: 'Invalid JSON payload received. Unknown name "muster".', code: 'INVALID_ARGUMENT' }, 'bad-request'],
    [{ status: 403, message: 'The caller does not have permission.', code: 'PERMISSION_DENIED' }, 'not-allowed'],
    [{ status: 404, message: 'models/muster-0 is not found.', code: 'NOT_FOUND' }, 'not-found'],
    [{ status: 429, message: 'Resource has been exhausted (e.g. check quota).', code: 'RESOURCE_EXHAUSTED' }, 'rate-limit'],
    [{ status: 500, message: 'An internal error has occurred.', code: 'INTERNAL' }, 'provider'],
    [{ status: 503, message: 'The model is overloaded.', code: 'UNAVAILABLE' }, 'overloaded']
  ]
  for (const [error, kind] of cases) {
    const { ctx } = await setup([{ error }])
    await assert.rejects(turn(ctx, request()), (err) => err instanceof ProviderError && err.kind === kind && err.status === error.status && err.message === `${error.status} ${error.message}`, `${error.status}`)
  }
  const { ctx } = await setup([])
  await assert.rejects(turn({ ...ctx, fetch: async () => { throw new TypeError('fetch failed') } }, request()), (err) => err.kind === 'network')
  const midway = streamed([{ choices: [{ index: 0, delta: { content: 'Teil' } }] }, { error: { code: 503, message: 'The model is overloaded.', status: 'UNAVAILABLE' } }])
  const events = []
  await assert.rejects(turn({ ...ctx, fetch: midway }, request(), events), (err) => err.kind === 'overloaded' && err.message === 'The model is overloaded.')
  assert.deepEqual(events, [{ type: 'text', delta: 'Teil' }])
})

test('usage is said in tokens and the cost is not known; an abort ends the answer with what came', async () => {
  const { ctx } = await setup([{ text: 'Vier.', usage: { inputTokens: 6000, outputTokens: 30, cachedInputTokens: 4096 } }, { text: 'Teilantwort', hang: true }])
  const answer = await turn(ctx, request())
  assert.deepEqual(answer.usage, { inputTokens: 6000, outputTokens: 30, cachedInputTokens: 4096, cacheWriteTokens: 0, webSearches: 0, costUsd: null, costFrom: null })
  const controller = new AbortController()
  const stopped = await google.runTurn(ctx, request(), (e) => { if (e.type === 'text') setTimeout(() => controller.abort(), 0) }, controller.signal)
  assert.equal(stopped.stop, 'aborted')
  assert.ok(stopped.message.text.length > 0 && 'Teilantwort'.startsWith(stopped.message.text))
})
