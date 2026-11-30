// Anthropic behind the seam (spec 11, part 1; decision 0345): the module's contract, against recorded answers in the
// Messages API's own wire format (assistant-wire.mjs). It runs the official SDK; only `fetch` is stood in for, so no
// request leaves the machine and no key is real. If Anthropic changes its interface, these are the tests to look at.
//  - the request: streamed, the model as chosen, thinking and effort left at the model's default, the app's tools with
//    eager input streaming, the start that stays marked for reuse, the provider's own fallback for a declined request,
//    and its web search and web fetch only for research;
//  - the key is in the request's own header and nowhere else;
//  - an answer goes back as it came, its thinking only while the start it was written after is the same;
//  - a declined request is no answer; a paused turn is sent again; a broken stream is asked for again;
//  - a failure is said by its kind; an abort ends with what came;
//  - the cost follows from the published prices, which have one place, a source and a day.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { anthropicWire, anthropicEvents } from './assistant-wire.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { anthropic, anthropicRequestParts } = await import('../../src/shared/assistant/anthropic.ts')
const { anthropicPrice, anthropicPricedModels, ANTHROPIC_PRICES_SOURCE, ANTHROPIC_PRICES_AS_OF, costAt } = await import('../../src/shared/assistant/prices.ts')
const { ProviderError, NO_USAGE } = await import('../../src/shared/assistant/seam.ts')
const { runAssistant } = await import('../../src/renderer/src/assistant/loop.ts')

const KEY = 'sk-ant-test-0123456789-invented'
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal, 4 Teile.' }
const TOOL = { name: 'count_parts', description: 'Counts the parts of an assembly.', inputSchema: { type: 'object', additionalProperties: false, required: ['assembly'], properties: { assembly: { type: 'string' } } } }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })

/** The module with a wire behind it, and the provider's models as it lists them */
async function setup(script, { browser = false, fetch } = {}) {
  const wire = anthropicWire(script)
  const base = { apiKey: KEY, fetch: fetch ? fetch(wire.fetch) : wire.fetch, browser, models: [] }
  const models = await anthropic.listModels(base)
  wire.requests.length = 0
  return { wire, ctx: { ...base, models } }
}
const request = (more = {}) => ({ provider: 'anthropic', model: 'claude-opus-5-5', system: SYSTEM, messages: [ask('Wie viele Teile hat das Musterregal?')], tools: [TOOL], research: false, ...more })
const turn = (ctx, req, events = [], signal = new AbortController().signal) => anthropic.runTurn(ctx, req, (e) => events.push(e), signal)

test('the request: streamed, thinking and effort at their default, tools with eager input streaming, the start marked for reuse, the fallback asked for', async () => {
  const { wire, ctx } = await setup([{ text: 'Vier.' }])
  await turn(ctx, request())
  const [sent] = wire.requests
  assert.equal(new URL(sent.url).origin + new URL(sent.url).pathname, 'https://api.anthropic.com/v1/messages')
  assert.equal(sent.method, 'POST')
  const body = sent.body
  assert.equal(body.model, 'claude-opus-5-5')
  assert.equal(body.stream, true)
  assert.equal(body.max_tokens, 64000, 'a streamed answer is given room: its thinking counts toward it')
  // left at the model's default: no thinking setting, no effort, no sampling, no forced tool
  for (const left of ['thinking', 'output_config', 'temperature', 'top_p', 'top_k', 'tool_choice']) assert.equal(left in body, false, left)
  // the start that stays is marked, and the conversation behind it is reused by itself
  assert.deepEqual(body.system, [
    { type: 'text', text: SYSTEM.stable, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: SYSTEM.changing }
  ])
  assert.deepEqual(body.cache_control, { type: 'ephemeral' })
  assert.deepEqual(body.tools, [{ name: 'count_parts', description: TOOL.description, input_schema: TOOL.inputSchema, eager_input_streaming: true }])
  assert.deepEqual(body.messages, [{ role: 'user', content: [{ type: 'text', text: 'Wie viele Teile hat das Musterregal?' }] }])
  // a request the classifiers decline is run again on the model Anthropic names for it, in the same call
  assert.equal(body.fallbacks, 'default')
  assert.match(sent.headers['anthropic-beta'], /server-side-fallback-2026-07-01/)
  assert.ok(sent.headers['anthropic-version'])
  // from the desktop app's main process no browser is claimed; from a web page's worker it is said, as the API asks
  assert.equal('anthropic-dangerous-direct-browser-access' in sent.headers, false)
  const page = await setup([{ text: 'Vier.' }], { browser: true })
  await turn(page.ctx, request())
  assert.equal(page.wire.requests[0].headers['anthropic-dangerous-direct-browser-access'], 'true')
})

