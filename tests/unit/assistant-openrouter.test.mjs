// OpenRouter and a custom endpoint behind the seam (spec 11, part 1): the modules' contract, against recorded answers
// in the chat-completions wire format (assistant-wire.mjs). Only `fetch` is stood in for: no request leaves the
// machine and no key is real. If OpenRouter changes its interface, these are the tests to look at.
//  - the request: streamed, the tools as functions, the usage and its cost asked for, the start marked for reuse for
//    the models that want it marked, OpenRouter's web search only for research;
//  - the key is in the request's own header and nowhere else;
//  - the list of models: what each takes and costs is read from the list, and a key OpenRouter does not take is said
//    before the list is read;
//  - a failure is said by its kind, also one reported in the middle of an answer; an abort ends with what came;
//  - a custom endpoint is asked at the address a person entered, which is https or on this machine.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { chatWire } from './assistant-wire.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { openrouter, modelInfoOf } = await import('../../src/shared/assistant/openrouter.ts')
const { custom } = await import('../../src/shared/assistant/custom.ts')
const { toWire } = await import('../../src/shared/assistant/openaiCompatible.ts')
const { endpointAddress } = await import('../../src/shared/assistant/providers.ts')
const { ProviderError } = await import('../../src/shared/assistant/seam.ts')

const KEY = 'sk-or-test-0123456789-invented'
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal, 4 Teile.' }
const TOOL = { name: 'count_parts', description: 'Counts the parts of an assembly.', inputSchema: { type: 'object', additionalProperties: false, required: ['assembly'], properties: { assembly: { type: 'string' } } } }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })
const request = (more = {}) => ({ provider: 'openrouter', model: 'anthropic/claude-opus-5.5', system: SYSTEM, messages: [ask('Wie viele Teile hat das Musterregal?')], tools: [TOOL], research: false, ...more })

async function setup(script, options) {
  const wire = chatWire(script, options)
  const base = { apiKey: KEY, fetch: wire.fetch, browser: false, models: [] }
  const models = await openrouter.listModels(base)
  wire.requests.length = 0
  return { wire, ctx: { ...base, models } }
}
const turn = (ctx, req, events = [], signal = new AbortController().signal, module = openrouter) => module.runTurn(ctx, req, (e) => events.push(e), signal)

test('the request: streamed, tools as functions, usage with its cost, the start marked for reuse where the model wants it', async () => {
  const { wire, ctx } = await setup([{ text: 'Vier.' }, { text: 'Vier.' }])
  await turn(ctx, request())
  const [sent] = wire.requests
  assert.equal(sent.url, 'https://openrouter.ai/api/v1/chat/completions')
  const body = sent.body
  assert.equal(body.model, 'anthropic/claude-opus-5.5')
  assert.equal(body.stream, true)
  assert.deepEqual(body.stream_options, { include_usage: true })
  assert.deepEqual(body.usage, { include: true }, 'what the request cost comes with its usage')
  assert.equal(body.max_tokens, 32000)
  assert.deepEqual(body.tools, [{ type: 'function', function: { name: 'count_parts', description: TOOL.description, parameters: TOOL.inputSchema } }])
  assert.equal('plugins' in body, false, 'no web search unless research is asked for')
  // an Anthropic model reuses the start only where it is marked
  assert.deepEqual(body.messages[0], { role: 'system', content: [{ type: 'text', text: SYSTEM.stable, cache_control: { type: 'ephemeral' } }, { type: 'text', text: SYSTEM.changing }] })
  assert.deepEqual(body.messages[1], { role: 'user', content: 'Wie viele Teile hat das Musterregal?' })
  // another model gets the same words as one text; the list does not say it can search the web, so research adds nothing
  await turn(ctx, request({ model: 'muster/auto', research: true }))
  assert.deepEqual(wire.requests[1].body.messages[0], { role: 'system', content: SYSTEM.stable + SYSTEM.changing })
  assert.equal('plugins' in wire.requests[1].body, false)
  // research with a model that can: OpenRouter's own web search
  const again = await setup([{ text: 'Gesucht.', sources: [{ url: 'https://example.org/ofen', title: 'Backofen einbauen', passage: 'Die Nische ist 560 mm breit.' }] }])
  const events = []
  const found = await turn(again.ctx, request({ research: true }), events)
  assert.deepEqual(again.wire.requests[0].body.plugins, [{ id: 'web' }])
  assert.deepEqual(found.message.sources, [{ url: 'https://example.org/ofen', title: 'Backofen einbauen', passage: 'Die Nische ist 560 mm breit.' }])
  assert.deepEqual(events.filter((e) => e.type === 'source').length, 1)
})

test('the key is in the request\'s own header and nowhere else', async () => {
  const { wire, ctx } = await setup([{ text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }] }, { text: 'Vier.' }])
  const first = await turn(ctx, request({ research: true }))
  await turn(ctx, request({ research: true, messages: [ask('Wie viele?'), first.message, { role: 'tool', answers: [{ callId: first.message.toolCalls[0].id, name: 'count_parts', ok: true, text: '4 parts' }] }] }))
  assert.equal(wire.requests.length, 2)
  for (const sent of wire.requests) {
    assert.equal(sent.headers.authorization, `Bearer ${KEY}`)
    const { authorization: _key, ...others } = sent.headers
    assert.equal(JSON.stringify(others).includes(KEY), false)
    assert.equal(sent.url.includes(KEY), false)
    assert.equal(JSON.stringify(sent.body).includes(KEY), false)
    assert.equal(new URL(sent.url).origin, 'https://openrouter.ai')
  }
})

