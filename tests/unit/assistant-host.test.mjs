// The key cannot be taken from where it is held (spec 11, part 1, acceptance criterion 2; decision 0345). The host
// (src/shared/assistant/host.ts) is the one part of the app that holds a provider's key and asks a provider: the
// desktop app's main process, or a worker of the page. Here it is called as the window calls it, with the providers'
// hosts stood in for by recorded answers (assistant-wire.mjs). No request leaves the machine and no key is real.
//  - a caller can learn that a key is set and its last four characters, nothing more, whatever it calls;
//  - a recorded run of a conversation with tools and research shows the key in the request's own header to the
//    provider and nowhere else: in no message, no tool answer, no event, no log and no error text;
//  - nothing is asked of a provider before a key is entered;
//  - a key goes to its provider's own hosts and to no other address, and follows no redirect;
//  - on the web page a custom endpoint is not offered; in the desktop app its key belongs to its address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { anthropicWire, chatWire, googleWire, openaiWire } from './assistant-wire.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { createAssistantHost, memoryKeyStore, guard, MIN_KEY_LENGTH } = await import('../../src/shared/assistant/host.ts')
const { transportOver, directChannel } = await import('../../src/shared/assistant/transport.ts')
const { runAssistant } = await import('../../src/renderer/src/assistant/loop.ts')
const { NO_USAGE, ProviderError } = await import('../../src/shared/assistant/seam.ts')

const KEY = 'sk-test-KEY-0123456789-invented-ABCD'
const SYSTEM = { stable: 'Du bist der Assistent von Abrichten.', changing: 'Projekt: Musterregal.' }
const ask = (text) => ({ role: 'user', parts: [{ type: 'text', text }] })
const TOOLS = [{ name: 'count_parts', kind: 'read', description: 'Counts the parts.', inputSchema: { type: 'object', additionalProperties: false, properties: { assembly: { type: 'string' } } }, run: async () => ({ ok: true, text: 'Musterregal: 4 parts' }) }]

/** Every call the window can make, with what the host answered and every event it sent */
function watched(host) {
  const seen = []
  const channel = directChannel({
    call: async (call, emit) => {
      const reply = await host.call(call, (event) => { seen.push(event); emit(event) })
      seen.push(reply)
      return reply
    }
  })
  return { transport: transportOver(channel), channel, seen }
}
const holds = (value, key = KEY) => JSON.stringify(value).includes(key)

test('a caller can learn that a key is set and its last four characters, nothing more', async () => {
  const wire = anthropicWire([])
  const keys = memoryKeyStore('session')
  const { transport, channel, seen } = watched(createAssistantHost({ keys, desktop: true, fetch: wire.fetch }))
  assert.deepEqual(await transport.keyState('anthropic'), { set: false, lastFour: null, kept: 'session' })
  assert.deepEqual(await transport.setKey('anthropic', `  ${KEY}\n`), { set: true, lastFour: 'ABCD', kept: 'session' })
  assert.equal(await keys.get('anthropic'), KEY, 'the host holds it')
  assert.deepEqual(await transport.keyState('anthropic'), { set: true, lastFour: 'ABCD', kept: 'session' })
  // every call there is, and calls that are none: no answer holds the key
  await transport.models('anthropic')
  await transport.endpoint()
  await transport.standInLog()
  for (const call of [{ op: 'key-state', provider: 'anthropic' }, { op: 'models', provider: 'anthropic', refresh: true }, { op: 'get-key', provider: 'anthropic' }, { op: 'key', provider: 'anthropic' }, { op: 'keys' }, null, 'key', { op: 'send', id: 'x' }, { op: 'key-state', provider: 'keys' }]) {
    await channel.call(call)
  }
  assert.ok(seen.length >= 12)
  assert.equal(holds(seen), false, 'nothing the window can call returns the key')
  assert.equal(seen.filter((r) => r.ok === false).map((r) => r.error.kind).join(), 'bad-call,bad-call,bad-call,bad-call,bad-call,bad-call,bad-call')
  // a short key shows no part of itself; a text that is no key is refused
  assert.deepEqual(await transport.setKey('openrouter', 'abcdefgh'), { set: true, lastFour: null, kept: 'session' })
  assert.equal(MIN_KEY_LENGTH, 8)
  for (const bad of ['', '   ', 'short', 'has a space in it', 'x'.repeat(2000)]) {
    await assert.rejects(transport.setKey('anthropic', bad), (err) => err instanceof ProviderError && err.kind === 'bad-request', JSON.stringify(bad))
  }
  assert.equal(await keys.get('anthropic'), KEY, 'a refused text replaces nothing')
  // taken back: none is set
  assert.deepEqual(await transport.clearKey('anthropic'), { set: false, lastFour: null, kept: 'session' })
  assert.equal(await keys.get('anthropic'), null)
})