test('the key is in the request\'s own header and nowhere else', async () => {
  const { wire, ctx } = await setup([{ text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }] }, { text: 'Vier.' }])
  const first = await turn(ctx, request({ research: true }))
  await turn(ctx, request({ research: true, messages: [ask('Wie viele?'), first.message, { role: 'tool', answers: [{ callId: first.message.toolCalls[0].id, name: 'count_parts', ok: true, text: '4 parts' }] }] }))
  assert.equal(wire.requests.length, 2)
  for (const sent of wire.requests) {
    // the SDK sends the key as the request's credential (Authorization: Bearer …)
    assert.equal(sent.headers.authorization, `Bearer ${KEY}`)
    const { authorization: _key, ...others } = sent.headers
    assert.equal(JSON.stringify(others).includes(KEY), false, 'no other header')
    assert.equal(sent.url.includes(KEY), false, 'not in the address')
    assert.equal(JSON.stringify(sent.body).includes(KEY), false, 'not in the body: no message, no tool answer')
    // and the address is Anthropic's own, whatever the environment says
    assert.equal(new URL(sent.url).origin, 'https://api.anthropic.com')
  }
})

test('research is the provider\'s own web search and web fetch, only when asked for and only where the model has them', async () => {
  const { wire, ctx } = await setup([{ text: 'a' }, { text: 'b' }, { text: 'c' }, { text: 'd' }])
  await turn(ctx, request({ research: true }))
  assert.deepEqual(wire.requests[0].body.tools.slice(1), [
    { type: 'web_search_20260209', name: 'web_search', max_uses: 8 },
    { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 8, citations: { enabled: true }, max_content_tokens: 40000 }
  ])
  // without research: the app's tools and nothing else
  await turn(ctx, request({ research: false }))
  assert.equal(wire.requests[1].body.tools.length, 1)
  // an older model takes the basic web tools, has no fallback of the provider's, and its own length limit
  await turn(ctx, request({ research: true, model: 'claude-haiku-4-5-20251001' }))
  const old = wire.requests[2]
  assert.deepEqual(old.body.tools.slice(1).map((t) => t.type), ['web_search_20250305', 'web_fetch_20250910'])
  assert.equal('fallbacks' in old.body, false)
  assert.equal(old.headers['anthropic-beta'], undefined)
  assert.equal(old.body.max_tokens, 64000)
  // a model whose list says it cannot search the web is sent no web tools
  const noWeb = { ...ctx, models: ctx.models.map((m) => (m.id === 'claude-opus-5-5' ? { ...m, abilities: { ...m.abilities, webResearch: false } } : m)) }
  await turn(noWeb, request({ research: true }))
  assert.equal(wire.requests[3].body.tools.length, 1)
})

test('what the person hands over: a PDF and an image before the text', async () => {
  const { wire, ctx } = await setup([{ text: 'Gelesen.' }])
  await turn(ctx, request({ messages: [{ role: 'user', parts: [
    { type: 'text', text: 'Was verlangt das Gerät?' },
    { type: 'image', mediaType: 'image/png', dataBase64: 'aW1hZ2U=' },
    { type: 'pdf', dataBase64: 'cGRm', name: 'Musterofen.pdf' }
  ] }] }))
  assert.deepEqual(wire.requests[0].body.messages[0].content, [
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'cGRm' }, title: 'Musterofen.pdf' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aW1hZ2U=' } },
    { type: 'text', text: 'Was verlangt das Gerät?' }
  ])
})

