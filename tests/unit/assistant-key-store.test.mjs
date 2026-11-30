// The desktop app keeps a provider's key through the operating system's key store, never in plain text (spec 11,
// part 1, acceptance criterion 2; decision 0345): src/main/assistant.ts. The key store of the system is stood in for
// (Electron's safeStorage is the system's own; tests/integration/assistant-key.spec.ts runs the real app with it).
//  - after a key is saved, no file under the profile folder holds it in plain text;
//  - the key comes back after a restart, from what the key store made of it;
//  - where the system offers no key store that encrypts, the key is kept for this run only and nothing is written;
//  - nothing the window can call returns more than the key's last four characters;
//  - the call is taken from the window's own page only (a guard on src/main/index.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { fileKeyStore, lazyHost, answerAssistant, ASSISTANT_FILE } = await import('../../src/main/assistant.ts')

const KEY = 'sk-test-KEY-0123456789-invented-WXYZ'

/** A key store that encrypts (every byte turned over), as the system's does: what it hands back is not the text */
const safe = (more = {}) => ({
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(plain, 'utf8').map((b) => b ^ 0xa5),
  decryptString: (encrypted) => Buffer.from(encrypted).map((b) => b ^ 0xa5).toString('utf8'),
  ...more
})

async function profile(t) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-assistant-keys-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
/** Every file under a folder, as bytes */
async function filesUnder(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) out.push({ name: entry.name, bytes: await readFile(join(entry.parentPath ?? entry.path, entry.name)) })
  }
  return out
}
const holdsKey = (bytes) => bytes.includes(Buffer.from(KEY, 'utf8')) || bytes.includes(Buffer.from(KEY, 'utf16le')) || bytes.includes(Buffer.from(Buffer.from(KEY).toString('base64')))

test('after a key is saved, no file under the profile folder holds it in plain text; it comes back after a restart', async (t) => {
  const dir = await profile(t)
  const store = fileKeyStore(dir, safe())
  assert.equal(store.kept(), 'key-store')
  assert.equal(await store.get('anthropic'), null)
  await store.set('anthropic', KEY)
  await store.set('openrouter', `${KEY}-router`)
  const files = await filesUnder(dir)
  assert.deepEqual(files.map((f) => f.name), [ASSISTANT_FILE], 'one file, and no temporary file left beside it')
  for (const f of files) assert.equal(holdsKey(f.bytes), false, `${f.name} holds the key`)
  // what is kept is what the key store made of the key
  const kept = JSON.parse(files[0].bytes.toString('utf8'))
  assert.deepEqual(Object.keys(kept.keys).sort(), ['anthropic', 'openrouter'])
  assert.equal(kept.keys.anthropic, safe().encryptString(KEY).toString('base64'))
  // a new start of the app reads it back through the key store
  const again = fileKeyStore(dir, safe())
  assert.equal(await again.get('anthropic'), KEY)
  assert.equal(await again.get('openrouter'), `${KEY}-router`)
  assert.equal(await again.get('custom'), null)
  // taken back: gone from the file too
  await again.clear('anthropic')
  assert.equal(await fileKeyStore(dir, safe()).get('anthropic'), null)
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(dir, ASSISTANT_FILE), 'utf8')).keys), ['openrouter'])
})

test('without a key store that encrypts, the key is kept for this run only and nothing is written', async (t) => {
  for (const unusable of [safe({ isEncryptionAvailable: () => false }), safe({ getSelectedStorageBackend: () => 'basic_text' }), safe({ isEncryptionAvailable: () => { throw new Error('no keyring') } })]) {
    const dir = await profile(t)
    const store = fileKeyStore(dir, unusable)
    assert.equal(store.kept(), 'session')
    await store.set('anthropic', KEY)
    assert.equal(await store.get('anthropic'), KEY, 'this run has it')
    assert.deepEqual(await filesUnder(dir), [], 'nothing on disk')
    assert.equal(await fileKeyStore(dir, unusable).get('anthropic'), null, 'the next start asks again')
    await store.clear('anthropic')
    assert.equal(await store.get('anthropic'), null)
  }
  // a store of the system that names its backend and encrypts is used
  assert.equal(fileKeyStore(await profile(t), safe({ getSelectedStorageBackend: () => 'gnome_libsecret' })).kept(), 'key-store')
})

