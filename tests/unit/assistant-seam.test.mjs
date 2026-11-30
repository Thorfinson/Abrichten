// The seam between the assistant and a provider (spec 11, part 1, acceptance criterion 1; decision 0345): the same
// conversation with tools runs through each provider's module, and comes out the same. The stand-in provider speaks
// the seam from a script; the script is also played in each real provider's own wire format (assistant-wire.mjs), so
// Anthropic's module (the official SDK), OpenRouter's, Google's, OpenAI's and the custom endpoint's run as against
// their hosts. No request leaves the machine and no key is real.
//  - text, tool calls, tool answers, sources and usage are the same through every module;
//  - a tool's input that does not fit its schema, a tool that is not there, an input that is no JSON and a tool that
//    fails are each answered as an error and the conversation goes on; several calls of one answer are answered in
//    one message;
//  - a model without tool calls is refused for the assistant, in words, before anything is sent; so is a model the
//    provider's list does not name;
//  - what a model can do is said per model, and what is missing in words.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { anthropicWire, chatWire, googleWire, openaiWire } from './assistant-wire.mjs'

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
const { runAssistant } = await import('../../src/renderer/src/assistant/loop.ts')
const { assistantRefusal, modelNotes, canDo } = await import('../../src/renderer/src/assistant/modelUse.ts')
const { NO_USAGE } = await import('../../src/shared/assistant/seam.ts')
const { PROVIDERS, startModel, startModelInfo, providersOffered } = await import('../../src/shared/assistant/providers.ts')
const { STAND_IN_MODELS } = await import('../../src/shared/assistant/standIn.ts')

const KEY = 'sk-test-0123456789-invented'
const en = JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8'))
const de = JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8'))
const word = (words, key) => key.split('.').reduce((o, k) => o?.[k], words)

/** The assistant's tools of this test: one that counts the parts of an invented piece, one that always fails */
const tools = () => {
  const calls = []
  return {
    calls,
    list: [
      { name: 'count_parts', kind: 'read', description: 'Counts the parts of an assembly.',
        inputSchema: { type: 'object', additionalProperties: false, required: ['assembly'], properties: { assembly: { type: 'string', minLength: 1 }, ticked: { type: 'boolean' } } },
        run: async (input) => { calls.push(input); return { ok: true, text: `Musterregal: 4 parts (asked for ${input.assembly})` } } },
      { name: 'break', kind: 'read', description: 'Fails.', inputSchema: { type: 'object', additionalProperties: false, properties: {} }, run: async () => { throw new Error('kaputt') } }
    ]
  }
}

/** The conversation: the assistant asks a tool twice in one answer, once with an input the schema refuses, then answers */
const SCRIPT = [
  { text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }, { name: 'count_parts', input: { assembly: 7 } }], usage: { inputTokens: 1200, outputTokens: 80 } },
  { text: 'Es sind 4 Teile.', sources: [{ url: 'https://example.org/regal', title: 'Regale bauen', passage: 'Ein Regal hat Seiten und Böden.' }], usage: { inputTokens: 1500, outputTokens: 60 } }
]
const QUESTION = { role: 'user', parts: [{ type: 'text', text: 'Wie viele Teile hat das Musterregal?' }] }
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal.' }

async function through(provider, model, wire, endpoint) {
  const keys = memoryKeyStore('session')
  const host = createAssistantHost({ keys, desktop: true, ...(wire ? { fetch: wire.fetch } : {}), ...(endpoint ? { endpoint: { get: async () => endpoint, set: async () => {} } } : {}) })
  const transport = transportOver(directChannel(host))
  if (provider === 'stand-in') await transport.standIn(SCRIPT)
  else await transport.setKey(provider, KEY)
  const models = await transport.models(provider)
  const t = tools()
  const events = []
  const run = await runAssistant({
    transport, provider, model: models.find((m) => m.id === model) ?? null, system: SYSTEM, history: [QUESTION], tools: t.list, research: false,
    limits: { spendUsd: null, tokens: 1_000_000 }, spent: NO_USAGE, onEvent: (e) => events.push(e)
  })
  return { run, events, t, models, transport }
}

