// The entries on the web page (decisions 0240, 0233, 0356). The page keeps nothing, and it holds what a person works on
// in the tab until "Save" hands it over. So:
//  - the published example is shown and never changed: its entries are the ones published beside it. That is said
//    before a person types anything — in the entries panel and where a finding is accepted — not only when a write is
//    refused, in one sentence, in both languages;
//  - in a project of one's own (a file or a bundle opened, a project saved from the tab) the entries are written: into
//    the tab, through the page's own bridge, and they are in what "Save" downloads. This supersedes decision 0237 for
//    a project of one's own;
//  - without a project file held, the page says what the app says: save or open the project as a file first — which
//    now helps on the page too, because a saved project is held.
// This file IS the web page: a window and a document with the page's mark stand in before the app's modules load
// (services/webPage.ts reads the mark once, when it loads; every other unit test is the app, where the same calls
// answer "may be written": web-page.test.mjs).
// In a browser, with the published example and a bundle: tests/e2e/180-web-page.spec.ts, 293-web-bundle.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

// the page as scripts/build-pages.mjs marks it, and no bridge of the desktop app: before anything of the app loads
const META = 'meta[name="abrichten-web-page"]'
globalThis.document = { querySelector: (selector) => (selector === META ? { getAttribute: (name) => (name === 'content' ? 'example-kitchen' : null) } : null) }
globalThis.window = { location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {} }

