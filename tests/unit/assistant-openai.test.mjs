// OpenAI behind the seam (spec 11, part 1; decision 0367): the module's contract.
//
// The answers here are written from OpenAI's public documentation as read on 2026-11-30 (assistant-wire.mjs), and
// the answer to a key the host does not take is the host's own, as it answered an obviously invalid key on that day.
// Nothing here was recorded from a conversation: the module has not been tried with a real key. Only `fetch` is stood
// in for; no request leaves the machine and no key is real. If OpenAI changes its interface, these are the tests to
// look at.
//  - the request: OpenAI's address, streamed, the tools as functions, the usage asked for; the app names no limit of
//    its own for an answer's length, and one that is given goes as `max_completion_tokens`; no web search, whatever
//    is asked;
//  - the key is in the request's own header and nowhere else;
//  - the list of models says nothing of what a model can do or costs: every ability is "not said", never "can", the
//    price is not known, and the settings say each in words;
//  - a failure is said by its kind: a key that is not taken, credit that is used up, a spending limit that is
//    reached; the part of a key the host repeats is blotted out;
//  - the model's own refusal is no answer; a picture and a PDF go as OpenAI documents them; an abort ends with what
//    came.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { openaiWire, openaiRefusesKey, OPENAI_MODELS } from './assistant-wire.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { openai, modelInfoOf, openaiFailure } = await import('../../src/shared/assistant/openai.ts')
const { ProviderError } = await import('../../src/shared/assistant/seam.ts')
const { startChoice } = await import('../../src/shared/assistant/providers.ts')
const { createAssistantHost, memoryKeyStore } = await import('../../src/shared/assistant/host.ts')
const { transportOver, directChannel } = await import('../../src/shared/assistant/transport.ts')
const { assistantRefusal, modelNotes, priceKnown, canDo } = await import('../../src/renderer/src/assistant/modelUse.ts')

const KEY = 'sk-test-openai-0123456789-invented-WXYZ'
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal, 4 Teile.' }
const TOOL = { name: 'count_parts', description: 'Counts the parts of an assembly.', inputSchema: { type: 'object', additionalProperties: false, required: ['assembly'], properties: { assembly: { type: 'string' } } } }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })
const request = (more = {}) => ({ provider: 'openai', model: 'gpt-6.2-sol', system: SYSTEM, messages: [ask('Wie viele Teile hat das Musterregal?')], tools: [TOOL], research: false, ...more })

