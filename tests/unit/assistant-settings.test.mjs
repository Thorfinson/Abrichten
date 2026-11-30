// Settings and a conversation of before spec 11 load and behave as before (acceptance criterion 15), and the settings
// of the assistant as they are kept (parts 1 and 10): assistant/settingsShape.ts, components/ai/chatHistory.ts.
//  - settings of before: a key in plain text and one model. The model stays the chosen one, the provider is the one
//    it belonged to, the CSV delimiter stays; the key is handed on to be moved, and what is kept afterwards has none;
//  - a first start begins with Anthropic and a limit; what a person set is kept, each field checked;
//  - a conversation kept before spec 11 is read as the conversation it was; what is kept now has no picture, nothing
//    a provider's module keeps beside an answer, and says what the conversation used;
//  - an address from outside becomes a link only when it is http or https, and tells its target nothing.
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
const { readSettings, keptSettings, tokenLimitKey, DEFAULT_SPEND_LIMIT_USD } = await import('../../src/renderer/src/assistant/settingsShape.ts')
const { chosenModelId, chosenModel } = await import('../../src/renderer/src/assistant/models.ts')
const { restoreChat, restoreUsage, storedChat } = await import('../../src/renderer/src/components/ai/chatHistory.ts')
const { safeHref, OUTSIDE_LINK } = await import('../../src/renderer/src/assistant/links.ts')
const { NO_USAGE } = await import('../../src/shared/assistant/seam.ts')

const OLD_KEY = 'sk-or-v1-0123456789-invented'

test('settings of before spec 11: the model and the delimiter stay, the key is handed on to be moved once', () => {
  const kept = { theme: 'dark', apiKey: OLD_KEY, modelId: 'muster/vision-1', csvDelimiter: ',' }
  const { settings, oldKey } = readSettings(kept)
  assert.deepEqual(settings, {
    csvDelimiter: ',',
    assistant: { provider: 'openrouter', models: { openrouter: 'muster/vision-1' }, spendLimitUsd: DEFAULT_SPEND_LIMIT_USD, tokenLimits: {} }
  })
  assert.deepEqual(oldKey, { provider: 'openrouter', key: OLD_KEY })
  // until it is moved the key stays where it was; once moved, what is kept has none and nothing of before
  assert.deepEqual(keptSettings(settings, oldKey.key), { csvDelimiter: ',', assistant: settings.assistant, apiKey: OLD_KEY })
  const after = keptSettings(settings)
  assert.deepEqual(Object.keys(after), ['csvDelimiter', 'assistant'])
  assert.equal(JSON.stringify(after).includes(OLD_KEY), false)
  // read again, it is the same, and there is no key to move a second time
  assert.deepEqual(readSettings(JSON.parse(JSON.stringify(after))), { settings, oldKey: null })
  // a build that named another endpoint than OpenRouter's: the old key and model were that endpoint's
  const custom = readSettings({ apiKey: OLD_KEY, modelId: 'llama' }, { apiKey: '', modelId: '', customBaseUrl: 'http://localhost:11434/v1' })
  assert.equal(custom.settings.assistant.provider, 'custom')
  assert.deepEqual(custom.settings.assistant.models, { custom: 'llama' })
  assert.deepEqual(custom.oldKey, { provider: 'custom', key: OLD_KEY })
  // a key alone, without a model
  assert.deepEqual(readSettings({ apiKey: ` ${OLD_KEY} ` }).oldKey, { provider: 'openrouter', key: OLD_KEY })
  assert.equal(readSettings({ apiKey: '   ' }).oldKey, null)
})

