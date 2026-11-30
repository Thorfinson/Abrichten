// The assistant's entries on the web page (spec 11 part 3; decisions 0237, 0240): where the page writes no entries —
// the published example — the proposing tool for entries refuses with that rule's sentence. The rule is the design
// module's (design/designSync writesNoEntries, asked where every write of the window asks it: notWritable), not one of
// the assistant's own, so the tool refuses exactly where the entries panel does.
// This file IS the web page: a window and a document with the page's mark stand in before the app's modules load
// (as tests/unit/web-page-entries.test.mjs). Known answers:
//  - with the published example held, proposing an entry is refused, in the sentence the entries panel shows there,
//    in both languages; without a project file no entry is proposed either;
//  - no proposal is made and the bridge is never asked to write;
//  - the reading tools go on answering there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const META = 'meta[name="abrichten-web-page"]'
globalThis.document = { querySelector: (selector) => (selector === META ? { getAttribute: (name) => (name === 'content' ? 'example-kitchen' : null) } : null) }
globalThis.window = { location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {} }

await import('../../scripts/lib/app.mjs')
const { IS_WEB_PAGE } = await import('../../src/renderer/src/services/webPage.ts')
const { default: i18n } = await import('../../src/renderer/src/i18n/index.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const { emptyDesign } = await import('../../src/renderer/src/design/designModel.ts')
const { runAssistantTool, pendingProposals } = await import('../../src/renderer/src/assistant/run.ts')

// the rule's own sentence, as the entries panel shows it there: read from the app's words, not written a second time
const words = { de: JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')), en: JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')) }
const SENTENCE = { de: words.de.webPage.entriesNotWritten, en: words.en.webPage.entriesNotWritten }
// a bridge that would write: what it is asked is counted, and nothing may ever be
const written = []
window.electronAPI = { designWrite: async (...args) => { written.push(args); return { hash: 'h', name: 'x.abrichten.entwurf.json' } } }

const TARGET = 'web:example:example-kitchen'
const board = { id: 'fb', name: 'Fachboden', width: 564, height: 19, depth: 280, position: { x: 18, y: 350, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c' }
useProjectStore.getState().loadProject({ id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [board] }] })
const add = { title: 'Frage', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Reichen 19 mm?', links: [{ kind: 'part', id: 'fb' }] }] }] }

test('this file is the web page, by the one rule', () => {
  assert.equal(IS_WEB_PAGE, true)
  assert.ok(SENTENCE.de.length > 20 && SENTENCE.en.length > 20 && SENTENCE.de !== SENTENCE.en)
})

for (const state of ['loaded', 'none', 'off']) {
  test(`on the web page no entry is proposed for the published example: refused in that rule's sentence (entries ${state})`, async () => {
    useUIStore.setState({ projectFile: state === 'off' ? null : { path: 'example-kitchen/example-kitchen.abrichten.json', target: TARGET, hash: 'p' }, exportStatus: '' })
    useDesignStore.setState({
      ...OFF,
      ...(state === 'loaded' ? { status: 'loaded', name: 'example-kitchen.abrichten.entwurf.json', hash: 'e', projectTarget: TARGET, design: emptyDesign('musterregal') } : {}),
      ...(state === 'none' ? { status: 'none', name: 'Mein Regal.abrichten.entwurf.json', projectTarget: TARGET } : {})
    })
    for (const lang of ['de', 'en']) {
      await i18n.changeLanguage(lang)
      const told = await runAssistantTool('propose_entries', add)
      assert.equal(told.ok, false)
      // the example held: the page's own sentence; no project file held: there is nothing to write the entries beside
      if (state !== 'off') assert.ok(told.text.includes(SENTENCE[lang]), told.text)
      assert.equal(told.proposalId, undefined)
    }
    await i18n.changeLanguage('de')
    assert.deepEqual(pendingProposals(), [])
    assert.deepEqual(written, [], 'the bridge is never asked to write')
  })
}

test('the reading tools answer on the web page as in the app', async () => {
  const outline = await runAssistantTool('project_outline', {})
  assert.equal(outline.ok, true)
  assert.match(outline.text, /project: "Musterregal"/)
  assert.equal((await runAssistantTool('find_parts', { name: 'fach' })).ok, true)
})