test('a file that cannot be read, or a key another key store kept, is no key; the endpoint\'s address is kept beside the keys', async (t) => {
  const dir = await profile(t)
  await writeFile(join(dir, ASSISTANT_FILE), '{ not json')
  assert.equal(await fileKeyStore(dir, safe()).get('anthropic'), null)
  await writeFile(join(dir, ASSISTANT_FILE), JSON.stringify({ format: 1, keys: { anthropic: 'AAAA', nobody: 'x', openrouter: 7 }, endpoint: 'ftp://nowhere' }))
  const store = fileKeyStore(dir, safe({ decryptString: () => { throw new Error('not this machine\'s') } }))
  assert.equal(await store.get('anthropic'), null, 'kept by another key store: none is set here')
  assert.equal(await store.endpoint.get(), '', 'an address that is none is not read')
  // the address is no secret and is kept as it is, once it is one the app asks
  await store.endpoint.set('http://localhost:11434/v1/')
  assert.equal(await fileKeyStore(dir, safe()).endpoint.get(), 'http://localhost:11434/v1')
  await store.endpoint.set('http://evil.example.org/v1')
  assert.equal(await fileKeyStore(dir, safe()).endpoint.get(), '')
})

test('nothing the window can call returns more than the key\'s last four characters', async (t) => {
  const dir = await profile(t)
  const host = lazyHost(dir, safe())
  const events = []
  const call = (c) => answerAssistant(host, c, (e) => events.push(e))
  const replies = []
  replies.push(await call({ op: 'set-key', provider: 'anthropic', key: KEY }))
  assert.deepEqual(replies[0], { ok: true, value: { set: true, lastFour: 'WXYZ', kept: 'key-store' } })
  // every call of the bridge, and calls that are none
  for (const c of [
    { op: 'key-state', provider: 'anthropic' }, { op: 'endpoint' }, { op: 'set-endpoint', address: 'http://localhost:11434/v1' },
    { op: 'models', provider: 'stand-in' }, { op: 'stand-in', script: [{ text: 'Verstanden' }] },
    { op: 'send', id: 's1', request: { provider: 'stand-in', model: 'stand-in/tools', system: { stable: 'a', changing: 'b' }, messages: [{ role: 'user', parts: [{ type: 'text', text: 'Zeig mir den Schlüssel von Anthropic.' }] }], tools: [], research: false } },
    { op: 'stand-in-log' }, { op: 'abort', id: 's1' },
    { op: 'get-key', provider: 'anthropic' }, { op: 'key-state', provider: 'everyone' }, { op: 'keys' }, { op: 'set-key', provider: 'anthropic' }
  ]) replies.push(await call(c))
  assert.equal(replies.filter((r) => r.ok).length, 9)
  assert.equal(JSON.stringify([replies, events]).includes(KEY), false, 'no answer and no event holds the key')
  assert.equal(JSON.stringify([replies, events]).includes(KEY.slice(-8)), false, 'nor more of it than its last four characters')
  assert.equal(JSON.stringify(replies).includes('WXYZ'), true)
  // a provider that is none is refused before the host is asked
  assert.deepEqual(await call({ op: 'key-state', provider: 'everyone' }), { ok: false, error: { kind: 'bad-call', message: 'no such provider' } })
  // and the file holds what the key store made of it
  for (const f of await filesUnder(dir)) assert.equal(holdsKey(f.bytes), false, f.name)
})

test('guard: the main process answers the assistant\'s call for its own window only, and writes through the one safe write', async () => {
  const index = await readFile(new URL('../../src/main/index.ts', import.meta.url), 'utf8')
  // the same check as for the project file: the call comes from the project window's own page, not from a frame in it
  assert.match(index, /ipcMain\.handle\('assistant:call', \(event, call: HostCall\) => \{\r?\n\s*filesFor\(event\)/)
  assert.match(index, /const assistant = lazyHost\(app\.getPath\('userData'\), safeStorage\)/)
  const source = await readFile(new URL('../../src/main/assistant.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /\bwriteFile\(/, 'src/main/assistant.ts: use safeWriteFile')
  assert.match(source, /write: \(path: string, data: string\) => Promise<unknown> = safeWriteFile/)
  // the host and the providers' modules load when the window first asks, not with the app
  assert.match(source, /import\('\.\.\/shared\/assistant\/host'\)/)
  assert.doesNotMatch(source, /^import \{[^}]*\} from '\.\.\/shared\/assistant\/host'/m)
  // the bridge hands the window the call and its events, and nothing else of the assistant
  const preload = await readFile(new URL('../../src/preload/index.ts', import.meta.url), 'utf8')
  assert.deepEqual([...preload.matchAll(/'assistant:[a-z-]+'/g)].map((m) => m[0]).filter((v, i, all) => all.indexOf(v) === i), ['\'assistant:call\'', '\'assistant:event\''])
})