/** What a run added to the conversation, without what is a provider's own (its ids, what it keeps beside an answer) */
const plain = (added) => added.map((m) => m.role === 'assistant'
  ? { role: m.role, text: m.text, calls: m.toolCalls.map((c) => ({ name: c.name, input: c.input })), sources: m.sources.map(({ url, title, passage }) => ({ url, title, passage })) }
  : { role: m.role, answers: m.answers.map((a) => ({ name: a.name, ok: a.ok, text: a.text })) })

test('the same conversation with tools runs through each provider\'s module and comes out the same', async () => {
  const standIn = await through('stand-in', 'stand-in/tools')
  assert.equal(standIn.run.end, 'end')
  const expected = plain(standIn.run.added)
  assert.deepEqual(expected, [
    { role: 'assistant', text: 'Ich sehe nach.', calls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }, { name: 'count_parts', input: { assembly: 7 } }], sources: [] },
    // both calls answered together: the one that ran, and the one the schema refused
    { role: 'tool', answers: [
      { name: 'count_parts', ok: true, text: 'Musterregal: 4 parts (asked for Musterregal)' },
      { name: 'count_parts', ok: false, text: 'The input does not fit the tool\'s schema, so the tool was not run:\n- input.assembly: is integer, must be string' }
    ] },
    { role: 'assistant', text: 'Es sind 4 Teile.', calls: [], sources: [{ url: 'https://example.org/regal', title: 'Regale bauen', passage: 'Ein Regal hat Seiten und Böden.' }] }
  ])
  assert.deepEqual(standIn.t.calls, [{ assembly: 'Musterregal' }], 'the tool ran once: only on the input its schema allows')
  assert.equal(standIn.events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'Ich sehe nach.Es sind 4 Teile.')

  const cases = [
    ['anthropic', 'claude-opus-5-5', anthropicWire(SCRIPT)],
    ['openrouter', 'anthropic/claude-opus-5.5', chatWire(SCRIPT)],
    ['google', 'gemini-4-neon', googleWire(SCRIPT)],
    ['openai', 'gpt-6.2-sol', openaiWire(SCRIPT)],
    ['custom', 'muster/plain-1', chatWire(SCRIPT, { cost: false }), 'http://localhost:11434/v1']
  ]
  for (const [provider, model, wire, endpoint] of cases) {
    const got = await through(provider, model, wire, endpoint)
    assert.equal(got.run.end, 'end', `${provider}: ${got.run.error?.message ?? ''}`)
    assert.deepEqual(plain(got.run.added), expected, provider)
    assert.deepEqual(got.t.calls, [{ assembly: 'Musterregal' }], provider)
    // streamed: the text came in pieces, the tool calls and the source as events
    assert.equal(got.events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'Ich sehe nach.Es sind 4 Teile.', provider)
    assert.deepEqual(got.events.filter((e) => e.type === 'tool-call').map((e) => e.call.name), ['count_parts', 'count_parts'], provider)
    assert.deepEqual(got.events.filter((e) => e.type === 'source').map((e) => e.source.url), ['https://example.org/regal'], provider)
    // usage: the tokens of both requests
    assert.equal(got.run.usage.inputTokens, 2700, provider)
    assert.equal(got.run.usage.outputTokens, 140, provider)
    // two requests for answers: the second carries the first answer and both tool answers
    const asked = wire.requests.filter((r) => r.method === 'POST')
    assert.equal(asked.length, 2, provider)
    assert.match(JSON.stringify(asked[1].body), /Musterregal: 4 parts/, provider)
    assert.match(JSON.stringify(asked[1].body), /does not fit the tool's schema/, provider)
  }
})