test('an answer goes back as it came; its thinking only while the start is the one it was written after', async () => {
  const script = [{ thinking: 'sig-1', text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' }, id: 'toolu_a' }, { name: 'count_parts', input: { assembly: 'Sockel' }, id: 'toolu_b' }] }, { text: 'Vier.' }, { text: 'Fünf.' }]
  const { wire, ctx } = await setup(script)
  const first = await turn(ctx, request())
  assert.deepEqual(first.message.toolCalls, [{ id: 'toolu_a', name: 'count_parts', input: { assembly: 'Musterregal' } }, { id: 'toolu_b', name: 'count_parts', input: { assembly: 'Sockel' } }])
  const answers = { role: 'tool', answers: [{ callId: 'toolu_a', name: 'count_parts', ok: true, text: '4 parts' }, { callId: 'toolu_b', name: 'count_parts', ok: false, text: 'There is no assembly "Sockel".' }] }
  const history = [ask('Wie viele Teile hat das Musterregal?'), first.message, answers]
  await turn(ctx, request({ messages: history }))
  const back = wire.requests[1].body.messages
  // block for block: the thinking with its signature, the text, both tool calls
  assert.deepEqual(back[1].content.map((b) => b.type), ['thinking', 'text', 'tool_use', 'tool_use'])
  assert.equal(back[1].content[0].signature, 'sig-1')
  // every answer of the two calls in one message, the failed one marked as an error
  assert.deepEqual(back[2], { role: 'user', content: [
    { type: 'tool_result', tool_use_id: 'toolu_a', is_error: false, content: [{ type: 'text', text: '4 parts' }] },
    { type: 'tool_result', tool_use_id: 'toolu_b', is_error: true, content: [{ type: 'text', text: 'There is no assembly "Sockel".' }] }
  ] })
  // the project changed since: the start is another, so the thinking of the earlier answer is left out, nothing else
  await turn(ctx, request({ system: { ...SYSTEM, changing: 'Projekt: Musterregal, 5 Teile.' }, messages: [...history, ask('Und jetzt?')] }))
  assert.deepEqual(wire.requests[2].body.messages[1].content.map((b) => b.type), ['text', 'tool_use', 'tool_use'])
  // an answer kept between starts (without what the module keeps beside it) is built again from text and calls
  const kept = { role: 'assistant', text: first.message.text, toolCalls: first.message.toolCalls, sources: [] }
  const again = anthropicRequestParts.toMessages(request({ messages: [ask('a'), kept, answers] }), 'x')
  assert.deepEqual(again[1].content.map((b) => b.type), ['text', 'tool_use', 'tool_use'])
})

test('after a switch of models inside an answer, what the declining model wrote goes back without its thinking and its tool calls', () => {
  const content = [
    { type: 'thinking', thinking: '', signature: 'a' },
    { type: 'text', text: 'Teil' },
    { type: 'tool_use', id: 'toolu_old', name: 'count_parts', input: {} },
    { type: 'server_tool_use', id: 'srv_open', name: 'web_search', input: { query: 'x' } },
    { type: 'server_tool_use', id: 'srv_done', name: 'web_search', input: { query: 'y' } },
    { type: 'web_search_tool_result', tool_use_id: 'srv_done', content: [] },
    { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' }, trigger: { type: 'refusal' } },
    { type: 'thinking', thinking: '', signature: 'b' },
    { type: 'text', text: 'antwort' },
    { type: 'tool_use', id: 'toolu_new', name: 'count_parts', input: {} }
  ]
  const back = anthropicRequestParts.echo(content, true)
  assert.deepEqual(back.map((b) => b.id ?? b.tool_use_id ?? b.signature ?? b.type), ['text', 'srv_done', 'srv_done', 'fallback', 'b', 'text', 'toolu_new'])
  // the call that went back without its block gets no answer either
  const start = anthropicRequestParts.startMark(request())
  const messages = anthropicRequestParts.toMessages(request({ messages: [ask('a'), { role: 'assistant', text: 'Teilantwort', toolCalls: [{ id: 'toolu_new', name: 'count_parts', input: {} }], sources: [], opaque: { provider: 'anthropic', data: { content, start } } },
    { role: 'tool', answers: [{ callId: 'toolu_old', name: 'count_parts', ok: true, text: 'alt' }, { callId: 'toolu_new', name: 'count_parts', ok: true, text: 'neu' }] }] }), start)
  assert.deepEqual(messages[2].content.map((b) => b.tool_use_id), ['toolu_new'])
})

test('a declined request is a refusal and no answer; a paused turn is sent again as it came', async () => {
  const refused = await setup([{ text: 'Teil', stop: 'refusal', refusal: { category: 'cyber', explanation: 'declined by a classifier' }, toolCalls: [{ name: 'count_parts', input: { assembly: 'x' } }] }])
  const events = []
  const result = await turn(refused.ctx, request(), events)
  assert.equal(result.stop, 'refusal')
  assert.deepEqual(result.refusal, { category: 'cyber', explanation: 'declined by a classifier' })
  assert.deepEqual(result.message.toolCalls, [], 'a refusal can cut a tool call off: none of them counts')
  assert.equal(events.some((e) => e.type === 'tool-call'), false)
  // the loop takes nothing of it into the conversation
  const model = refused.ctx.models[0]
  const again = await setup([{ text: 'Teil', stop: 'refusal', refusal: { category: null, explanation: null } }])
  const run = await runAssistant({ transport: { send: (req, on, signal) => anthropic.runTurn(again.ctx, req, on, signal ?? new AbortController().signal) }, provider: 'anthropic', model, system: SYSTEM, history: [ask('x')], tools: [], research: false, limits: { spendUsd: null, tokens: null }, spent: NO_USAGE })
  assert.equal(run.end, 'refusal')
  assert.deepEqual(run.added, [])
  assert.equal(run.usage.inputTokens, 1000, 'what the declined request used is counted')

  // a long turn of the provider's own tools is paused: the same conversation with the answer so far goes out again
  const paused = await setup([{ stop: 'paused', research: [{ action: 'search', query: 'Nische Backofen' }], sources: [{ url: 'https://example.org/ofen', title: 'Backofen einbauen', passage: 'Die Nische ist 560 mm breit.' }] }, { text: 'Fertig.' }])
  const seen = []
  const run2 = await runAssistant({ transport: { send: (req, on, signal) => anthropic.runTurn(paused.ctx, req, on, signal ?? new AbortController().signal) }, provider: 'anthropic', model, system: SYSTEM, history: [ask('Recherchiere.')], tools: [], research: true, limits: { spendUsd: null, tokens: null }, spent: NO_USAGE, onEvent: (e) => seen.push(e) })
  assert.equal(run2.end, 'end')
  assert.equal(paused.wire.requests.length, 2)
  assert.deepEqual(paused.wire.requests[1].body.messages.map((m) => m.role), ['user', 'assistant'], 'no word is added: the provider goes on where it stopped')
  // (the answer so far had no text yet: a block of text without text does not go back)
  assert.deepEqual(paused.wire.requests[1].body.messages[1].content.map((b) => b.type), ['server_tool_use', 'web_search_tool_result'])
  // every search is shown, and a statement from the web carries its address, title and passage
  assert.deepEqual(seen.find((e) => e.type === 'research'), { type: 'research', action: 'search', query: 'Nische Backofen' })
  // … and the day it was read, which the conversation loop adds where the provider gives none (spec 11 part 5)
  const shown = seen.find((e) => e.type === 'source').source
  assert.match(shown.readAt, /^\d{4}-\d{2}-\d{2}T/)
  assert.deepEqual(shown, { url: 'https://example.org/ofen', title: 'Backofen einbauen', passage: 'Die Nische ist 560 mm breit.', readAt: shown.readAt })
  assert.deepEqual(run2.added[0].sources, [shown], 'the conversation keeps the source as it was shown, with the same day')
})

test('a failure is said by its kind, with the provider\'s own words', async () => {
  const cases = [[401, 'key-refused'], [403, 'not-allowed'], [404, 'not-found'], [400, 'bad-request'], [413, 'too-large'], [429, 'rate-limit'], [529, 'overloaded'], [500, 'provider']]
  for (const [status, kind] of cases) {
    const { ctx, wire } = await setup([])
    // the provider says that asking again is of no use, so the SDK does not wait and try again
    const fetch = async (input, init) => {
      const res = await wire.fetch(input, init)
      return new URL(typeof input === 'string' ? input : input.url).pathname === '/v1/messages'
        ? new Response(JSON.stringify({ type: 'error', error: { type: 'api_error', message: `nein (${status})` } }), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } })
        : res
    }
    await assert.rejects(turn({ ...ctx, fetch }, request()), (err) => err instanceof ProviderError && err.kind === kind && err.status === status && err.message.includes(`nein (${status})`), `${status}`)
  }
  // a key the provider does not take is said when the models are listed, too
  const refuse = async () => new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } })
  await assert.rejects(anthropic.listModels({ apiKey: KEY, fetch: refuse, browser: false, models: [] }), (err) => err.kind === 'key-refused' && /invalid x-api-key/.test(err.message))
})