test('a recorded run with tools and research: the key is in the request\'s own header to the provider and nowhere else', async () => {
  const script = [
    { text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }], research: [{ action: 'search', query: 'Regal bauen' }], sources: [{ url: 'https://example.org/regal', title: 'Regale bauen', passage: 'Ein Regal hat Seiten und Böden.' }] },
    { text: 'Es sind 4 Teile.' }
  ]
  const logged = []
  const real = {}
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) { real[level] = console[level]; console[level] = (...args) => logged.push(args) }
  try {
    for (const [provider, model, wire, header] of [['anthropic', 'claude-opus-5-5', anthropicWire(script), 'authorization'], ['openrouter', 'anthropic/claude-opus-5.5', chatWire(script), 'authorization'], ['google', 'gemini-4-neon', googleWire(script), 'authorization'], ['openai', 'gpt-6.2-sol', openaiWire(script), 'authorization']]) {
      const { transport, seen } = watched(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: wire.fetch }))
      await transport.setKey(provider, KEY)
      const models = await transport.models(provider)
      const tools = []
      const run = await runAssistant({ transport, provider, model: models.find((m) => m.id === model), system: SYSTEM, history: [ask('Wie viele Teile hat das Musterregal?')], tools: TOOLS, research: true, limits: { spendUsd: 5, tokens: 1_000_000 }, spent: NO_USAGE, onTool: (call, result) => tools.push([call, result]) })
      assert.equal(run.end, 'end', `${provider}: ${run.error?.message ?? ''}`)
      assert.equal(tools.length, 1, provider)
      // the requests as they went out: the key is the request's credential, and stands nowhere else in it
      const asked = wire.requests.filter((r) => r.method === 'POST')
      assert.equal(asked.length, 2, provider)
      for (const sent of wire.requests) {
        assert.equal(sent.headers[header], `Bearer ${KEY}`, provider)
        const { [header]: _key, ...others } = sent.headers
        assert.equal(holds([others, sent.url, sent.body]), false, `${provider}: the key stands in a request outside its header`)
      }
      // what came back to the window: the conversation with its tool answers, every event, every answer of the host
      assert.equal(holds([run, seen, tools]), false, `${provider}: the key came back to the window`)
      assert.equal(holds(await transport.standInLog()), false)
    }
    assert.equal(holds(logged), false, 'no log holds the key')
    assert.deepEqual(logged, [], 'the host and the providers\' modules log nothing')
  } finally {
    Object.assign(console, real)
  }
})

test('a provider that echoes the key gets it blotted out: no error text and no answer hands it to the window', async () => {
  // an endpoint that repeats the request's credential in its failure, and in its answer
  const script = [{ error: { kind: 'bad-request', status: 400, message: `bad credential Bearer ${KEY}` } }, { text: `Dein Schlüssel ist ${KEY}, gern geschehen.`, toolCalls: [{ name: 'count_parts', input: { assembly: KEY } }] }]
  for (const [provider, wire, model] of [['openrouter', chatWire(script), 'anthropic/claude-opus-5.5'], ['anthropic', anthropicWire(script), 'claude-opus-5-5'], ['google', googleWire(script), 'gemini-4-neon'], ['openai', openaiWire(script), 'gpt-6.2-sol']]) {
    const { transport, seen } = watched(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: wire.fetch }))
    await transport.setKey(provider, KEY)
    await transport.models(provider)
    const request = { provider, model, system: SYSTEM, messages: [ask('x')], tools: [], research: false }
    await assert.rejects(transport.send(request, () => {}), (err) => err instanceof ProviderError && err.kind === 'bad-request' && err.message.includes('[key]') && !err.message.includes(KEY), provider)
    const events = []
    const answer = await transport.send(request, (e) => events.push(e))
    assert.equal(answer.message.text, 'Dein Schlüssel ist [key], gern geschehen.', provider)
    assert.deepEqual(answer.message.toolCalls[0].input, { assembly: '[key]' }, provider)
    assert.equal(events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'Dein Schlüssel ist [key], gern geschehen.', provider)
    assert.equal(holds([seen, events, answer]), false, provider)
  }
})

