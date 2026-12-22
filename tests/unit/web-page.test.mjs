// The web page (decision 0240): the built window part as plain files in a browser, marked by scripts/build-pages.mjs.
// Known answers:
//  - the mark names the examples published beside the page, and reads back as written; a page without it is the app;
//  - the web page keeps nothing: a store that ends with the tab takes the place of localStorage and sessionStorage
//    before any other module loads (the page's first import), and the auto-save database is never opened;
//  - files as a browser can: the published example and a file the person chooses are observed, accepted by token and
//    held as the main process holds a file; the example's entries come with it and are never written; what a browser
//    cannot do (save into a file, notice a change on disk) is left out, so the window falls back by itself;
//  - the page opens in the language its address names (?lang=de|en), else the first of the browser's languages the
//    window speaks, else English (decision 0426); one place reads the address and the browser's languages for it.
// The page in a browser, under a sub-path, with the example: tests/e2e/180-web-page.spec.ts, 339-web-page-language.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'
// the app's sources in Node, with the import forms they use (scripts/lib/app.mjs registers the loader)
import '../../scripts/lib/app.mjs'

const { WEB_PAGE_META, EXAMPLE_NAME, IS_WEB_PAGE, webPage, webPageMark, readWebPageMark, memoryStorage, keepNothing, langOf, pageLanguage } = await import('../../src/renderer/src/services/webPage.ts')
const { createWebFiles, examplePath, webFiles } = await import('../../src/renderer/src/services/webFiles.ts')
const { conflictOf } = await import('../../src/renderer/src/utils/changedFile.ts')
const { designFileName } = await import('../../src/shared/designFile.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const source = (file) => readFile(join(ROOT, file), 'utf8')

/** A document that holds this head, as far as the mark is read from it */
const docWith = (head) => ({
  querySelector: (selector) => {
    const name = /^meta\[name="([^"]+)"\]$/.exec(selector)?.[1]
    const tag = new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(head)
    return tag ? { getAttribute: (attr) => (attr === 'content' ? tag[1] : null) } : null
  }
})

test('the mark names the examples beside the page and reads back as written; no mark, no web page', () => {
  assert.equal(webPageMark(['example-kitchen']), `<meta name="${WEB_PAGE_META}" content="example-kitchen" />`)
  assert.deepEqual(readWebPageMark(docWith(webPageMark(['example-kitchen']))), { examples: ['example-kitchen'] })
  // a page published without an example is still the web page, and offers none
  assert.deepEqual(readWebPageMark(docWith(webPageMark([]))), { examples: [] })
  assert.equal(readWebPageMark(docWith('<meta charset="UTF-8" />')), null)
  // a name is the name of a folder and of its files: nothing that could lead out of the page's folder
  for (const bad of ['../privat', 'a/b', 'Küche', 'a b', '', '.git']) {
    assert.equal(EXAMPLE_NAME.test(bad), false, bad)
    assert.throws(() => webPageMark([bad]))
  }
  assert.deepEqual(readWebPageMark(docWith(`<meta name="${WEB_PAGE_META}" content="example-kitchen ../x example-kitchen" />`)), { examples: ['example-kitchen'] })
  // in Node, as in the desktop app and the end-to-end harness: not the web page
  assert.equal(IS_WEB_PAGE, false)
  assert.equal(webPage, null)
  assert.equal(webFiles(), null)
})

test('the web page keeps nothing: a store that ends with the tab stands where the browser\'s own was', () => {
  // the browser's own storage, with what an earlier visit left in it; every touch is counted
  const touched = []
  const real = (name) => ({ getItem: () => { touched.push(name); return 'left by an earlier visit' }, setItem: () => { touched.push(name) } })
  const win = {}
  Object.defineProperty(win, 'localStorage', { configurable: true, get: () => real('localStorage') })
  Object.defineProperty(win, 'sessionStorage', { configurable: true, get: () => real('sessionStorage') })
  assert.equal(keepNothing(win), true)
  // what an earlier visit left is not read, and what the page sets stays in the page
  assert.equal(win.localStorage.getItem('abrichten-settings'), null)
  win.localStorage.setItem('abrichten-language', 'en')
  win.sessionStorage.setItem('x', 1)
  assert.equal(win.localStorage.getItem('abrichten-language'), 'en')
  assert.equal(win.sessionStorage.getItem('x'), '1')
  assert.deepEqual(touched, [], 'the browser\'s own storage is never touched')
  // a second page (a reload) starts empty again
  const again = {}
  keepNothing(again)
  assert.equal(again.localStorage.length, 0)
  // a window that does not let its storage be replaced: said, not passed over
  const fixed = {}
  Object.defineProperty(fixed, 'localStorage', { configurable: false, get: () => real('localStorage') })
  assert.equal(keepNothing(fixed), false)
})