test('the cost of an answer: reported by the provider, from the published prices, or not known', async () => {
  // Anthropic reports tokens: Opus 5.5 at 4 and 20 dollars per million tokens (prices.ts)
  const a = await through('anthropic', 'claude-opus-5-5', anthropicWire(SCRIPT))
  assert.equal(a.run.usage.costFrom, 'price-list')
  assert.ok(Math.abs(a.run.usage.costUsd - (2700 * 4 + 140 * 20) / 1e6) < 1e-12)
  // OpenRouter reports the cost itself (the recorded answers: 2 and 10 dollars per million tokens)
  const o = await through('openrouter', 'anthropic/claude-opus-5.5', chatWire(SCRIPT))
  assert.equal(o.run.usage.costFrom, 'provider')
  assert.ok(Math.abs(o.run.usage.costUsd - (2700 * 2 + 140 * 10) / 1e6) < 1e-12)
  // a custom endpoint: no price, so no cost; the tokens are still said
  const c = await through('custom', 'muster/plain-1', chatWire(SCRIPT, { cost: false }), 'http://localhost:11434/v1')
  assert.equal(c.run.usage.costUsd, null)
  assert.equal(c.run.usage.costFrom, null)
  assert.equal(c.run.usage.inputTokens + c.run.usage.outputTokens, 2840)
  // Google and OpenAI: their answers say tokens, and their lists no price, so the cost is not known either
  for (const [provider, model, wire] of [['google', 'gemini-4-neon', googleWire(SCRIPT)], ['openai', 'gpt-6.2-sol', openaiWire(SCRIPT)]]) {
    const got = await through(provider, model, wire)
    assert.equal(got.run.usage.costUsd, null, provider)
    assert.equal(got.run.usage.costFrom, null, provider)
    assert.equal(got.run.usage.inputTokens + got.run.usage.outputTokens, 2840, provider)
  }
})

test('a tool that is not there, an input that is no JSON and a tool that fails are answered as errors, not dropped', async () => {
  const script = [
    { toolCalls: [{ name: 'no_such_tool', input: {} }, { name: 'count_parts', input: null, invalid: '{"assembly": "Muster' }, { name: 'break', input: {} }] },
    { text: 'Verstanden.' }
  ]
  for (const [provider, model, wire] of [['stand-in', 'stand-in/tools', null], ['anthropic', 'claude-opus-5-5', anthropicWire(script)], ['openrouter', 'anthropic/claude-opus-5.5', chatWire(script)], ['google', 'gemini-4-neon', googleWire(script)], ['openai', 'gpt-6.2-sol', openaiWire(script)]]) {
    const keys = memoryKeyStore('session')
    const host = createAssistantHost({ keys, desktop: true, ...(wire ? { fetch: wire.fetch } : {}) })
    const transport = transportOver(directChannel(host))
    if (provider === 'stand-in') await transport.standIn(script); else await transport.setKey(provider, KEY)
    const models = await transport.models(provider)
    const t = tools()
    // (a limit in tokens: Google and OpenAI list no price, and nothing is sent to such a model without one)
    const run = await runAssistant({ transport, provider, model: models.find((m) => m.id === model), system: SYSTEM, history: [QUESTION], tools: t.list, research: false, limits: { spendUsd: null, tokens: 1_000_000 }, spent: NO_USAGE })
    // Anthropic's SDK reads a broken input leniently and hands over what it could read; the schema then refuses it.
    // The other two hand the text over as it came. Either way the tool did not run and the call is answered.
    if (provider === 'anthropic' && run.end === 'error') { assert.fail(run.error.message) }
    assert.equal(run.end, 'end', provider)
    const answers = run.added.find((m) => m.role === 'tool').answers
    assert.equal(answers.length, 3, provider)
    assert.deepEqual(answers.map((a) => a.ok), [false, false, false], provider)
    assert.equal(answers[0].text, 'There is no tool "no_such_tool". The tools are: count_parts, break.', provider)
    assert.match(answers[1].text, provider === 'anthropic' ? /does not fit the tool's schema|INVALID_JSON/ : /^\{"INVALID_JSON":"\{\\"assembly\\": \\"Muster"\}$/, provider)
    assert.equal(answers[2].text, 'The tool failed: kaputt', provider)
    assert.deepEqual(t.calls, [], provider)
    assert.equal(run.added.at(-1).text, 'Verstanden.', provider)
  }
})

test('a model without tool calls is refused for the assistant in words, before anything is sent', async () => {
  const wire = chatWire(SCRIPT)
  const host = createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: wire.fetch })
  const transport = transportOver(directChannel(host))
  await transport.setKey('openrouter', KEY)
  const models = await transport.models('openrouter')
  const plainModel = models.find((m) => m.id === 'muster/plain-1')
  assert.equal(plainModel.abilities.tools, false, 'the provider\'s list says it: no "tools" among what the model takes')
  assert.equal(assistantRefusal(plainModel), 'ai.model.noTools')
  assert.equal(word(en, 'ai.model.noTools'), 'This model cannot call tools. The assistant works through its tools, so it cannot be used with this model.')
  assert.equal(word(de, 'ai.model.noTools'), 'Dieses Modell kann keine Werkzeuge aufrufen. Der Assistent arbeitet über seine Werkzeuge, deshalb ist er mit diesem Modell nicht nutzbar.')
  const before = wire.requests.length
  const run = await runAssistant({ transport, provider: 'openrouter', model: plainModel, system: SYSTEM, history: [QUESTION], tools: tools().list, research: false, limits: { spendUsd: 5, tokens: null }, spent: NO_USAGE })
  assert.equal(run.end, 'model-refused')
  assert.equal(run.reason, 'ai.model.noTools')
  assert.deepEqual(run.added, [])
  assert.equal(wire.requests.length, before, 'nothing was sent')
  // a model the list does not name: the app knows nothing of it
  const unknown = await runAssistant({ transport, provider: 'openrouter', model: null, system: SYSTEM, history: [QUESTION], tools: [], research: false, limits: { spendUsd: 5, tokens: null }, spent: NO_USAGE })
  assert.equal(unknown.reason, 'ai.model.notListed')
  assert.equal(wire.requests.length, before)
  // the stand-in has such a model too, for the window's tests
  assert.equal(assistantRefusal(STAND_IN_MODELS.find((m) => m.id === 'stand-in/no-tools')), 'ai.model.noTools')
  assert.equal(assistantRefusal(STAND_IN_MODELS.find((m) => m.id === 'stand-in/tools')), null)
})