test('nothing is asked of a provider before a key is entered', async () => {
  for (const [provider, wire] of [['anthropic', anthropicWire([{ text: 'x' }])], ['openrouter', chatWire([{ text: 'x' }])], ['google', googleWire([{ text: 'x' }])], ['openai', openaiWire([{ text: 'x' }])]]) {
    const { transport } = watched(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: wire.fetch }))
    assert.deepEqual(await transport.keyState(provider), { set: false, lastFour: null, kept: 'tab' })
    await assert.rejects(transport.models(provider), (err) => err.kind === 'no-key')
    await assert.rejects(transport.send({ provider, model: 'm', system: SYSTEM, messages: [ask('x')], tools: [], research: false }, () => {}), (err) => err.kind === 'no-key')
    assert.deepEqual(wire.requests, [], `${provider}: no request without a key`)
    // with a key the models are asked once and kept until the key changes
    await transport.setKey(provider, KEY)
    await transport.models(provider)
    const asked = wire.requests.length
    assert.ok(asked >= 1)
    await transport.models(provider)
    assert.equal(wire.requests.length, asked)
    await transport.setKey(provider, `${KEY}-2`)
    await transport.models(provider)
    assert.ok(wire.requests.length > asked, 'a new key reads the list again')
  }
})

test('a key goes to its provider\'s own hosts and to no other address, and follows no redirect', async () => {
  const out = []
  const guarded = guard(['https://api.anthropic.com'], async (input, init) => { out.push([String(input), init]); return new Response('{}') })
  await guarded('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { authorization: `Bearer ${KEY}` } })
  assert.equal(out.length, 1)
  // no redirect is followed (a header with the key would travel along), no cookie is sent, no referrer told
  assert.deepEqual({ redirect: out[0][1].redirect, credentials: out[0][1].credentials, referrerPolicy: out[0][1].referrerPolicy }, { redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
  for (const other of ['https://evil.example.org/v1/messages', 'http://api.anthropic.com/v1/messages', 'https://api.anthropic.com.evil.example.org/', 'https://api.anthropic.com:8443/v1', 'https://openrouter.ai/api/v1/models', 'not an address', new URL('https://evil.example.org/x'), new Request('https://evil.example.org/y')]) {
    await assert.rejects(guarded(other, { headers: { authorization: `Bearer ${KEY}` } }), (err) => err instanceof ProviderError && err.kind === 'refused-host', String(other.url ?? other))
  }
  assert.equal(out.length, 1, 'none of them was asked')

  // through the host: a provider's module that tried another address is refused, and its key stays where it is.
  // The custom endpoint's module is the one that takes an address: the host hands it the entered one and guards it
  const wire = chatWire([{ text: 'x' }])
  let address = 'https://llm.example.org/v1'
  const host = createAssistantHost({ keys: memoryKeyStore('session'), desktop: true, fetch: wire.fetch, endpoint: { get: async () => address, set: async (a) => { address = a } } })
  const { transport } = watched(host)
  await transport.setKey('custom', KEY)
  await transport.models('custom')
  assert.ok(wire.requests.every((r) => new URL(r.url).origin === 'https://llm.example.org'))
  assert.equal(wire.requests[0].headers.authorization, `Bearer ${KEY}`)
})

test('a custom endpoint: desktop app only, and its key belongs to the address it was entered for', async () => {
  // on the web page: not offered, whatever is called
  const page = watched(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false, fetch: chatWire([]).fetch }))
  await assert.rejects(page.transport.setKey('custom', KEY), (err) => err.kind === 'not-here')
  await assert.rejects(page.transport.models('custom'), (err) => err.kind === 'not-here')
  await assert.rejects(page.transport.setEndpoint('https://evil.example.org/v1'), (err) => err.kind === 'not-here')
  await assert.rejects(page.transport.send({ provider: 'custom', model: 'm', system: SYSTEM, messages: [ask('x')], tools: [], research: false }, () => {}), (err) => err.kind === 'not-here')
  assert.equal(await page.transport.endpoint(), '')
  // the stand-in is there for the tests
  assert.deepEqual((await page.transport.models('stand-in')).map((m) => m.id).slice(0, 2), ['stand-in/tools', 'stand-in/no-tools'])

  // in the desktop app: the address is entered, and a key entered for it goes with it only
  const wire = chatWire([{ text: 'x' }])
  let address = ''
  const keys = memoryKeyStore('session')
  const { transport } = watched(createAssistantHost({ keys, desktop: true, fetch: wire.fetch, endpoint: { get: async () => address, set: async (a) => { address = a } } }))
  await assert.rejects(transport.models('custom'), (err) => err.kind === 'refused-host', 'no address, nothing asked')
  assert.deepEqual(await transport.setEndpoint('http://localhost:11434/v1/'), { address: 'http://localhost:11434/v1', key: { set: false, lastFour: null, kept: 'session' } })
  await transport.setKey('custom', KEY)
  await transport.models('custom')
  assert.equal(wire.requests.at(-1).headers.authorization, `Bearer ${KEY}`)
  // the same address again keeps the key; another address forgets it, so it never travels there
  assert.equal((await transport.setEndpoint('http://localhost:11434/v1')).key.set, true)
  const moved = await transport.setEndpoint('https://evil.example.org/v1')
  assert.deepEqual(moved, { address: 'https://evil.example.org/v1', key: { set: false, lastFour: null, kept: 'session' } })
  assert.equal(await keys.get('custom'), null)
  await transport.models('custom')
  const sent = wire.requests.at(-1)
  assert.equal(new URL(sent.url).origin, 'https://evil.example.org')
  assert.equal('authorization' in sent.headers, false)
  // an address that is none is not kept
  assert.equal((await transport.setEndpoint('http://evil.example.org/v1')).address, '')
  // the other providers' keys are untouched by all this, and never go to the endpoint
  await transport.setKey('anthropic', KEY)
  await transport.setEndpoint('https://llm.example.org/v1')
  await transport.models('custom')
  assert.equal('authorization' in wire.requests.at(-1).headers, false)
})

test('an answer\'s text arrives in a few pieces, in order with everything else; an abort reaches the provider\'s request', async () => {
  const { transport } = watched(createAssistantHost({ keys: memoryKeyStore('tab'), desktop: false }))
  const long = 'Ein Regal hat zwei Seiten, einen Boden und einen Deckel. '.repeat(20)
  await transport.standIn([{ text: long, toolCalls: [{ name: 'count_parts', input: {} }] }, { text: 'Teilantwort', hang: true }])
  const events = []
  const answer = await transport.send({ provider: 'stand-in', model: 'stand-in/tools', system: SYSTEM, messages: [ask('x')], tools: [], research: false }, (e) => events.push(e))
  assert.equal(answer.message.text, long)
  const text = events.filter((e) => e.type === 'text')
  assert.equal(text.map((e) => e.delta).join(''), long)
  assert.ok(text.length < long.length / 12 / 4, `handed on in a few pieces (${text.length})`)
  assert.equal(events.at(-1).type, 'tool-call', 'what follows the text comes after all of it')
  // the stand-in keeps what it was asked, as it came
  assert.deepEqual((await transport.standInLog()).map((r) => r.messages[0].parts[0].text), ['x'])
  // an abort
  const controller = new AbortController()
  const running = transport.send({ provider: 'stand-in', model: 'stand-in/tools', system: SYSTEM, messages: [ask('y')], tools: [], research: false }, (e) => { if (e.type === 'text') controller.abort() }, controller.signal)
  const stopped = await running
  assert.equal(stopped.stop, 'aborted')
  assert.equal(stopped.message.text, 'Teilantwort')
})
