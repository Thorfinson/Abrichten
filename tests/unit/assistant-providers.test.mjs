// Guards on where the assistant's pieces live (spec 11, part 1; decisions 0345 and 0346). They read the sources and
// fail when a file leaves the place a rule is kept:
//  - nothing but a provider's module knows that provider's wire format; the window imports no provider's module and
//    not the SDK, so they load only where the key is held, and only when a provider is first asked;
//  - the one way out to the network is the host's guarded fetch;
//  - the key's field keeps nothing: its value is no state of the window, and it is emptied when the key is handed over;
//  - nothing that holds a key writes a log;
//  - a provider offered on the web page has its host in the list of scripts/build-pages.mjs, and no other;
//  - the words of every failure and of everything a model can lack exist in both languages.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { PROVIDERS, PROVIDER_IDS, providerInfo, webPageHosts, startModel } = await import('../../src/shared/assistant/providers.ts')
const { PROVIDER_HOSTS } = await import('../../scripts/build-pages.mjs')

const SRC = srcPath('../../src/', import.meta.url)
async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}
const code = Object.fromEntries(await Promise.all((await sources(SRC)).map(async (f) => [relative(SRC, f), await readFile(f, 'utf8')])))
const files = Object.keys(code)
/** Lines that are code: comments say what they like */
const lines = (text) => text.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

test('the scan sees the sources', () => {
  assert.ok(files.length > 300, `${files.length} files`)
  for (const f of ['shared/assistant/host.ts', 'shared/assistant/anthropic.ts', 'renderer/src/assistant/assistant.worker.ts', 'renderer/src/components/ai/KeyField.tsx', 'main/assistant.ts']) assert.ok(code[f], f)
})

test('a provider\'s wire format is known to its module alone, and loads only where the key is held', () => {
  // the SDK: Anthropic's module, and nothing else
  assert.deepEqual(files.filter((f) => /from '@anthropic-ai\/sdk/.test(code[f])), ['shared/assistant/anthropic.ts'])
  // a provider's module is imported by the host, when it is first asked (a dynamic import), and by nothing else
  // (the chat-completions format is shared by the two modules that speak it)
  const importers = (module) => files.filter((f) => new RegExp(`from '[^']*/${module}'|import\\('[^']*/${module}'\\)`).test(lines(code[f]))).sort()
  assert.deepEqual(importers('anthropic'), ['shared/assistant/host.ts'])
  assert.deepEqual(importers('openrouter'), ['shared/assistant/host.ts'])
  assert.deepEqual(importers('custom'), ['shared/assistant/host.ts'])
  assert.deepEqual(importers('google'), ['shared/assistant/host.ts'])
  assert.deepEqual(importers('openai'), ['shared/assistant/host.ts'])
  assert.deepEqual(importers('openaiCompatible'), ['shared/assistant/custom.ts', 'shared/assistant/google.ts', 'shared/assistant/openai.ts', 'shared/assistant/openrouter.ts'])
  for (const module of ['anthropic', 'openrouter', 'google', 'openai', 'custom']) assert.match(code['shared/assistant/host.ts'], new RegExp(`${module}: \\(\\) => import\\('\\./${module}'\\)`), `${module} is loaded when first asked`)
  // the host itself runs in the page's worker and in the main process (which loads it when the window first asks);
  // the window's other files take only its types
  const hostValue = files.filter((f) => /^import \{(?![^}]*\btype\b[^}]*\}).*\} from '[^']*shared\/assistant\/host'|^import \{[^}]*\b(createAssistantHost|memoryKeyStore|guard)\b[^}]*\} from '[^']*assistant\/host'/m.test(code[f])).sort()
  assert.deepEqual(hostValue, ['renderer/src/assistant/assistant.worker.ts'])
  assert.match(code['main/assistant.ts'], /import\('\.\.\/shared\/assistant\/host'\)/)
  // the worker is started when a call needs it, never when the window starts
  assert.deepEqual(files.filter((f) => /assistant\.worker/.test(lines(code[f]))), ['renderer/src/assistant/transport.ts'])
  assert.match(code['renderer/src/assistant/transport.ts'], /\(worker \?\?= start\(\)\)\.postMessage\(\{ n: id, call \}\)/)
  // the tools (spec 11, part 2) load with the first message, not with the window
  assert.deepEqual(files.filter((f) => /from '[^']*assistant\/tools'/.test(lines(code[f]))), [])
  assert.match(code['renderer/src/components/ai/ChatPanel.tsx'], /await import\('\.\.\/\.\.\/assistant\/tools'\)/)
})