test('the page opens in the language its address names, else the browser\'s, else English', () => {
  // the address wins over the browser, beside the example's own parameter, in either order
  assert.equal(pageLanguage('?lang=de', ['en-US']), 'de')
  assert.equal(pageLanguage('?example=example-kitchen&lang=de', ['en-US', 'en']), 'de')
  assert.equal(pageLanguage('?lang=en&example=example-kitchen', ['de-DE', 'de']), 'en')
  // as a person types it: any case, with a region
  assert.equal(pageLanguage('?lang=EN', ['de-DE']), 'en')
  assert.equal(pageLanguage('?lang=de-AT', ['en-GB']), 'de')
  // none named, or one the window does not speak: the first of the browser's languages it speaks, else English
  assert.equal(pageLanguage('', ['de-DE']), 'de')
  assert.equal(pageLanguage('?example=example-kitchen', ['en-GB', 'de']), 'en')
  assert.equal(pageLanguage('?lang=fr', ['de-CH']), 'de')
  assert.equal(pageLanguage('?lang=', ['fr-FR', 'de-DE', 'en']), 'de')
  assert.equal(pageLanguage('?lang=deutsch', ['fr-FR']), 'en')
  assert.equal(pageLanguage('', []), 'en')
  for (const [tag, lang] of [['de', 'de'], ['DE', 'de'], ['de_CH', 'de'], ['en-US', 'en'], [' en ', 'en'], ['fr', null], ['', null], [null, null], [undefined, null], ['english', null]]) {
    assert.equal(langOf(tag), lang, String(tag))
  }
})

test('guard: one place reads the address and the browser\'s languages for the page\'s language, and the window starts in it', async () => {
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  const reads = []
  for (const f of files) if (/\bnavigator\.languages?\b|\blocation\.search\b/.test(await source(f))) reads.push(f)
  assert.deepEqual(reads, ['services/webPage.ts'])
  // the window's language at the start: on the web page the page's, in the desktop app its own setting, as kept
  const i18n = await source('i18n/index.ts')
  assert.match(i18n, /if \(webPage\) return webPage\.lang\r?\n/)
  assert.match(i18n, /localStorage\.getItem\(LANGUAGE_KEY\)/)
})

test('the store in the page behaves as localStorage does', () => {
  const s = memoryStorage()
  assert.equal(s.length, 0)
  assert.equal(s.getItem('a'), null)
  s.setItem('a', 1)
  s.setItem('b', 'zwei')
  assert.deepEqual([s.length, s.getItem('a'), s.key(0), s.key(1), s.key(2)], [2, '1', 'a', 'b', null])
  s.removeItem('a')
  assert.deepEqual([s.length, s.getItem('a')], [1, null])
  s.clear()
  assert.equal(s.length, 0)
})