// the app's sources in Node, with the import forms they use (scripts/lib/app.mjs registers the loader)
await import('../../scripts/lib/app.mjs')
const { IS_WEB_PAGE, WEB_PAGE_META } = await import('../../src/renderer/src/services/webPage.ts')
const { createWebFiles, isExampleTarget } = await import('../../src/renderer/src/services/webFiles.ts')
const { default: i18n } = await import('../../src/renderer/src/i18n/index.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const { emptyDesign } = await import('../../src/renderer/src/design/designModel.ts')
const { acceptFindingInWindow, applyInWindow, notWritable, readDesignNow, writeInWindow, writesNoEntries } = await import('../../src/renderer/src/design/designSync.ts')
const { useAcceptBlocked } = await import('../../src/renderer/src/components/findings/designFindings.ts')
const { unpackBundle } = await import('../../src/shared/bundle.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const source = (file) => readFile(join(ROOT, file), 'utf8')
const SENTENCE = {
  de: 'das veröffentlichte Beispiel wird gezeigt und nicht geändert; in einem eigenen Projekt schreibst du hier Einträge, und sie bleiben in diesem Tab, bis du speicherst',
  en: 'the published example is shown and not changed; in a project of your own you write entries here, and they stay in this tab until you save'
}

// a bridge that would write: what it is asked is counted
const written = []
const counting = { designWrite: async (...args) => { written.push(args); return { hash: 'h', name: 'x.abrichten.entwurf.json' } } }
window.electronAPI = counting

const EXAMPLE = 'web:example:example-kitchen'
const OWN = 'web:file:Mein Regal.abrichten.json'
/** The window as it stands with a project file and its entries */
function hold(target, state) {
  const path = target === EXAMPLE ? 'example-kitchen/example-kitchen.abrichten.json' : 'Mein Regal.abrichten.json'
  useUIStore.setState({ projectFile: target === null ? null : { path, target, hash: 'p' }, exportStatus: '' })
  useDesignStore.setState({
    ...OFF,
    ...(state === 'loaded' ? { status: 'loaded', name: 'x.abrichten.entwurf.json', hash: 'e', projectTarget: target, design: emptyDesign('musterregal') } : {}),
    ...(state === 'none' ? { status: 'none', name: 'x.abrichten.entwurf.json', projectTarget: target } : {})
  })
}

test('this file is the web page, by the one rule; the published example has one sentence, in both languages', async () => {
  assert.equal(META, `meta[name="${WEB_PAGE_META}"]`)
  assert.equal(IS_WEB_PAGE, true)
  // which file is the published example is the page's files' to say, in one place
  assert.deepEqual([isExampleTarget(EXAMPLE), isExampleTarget(OWN), isExampleTarget(null), isExampleTarget(undefined)], [true, false, false, false])
  for (const lang of ['de', 'en']) {
    await i18n.changeLanguage(lang)
    hold(EXAMPLE, 'loaded')
    assert.equal(writesNoEntries(), SENTENCE[lang])
    assert.equal(i18n.t('webPage.entriesNotWritten'), SENTENCE[lang])
    // as the entries panel says it (design/DesignPanel.tsx, data-testid design-read-only)
    assert.equal(i18n.t('design.panel.readOnly', { why: notWritable() }), `${lang === 'de' ? 'Nur lesen' : 'Read only'}: ${SENTENCE[lang]}`)
    // a project of one's own, and no project file at all: the rule has nothing to say
    hold(OWN, 'loaded')
    assert.equal(writesNoEntries(), null)
    hold(null, 'off')
    assert.equal(writesNoEntries(), null)
  }
})

test('with the published example held the window may not write, whatever the entries\' state, and makes no entries file', async () => {
  await i18n.changeLanguage('en')
  for (const state of ['loaded', 'none']) {
    hold(EXAMPLE, state)
    assert.equal(notWritable(), SENTENCE.en, `${state}: an entry is not changed`)
    assert.equal(notWritable(true), SENTENCE.en, `${state}: no entries file is made`)
  }
})

test('with a project of one\'s own held the entries may be written, and the first one makes them', async () => {
  await i18n.changeLanguage('en')
  hold(OWN, 'loaded')
  assert.equal(notWritable(), null)
  // no entries yet: the first acceptance of a finding makes them, as in the desktop app
  hold(OWN, 'none')
  assert.equal(notWritable(true), null)
  // without a project file held: the app's own sentence, as in the desktop app
  hold(null, 'off')
  assert.equal(notWritable(), 'No project file held: the entries lie next to the project file.')
})

test('accepting a finding is blocked for the example before a reason is typed; without a file the page says what the app says', async () => {
  // rendered as the list of findings renders it; a server render reads the stores as they start (no project file held),
  // while the rule for the published example reads the window as it is
  for (const lang of ['de', 'en']) {
    await i18n.changeLanguage(lang)
    let blocked
    hold(EXAMPLE, 'loaded')
    renderToStaticMarkup(createElement(() => { blocked = useAcceptBlocked(); return null }))
    assert.equal(blocked, SENTENCE[lang])
    // no project file: save or open it as a file first. On the page that helps now: a saved project is held
    hold(null, 'off')
    renderToStaticMarkup(createElement(() => { blocked = useAcceptBlocked(); return null }))
    assert.equal(blocked, i18n.t('findings.accept.noFile'))
  }
  // the hook asks the one rule first, before anything about a file
  const hook = await source('components/findings/designFindings.ts')
  const body = hook.slice(hook.indexOf('export function useAcceptBlocked'))
  assert.ok(body.indexOf('writesNoEntries()') > 0 && body.indexOf('writesNoEntries()') < body.indexOf('findings.accept.noFile'), 'the published example is said before "no file"')
})

test('a write asked for all the same on the example is refused in the same words, and the bridge is never asked', async () => {
  await i18n.changeLanguage('en')
  for (const state of ['loaded', 'none']) {
    hold(EXAMPLE, state)
    assert.equal(await acceptFindingInWindow('statics:fb', 'Accepted as it is', 'It stands against the wall.'), false, state)
    assert.equal(useUIStore.getState().exportStatus, `The entries file is not changed as it is: ${SENTENCE.en}`)
    useUIStore.setState({ exportStatus: '' })
    assert.equal(await applyInWindow('confirm', ['E1']), false, state)
    assert.equal(useUIStore.getState().exportStatus, `The entries file is not changed as it is: ${SENTENCE.en}`)
  }
  assert.deepEqual(written, [], 'nothing was handed to the bridge')
  assert.equal(useDesignStore.getState().design, null, 'and no entries were made in the window')
})

test('in a project of one\'s own an entry is written into the tab through the page\'s own bridge, and is in what "Save" hands over', async () => {
  await i18n.changeLanguage('en')
  const sha = (text) => createHash('sha256').update(text).digest('hex')
  const PROJECT = JSON.stringify({ id: 'musterregal', name: 'Mein Regal', assemblies: [] })
  // the page's files, as main.tsx installs them, with a file dialog that gives one project file
  const files = createWebFiles({
    examples: ['example-kitchen'], startExample: null, t: (key) => i18n.t(key), read: async () => null, hash: async (text) => sha(text),
    pick: async () => ({ name: 'Mein Regal.abrichten.json', text: PROJECT, modifiedAt: 1 })
  })
  window.electronAPI = files
  try {
    const seen = await files.fileOpen()
    const revision = await files.acceptFile(seen.token)
    useUIStore.setState({ projectFile: revision, exportStatus: '' })
    useDesignStore.setState({ ...OFF })
    await readDesignNow()
    assert.equal(useDesignStore.getState().status, 'none', 'a project file comes without entries')
    assert.deepEqual(files.state(), { own: true, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: PROJECT.length, large: false })
    // the first entry makes the entries, in the tab (the window does that when a finding is accepted)
    assert.equal(await writeInWindow((apply) => { apply('addEntry', [{ kind: 'decision', statement: 'Seiten aus 18 mm Multiplex' }]) }, true), true, useUIStore.getState().exportStatus)
    const held = useDesignStore.getState()
    assert.deepEqual([held.status, held.design.entries.map((e) => e.id), held.name], ['loaded', ['E1'], 'Mein Regal.abrichten.entwurf.json'])
    // through the door "window", by a person, as in the desktop app
    assert.deepEqual([held.design.entries[0].entered.via, held.design.entries[0].provenance.agent], ['window', 'person'])
    // then every action of the panel, over the version read
    assert.equal(await applyInWindow('updateEntry', ['E1', { reason: 'Die Kanten bleiben sichtbar.' }]), true, useUIStore.getState().exportStatus)
    assert.equal(useDesignStore.getState().hash, (await files.designRead(revision.target)).hash)
    // the tab holds them, unsaved, and "Save" is the bundle now
    assert.deepEqual({ ...files.state(), bytes: 0 }, { own: true, entries: true, attachments: 0, documents: 0, saves: 'bundle', unsaved: true, bytes: 0, large: false })
    const saved = await files.save('Mein Regal.abrichten.json', PROJECT)
    assert.equal(saved.name, 'Mein Regal.abrichten.zip')
    const bundle = await unpackBundle(saved.bytes)
    assert.equal(new TextDecoder().decode(bundle.project.bytes), PROJECT, 'the project file as it was saved, byte for byte')
    const entries = JSON.parse(new TextDecoder().decode(bundle.entries.bytes))
    assert.deepEqual(entries.entries.map((e) => [e.id, e.statement, e.reason]), [['E1', 'Seiten aus 18 mm Multiplex', 'Die Kanten bleiben sichtbar.']])
    assert.equal(sha(new TextDecoder().decode(bundle.entries.bytes)), useDesignStore.getState().hash, 'the entries as the window holds them')
    assert.equal(files.state().unsaved, false)
    // a version the window did not read is not written over, as on a disk
    await assert.rejects(files.designWrite(revision.target, '{}', 'another'), /abrichten:project-file-changed Mein Regal\.abrichten\.entwurf\.json/)
  } finally {
    window.electronAPI = counting
    hold(null, 'off')
  }
})

test('guard: one rule for "this is the web page", one for "the published example", read by the entries through one function', async () => {
  // the mark is read in services/webPage.ts and nowhere else; the entries ask the rule in one place
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  assert.ok(files.length > 50, 'the scan sees the renderer')
  const reads = { mark: [], sentence: [], rule: [], example: [] }
  for (const f of files) {
    const text = await source(f)
    if (/readWebPageMark\(|WEB_PAGE_META\b|abrichten-web-page/.test(text)) reads.mark.push(f)
    if (/webPage\.entriesNotWritten/.test(text)) reads.sentence.push(f)
    if (/\bwritesNoEntries\(\)/.test(text)) reads.rule.push(f)
    if (/\bisExampleTarget\(/.test(text)) reads.example.push(f)
  }
  assert.deepEqual(reads.mark, ['services/webPage.ts'])
  assert.deepEqual(reads.sentence.sort(), ['design/designSync.ts', 'services/webFiles.ts'], 'the window\'s rule and the bridge\'s refusal say the one sentence')
  assert.deepEqual(reads.rule.sort(), ['components/findings/designFindings.ts', 'design/designSync.ts'])
  assert.deepEqual(reads.example.sort(), ['design/designSync.ts', 'services/webFiles.ts'], 'which file is the published example: asked of the page\'s files')
  const sync = await source('design/designSync.ts')
  assert.match(sync, /import \{ IS_WEB_PAGE \} from '\.\.\/services\/webPage'/)
  assert.match(sync, /export const writesNoEntries = \(\): string \| null => \(IS_WEB_PAGE && isExampleTarget\(ui\(\)\.projectFile\?\.target\) \? t\('webPage\.entriesNotWritten'\) : null\)/)
  // every write of the window goes through writeInWindow, which asks notWritable first; notWritable asks the rule first
  assert.match(sync, /export function notWritable\(create = false\): string \| null \{\s*(\/\/[^\n]*\s*)?const never = writesNoEntries\(\)\s*if \(never\) return never/)
  // (since spec 11 the write tries first what it would write — tryInWindow, which a proposal of entries asks too — and
  // that is where notWritable is asked: one place for a write and for a dry run; the write says what it is told)
  assert.match(sync, /export function tryInWindow\([^\n]*\n\s*const why = notWritable\(create\)\s*if \(why\) return \{ refused: t\('design\.refused\.notWritable', \{ why \}\) \}/)
  assert.match(sync, /const tried = tryInWindow\(plan, create, agent\)\s*if \('refused' in tried\) return \{ written: false, why: tried\.refused \}/)
  assert.match(sync, /if \(!r\.written && r\.why\) say\(r\.why\)/)
  assert.equal(sync.match(/\.designWrite\(/g).length, 1, 'one place writes the entries file')
  // the bridge refuses a write for the example itself, entries and attachments alike, before it changes anything
  const bridge = await source('services/webFiles.ts')
  assert.match(bridge, /function ownFor\(projectTarget: string\): Seen \{\s*const seen = heldFor\(projectTarget\)\s*if \(isExampleTarget\(projectTarget\)\) throw new Error\(t\('webPage\.entriesNotWritten'\)\)/)
  for (const call of ['designWrite', 'attachmentAdd', 'attachmentRemove']) {
    assert.match(bridge, new RegExp(`async ${call}\\([^)]*\\)[^{]*\\{\\s*(const seen = )?ownFor\\(projectTarget\\)`), `${call} asks first`)
  }
  // the entries panel shows the reason and offers a new entry, an entry's form and its actions only where it may write
  const panel = await source('design/DesignPanel.tsx')
  // (where the project has no entries yet the panel may make their file with the first entry: decision 0362)
  assert.match(panel, /const why = notWritable\(first\)/)
  assert.match(panel, /data-testid="design-read-only">\{t\('design\.panel\.readOnly', \{ why \}\)\}/)
  assert.match(panel, /\{report && !why && \(/)
  assert.match(panel, /writable=\{!why\}/)
  // and a file is added to an entry, or deleted, only after the same question
  const actions = await source('design/attachmentActions.ts')
  assert.equal(actions.split('const why = notWritable()').length, 3, 'attaching and deleting ask first')
})