test('what a model can do is said per model, and what is missing in words', async () => {
  const noResearch = STAND_IN_MODELS.find((m) => m.id === 'stand-in/no-research')
  assert.equal(canDo(noResearch, 'research'), 'no')
  assert.deepEqual(modelNotes(noResearch), ['ai.model.noResearch'])
  assert.equal(word(en, 'ai.model.noResearch'), 'This model cannot search the web. Research is not available with it.')
  assert.equal(word(de, 'ai.model.noResearch'), 'Dieses Modell kann nicht im Web suchen. Recherche ist mit ihm nicht verfügbar.')
  assert.deepEqual(modelNotes(STAND_IN_MODELS.find((m) => m.id === 'stand-in/no-pictures')), ['ai.model.noImages', 'ai.model.noPdf'])
  assert.deepEqual(modelNotes(STAND_IN_MODELS.find((m) => m.id === 'stand-in/no-price')), ['ai.model.noPrice'])
  assert.deepEqual(modelNotes(STAND_IN_MODELS.find((m) => m.id === 'stand-in/tools')), [])
  // a custom endpoint says nothing of its models: every ability is "not known", never "can"
  const host = createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: chatWire([]).fetch, endpoint: { get: async () => 'http://127.0.0.1:8080/v1', set: async () => {} } })
  const [own] = await transportOver(directChannel(host)).models('custom')
  assert.equal(canDo(own, 'assistant'), 'unknown')
  assert.equal(assistantRefusal(own), null, 'used, and said to be not known')
  assert.deepEqual(modelNotes(own), ['ai.model.toolsUnknown', 'ai.model.noResearch', 'ai.model.imagesUnknown', 'ai.model.pdfUnknown', 'ai.model.noPrice'])
  // every sentence exists in both languages
  for (const key of ['notListed', 'noTools', 'toolsUnknown', 'noResearch', 'researchUnknown', 'noImages', 'imagesUnknown', 'noPdf', 'pdfUnknown', 'noCachedStart', 'noPrice']) {
    assert.equal(typeof word(en, `ai.model.${key}`), 'string', key)
    assert.equal(typeof word(de, `ai.model.${key}`), 'string', key)
  }
})