test('a first start begins with Anthropic and a limit; what a person set is kept, each field checked', () => {
  for (const nothing of [null, undefined, 'x', 7, [], {}, { csvDelimiter: '|' }]) {
    assert.deepEqual(readSettings(nothing), { settings: { csvDelimiter: ';', assistant: { provider: 'anthropic', models: {}, spendLimitUsd: 5, tokenLimits: {} } }, oldKey: null }, JSON.stringify(nothing))
  }
  // only the delimiter was ever set: it stays, and the assistant is as on a first start
  assert.equal(readSettings({ csvDelimiter: '\t' }).settings.csvDelimiter, '\t')
  const set = { csvDelimiter: ',', assistant: { provider: 'openrouter', models: { openrouter: 'anthropic/claude-opus-5.5', nobody: 'x', anthropic: 7 }, spendLimitUsd: 2.5, tokenLimits: { 'custom/llama': 200000.4, bad: -1, worse: 'x' }, apiKey: OLD_KEY } }
  const { settings, oldKey } = readSettings(set)
  assert.deepEqual(settings.assistant, { provider: 'openrouter', models: { openrouter: 'anthropic/claude-opus-5.5' }, spendLimitUsd: 2.5, tokenLimits: { 'custom/llama': 200000 } })
  assert.equal(oldKey, null)
  assert.equal(JSON.stringify(keptSettings(settings)).includes(OLD_KEY), false, 'a key has no place in what is kept')
  // "no limit" is a person's choice and stays one; a value that is no limit is the default
  assert.equal(readSettings({ assistant: { provider: 'anthropic', spendLimitUsd: null } }).settings.assistant.spendLimitUsd, null)
  assert.equal(readSettings({ assistant: { provider: 'anthropic', spendLimitUsd: -3 } }).settings.assistant.spendLimitUsd, 5)
  assert.equal(readSettings({ assistant: { provider: 'nobody' } }).settings.assistant.provider, 'anthropic')
  assert.equal(tokenLimitKey('custom', 'llama'), 'custom/llama')
  // on the web page a provider that is not offered there is not the chosen one
  assert.equal(readSettings({ assistant: { provider: 'custom' } }, undefined, true).settings.assistant.provider, 'anthropic')
  assert.equal(readSettings({ assistant: { provider: 'custom' } }, undefined, false).settings.assistant.provider, 'custom')
  assert.equal(readSettings({ assistant: { provider: 'stand-in' } }, undefined, true).settings.assistant.provider, 'stand-in')
  // Google and OpenAI are chosen like the others, in the desktop app and on the web page; what was set for each stays
  const more = { csvDelimiter: ';', assistant: { provider: 'google', models: { google: 'muster-flash-1', openai: 'muster-6.2-sol' }, spendLimitUsd: 5, tokenLimits: { 'google/muster-flash-1': 300000 } } }
  for (const webPage of [false, true]) assert.deepEqual(readSettings(structuredClone(more), undefined, webPage), { settings: more, oldKey: null })
  assert.equal(readSettings({ assistant: { provider: 'openai' } }, undefined, true).settings.assistant.provider, 'openai')
  // and settings of before stay OpenRouter's: no key and no model of before moves to a provider that was not there
  assert.equal(readSettings({ apiKey: OLD_KEY, modelId: 'muster/vision-1' }).settings.assistant.provider, 'openrouter')
  // the build's environment (a .env file): its model fills in while none is chosen, and names the first provider
  const env = { apiKey: 'dev', modelId: 'anthropic/claude-sonnet-5.5', customBaseUrl: '' }
  assert.deepEqual(readSettings(null, env).settings.assistant, { provider: 'openrouter', models: { openrouter: 'anthropic/claude-sonnet-5.5' }, spendLimitUsd: 5, tokenLimits: {} })
  assert.equal(readSettings({ assistant: { provider: 'openrouter', models: { openrouter: 'muster/eigen' } } }, env).settings.assistant.models.openrouter, 'muster/eigen', 'the dialog\'s model takes precedence')
})