test('an abort ends the answer with what came; a broken stream is asked for again from its beginning', async () => {
  const { ctx } = await setup([{ text: 'Teilantwort', hang: true }])
  const controller = new AbortController()
  const events = []
  const running = anthropic.runTurn(ctx, request(), (e) => { events.push(e); if (e.type === 'text') setTimeout(() => controller.abort(), 0) }, controller.signal)
  const stopped = await running
  assert.equal(stopped.stop, 'aborted')
  assert.equal(stopped.message.text, 'Teilantwort'.slice(0, stopped.message.text.length))
  assert.ok(stopped.message.text.length > 0)
  assert.deepEqual(stopped.message.toolCalls, [])
  assert.equal(stopped.usage.inputTokens, 1000, 'what the request used is said as far as it is known')

  // the first answer breaks off in the middle of its stream; the same request is asked again, and what came is dropped
  let calls = 0
  const breaking = (inner) => async (input, init) => {
    if (new URL(typeof input === 'string' ? input : input.url).pathname !== '/v1/messages' || calls++ > 0) return inner(input, init)
    const encoder = new TextEncoder()
    const start = anthropicEvents({ text: 'Falscher Anfang' }, 'claude-opus-5-5', 1).slice(0, 3)
    // its first pieces arrive, then the connection breaks
    return new Response(new ReadableStream({ pull(c) { const e = start.shift(); if (e) c.enqueue(encoder.encode(e)); else c.error(new Error('socket hang up')) } }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  const broken = await setup([{ text: 'Richtige Antwort.' }], { fetch: breaking })
  const seen = []
  const result = await turn(broken.ctx, request(), seen)
  assert.equal(result.message.text, 'Richtige Antwort.')
  const restart = seen.findIndex((e) => e.type === 'restart')
  assert.ok(restart > 0, 'the window is told to drop what came')
  assert.equal(seen.slice(restart + 1).filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'Richtige Antwort.')
})

test('the cost follows from the published prices: what was reused, what was written to be reused, and each web search', async () => {
  const { ctx } = await setup([{ text: 'Gesucht.', usage: { inputTokens: 5000, cachedInputTokens: 4000, cacheWriteTokens: 500, outputTokens: 200, webSearches: 2 } }])
  const { usage } = await turn(ctx, request({ research: true }))
  assert.deepEqual({ ...usage, costUsd: undefined }, { inputTokens: 5000, outputTokens: 200, cachedInputTokens: 4000, cacheWriteTokens: 500, webSearches: 2, costUsd: undefined, costFrom: 'price-list' })
  // Opus 5.5: 500 plain at 4, 4000 reused at 0.20, 500 written at 5, 200 out at 20 dollars per million; 2 searches at a cent
  assert.ok(Math.abs(usage.costUsd - ((500 * 4 + 4000 * 0.2 + 500 * 5 + 200 * 20) / 1e6 + 0.02)) < 1e-12)
  // a model the table does not name has no cost: said as not known, never as nothing
  const { ctx: other } = await setup([{ text: 'x' }])
  const unknown = await turn(other, request({ model: 'claude-next-9' }))
  assert.equal(unknown.usage.costUsd, null)
  assert.equal(unknown.usage.costFrom, null)
  assert.equal(unknown.usage.inputTokens, 1000)
})

test('Anthropic\'s prices have one place, with their source and the day they were read', () => {
  assert.match(ANTHROPIC_PRICES_SOURCE, /^https:\/\/platform\.claude\.com\/docs\/.*pricing$/)
  assert.match(ANTHROPIC_PRICES_AS_OF, /^\d{4}-\d{2}-\d{2}$/)
  const opus = anthropicPrice('claude-opus-5-5')
  assert.deepEqual(opus, { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, webSearch: 0.01, source: ANTHROPIC_PRICES_SOURCE, asOf: ANTHROPIC_PRICES_AS_OF })
  // a dated id is its model; an id the table does not name has no price
  assert.equal(anthropicPrice('claude-haiku-4-5-20251001').input, 1)
  assert.equal(anthropicPrice('claude-opus-9'), null)
  assert.equal(anthropicPrice('gpt-x'), null)
  // priced by the length of the prompt: over 100,000 tokens the whole request costs the higher prices
  const haiku = anthropicPrice('claude-haiku-5-5')
  const used = (inputTokens) => ({ inputTokens, outputTokens: 1000, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0 })
  assert.ok(Math.abs(costAt(haiku, used(100_000)) - (100_000 * 0.1 + 1000 * 0.5) / 1e6) < 1e-12)
  assert.ok(Math.abs(costAt(haiku, used(100_001)) - (100_001 * 0.5 + 1000 * 2.5) / 1e6) < 1e-12)
  // every row is a price: input below output, a read from the cache below input, a write above it
  for (const id of anthropicPricedModels()) {
    const p = anthropicPrice(id)
    assert.ok(p.input > 0 && p.output > p.input && p.cacheRead < p.input && p.cacheWrite > p.input, id)
  }
  assert.ok(anthropicPricedModels().includes('claude-opus-5-5'))
})
