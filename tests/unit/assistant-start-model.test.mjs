// The model a provider starts with (spec 11, "Settled by the owner"; decision 0368): the owner named it, and its
// exact id is the provider's list's. The app writes down no id of a model it finds by name: "Gemini Neon" at Google
// and "Sol 6.2" at OpenAI are looked for in the list as the words of the name, case and separators ignored.
//  - a name's words are found in a model's id or in its name, whatever stands between them; a word of several parts
//    ("6.2") must stand together;
//  - of several models that hold the name the plainest is taken: a dated or a special variant has more words;
//  - where the list names no such model, the first listed model that can call tools stands in, and the settings say
//    so; an ability the list does not state is never read as "can", so a list that says nothing leaves the choice to
//    the person, and the settings say that too;
//  - Anthropic and OpenRouter keep their rule: the fixed id, the listed name, and no stand-in.
// Every list here is invented.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { startChoice, startModel, providerInfo, PROVIDERS } = await import('../../src/shared/assistant/providers.ts')
const { modelNamed, wordsOf } = await import('../../src/shared/assistant/startModel.ts')
const { chosenModelId, chosenModel } = await import('../../src/renderer/src/assistant/models.ts')

/** A model as a list that says nothing of it gives it; `tools`: what the list says of tool calls */
const model = (id, name = id, tools = null) => ({ id, name, price: null, contextTokens: null, maxOutputTokens: null, abilities: { tools, images: null, pdf: null, webResearch: false, cachedStart: null, reportsCost: false } })
const SOL = ['sol', '6.2']
const NEON = ['gemini', 'neon']
const found = (name, ...ids) => modelNamed(name, ids.map((id) => (Array.isArray(id) ? model(...id) : model(id))))?.id

test('a name and an id are read as their words: case and separators do not count', () => {
  assert.deepEqual(wordsOf('Muster-6.2 Sol'), ['muster', '6', '2', 'sol'])
  assert.deepEqual(wordsOf('MUSTER_SOL6.2'), ['muster', 'sol', '6', '2'])
  assert.deepEqual(wordsOf('models/Gemini_4-NEON'), ['models', 'gemini', '4', 'neon'])
  assert.deepEqual(wordsOf(''), [])
  // the same model, however its id is written
  for (const id of ['muster-6.2-sol', 'MUSTER_SOL_6_2', 'muster/sol6.2', 'Muster Sol 6.2', 'sol-6-2', '6.2 SOL']) assert.equal(found(SOL, id), id, id)
  for (const id of ['gemini-4-neon', 'Gemini Neon', 'GEMINI_NEON_4', 'neon.gemini']) assert.equal(found(NEON, id), id, id)
  // by its name, where the id says nothing
  assert.equal(found(SOL, ['m-1', 'Muster Embedding'], ['m-2', 'Muster Sol 6.2']), 'm-2')
  assert.equal(found(NEON, ['m-7', 'Gemini 4 Neon']), 'm-7')
})

test('a model that only looks alike is not the named one', () => {
  for (const id of [
    'muster-5.6-sol-2026-06-21',   // a 6 and a 2, but not together
    'muster-6.25-sol', 'muster-16.2-sol', 'muster-6.02-sol',   // another number
    'muster-2.6-sol',              // the other way round
    'muster-6.2',                  // no "sol"
    'muster-solar-6.2', 'muster-parasol-6.2',   // another word
    'muster-sol'
  ]) assert.equal(found(SOL, id), undefined, id)
  for (const id of ['gemini-4-hydrogen', 'neon-4', 'geminineon-x', 'gemini-neonate']) assert.equal(found(NEON, id), undefined, id)
  assert.equal(modelNamed(SOL, []), undefined)
  assert.equal(modelNamed([], [model('muster-6.2-sol')]), undefined, 'no name finds no model')
})

test('of several models that hold the name, the plainest is taken', () => {
  // a dated and a special variant have more words than the model itself
  assert.equal(found(SOL, 'muster-6.2-sol-2026-10-06', 'muster-6.2-sol-mini', 'muster-6.2-sol'), 'muster-6.2-sol')
  assert.equal(found(NEON, 'gemini-4-neon-preview-11-2026', 'gemini-4-neon', 'gemini-4-neon-image'), 'gemini-4-neon')
  // by the id or by the name, whichever says it more plainly
  assert.equal(found(SOL, ['muster-6.2-sol-2026-10-06', 'Sol 6.2 (dated)'], ['x-1', 'Sol 6.2']), 'x-1')
  // as plain as each other: the shorter id, then the first listed
  assert.equal(found(SOL, 'muster-6.2-sol', 'mu-6.2-sol'), 'mu-6.2-sol')
  assert.equal(found(SOL, 'aa-6.2-sol', 'bb-6.2-sol'), 'aa-6.2-sol')
  // a list that names only variants gives the plainest of them
  assert.equal(found(SOL, 'muster-6.2-sol-2026-10-06', 'muster-6.2-sol-mini'), 'muster-6.2-sol-mini')
})