test('guard: the page loads the web page\'s rule first, and only services/storage.ts reaches the auto-save database', async () => {
  // main.tsx: the first import, so the storage is replaced before any other module reads it
  const main = await source('main.tsx')
  assert.equal(/^import\s[^\n]*$/m.exec(main)?.[0].trim(), 'import { webPage } from \'./services/webPage\'', 'main.tsx imports services/webPage first')
  // and that module imports nothing, so nothing runs before it
  assert.doesNotMatch(await source('services/webPage.ts'), /^\s*import\s/m, 'services/webPage.ts imports nothing')
  // the database is not opened on the web page, and no other file opens one
  assert.match(await source('services/storage.ts'), /const db = IS_WEB_PAGE \? null : new AbrichtenDB\(\)/)
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  assert.ok(files.length > 50, 'the scan sees the renderer')
  const reach = []
  for (const f of files) {
    if (f !== 'services/storage.ts' && /\bindexedDB\b|from 'dexie'|\bcaches\.open\(|document\.cookie/.test(await source(f))) reach.push(f)
  }
  assert.deepEqual(reach, [], 'no other file keeps anything in the browser')
  // the auto-save is never started on the web page, and "auto-saved" is said only when something was stored (what it
  // says and when: tests/unit/auto-save.test.mjs)
  assert.match(await source('services/autoSave.ts'), /export function startAutoSave\(\): void \{\s*if \(IS_WEB_PAGE\) return/)
  assert.match(await source('services/autoSave.ts'), /if \(at === null\) return false/)
  // the assistant is on the web page too, with a person's own key held for the open tab only (spec 11, decision
  // 0347, which supersedes 0279 here). Its panel is a pane of the right column (decision 0287), mounted once, and
  // its settings are a section of the settings dialog there as in the app
  const column = await source('components/layout/RightColumn.tsx')
  assert.match(column, /const useChatShown = \(\): boolean => useUIStore\(\(s\) => s\.showChatPanel && s\.workspace === 'design'\)\r?\n/)
  assert.match(column, /const chat = useChatShown\(\)[\s\S]*\{chat && <div [^\n]*?><ChatPanel \/><\/div>\}/)
  assert.equal(column.split('<ChatPanel').length, 2, 'mounted once in the column')
  assert.match(await source('components/layout/SettingsDialog.tsx'), /\{ id: 'ai', label: t\('settings\.ai'\) \}/)
  // what the page keeps of the assistant is its settings, in the store that ends with the tab, and never a key: a
  // key is the host's, in a worker of the page (tests/unit/assistant-host.test.mjs, assistant-providers.test.mjs)
})

test('guard: the assistant\'s list of findings is made in its panel only, when a message is sent, and the window asks the network for nothing but its own folder', async () => {
  // decision 0236: the assistant reads the list of findings the window shows, as text. It is made for a message and
  // for nothing else, and it leaves the window one way only. Both follow from where it is made: one hook makes it,
  // when a message is sent; the hook lives in the assistant's panel and nowhere else; the panel is mounted in one
  // place; and the conversation it goes into is sent by one function, the assistant's loop, through the transport
  // to the host that holds the key (spec 11, part 1). The window itself never asks a provider.
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  assert.ok(files.length > 50, 'the scan sees the renderer')
  const where = { text: [], hook: [], panel: [], network: [], loop: [] }
  for (const f of files) {
    const code = await source(f)
    if (/\bfindingsContextText\(/.test(code) && f !== 'utils/findingsContext.ts') where.text.push(f)
    if (/\buseFindingsContext\(/.test(code) && f !== 'components/findings/useFindingsContext.ts') where.hook.push(f)
    if (/<ChatPanel\b/.test(code)) where.panel.push(f)
    if (/\bfetch\(|\bXMLHttpRequest\b|\bWebSocket\(|\bEventSource\(|\bsendBeacon\(/.test(code)) where.network.push(f)
    // whoever runs a conversation
    if (/\brunAssistant\(/.test(code) && f !== 'assistant/loop.ts') where.loop.push(f)
  }
  assert.deepEqual(where.text, ['components/findings/useFindingsContext.ts'], 'one hook makes the text')
  assert.deepEqual(where.hook, ['components/ai/ChatPanel.tsx'], 'the hook lives in the assistant\'s panel only')
  assert.deepEqual(where.panel, ['components/layout/RightColumn.tsx'], 'the panel is mounted in one place')
  // made when a message is sent, from the list as it is then: the hook hands back a function and works out nothing
  assert.match(await source('components/findings/useFindingsContext.ts'), /return useCallback\(\(\) => findingsContextText\(list, /)
  const panel = await source('components/ai/ChatPanel.tsx')
  assert.equal(panel.split('findingsRef.current()').length, 2, 'asked for once, where the message is sent')
  // what in the window can ask the network at all: the web page's own folder (services/webFiles.ts). A provider is
  // asked by the host, outside the window's code (src/shared/assistant/host.ts; tests/unit/assistant-host.test.mjs)
  assert.deepEqual(where.network.sort(), ['services/webFiles.ts'])
  assert.doesNotMatch(await source('services/webFiles.ts'), /findings|chat|openrouter|anthropic/i, 'the page\'s files know nothing of findings or the assistant')
  // a conversation is run from the assistant's panel only
  assert.deepEqual(where.loop.sort(), ['components/ai/ChatPanel.tsx'])
})

test('in the app the entries may be written: that they cannot is the web page\'s alone', async () => {
  // the same calls as tests/unit/web-page-entries.test.mjs, which is the web page; this file is the app
  const { notWritable, writesNoEntries } = await import('../../src/renderer/src/design/designSync.ts')
  const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
  const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
  const { emptyDesign } = await import('../../src/renderer/src/design/designModel.ts')
  assert.equal(writesNoEntries(), null)
  const target = 'Musterregal.abrichten.json'
  useUIStore.setState({ projectFile: { path: target, target, hash: 'p' } })
  try {
    // entries read beside the held project file: an entry may be changed
    useDesignStore.setState({ ...OFF, status: 'loaded', name: 'Musterregal.abrichten.entwurf.json', hash: 'e', projectTarget: target, design: emptyDesign('musterregal') })
    assert.equal(notWritable(), null)
    // no entries file beside it yet: the first acceptance of a finding may make it
    useDesignStore.setState({ ...OFF, status: 'none', projectTarget: target })
    assert.equal(notWritable(true), null)
  } finally {
    useDesignStore.setState({ ...OFF })
    useUIStore.setState({ projectFile: null })
  }
})

// ── Files on the web page ────────────────────────────────────────────────────

const PROJECT = JSON.stringify({ id: 'musterregal', name: 'Musterregal', assemblies: [] })
const ENTRIES = JSON.stringify({ format: 'abrichten-entwurf', version: 1, entries: [] })
const words = (key, values = {}) => `${key}${Object.keys(values).length ? ` ${JSON.stringify(values)}` : ''}`
/** A page with these files in its folder; `picks`: what the file dialog gives, in turn */
function page({ files = {}, examples = ['example-kitchen'], picks = [], startExample = null } = {}) {
  const read = []
  const api = createWebFiles({
    examples, startExample, t: words,
    hash: async (text) => `h${text.length}`,
    pick: async () => picks.shift() ?? null,
    read: async (path) => {
      read.push(path)
      if (files[path] instanceof Error) throw files[path]
      return files[path] ?? null
    }
  })
  return { api, read }
}
const KITCHEN = { [examplePath('example-kitchen')]: PROJECT, 'examples/example-kitchen/example-kitchen.abrichten.entwurf.json': ENTRIES }

test('the example is read from the page\'s own folder, accepted by token and held with its entries', async () => {
  const { api, read } = page({ files: KITCHEN })
  assert.equal(examplePath('example-kitchen'), 'examples/example-kitchen/example-kitchen.abrichten.json')
  const seen = await api.exampleFile('example-kitchen')
  assert.equal(seen.kind, 'file')
  assert.equal(seen.content, PROJECT)
  assert.deepEqual(read, [examplePath('example-kitchen'), `examples/example-kitchen/${designFileName('example-kitchen.abrichten.json')}`], 'relative paths, the entries named by the one rule')
  // nothing is held until the window accepts: the main process's rule
  assert.deepEqual(await api.designRead(seen.revision.target), { kind: 'noProject' })
  const revision = await api.acceptFile(seen.token)
  assert.deepEqual(revision, seen.revision)
  assert.equal(revision.path, 'example-kitchen/example-kitchen.abrichten.json', 'the file name, and the example as its folder')
  // the entries beside it: the file once, then "same" for the hash the window knows
  const entries = await api.designRead(revision.target)
  assert.deepEqual(entries, { kind: 'file', name: 'example-kitchen.abrichten.entwurf.json', hash: `h${ENTRIES.length}`, content: ENTRIES })
  assert.deepEqual(await api.designRead(revision.target, entries.hash), { kind: 'same', name: entries.name, hash: entries.hash })
  // for another file than the held one: nothing
  assert.deepEqual(await api.designRead('web:file:other.abrichten.json'), { kind: 'noProject' })
  // the entries are never written: the page has no file to write them to, and says so in the app's words
  await assert.rejects(api.designWrite(revision.target, '{}', entries.hash), /^Error: webPage\.entriesNotWritten$/)
  // the project came in and went (New, the sample): the file is let go
  await api.detachFile()
  assert.deepEqual(await api.designRead(revision.target), { kind: 'noProject' })
})

test('an example that is not published, not there or not readable is said, and nothing is held', async () => {
  const { api, read } = page({ files: { [examplePath('example-kitchen')]: new Error('HTTP 500') }, examples: ['example-kitchen', 'example-shelf'] })
  // a name the page does not publish is not even asked for: the address cannot make the page read another path
  assert.deepEqual(await api.exampleFile('../privat'), { kind: 'unavailable', path: '../privat/../privat.abrichten.json', reason: 'webPage.exampleNotPublished {"name":"../privat"}' })
  assert.deepEqual(read, [])
  assert.deepEqual(await api.exampleFile('example-kitchen'), { kind: 'unavailable', path: 'example-kitchen/example-kitchen.abrichten.json', reason: 'HTTP 500' })
  assert.deepEqual(await api.exampleFile('example-shelf'), { kind: 'unavailable', path: 'example-shelf/example-shelf.abrichten.json', reason: 'webPage.exampleMissing {"name":"example-shelf"}' })
  await assert.rejects(api.acceptFile('web:1'), /abrichten:project-file-changed/)
})

test('an example without entries, or with entries that cannot be read, opens and says which', async () => {
  let { api } = page({ files: { [examplePath('example-kitchen')]: PROJECT } })
  let seen = await api.exampleFile('example-kitchen')
  await api.acceptFile(seen.token)
  assert.deepEqual(await api.designRead(seen.revision.target), { kind: 'none', name: 'example-kitchen.abrichten.entwurf.json' })
  ;({ api } = page({ files: { ...KITCHEN, 'examples/example-kitchen/example-kitchen.abrichten.entwurf.json': new Error('HTTP 503') } }))
  seen = await api.exampleFile('example-kitchen')
  await api.acceptFile(seen.token)
  assert.deepEqual(await api.designRead(seen.revision.target), { kind: 'unavailable', name: 'example-kitchen.abrichten.entwurf.json', reason: 'HTTP 503' })
})

test('only the revision last read is accepted, and a withdrawn accept gives the file before back', async () => {
  const { api } = page({ files: KITCHEN, picks: [{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 5 }] })
  const first = await api.exampleFile('example-kitchen')
  const held = await api.acceptFile(first.token)
  const second = await api.fileOpen()
  // the older token is gone: refused as the main process refuses a revision that is no longer the file's
  await assert.rejects(api.acceptFile(first.token), (err) => conflictOf(err)?.reason === 'changed')
  await api.acceptFile(second.token)
  assert.deepEqual(await api.designRead(second.revision.target), { kind: 'none', name: 'Musterregal.abrichten.entwurf.json' }, 'a chosen file comes without the entries beside it')
  // the window could not load after the accept (newer edits came first): it holds the example again
  await api.withdrawFile(second.token)
  assert.equal((await api.designRead(held.target)).kind, 'file')
})

test('"Open" reads the file the person chooses, inside the page; none chosen, or one that does not read, is said', async () => {
  const { api, read } = page({ picks: [{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 1700000000000 }, null, { name: 'gross.abrichten.json', reason: 'file too large' }] })
  const seen = await api.fileOpen()
  assert.deepEqual(seen, { kind: 'file', token: seen.token, revision: { path: 'Musterregal.abrichten.json', target: 'web:file:Musterregal.abrichten.json', hash: `h${PROJECT.length}` }, content: PROJECT, modifiedAt: 1700000000000 })
  assert.equal(await api.fileOpen(), null)
  assert.deepEqual(await api.fileOpen(), { kind: 'unavailable', path: 'gross.abrichten.json', reason: 'file too large' })
  assert.deepEqual(read, [], 'a chosen file asks the page\'s folder for nothing')
})

test('the example named in the address is the file the page is started with, once', async () => {
  const { api } = page({ files: KITCHEN, startExample: 'example-kitchen' })
  const seen = await api.startFile()
  assert.equal(seen.kind, 'file')
  assert.equal(seen.revision.target, 'web:example:example-kitchen')
  assert.equal(await api.startFile(), null)
  // no example in the address: nothing to start with
  assert.equal(await page({ files: KITCHEN }).api.startFile(), null)
  // a name the page does not publish: said through the same door
  assert.equal((await page({ files: KITCHEN, startExample: 'anderes' }).api.startFile()).reason, 'webPage.exampleNotPublished {"name":"anderes"}')
})

test('what a browser cannot do is left out of the bridge, so the window falls back by itself', async () => {
  const { api } = page()
  // saving and exporting stay a download (services/projectFile.ts, services/exportFile.ts); nothing watches a disk
  for (const missing of ['fileSave', 'fileExport', 'checkFile', 'keepFile', 'restoreFile', 'onFileNotice', 'onStartFile', 'reportState', 'onMenuCommand']) {
    assert.equal(api[missing], undefined, missing)
  }
  const files = await source('services/webFiles.ts')
  assert.doesNotMatch(files, /createObjectURL|\.download\s*=/, 'the bridge downloads nothing itself')
  assert.match(files, /cache: 'no-cache'/)
  assert.match(files, /new URL\(path, win\.document\.baseURI\)/, 'the page\'s own folder, under any path of a host')
  // the words the bridge and the page ask for exist in both languages
  for (const lang of ['de', 'en']) {
    const w = JSON.parse(await source(`i18n/${lang}.json`)).webPage
    for (const key of ['notice', 'exampleNote', 'keepsNothing', 'desktopOnly', 'desktopFiles', 'desktopEntries', 'desktopAssistant', 'desktopScripts', 'status', 'openExample', 'exampleNotPublished', 'exampleMissing', 'entriesNotWritten']) {
      assert.equal(typeof w[key], 'string', `${lang}: webPage.${key}`)
    }
  }
  // the example's open points are the kitchen's own ("ihre", its), not the reader's (the formal "Ihre")
  const de = JSON.parse(await source('i18n/de.json')).webPage
  assert.match(de.exampleNote, /: ihre offenen Punkte/)
})
