// The entries on the web page (decisions 0240, 0233): shown, never written, and that is said before a person types
// anything — in the entries panel and where a finding is accepted — not only when a write is refused.
// This file IS the web page: a window and a document with the page's mark stand in before the app's modules load
// (services/webPage.ts reads the mark once, when it loads; every other unit test is the app, where the same calls
// answer "may be written": web-page.test.mjs). Known answers:
//  - one rule says "this is the web page" (services/webPage.ts IS_WEB_PAGE), and one sentence, in both languages,
//    says what follows for the entries;
//  - whatever the entries' state — the example's entries loaded, a file of one's own without entries, no file at
//    all — the window may not write, and may not make an entries file either;
//  - accepting a finding is blocked with that sentence, also where the app would say "save the project as a file
//    first", which would not help on the web page;
//  - a write asked for all the same is refused in the same words, and the bridge is never asked to write.
// In a browser, with the published example: tests/e2e/180-web-page.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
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
const { default: i18n } = await import('../../src/renderer/src/i18n/index.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const { emptyDesign } = await import('../../src/renderer/src/design/designModel.ts')
const { acceptFindingInWindow, applyInWindow, notWritable, writesNoEntries } = await import('../../src/renderer/src/design/designSync.ts')
const { useAcceptBlocked } = await import('../../src/renderer/src/components/findings/designFindings.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const source = (file) => readFile(join(ROOT, file), 'utf8')
const SENTENCE = {
  de: 'die Webseite zeigt Einträge und kann keine schreiben, weil sie nichts aufbewahrt; das kann die Desktop-App',
  en: 'the web page shows entries and cannot write any, as it keeps nothing; the desktop app can'
}

// a bridge that would write: what it is asked is counted, and nothing may ever be
const written = []
window.electronAPI = { designWrite: async (...args) => { written.push(args); return { hash: 'h', name: 'x.abrichten.entwurf.json' } } }

const TARGET = 'web:example:example-kitchen'
/** The window as it stands with a project file and its entries */
function hold(state) {
  useUIStore.setState({ projectFile: state === 'off' ? null : { path: 'example-kitchen/example-kitchen.abrichten.json', target: TARGET, hash: 'p' }, exportStatus: '' })
  useDesignStore.setState({
    ...OFF,
    ...(state === 'loaded' ? { status: 'loaded', name: 'example-kitchen.abrichten.entwurf.json', hash: 'e', projectTarget: TARGET, design: emptyDesign('musterregal') } : {}),
    ...(state === 'none' ? { status: 'none', name: 'Mein Regal.abrichten.entwurf.json', projectTarget: TARGET } : {})
  })
}

test('this file is the web page, by the one rule, and the sentence is one, in both languages', async () => {
  assert.equal(META, `meta[name="${WEB_PAGE_META}"]`)
  assert.equal(IS_WEB_PAGE, true)
  for (const lang of ['de', 'en']) {
    await i18n.changeLanguage(lang)
    assert.equal(writesNoEntries(), SENTENCE[lang])
    assert.equal(i18n.t('webPage.entriesNotWritten'), SENTENCE[lang])
    // as the entries panel says it (design/DesignPanel.tsx, data-testid design-read-only)
    assert.equal(i18n.t('design.panel.readOnly', { why: notWritable() }), `${lang === 'de' ? 'Nur lesen' : 'Read only'}: ${SENTENCE[lang]}`)
  }
})

test('the window may not write the entries on the web page, whatever their state, and makes no entries file', async () => {
  await i18n.changeLanguage('en')
  for (const state of ['loaded', 'none', 'off']) {
    hold(state)
    assert.equal(notWritable(), SENTENCE.en, `${state}: an entry is not changed`)
    assert.equal(notWritable(true), SENTENCE.en, `${state}: no entries file is made`)
  }
})

test('accepting a finding is blocked with that sentence before a reason is typed, also where no file is held', async () => {
  // rendered as the list of findings renders it; a server render reads the stores as they start: no project file
  // held, where the app says "save or open the project as a file first" — which would not help on the web page
  hold('off')
  for (const lang of ['de', 'en']) {
    await i18n.changeLanguage(lang)
    let blocked
    renderToStaticMarkup(createElement(() => { blocked = useAcceptBlocked(); return null }))
    assert.equal(blocked, SENTENCE[lang])
    assert.notEqual(blocked, i18n.t('findings.accept.noFile'))
  }
  // the hook asks the one rule first, before anything about a file
  const hook = await source('components/findings/designFindings.ts')
  const body = hook.slice(hook.indexOf('export function useAcceptBlocked'))
  assert.ok(body.indexOf('writesNoEntries()') > 0 && body.indexOf('writesNoEntries()') < body.indexOf('findings.accept.noFile'), 'the web page is said before "no file"')
})

test('a write asked for all the same is refused in the same words, and the bridge is never asked', async () => {
  await i18n.changeLanguage('en')
  for (const state of ['loaded', 'none']) {
    hold(state)
    assert.equal(await acceptFindingInWindow('statics:fb', 'Accepted as it is', 'It stands against the wall.'), false, state)
    assert.equal(useUIStore.getState().exportStatus, `The entries file is not changed as it is: ${SENTENCE.en}`)
    useUIStore.setState({ exportStatus: '' })
    assert.equal(await applyInWindow('confirm', ['E1']), false, state)
    assert.equal(useUIStore.getState().exportStatus, `The entries file is not changed as it is: ${SENTENCE.en}`)
  }
  assert.deepEqual(written, [], 'nothing was handed to the bridge')
  assert.equal(useDesignStore.getState().design, null, 'and no entries were made in the window')
})

test('guard: one rule for "this is the web page", read by the entries through one function', async () => {
  // the mark is read in services/webPage.ts and nowhere else; the entries ask IS_WEB_PAGE in one place
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  assert.ok(files.length > 50, 'the scan sees the renderer')
  const reads = { mark: [], sentence: [], rule: [] }
  for (const f of files) {
    const text = await source(f)
    if (/readWebPageMark\(|WEB_PAGE_META\b|abrichten-web-page/.test(text)) reads.mark.push(f)
    if (/webPage\.entriesNotWritten/.test(text)) reads.sentence.push(f)
    if (/\bwritesNoEntries\(\)/.test(text)) reads.rule.push(f)
  }
  assert.deepEqual(reads.mark, ['services/webPage.ts'])
  assert.deepEqual(reads.sentence.sort(), ['design/designSync.ts', 'services/webFiles.ts'], 'the window\'s rule and the bridge\'s refusal say the one sentence')
  assert.deepEqual(reads.rule.sort(), ['components/findings/designFindings.ts', 'design/designSync.ts'])
  const sync = await source('design/designSync.ts')
  assert.match(sync, /import \{ IS_WEB_PAGE \} from '\.\.\/services\/webPage'/)
  assert.match(sync, /export const writesNoEntries = \(\): string \| null => \(IS_WEB_PAGE \? t\('webPage\.entriesNotWritten'\) : null\)/)
  // every write of the window goes through writeInWindow, which asks notWritable first; notWritable asks the rule first
  assert.match(sync, /export function notWritable\(create = false\): string \| null \{\s*(\/\/[^\n]*\s*)?const never = writesNoEntries\(\)\s*if \(never\) return never/)
  // (since spec 11 the write tries first what it would write — tryInWindow, which a proposal of entries asks too — and
  // that is where notWritable is asked: one place for a write and for a dry run; the write says what it is told)
  assert.match(sync, /export function tryInWindow\([^\n]*\n\s*const why = notWritable\(create\)\s*if \(why\) return \{ refused: t\('design\.refused\.notWritable', \{ why \}\) \}/)
  assert.match(sync, /const tried = tryInWindow\(plan, create, agent\)\s*if \('refused' in tried\) return \{ written: false, why: tried\.refused \}/)
  assert.match(sync, /if \(!r\.written && r\.why\) say\(r\.why\)/)
  assert.equal(sync.match(/\.designWrite\(/g).length, 1, 'one place writes the entries file')
  // the entries panel shows the reason and offers a new entry, an entry's form and its actions only where it may write
  const panel = await source('design/DesignPanel.tsx')
  assert.match(panel, /const why = notWritable\(\)/)
  assert.match(panel, /data-testid="design-read-only">\{t\('design\.panel\.readOnly', \{ why \}\)\}/)
  assert.match(panel, /\{report && !why && \(/)
  assert.match(panel, /writable=\{!why\}/)
})