test('the conversation in this wire format: an answer with its calls, each tool answer, pictures, a PDF', () => {
  const messages = toWire({
    provider: 'openrouter', model: 'muster/auto', system: { stable: 'a', changing: '' }, tools: [], research: false,
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Was ist das?' }, { type: 'image', mediaType: 'image/png', dataBase64: 'aW1n' }, { type: 'pdf', dataBase64: 'cGRm', name: 'Musterofen.pdf' }] },
      { role: 'assistant', text: 'Ich sehe nach.', sources: [], toolCalls: [{ id: 'toolu_1.x', name: 'count_parts', input: { assembly: 'Musterregal' } }, { id: 'c2', name: 'look', input: null, invalid: '{"view": ' }] },
      { role: 'tool', answers: [{ callId: 'toolu_1.x', name: 'count_parts', ok: true, text: '4 parts' }, { callId: 'c2', name: 'look', ok: false, text: 'no JSON', images: [{ mediaType: 'image/png', dataBase64: 'cGlj' }] }] }
    ]
  }, false)
  assert.deepEqual(messages, [
    { role: 'system', content: 'a' },
    { role: 'user', content: [
      { type: 'image_url', image_url: { url: 'data:image/png;base64,aW1n' } },
      { type: 'file', file: { filename: 'Musterofen.pdf', file_data: 'data:application/pdf;base64,cGRm' } },
      { type: 'text', text: 'Was ist das?' }
    ] },
    // an id of another provider's is made one every provider takes back; an input that was no JSON goes back as it came
    { role: 'assistant', content: 'Ich sehe nach.', tool_calls: [
      { id: 'toolu_1_x', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":"Musterregal"}' } },
      { id: 'c2', type: 'function', function: { name: 'look', arguments: '{"view": ' } }
    ] },
    { role: 'tool', tool_call_id: 'toolu_1_x', content: '4 parts' },
    { role: 'tool', tool_call_id: 'c2', content: 'Error: no JSON' },
    // this wire format takes no picture in a tool's answer: it follows as what is shown
    { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,cGlj' } }, { type: 'text', text: 'Pictures returned by the tool look.' }] }
  ])
})

test('what a model can do and costs is read from OpenRouter\'s list, never assumed', async () => {
  const info = modelInfoOf({ id: 'muster/plain-1', name: 'Muster: Plain 1', context_length: 32000, architecture: { input_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' }, top_provider: { max_completion_tokens: 4000 }, supported_parameters: ['max_tokens'] })
  assert.deepEqual(info, {
    id: 'muster/plain-1', name: 'Muster: Plain 1', contextTokens: 32000, maxOutputTokens: 4000,
    abilities: { tools: false, images: false, pdf: false, webResearch: false, cachedStart: false, reportsCost: true },
    price: { input: 1, output: 2, source: 'https://openrouter.ai/api/v1/models', asOf: null }
  })
  // a list that says nothing about a model says nothing: not known, never "can"
  const silent = modelInfoOf({ id: 'muster/silent' })
  assert.deepEqual(silent.abilities, { tools: null, images: null, pdf: null, webResearch: null, cachedStart: false, reportsCost: true })
  assert.equal(silent.price, null)
  assert.equal(silent.name, 'muster/silent')
  // a key OpenRouter does not take is said before the list is read (the list itself is public)
  const wire = chatWire([], { keyStatus: 401 })
  await assert.rejects(openrouter.listModels({ apiKey: KEY, fetch: wire.fetch, browser: false, models: [] }), (err) => err instanceof ProviderError && err.kind === 'key-refused' && /No auth credentials found/.test(err.message))
  assert.deepEqual(wire.requests.map((r) => new URL(r.url).pathname), ['/api/v1/key'])
  // the list comes sorted by name
  const { ctx } = await setup([])
  assert.deepEqual(ctx.models.map((m) => m.name), ['Anthropic: Claude Opus 5.5', 'Anthropic: Claude Opus 5.5 (batch)', 'Muster: Auto Router', 'Muster: Plain 1'])
})

test('a failure is said by its kind, also one in the middle of an answer; a piece that is no JSON is passed over', async () => {
  for (const [status, kind] of [[401, 'key-refused'], [402, 'payment'], [403, 'not-allowed'], [404, 'not-found'], [429, 'rate-limit'], [503, 'overloaded'], [500, 'provider'], [400, 'bad-request']]) {
    const { ctx } = await setup([{ error: { kind, message: `nein (${status})`, status } }])
    await assert.rejects(turn(ctx, request()), (err) => err instanceof ProviderError && err.kind === kind && err.status === status && err.message === `${status} nein (${status})`, `${status}`)
  }
  // no answer at all: the network
  const { ctx } = await setup([])
  await assert.rejects(turn({ ...ctx, fetch: async () => { throw new TypeError('fetch failed') } }, request()), (err) => err.kind === 'network')
  // the provider reports a failure after the answer began
  const encoder = new TextEncoder()
  const midway = async () => new Response(new ReadableStream({ start(c) {
    c.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Teil"}}]}\n\ndata: not json\n\ndata: {"error":{"code":429,"message":"too many"}}\n\n'))
    c.close()
  } }), { status: 200 })
  const events = []
  await assert.rejects(turn({ ...ctx, fetch: midway }, request(), events), (err) => err.kind === 'rate-limit' && err.message === 'too many')
  assert.deepEqual(events, [{ type: 'text', delta: 'Teil' }])
})

test('an abort ends the answer with what came; a model\'s own reasoning goes back to the same provider only', async () => {
  const { ctx } = await setup([{ text: 'Teilantwort', hang: true }])
  const controller = new AbortController()
  const stopped = await openrouter.runTurn(ctx, request(), (e) => { if (e.type === 'text') setTimeout(() => controller.abort(), 0) }, controller.signal)
  assert.equal(stopped.stop, 'aborted')
  assert.ok(stopped.message.text.length > 0 && 'Teilantwort'.startsWith(stopped.message.text))
  assert.deepEqual(stopped.message.toolCalls, [])

  // reasoning beside tool calls arrives in pieces, is put together, and is handed back as it came
  const encoder = new TextEncoder()
  const chunks = [
    { choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'Erst ', format: 'x' }] } }] },
    { choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'zählen.', signature: 'sig' }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'count_parts', arguments: '{"assembly":"Musterregal"}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0001 } }
  ]
  const fetch = async () => new Response(new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`)); c.enqueue(encoder.encode('data: [DONE]\n\n')); c.close() } }), { status: 200 })
  const answer = await turn({ ...ctx, fetch }, request())
  assert.equal(answer.stop, 'tool-calls')
  assert.deepEqual(answer.message.opaque, { provider: 'openrouter', data: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'Erst zählen.', format: 'x', signature: 'sig' }] } })
  const back = toWire(request({ messages: [ask('a'), answer.message] }), false)
  assert.deepEqual(back[2].reasoning_details, [{ type: 'reasoning.text', index: 0, text: 'Erst zählen.', format: 'x', signature: 'sig' }])
  assert.equal('reasoning_details' in toWire(request({ provider: 'custom', messages: [ask('a'), answer.message] }), false)[2], false, 'another provider gets the answer without it')
})

test('a custom endpoint: asked at the address a person entered, which is https or on this machine', async () => {
  // the rule for an address, in one place
  assert.equal(endpointAddress('http://localhost:11434/v1/'), 'http://localhost:11434/v1')
  assert.equal(endpointAddress(' https://llm.example.org/api/v1 '), 'https://llm.example.org/api/v1')
  assert.equal(endpointAddress('http://127.0.0.1:8080'), 'http://127.0.0.1:8080')
  for (const refused of ['http://llm.example.org/v1', 'ftp://localhost/v1', 'javascript:alert(1)', 'https://user:pass@example.org/v1', 'llm.example.org', '']) assert.equal(endpointAddress(refused), '', refused)

  const wire = chatWire([{ text: 'Vier.' }, { text: 'Vier.' }], { cost: false })
  const ctx = { apiKey: '', fetch: wire.fetch, browser: false, models: [], baseUrl: 'http://localhost:11434/v1' }
  const models = await custom.listModels(ctx)
  assert.deepEqual(models.map((m) => [m.id, m.price, m.abilities.tools]), [['anthropic/claude-opus-5.5', null, null], ['anthropic/claude-opus-5.5:batch', null, null], ['muster/plain-1', null, null], ['muster/auto', null, null]], 'nothing is known of its models')
  const answer = await turn({ ...ctx, models }, request({ provider: 'custom', model: 'muster/plain-1' }), [], undefined, custom)
  assert.equal(answer.message.text, 'Vier.')
  assert.equal(answer.usage.costUsd, null, 'no price, so no cost; the tokens are said')
  assert.equal(answer.usage.inputTokens, 1000)
  const sent = wire.requests.at(-1)
  assert.equal(sent.url, 'http://localhost:11434/v1/chat/completions')
  assert.equal('authorization' in sent.headers, false, 'an endpoint that needs no key is sent none')
  assert.equal(sent.body.max_tokens, 4000)
  assert.equal('usage' in sent.body, false)
  // with a key, it travels as the request's credential
  await turn({ ...ctx, models, apiKey: KEY }, request({ provider: 'custom', model: 'muster/plain-1' }), [], undefined, custom)
  assert.equal(wire.requests.at(-1).headers.authorization, `Bearer ${KEY}`)
  // without an address nothing is asked
  await assert.rejects(custom.listModels({ ...ctx, baseUrl: '' }), (err) => err.kind === 'refused-host')
  await assert.rejects(custom.listModels({ ...ctx, baseUrl: 'http://llm.example.org/v1' }), (err) => err.kind === 'refused-host')
})