async function setup(script, options) {
  const wire = openaiWire(script, options)
  const base = { apiKey: KEY, fetch: wire.fetch, browser: false, models: [] }
  const models = await openai.listModels(base)
  const listed = wire.requests.splice(0)
  return { wire, listed, ctx: { ...base, models } }
}
const turn = (ctx, req, events = [], signal = new AbortController().signal) => openai.runTurn(ctx, req, (e) => events.push(e), signal)
/** A streamed answer made by hand, chunk for chunk */
const streamed = (chunks) => async () => {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`)); c.enqueue(encoder.encode('data: [DONE]\n\n')); c.close() } }), { status: 200 })
}

test('the request: OpenAI\'s address, streamed, tools as functions, usage asked for, and no limit of the app\'s own for the answer', async () => {
  const { wire, ctx } = await setup([{ text: 'Vier.' }, { text: 'Vier.' }, { text: 'Vier.' }])
  await turn(ctx, request())
  const [sent] = wire.requests
  assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(sent.method, 'POST')
  const body = sent.body
  assert.equal(body.model, 'gpt-6.2-sol')
  assert.equal(body.stream, true)
  assert.deepEqual(body.stream_options, { include_usage: true })
  assert.deepEqual(body.tools, [{ type: 'function', function: { name: 'count_parts', description: TOOL.description, parameters: TOOL.inputSchema } }])
  assert.deepEqual(body.messages, [{ role: 'system', content: SYSTEM.stable + SYSTEM.changing }, { role: 'user', content: 'Wie viele Teile hat das Musterregal?' }])
  // the app does not know a model's maximum, so it names none: the provider's own holds
  assert.equal('max_tokens' in body, false)
  assert.equal('max_completion_tokens' in body, false)
  // nothing that is another provider's: no cost accounting, no web search
  assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'stream', 'stream_options', 'tools'])
  // a limit that is given goes under the name OpenAI takes it by; `max_tokens` is refused by its reasoning models
  await turn(ctx, request({ maxOutputTokens: 2000 }))
  assert.equal(wire.requests[1].body.max_completion_tokens, 2000)
  assert.equal('max_tokens' in wire.requests[1].body, false)
  // research is not built through this API: asking for it adds nothing to the request, and no model is said to search
  await turn(ctx, request({ research: true, tools: [] }))
  assert.deepEqual(Object.keys(wire.requests[2].body).sort(), ['messages', 'model', 'stream', 'stream_options'])
  assert.equal(ctx.models.every((m) => m.abilities.webResearch === false), true)
})

test('the key is in the request\'s own header and nowhere else', async () => {
  const { wire, listed, ctx } = await setup([{ text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }] }, { text: 'Vier.' }])
  const first = await turn(ctx, request())
  await turn(ctx, request({ messages: [ask('Wie viele?'), first.message, { role: 'tool', answers: [{ callId: first.message.toolCalls[0].id, name: 'count_parts', ok: true, text: '4 parts' }] }] }))
  assert.deepEqual([...listed, ...wire.requests].map((r) => `${r.method} ${r.url}`), ['GET https://api.openai.com/v1/models', 'POST https://api.openai.com/v1/chat/completions', 'POST https://api.openai.com/v1/chat/completions'])
  for (const sent of [...listed, ...wire.requests]) {
    assert.equal(sent.headers.authorization, `Bearer ${KEY}`)
    const { authorization: _key, ...others } = sent.headers
    assert.equal(JSON.stringify(others).includes(KEY), false)
    assert.equal(sent.url.includes(KEY), false)
    assert.equal(JSON.stringify(sent.body).includes(KEY), false)
    assert.equal(new URL(sent.url).origin, 'https://api.openai.com')
  }
  // the second request carries the answer with its call and the tool's answer, as this wire format has them
  assert.deepEqual(wire.requests[1].body.messages.slice(2), [
    { role: 'assistant', content: 'Ich sehe nach.', tool_calls: [{ id: 'call_1_0', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":"Musterregal"}' } }] },
    { role: 'tool', tool_call_id: 'call_1_0', content: '4 parts' }
  ])
})

test('the list says nothing of what a model can do or costs: "not said", never "can", and the settings say it in words', async () => {
  const { ctx, listed } = await setup([])
  assert.equal(listed.length, 1)
  assert.deepEqual(ctx.models.map((m) => m.id), ['gpt-5.6-sol', 'gpt-6.2-sol', 'gpt-6.2-sol-2026-10-06', 'muster-embedding-1'], 'sorted by id')
  for (const m of ctx.models) {
    assert.deepEqual(m, { id: m.id, name: m.id, price: null, contextTokens: null, maxOutputTokens: null, abilities: { tools: null, images: null, pdf: null, webResearch: false, cachedStart: null, reportsCost: false } })
    assert.equal(canDo(m, 'assistant'), 'unknown')
    assert.equal(assistantRefusal(m), null, 'used, and said to be not known')
    assert.deepEqual(modelNotes(m), ['ai.model.toolsUnknown', 'ai.model.noResearch', 'ai.model.imagesUnknown', 'ai.model.pdfUnknown', 'ai.model.noPrice'])
    assert.equal(priceKnown(m), false, 'no price: a conversation is held to a limit in tokens')
  }
  // an entry the list says less of still reads; one without an id is no model
  assert.equal(modelInfoOf({ id: 'muster-1' }).abilities.tools, null)
  // the start model the owner named, found in this list by its name
  assert.deepEqual(startChoice('openai', ctx.models), { id: 'gpt-6.2-sol', found: 'named' })
  assert.equal(OPENAI_MODELS.data.some((m) => 'capabilities' in m || 'pricing' in m), false, 'as documented: the list has no such fields')
  // a list without models is no list the app can work with
  const empty = openaiWire([], { models: { object: 'list', data: [] } })
  await assert.rejects(openai.listModels({ apiKey: KEY, fetch: empty.fetch, browser: false, models: [] }), (err) => err instanceof ProviderError && err.kind === 'unexpected-answer')
})

test('usage is said in tokens, with those reused from an unchanged start; the cost is not known', async () => {
  const { ctx } = await setup([{ text: 'Vier.', usage: { inputTokens: 5000, outputTokens: 40, cachedInputTokens: 4096 } }])
  const answer = await turn(ctx, request())
  assert.deepEqual(answer.usage, { inputTokens: 5000, outputTokens: 40, cachedInputTokens: 4096, cacheWriteTokens: 0, webSearches: 0, costUsd: null, costFrom: null })
  assert.equal(answer.stop, 'end')
  assert.equal(answer.model, 'gpt-6.2-sol')
})

test('a key the host does not take: said as refused, and the part of the key the host repeats is blotted out', async () => {
  // the host's own answer to an invalid key: 401, with the key's first eight and last four characters around stars
  const wire = openaiWire([], { refused: openaiRefusesKey })
  const ctx = { apiKey: KEY, fetch: wire.fetch, browser: false, models: [] }
  const echoed = openaiRefusesKey({ headers: { authorization: `Bearer ${KEY}` } }).body.error.message
  assert.match(echoed, /^Incorrect API key provided: sk-test-\*+WXYZ\. /, 'what the host says: more of the key than its last four characters')
  for (const failing of [() => openai.listModels(ctx), () => turn(ctx, request())]) {
    await assert.rejects(failing(), (err) => {
      assert.ok(err instanceof ProviderError)
      assert.equal(err.kind, 'key-refused')
      assert.equal(err.status, 401)
      assert.equal(err.message, '401 Incorrect API key provided: [key]. You can find your API key at https://platform.openai.com/account/api-keys.')
      assert.equal(err.message.includes(KEY.slice(0, 8)), false)
      assert.equal(err.message.includes(KEY.slice(-4)), false)
      return true
    })
  }
  // through the host, as the window gets it: nothing of the key beyond what the host itself tells
  const host = createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: wire.fetch })
  const transport = transportOver(directChannel(host))
  assert.deepEqual(await transport.setKey('openai', KEY), { set: true, lastFour: 'WXYZ', kept: 'tab' })
  await assert.rejects(transport.models('openai'), (err) => err.kind === 'key-refused' && !err.message.includes('sk-test-') && !err.message.includes('WXYZ'))
  // the reading itself: a starred word is a key's, whatever stands around it; a sentence without one stays as it is
  assert.deepEqual(openaiFailure({ status: 401, message: 'Incorrect API key provided: sk-proj-****abcd.', code: 'invalid_api_key' }), { message: 'Incorrect API key provided: [key].' })
  assert.deepEqual(openaiFailure({ status: 400, message: 'The model does not exist.', code: 'model_not_found' }), {})
})

test('a failure is said by its kind: credit used up and a spending limit reached are not "asked too often"', async () => {
  const cases = [
    [{ status: 429, message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' }, 'payment'],
    [{ status: 429, message: 'The project reached its spend limit.', code: 'project_spend_limit_exceeded' }, 'payment'],
    [{ status: 429, message: 'The organization reached its spend limit.', code: 'organization_spend_limit_exceeded' }, 'payment'],
    [{ status: 429, message: 'Rate limit reached.', type: 'requests', code: 'rate_limit_exceeded' }, 'rate-limit'],
    [{ status: 404, message: 'The model `muster-0` does not exist or you do not have access to it.', code: 'model_not_found' }, 'not-found'],
    [{ status: 400, message: 'Unsupported parameter.', code: 'unsupported_parameter' }, 'bad-request'],
    [{ status: 403, message: 'Not allowed.' }, 'not-allowed'],
    [{ status: 500, message: 'The server had an error.', type: 'server_error' }, 'provider'],
    [{ status: 503, message: 'Overloaded.' }, 'overloaded']
  ]
  for (const [error, kind] of cases) {
    const { ctx } = await setup([{ error }])
    await assert.rejects(turn(ctx, request()), (err) => err instanceof ProviderError && err.kind === kind && err.status === error.status && err.message === `${error.status} ${error.message}`, `${error.status} ${error.code}`)
  }
  // no answer at all: the network
  const { ctx } = await setup([])
  await assert.rejects(turn({ ...ctx, fetch: async () => { throw new TypeError('fetch failed') } }, request()), (err) => err.kind === 'network')
  // a failure reported after the answer began, with OpenAI's word for it and a starred key in its sentence
  const midway = streamed([{ choices: [{ delta: { content: 'Teil' } }] }, { error: { message: 'Incorrect API key provided: sk-test-****WXYZ.', type: 'invalid_request_error', code: 'insufficient_quota' } }])
  const events = []
  await assert.rejects(turn({ ...ctx, fetch: midway }, request(), events), (err) => err.kind === 'payment' && err.message === 'Incorrect API key provided: [key].')
  assert.deepEqual(events, [{ type: 'text', delta: 'Teil' }])
})

test('the model\'s own refusal is no answer; with words of an answer beside it, the answer stands', async () => {
  const { ctx } = await setup([])
  const usage = { choices: [], usage: { prompt_tokens: 900, completion_tokens: 12, total_tokens: 912 } }
  const declined = await turn({ ...ctx, fetch: streamed([
    { choices: [{ index: 0, delta: { role: 'assistant', content: null, refusal: 'Dabei kann ich ' }, finish_reason: null }] },
    { choices: [{ index: 0, delta: { refusal: 'nicht helfen.' }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    usage
  ]) }, request())
  assert.equal(declined.stop, 'refusal')
  assert.deepEqual(declined.refusal, { category: null, explanation: 'Dabei kann ich nicht helfen.' })
  assert.equal(declined.message.text, '')
  assert.equal(declined.usage.inputTokens, 900, 'it was paid for, and is counted')
  // cut off by the provider's own filter: declined too, as before
  const filtered = await turn({ ...ctx, fetch: streamed([{ choices: [{ index: 0, delta: { content: 'Teil' }, finish_reason: 'content_filter' }] }, usage]) }, request())
  assert.equal(filtered.stop, 'refusal')
  // an answer with text is an answer, whatever stands beside it
  const answered = await turn({ ...ctx, fetch: streamed([{ choices: [{ index: 0, delta: { content: 'Vier.', refusal: null }, finish_reason: 'stop' }] }, usage]) }, request())
  assert.equal(answered.stop, 'end')
  assert.equal('refusal' in answered, false)
})

test('a picture and a PDF go as OpenAI documents them, and a tool\'s picture follows its answer', async () => {
  const { wire, ctx } = await setup([{ text: 'Ein Datenblatt.' }])
  await turn(ctx, request({ tools: [], messages: [
    { role: 'user', parts: [{ type: 'text', text: 'Was ist das?' }, { type: 'image', mediaType: 'image/png', dataBase64: 'aW1n' }, { type: 'pdf', dataBase64: 'cGRm', name: 'Musterofen.pdf' }] },
    { role: 'assistant', text: '', sources: [], toolCalls: [{ id: 'call_a', name: 'look', input: { view: 'front' } }] },
    { role: 'tool', answers: [{ callId: 'call_a', name: 'look', ok: true, text: 'the front view', images: [{ mediaType: 'image/png', dataBase64: 'cGlj' }] }] }
  ] }))
  assert.deepEqual(wire.requests[0].body.messages.slice(1), [
    { role: 'user', content: [
      { type: 'image_url', image_url: { url: 'data:image/png;base64,aW1n' } },
      { type: 'file', file: { filename: 'Musterofen.pdf', file_data: 'data:application/pdf;base64,cGRm' } },
      { type: 'text', text: 'Was ist das?' }
    ] },
    { role: 'assistant', content: null, tool_calls: [{ id: 'call_a', type: 'function', function: { name: 'look', arguments: '{"view":"front"}' } }] },
    { role: 'tool', tool_call_id: 'call_a', content: 'the front view' },
    { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,cGlj' } }, { type: 'text', text: 'Pictures returned by the tool look.' }] }
  ])
})

test('an abort ends the answer with what came, and its tools are not run', async () => {
  const { ctx } = await setup([{ text: 'Teilantwort', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }], hang: true }])
  const controller = new AbortController()
  const stopped = await openai.runTurn(ctx, request(), (e) => { if (e.type === 'text') setTimeout(() => controller.abort(), 0) }, controller.signal)
  assert.equal(stopped.stop, 'aborted')
  assert.ok(stopped.message.text.length > 0 && 'Teilantwort'.startsWith(stopped.message.text))
  assert.deepEqual(stopped.message.toolCalls, [])
})