test('each provider lists its models, and starts with the model the owner named', async () => {
  // Anthropic: the fixed id, known before the list is read (no request is made before a key is entered)
  assert.equal(startModel('anthropic', []), 'claude-opus-5-5')
  assert.equal(startModelInfo('anthropic').price.input, 4)
  const a = createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: anthropicWire([]).fetch })
  const at = transportOver(directChannel(a))
  await at.setKey('anthropic', KEY)
  const anthropicModels = await at.models('anthropic')
  assert.deepEqual(anthropicModels.map((m) => m.id), ['claude-opus-5-5', 'claude-haiku-4-5-20251001', 'claude-next-9'])
  assert.equal(startModel('anthropic', anthropicModels), 'claude-opus-5-5')
  assert.deepEqual(anthropicModels[0].abilities, { tools: true, images: true, pdf: true, webResearch: true, cachedStart: true, reportsCost: false })
  assert.equal(anthropicModels[1].price.input, 1, 'a dated id is priced as its model')
  // a model the table has no price for: said as not known, never guessed
  assert.equal(anthropicModels[2].price, null)
  assert.equal(anthropicModels[2].abilities.images, null)
  // OpenRouter: found in its list by name, never one of its variants
  const o = createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: chatWire([]).fetch })
  const ot = transportOver(directChannel(o))
  assert.equal(startModel('openrouter', []), null, 'not known before the list is read')
  await ot.setKey('openrouter', KEY)
  const routerModels = await ot.models('openrouter')
  assert.equal(startModel('openrouter', routerModels), 'anthropic/claude-opus-5.5')
  const opus = routerModels.find((m) => m.id === 'anthropic/claude-opus-5.5')
  assert.deepEqual(opus.abilities, { tools: true, images: true, pdf: true, webResearch: true, cachedStart: true, reportsCost: true })
  assert.deepEqual({ input: opus.price.input, output: opus.price.output, cacheRead: opus.price.cacheRead }, { input: 4, output: 20, cacheRead: 0.2 })
  // a router that picks a model per request has no fixed price
  assert.equal(routerModels.find((m) => m.id === 'muster/auto').price, null)
  // Google and OpenAI: not known before the list is read, then found in it by the name the owner gave
  for (const [provider, wire, id] of [['google', googleWire([]), 'gemini-4-neon'], ['openai', openaiWire([]), 'gpt-6.2-sol']]) {
    assert.equal(startModel(provider, []), null, provider)
    assert.equal(startModelInfo(provider), null, provider)
    const t = transportOver(directChannel(createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: wire.fetch })))
    await t.setKey(provider, KEY)
    const listed = await t.models(provider)
    assert.equal(startModel(provider, listed), id, provider)
    // what the list does not say is not known, never "can"; research is not built for them
    assert.deepEqual(listed.find((m) => m.id === id).abilities, { tools: null, images: null, pdf: null, webResearch: false, cachedStart: null, reportsCost: false }, provider)
    assert.equal(listed.find((m) => m.id === id).price, null, provider)
  }
  // the providers a person may choose: all in the desktop app, on the web page those whose host takes a browser
  assert.deepEqual(providersOffered(false), ['anthropic', 'openrouter', 'google', 'openai', 'custom'])
  assert.deepEqual(providersOffered(true), ['anthropic', 'openrouter', 'google', 'openai'])
  assert.deepEqual(PROVIDERS.filter((p) => !p.listed).map((p) => p.id), ['stand-in'], 'the stand-in is never offered to a person')
})