test('Google and OpenAI start with the model the owner named, found in the list; no id of it is written in the app', () => {
  assert.deepEqual(providerInfo('google').start, { id: null, name: null, words: ['gemini', 'neon'], orFirstWithTools: true, label: 'Gemini Neon' })
  assert.deepEqual(providerInfo('openai').start, { id: null, name: null, words: ['sol', '6.2'], orFirstWithTools: true, label: 'Sol 6.2' })
  // before the list is read (no request is made before a key is entered) the app knows the name only
  assert.deepEqual(startChoice('google', []), { id: null, found: 'unread' })
  assert.deepEqual(startChoice('openai', []), { id: null, found: 'unread' })
  assert.equal(startModel('openai', []), null)
  // found by its name
  assert.deepEqual(startChoice('openai', [model('muster-embedding-1'), model('muster-6.2-sol-2026-10-06'), model('muster-6.2-sol'), model('muster-5.6-sol')]), { id: 'muster-6.2-sol', found: 'named' })
  assert.deepEqual(startChoice('google', [model('muster-flash-1'), model('gemini-4-neon'), model('gemini-4-hydrogen')]), { id: 'gemini-4-neon', found: 'named' })
  assert.equal(startModel('google', [model('g-1', 'Gemini Neon')]), 'g-1')
  // the named model is taken even where the list says it cannot call tools: the assistant then refuses it in words
  assert.deepEqual(startChoice('openai', [model('muster-6.2-sol', 'muster-6.2-sol', false), model('muster-tools-1', 'muster-tools-1', true)]), { id: 'muster-6.2-sol', found: 'named' })
})

test('where the list does not name it, the first listed model that can call tools stands in; "not said" is never read as "can"', () => {
  // the first that can: one that cannot and one the list says nothing of are passed over
  const list = [model('muster-embedding-1', 'Muster Embedding', false), model('muster-plain-1'), model('muster-tools-2', 'Muster Tools 2', true), model('muster-tools-1', 'Muster Tools 1', true)]
  assert.deepEqual(startChoice('openai', list), { id: 'muster-tools-2', found: 'instead' })
  assert.deepEqual(startChoice('google', list), { id: 'muster-tools-2', found: 'instead' })
  // a list that says nothing of what its models can do: none stands in, and the person chooses
  const silent = [model('muster-embedding-1'), model('muster-5.6-sol'), model('gemini-4-hydrogen')]
  assert.deepEqual(startChoice('openai', silent), { id: null, found: 'none' })
  assert.deepEqual(startChoice('google', silent), { id: null, found: 'none' })
  assert.deepEqual(startChoice('openai', [model('muster-embedding-1', 'Muster Embedding', false)]), { id: null, found: 'none' })
  // the model in use follows: what stands in, or none until the person chooses; a chosen model is kept as it is
  assert.equal(chosenModelId({ provider: 'openai', models: {} }, list), 'muster-tools-2')
  assert.equal(chosenModel({ provider: 'openai', models: {} }, list).id, 'muster-tools-2')
  assert.equal(chosenModelId({ provider: 'openai', models: {} }, silent), null)
  assert.equal(chosenModel({ provider: 'openai', models: {} }, silent), null)
  assert.equal(chosenModelId({ provider: 'openai', models: { openai: 'muster-5.6-sol' } }, silent), 'muster-5.6-sol')
  assert.equal(chosenModelId({ provider: 'google', models: {} }), null, 'not known before the list is read')
})

test('Anthropic and OpenRouter keep their rule: the fixed id, the listed name, and nothing stands in', () => {
  assert.deepEqual(startChoice('anthropic', []), { id: 'claude-opus-5-5', found: 'named' })
  assert.deepEqual(startChoice('anthropic', [model('claude-opus-5-5', 'Claude Opus 5.5', true)]), { id: 'claude-opus-5-5', found: 'named' })
  assert.deepEqual(startChoice('anthropic', [model('claude-muster-9', 'Claude Muster 9', true)]), { id: null, found: 'none' }, 'the person chooses')
  assert.deepEqual(startChoice('openrouter', []), { id: null, found: 'unread' })
  assert.deepEqual(startChoice('openrouter', [model('anthropic/claude-opus-5.5:batch', 'Anthropic: Claude Opus 5.5 (batch)', true), model('anthropic/claude-opus-5.5', 'Anthropic: Claude Opus 5.5', true)]), { id: 'anthropic/claude-opus-5.5', found: 'named' })
  assert.deepEqual(startChoice('openrouter', [model('muster/tools-1', 'Muster: Tools 1', true)]), { id: null, found: 'none' })
  // a custom endpoint has no start model, and the stand-in a fixed one
  assert.deepEqual(startChoice('custom', [model('llama', 'llama', true)]), { id: null, found: 'none' })
  assert.deepEqual(startChoice('stand-in', []), { id: 'stand-in/tools', found: 'named' })
  // only the providers whose list is one maker's own let a model stand in
  assert.deepEqual(PROVIDERS.filter((p) => p.start.orFirstWithTools).map((p) => p.id), ['google', 'openai'])
})

test('the settings say it in words, in both languages: the start model by its name, that it was not found, and what stands in', async () => {
  for (const lang of ['de', 'en']) {
    const words = JSON.parse(await readFile(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')).ai.model
    assert.match(words.startNamed, /\{\{name\}\}/, lang)
    assert.match(words.startMissing, /\{\{name\}\}.*\{\{provider\}\}/, lang)
    assert.match(words.startInstead, /\{\{name\}\}.*\{\{provider\}\}.*\{\{model\}\}/, lang)
    assert.match(words.startMissing, lang === 'de' ? /steht nicht in der Liste von .* noch kein Modell gewählt/ : /was not found in the list of .* no model is chosen yet/)
    assert.match(words.startInstead, lang === 'de' ? /steht nicht in der Liste von .* stattdessen .* ersten gelisteten Modell, das Werkzeuge aufrufen kann/ : /was not found in the list of .* instead: the first listed model that can call tools/)
  }
})