test('the one way out to the network is the host\'s guarded fetch', () => {
  // in the folder that asks the providers, only the host names the global fetch; a module asks through what it is handed
  const asking = files.filter((f) => f.startsWith('shared/assistant/') && /(?<![.\w])fetch\(/.test(lines(code[f])))
  assert.deepEqual(asking, ['shared/assistant/host.ts'])
  assert.match(code['shared/assistant/host.ts'], /const out: typeof fetch = options\.fetch \?\? \(\(input, init\) => fetch\(input, init\)\)/)
  assert.match(code['shared/assistant/host.ts'], /ctx: \{ apiKey, fetch: guard\(origins, out\)/)
  for (const module of ['anthropic', 'openaiCompatible']) assert.match(code[`shared/assistant/${module}.ts`], /ctx\.fetch/, module)
  // Anthropic's address is this one whatever the environment says, and its SDK logs nothing
  assert.match(code['shared/assistant/anthropic.ts'], /baseURL: BASE_URL,/)
  assert.match(code['shared/assistant/anthropic.ts'], /logLevel: 'off'/)
  // the page's worker takes a provider's name, never an address: no endpoint is handed to its host
  assert.match(code['renderer/src/assistant/assistant.worker.ts'], /createAssistantHost\(\{ keys: memoryKeyStore\('tab'\), desktop: false \}\)/)
})

test('the key\'s field keeps nothing, and nothing that holds a key writes a log', () => {
  const field = code['renderer/src/components/ai/KeyField.tsx']
  // read from the field, handed to the host, and the field emptied
  assert.match(field, /const entered = enterKey\(provider, input\.value\)\r?\n\s*input\.value = ''/)
  // its value is no state: the password field has no value of React's and no change handler
  const password = /<input\s[^>]*type="password"[^>]*>/s.exec(field)[0]
  assert.doesNotMatch(password, /\bvalue=|\bdefaultValue=|\bonChange=|\bonInput=/)
  assert.match(password, /autoComplete="current-password"/, 'a password manager can fill it')
  assert.doesNotMatch(lines(field), /useState<string>\(\s*['"`]{2}\s*\)[^\n]*[kK]ey\b|set(Api)?Key\(/, 'no state holds the key')
  assert.doesNotMatch(lines(field), /localStorage|sessionStorage|document\.cookie|window\.\w+\s*=/)
  // the window's own files never keep a key: the stores hold what the host tells (set, the last four characters)
  for (const f of ['renderer/src/assistant/keyStates.ts', 'renderer/src/assistant/transport.ts', 'shared/assistant/transport.ts']) {
    assert.doesNotMatch(lines(code[f]), /localStorage|sessionStorage|document\.cookie/, f)
  }
  assert.match(code['renderer/src/assistant/keyStates.ts'], /states: Partial<Record<ProviderId, KeyState>>/)
  // no log where a key is held or passes through
  for (const f of files.filter((f) => f.startsWith('shared/assistant/') || f === 'main/assistant.ts' || f.startsWith('renderer/src/assistant/'))) {
    assert.doesNotMatch(lines(code[f]), /console\.\w+\(/, `${f} writes a log`)
  }
})

test('every provider has a module, a place for its key and its limit, and a start model; the web page\'s hosts are the script\'s', () => {
  assert.deepEqual([...PROVIDER_IDS], ['anthropic', 'openrouter', 'google', 'openai', 'custom', 'stand-in'])
  for (const p of PROVIDERS) {
    for (const host of p.hosts) assert.match(host, /^https:\/\/[a-z0-9.-]+$/, `${p.id}: ${host}`)
    if (p.needsKey) {
      assert.match(p.keyPage, /^https:\/\//, `${p.id}: where a key is made`)
      assert.match(p.limitPage, /^https:\/\//, `${p.id}: where a spending limit is set`)
      assert.ok(p.hosts.length > 0, `${p.id}: a provider with a key has its own host`)
    }
    assert.equal(providerInfo(p.id).id, p.id)
  }
  // offered on the web page: exactly the hosts the build script publishes the page with (decisions 0346 and 0367)
  assert.deepEqual(webPageHosts(), [...PROVIDER_HOSTS].sort())
  assert.deepEqual(webPageHosts(), ['https://api.anthropic.com', 'https://api.openai.com', 'https://generativelanguage.googleapis.com', 'https://openrouter.ai'])
  assert.deepEqual(PROVIDERS.filter((p) => p.web && p.listed).map((p) => p.id), ['anthropic', 'openrouter', 'google', 'openai'])
  // each provider has a host of its own: a key never travels to another provider's
  const hosts = PROVIDERS.flatMap((p) => p.hosts)
  assert.equal(new Set(hosts).size, hosts.length)
  // the start models, as the owner named them: Opus 5.5 at Anthropic and through OpenRouter
  assert.equal(startModel('anthropic', []), 'claude-opus-5-5')
  assert.equal(startModel('openrouter', [{ id: 'anthropic/claude-opus-5.5:batch', name: 'Anthropic: Claude Opus 5.5 (batch)' }, { id: 'anthropic/claude-opus-5.5', name: 'Anthropic: Claude Opus 5.5' }]), 'anthropic/claude-opus-5.5')
  assert.equal(startModel('openrouter', [{ id: 'muster/plain-1', name: 'Muster: Plain 1' }]), null, 'not in the list: the person chooses')
  assert.equal(startModel('custom', [{ id: 'llama', name: 'llama' }]), null)
  // "Gemini Neon" at Google and "Sol 6.2" at OpenAI: found in the list by the name, and no id of them stands in the sources
  assert.equal(startModel('google', [{ id: 'gemini-4-hydrogen', name: 'gemini-4-hydrogen' }, { id: 'gemini-4-neon', name: 'gemini-4-neon' }]), 'gemini-4-neon')
  assert.equal(startModel('openai', [{ id: 'gpt-5.6-sol', name: 'gpt-5.6-sol' }, { id: 'gpt-6.2-sol', name: 'gpt-6.2-sol' }]), 'gpt-6.2-sol')
  for (const f of files) assert.doesNotMatch(lines(code[f]), /gemini-\d|gpt-\d/i, `${f} names a model id of Google or OpenAI`)
})

test('the words of every failure, of everything a model can lack and of where a key is kept exist in both languages', async () => {
  const kinds = /export type ProviderErrorKind = ([^\n]+(?:\n\s+\|[^\n]+)*)/.exec(code['shared/assistant/seam.ts'])[1].match(/'[a-z-]+'/g).map((k) => k.slice(1, -1))
  assert.ok(kinds.length >= 14 && kinds.includes('no-key') && kinds.includes('refused-host'))
  for (const lang of ['de', 'en']) {
    const words = JSON.parse(await readFile(join(SRC, `renderer/src/i18n/${lang}.json`), 'utf8'))
    for (const kind of kinds) assert.equal(typeof words.ai.error[kind], 'string', `${lang}: ai.error.${kind}`)
    for (const kept of ['key-store', 'session', 'tab']) assert.equal(typeof words.ai.key.kept[kept], 'string', `${lang}: ai.key.kept.${kept}`)
    for (const state of ['running', 'ok', 'failed']) assert.equal(typeof words.ai.tool[state], 'string', `${lang}: ai.tool.${state}`)
    // the two lines at the key's field: what the app cannot prevent, and what protects against it
    assert.match(words.ai.key.risk, lang === 'de' ? /Browser-Erweiterung.*Rechner, der nicht deiner ist/ : /browser extension.*computer that is not your own/)
    assert.match(words.ai.key.protect, lang === 'de' ? /nur für diese App.*Ausgabenlimit beim Anbieter/ : /for this app alone.*spending limit set at the provider/)
    // the band of the web page with a key: what leaves the page, to whom, and that the page still keeps nothing
    assert.match(words.webPage.noticeWithKey, /\{\{provider\}\}/)
    assert.match(words.webPage.keepsNothingWithKey, lang === 'de' ? /bewahrt weiter nichts auf.*betreibt keinen Server/ : /still keeps nothing.*runs no server/)
  }
})