test('the model in use: the chosen one, else the provider\'s start model', () => {
  const list = [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }, { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' }]
  assert.equal(chosenModelId({ provider: 'anthropic', models: {} }), 'claude-opus-5-5')
  assert.equal(chosenModelId({ provider: 'anthropic', models: { anthropic: 'claude-haiku-5-5' } }, list), 'claude-haiku-5-5')
  // before the list is read the app knows the start model's facts itself; a chosen model is known once it is listed
  assert.equal(chosenModel({ provider: 'anthropic', models: {} }, undefined).id, 'claude-opus-5-5')
  assert.equal(chosenModel({ provider: 'anthropic', models: { anthropic: 'claude-gone-1' } }, list), null, 'a model the list does not name is not known')
  assert.equal(chosenModelId({ provider: 'openrouter', models: {} }), null, 'OpenRouter\'s start model is found in its list')
  assert.equal(chosenModelId({ provider: 'openrouter', models: {} }, [{ id: 'anthropic/claude-opus-5.5', name: 'Anthropic: Claude Opus 5.5' }]), 'anthropic/claude-opus-5.5')
})

test('a conversation kept before spec 11 is read as the conversation it was', () => {
  const kept = { messages: [{ role: 'user', content: 'ein Regal' }, { role: 'assistant', content: 'Gern.' }], history: [{ role: 'user', content: 'ein Regal' }, { role: 'assistant', content: 'Gern.' }, { role: 'system', content: 'x' }, 'junk'] }
  const { messages, history } = restoreChat(kept)
  assert.equal(messages.length, 2)
  assert.deepEqual(history, [
    { role: 'user', parts: [{ type: 'text', text: 'ein Regal' }] },
    { role: 'assistant', text: 'Gern.', toolCalls: [], sources: [] }
  ])
  assert.deepEqual(restoreUsage(kept), NO_USAGE, 'it said nothing of what it used')
  assert.deepEqual(restoreUsage(null), NO_USAGE)
})

test('what is kept of a conversation: no picture, nothing a provider keeps beside an answer, and what it used', () => {
  const usage = { inputTokens: 2600, outputTokens: 140, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 1, costUsd: 0.0132, costFrom: 'price-list' }
  const history = [
    { role: 'user', parts: [{ type: 'image', mediaType: 'image/png', dataBase64: 'QUJD'.repeat(50) }, { type: 'text', text: 'Was ist das?' }] },
    { role: 'assistant', text: 'Ich sehe nach.', sources: [{ url: 'https://example.org/a', title: 'A', passage: 'p' }], toolCalls: [{ id: 't1', name: 'look', input: { view: 'front' } }], opaque: { provider: 'anthropic', data: { content: [{ type: 'thinking', signature: 'SECRET-SIGNATURE' }], start: 'x' } } },
    { role: 'tool', answers: [{ callId: 't1', name: 'look', ok: true, text: 'a picture', images: [{ mediaType: 'image/png', dataBase64: 'UElD'.repeat(50) }] }] }
  ]
  const messages = [{ role: 'user', content: 'Was ist das?', image: 'data:image/png;base64,QUJD' }, { role: 'assistant', content: 'Ich sehe nach.', usage, tools: [{ name: 'look', state: 'running' }] }]
  const stored = JSON.parse(JSON.stringify(storedChat(messages, history, usage)))
  const text = JSON.stringify(stored)
  assert.equal(text.includes('QUJD'), false, 'no picture of the person\'s')
  assert.equal(text.includes('UElD'), false, 'no picture of a tool\'s')
  assert.equal(text.includes('SECRET-SIGNATURE'), false, 'nothing a provider\'s module keeps beside an answer')
  assert.deepEqual(stored.history[0], { role: 'user', parts: [{ type: 'text', text: 'Was ist das?' }, { type: 'text', text: '(An attachment was here; it is not kept between starts.)' }] })
  // read back: the conversation goes on, with its total
  const back = restoreChat(stored)
  assert.deepEqual(back.history[1], { role: 'assistant', text: 'Ich sehe nach.', toolCalls: [{ id: 't1', name: 'look', input: { view: 'front' } }], sources: [{ url: 'https://example.org/a', title: 'A', passage: 'p' }] })
  assert.deepEqual(back.history[2], { role: 'tool', answers: [{ callId: 't1', name: 'look', ok: true, text: 'a picture' }] })
  assert.deepEqual(back.messages[1].usage, usage)
  assert.equal(back.messages[1].tools[0].state, 'failed', 'a tool that was still running when the app closed did not end')
  assert.deepEqual(restoreUsage(stored), usage)
})

test('an address from outside becomes a link only when it is http or https, and tells its target nothing', async () => {
  assert.equal(safeHref('https://example.org/regal?x=1#a'), 'https://example.org/regal?x=1#a')
  assert.equal(safeHref(' http://example.org '), 'http://example.org/')
  for (const no of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', 'vbscript:x', 'example.org', '', '//example.org', null, undefined, 7, { href: 'https://example.org' }]) {
    assert.equal(safeHref(no), null, String(no))
  }
  assert.deepEqual({ ...OUTSIDE_LINK }, { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' })
  // the one link component: only a safe address becomes a link, with these attributes; nothing in the chat is markup
  const link = await readFile(new URL('../../src/renderer/src/components/ai/ExternalLink.tsx', import.meta.url), 'utf8')
  assert.match(link, /const safe = safeHref\(href\)\r?\n\s*if \(!safe\) return <span/)
  assert.match(link, /<a href=\{safe\} \{\.\.\.OUTSIDE_LINK\}/)
  for (const file of ['ChatPanel.tsx', 'KeyField.tsx', 'AssistantSettings.tsx', 'ExternalLink.tsx']) {
    const source = await readFile(new URL(`../../src/renderer/src/components/ai/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write/, `${file}: what a provider returns is shown as text`)
    if (file !== 'ExternalLink.tsx') assert.doesNotMatch(source, /<a\s/, `${file}: a link goes through ExternalLink`)
  }
})
