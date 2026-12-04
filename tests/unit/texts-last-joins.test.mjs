// The last joins of spec 13 (decisions 0450–0452): what the parts built side by side say together. Known answers on an
// invented shelf unit "Musterregal" whose texts are German, with English beside them:
//  - who can confirm a translation is one rule (utils/texts confirmableText) for the text field, an entry's two columns
//    and the Texts panel; each offers "Read, says the same" for a translation a person's word accepted outside the
//    window, and says that word beside it (E83).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { app } from './tsx-loader.mjs'
import { translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

// the window the stores report their state to: nothing of it is used here
globalThis.document ??= { querySelector: () => null }
globalThis.window ??= { location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {} }

const { textHash, confirmableText, TEXT_STATES } = await app('renderer/src/utils/texts.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { default: i18n } = await app('renderer/src/i18n/index.ts')
const { TextField, textFieldModel } = await app('renderer/src/components/ui/TextField.tsx')
const { DesignTranslations } = await app('renderer/src/design/DesignTranslations.tsx')
const { confirmable } = await app('renderer/src/components/panels/textsPanelModel.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const de = await translator('de')
const WORD = { by: 'the owner', at: '2026-12-02', wording: 'Ich akzeptiere jetzt alle.', via: 'script' }
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', partNo: 1, ...extra })
const acceptedHashOf = async (r) => (await app('renderer/src/utils/byWord.ts')).acceptedHash(r)

/** Musterregal: one part whose English a script wrote and a person's word accepted, one in step and read */
async function musterregal() {
  const accepted = { text: 'Left side', of: textHash('Seite links') }
  return {
    formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'a1', name: 'Regal', visible: true, joints: [], boards: [
      board('sl', 'Seite links', { translations: { en: { name: accepted } } }),
      board('fb', 'Fachboden', { partNo: 2, translations: { en: { name: { text: 'Shelf', of: textHash('Fachboden') } } } })
    ] }],
    acceptedByWord: [{ ...WORD, texts: { 'board:sl': { en: { name: await acceptedHashOf(accepted) } } } }]
  }
}
/** As the window draws it: a store's hook reads the store's first state on the server */
const asDrawn = () => Object.assign(useProjectStore.getInitialState(), useProjectStore.getState())

test('one rule says who can confirm a translation: not read, older, or accepted on a word (E83)', () => {
  const read = { text: 'Left side', of: 'x' }
  for (const state of TEXT_STATES) {
    assert.equal(confirmableText(read, state, true), true, `${state}: a word accepted it, and nobody read it here`)
    assert.equal(confirmableText({ ...read, unread: 'script' }, state, false), true, `${state}: a script wrote it`)
    assert.equal(confirmableText(undefined, state, true), false, 'no translation, nothing to confirm')
  }
  assert.equal(confirmableText(read, 'inStep', false), false)
  assert.equal(confirmableText(read, 'translationOlder', false), true)
  // the three places that offer it ask the one rule
  for (const file of ['components/ui/TextField.tsx', 'design/DesignTranslations.tsx', 'components/panels/textsPanelModel.ts']) {
    const src = readFileSync(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')
    assert.match(src, /confirmableText\(/, `${file} asks utils/texts confirmableText`)
    assert.doesNotMatch(src, /'translationOlder' \|\||=== 'translationOlder'/, `${file} has no rule of its own`)
  }
  assert.equal(confirmable({ record: read, state: 'inStep', pair: false }, WORD), true)
})

test('the text field offers to confirm a translation a word accepted, and says the word (E83)', async () => {
  const p = await musterregal()
  const [sl, fb] = p.assemblies[0].boards
  assert.equal(textFieldModel('board', sl, 'name', 'de', 'de', WORD).confirmable, true)
  assert.equal(textFieldModel('board', sl, 'name', 'de', 'de').confirmable, false, 'without the word: in step and read')
  useProjectStore.getState().loadProject(structuredClone(p))
  await i18n.changeLanguage('en')
  asDrawn()
  const field = (owner) => renderToStaticMarkup(createElement(TextField, { target: { board: owner.id }, owner, path: 'name', onPlain: () => {}, label: 'Name', actions: { setTexts() {}, setTextLanguage() {}, confirmTexts() {} } }))
  const accepted = field(sl)
  assert.match(accepted, /data-testid="text-field-marks-confirm"/)
  assert.match(accepted, /data-testid="text-field-marks-word"[^>]*>accepted on the word of the owner on 2026-12-02, not read in the window/)
  const inStep = field(fb)
  assert.doesNotMatch(inStep, /text-field-marks-confirm|text-field-marks-word/)
})

test('an entry\'s two columns offer to confirm a translation a word accepted, and say the word (E83)', async () => {
  const byWord = await app('renderer/src/utils/byWord.ts')
  const translation = { text: 'Shelf board 19 mm', of: textHash('Fachboden 19 mm') }
  const entry = { id: 'E1', kind: 'decision', status: 'decided', statement: 'Fachboden 19 mm', translations: { en: { statement: translation } },
    acceptedByWord: { ...WORD, seen: 'x', texts: { en: { statement: byWord.acceptedHash(translation) } } } }
  useProjectStore.getState().loadProject(structuredClone(await musterregal()))
  await i18n.changeLanguage('de')
  asDrawn()
  const html = renderToStaticMarkup(createElement(DesignTranslations, { holder: entry, target: 'E1', writable: true }))
  assert.match(html, /data-testid="design-translations-confirm"/)
  assert.match(html, /data-testid="design-translation-word"[^>]*>auf das Wort von the owner am 2026-12-02 angenommen, nicht im Fenster gelesen/)
  const plain = renderToStaticMarkup(createElement(DesignTranslations, { holder: { ...entry, acceptedByWord: undefined }, target: 'E1', writable: true }))
  assert.doesNotMatch(plain, /design-translations-confirm|design-translation-word/)
  assert.ok(de('texts.mark.confirm'))
})

// ── E84: the words of an acceptance on a person's word, with their translation beside them ─────────────────────────

test('the words of an acceptance stay as said, and their translation stands beside them wherever they are said (E84)', async () => {
  const { runActions } = await app('renderer/src/store/projectActions.ts')
  const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
  const { validateProject } = await app('renderer/src/utils/validateProject.ts')
  const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
  const byWord = await app('renderer/src/utils/byWord.ts')
  const { printTextsOf, printTextsLine } = await app('renderer/src/utils/textMarks.ts')
  const { projectFileContent } = await app('shared/projectFile.ts')
  const { byWordBare } = await import('../../scripts/publish-example.mjs')
  const en = await translator('en')
  // the words said in German, their English beside them (the project's texts are German here, as invented above)
  const said = { by: 'the owner', at: '2026-12-02', wording: 'Ich akzeptiere jetzt alle.', translation: { en: 'I accept them all now.' } }
  assert.equal(byWord.wordRefusal(said), null)
  assert.equal(byWord.wordRefusal({ ...said, translation: { en: '' } }), 'translation')
  assert.equal(byWord.wordRefusal({ ...said, translation: { en: 'x', de: 'y' } }), 'translation')
  assert.equal(byWord.wordRefusal({ ...said, translation: { fr: 'x' } }), 'translation')
  const p = await musterregal()
  const s = scratchProjectStore(validateProject({ ...structuredClone(p), acceptedByWord: undefined, assemblies: [{ ...p.assemblies[0], boards: [{ ...p.assemblies[0].boards[0], translations: { en: { name: { text: 'Left side', of: textHash('Seite links'), unread: 'script' } } } }] }] }))
  runActions(s, [{ action: 'acceptByWord', args: ['all', said] }], { t: de, lang: 'de', door: 'script', mac: false })
  const stamp = s.getState().project.acceptedByWord[0]
  assert.equal(stamp.wording, said.wording, 'the words as said')
  assert.deepEqual(stamp.translations, { en: { wording: { text: 'I accept them all now.', of: textHash(said.wording), unread: 'script' } } }, 'their translation, written by the script and read by no person')
  // said in English: the words as said, the translation beside them marked as such, with "†"
  assert.equal(byWord.byWordSaid(stamp, en, 'text', 'en'), 'accepted on the word of the owner on 2026-12-02, not read in the window (“Ich akzeptiere jetzt alle.” (translation of the quote: I accept them all now.†))')
  // said in German, the language they were said in: as said, nothing beside them
  assert.equal(byWord.byWordSaid(stamp, de, 'text', 'de'), 'auf das Wort von the owner am 2026-12-02 angenommen, nicht im Fenster gelesen („Ich akzeptiere jetzt alle.“)')
  // a print in English says them so in its head line
  const project = s.getState().project
  const ptx = printTextsOf(project, 'en')
  ptx('board', project.assemblies[0].boards[0], 'name')
  assert.match(printTextsLine(ptx.tally(), en), /\(“Ich akzeptiere jetzt alle\.” \(translation of the quote: I accept them all now\.†\)\)/)
  // the file keeps them; one whose translation does not read keeps its words
  const file = JSON.parse(projectFileContent(project))
  assert.deepEqual(validateProject(structuredClone(file)).acceptedByWord, file.acceptedByWord)
  assert.deepEqual(describeLoadChanges(file, validateProject(structuredClone(file))), [])
  const broken = { ...file, acceptedByWord: [{ ...file.acceptedByWord[0], translations: { en: { wording: { of: 'x' } } } }] }
  const read = validateProject(structuredClone(broken)).acceptedByWord
  assert.equal(read[0].wording, said.wording)
  assert.equal(read[0].translations, undefined)
  // published without provenance, the translation goes with the words
  const published = JSON.parse(byWordBare(file).toString('utf8'))
  assert.equal(JSON.stringify(published).includes('I accept them all'), false)
  assert.equal(published.acceptedByWord[0].translations, undefined)
})

test('in the entries file the words of an acceptance stand with their translation in the door line and the log (E84)', async () => {
  const model = await app('renderer/src/design/designModel.ts')
  const { decisionsLogMarkdown } = await app('renderer/src/design/decisionsLog.ts')
  const { doorText } = await app('renderer/src/design/designText.ts')
  const { modelIndex } = await app('renderer/src/design/designRefs.ts')
  const { validateProject } = await app('renderer/src/utils/validateProject.ts')
  const { designFileContent } = await app('shared/designFile.ts')
  const en = await translator('en')
  const project = validateProject(await musterregal())
  const byScript = { project, at: '2026-12-02', agent: 'person', via: 'script' }
  let d = model.emptyDesign('mr')
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus Multiplex', status: 'decided' }], byScript).design
  d = model.applyDesignAction(d, 'acceptByWord', ['all', { by: 'the owner', at: '2026-12-02', wording: 'Ich akzeptiere jetzt alle.', translation: { en: 'I accept them all now.' } }], byScript).design
  const e1 = d.entries[0]
  assert.deepEqual(e1.acceptedByWord.translations, { en: { wording: { text: 'I accept them all now.', of: textHash('Ich akzeptiere jetzt alle.'), unread: 'script' } } })
  assert.equal(doorText('byWord', e1, en, 'en'), 'Accepted on the word of the owner on 2026-12-02, not read in the window: “Ich akzeptiere jetzt alle.” (translation of the quote: I accept them all now.†)')
  assert.equal(doorText('byWord', e1, de, 'de'), 'Auf das Wort von the owner am 2026-12-02 angenommen, nicht im Fenster gelesen: „Ich akzeptiere jetzt alle.“')
  const log = decisionsLogMarkdown(d, { t: en, lang: 'en', unit: 'mm', index: modelIndex(project) }, { provenance: true, name: 'Musterregal' })
  assert.match(log, /“Ich akzeptiere jetzt alle\.” \(translation of the quote: I accept them all now\.†\)/)
  // the file reads back; without provenance the words and their translation are gone
  assert.deepEqual(model.readDesignText(designFileContent(d)).problems, [])
  const bare = model.withoutProvenance(d)
  assert.equal(JSON.stringify(bare).includes('I accept them all'), false)
  assert.deepEqual(model.readDesignText(designFileContent(bare)).problems, [])
})

// ── E86: what another builder says in a finding is counted on the findings' print ──────────────────────────────────

test('a print of the findings counts the texts a cross-check\'s difference and an entry not OK yet say (E86)', async () => {
  const { collectFindings } = await app('renderer/src/utils/findings.ts')
  const { findingWords } = await app('renderer/src/utils/findingsDocument.ts')
  const { printTextsOf, printTextsLine } = await app('renderer/src/utils/textMarks.ts')
  const { crossCheckOutputs } = await app('renderer/src/utils/outputCrossCheck.ts')
  const { crossCheckFindings } = await app('renderer/src/components/findings/crossCheckSource.ts')
  const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')
  const { designReport } = await app('renderer/src/design/designChecks.ts')
  const { modelIndex } = await app('renderer/src/design/designRefs.ts')
  const { validateProject } = await app('renderer/src/utils/validateProject.ts')
  const model = await app('renderer/src/design/designModel.ts')
  const en = await translator('en')
  // Musterregal's texts are German; "Fachboden" has an English name, "Seite links" an English one a word accepted: give
  // the side none, so an English print says it in German with its tag
  const raw = await musterregal()
  const p = validateProject({ ...raw, acceptedByWord: undefined, assemblies: [{ ...raw.assemblies[0], boards: [{ ...raw.assemblies[0].boards[0], translations: undefined }, raw.assemblies[0].boards[1]] }] })
  // the sheet layout left out by its builder: every sawn part is missing there, a difference that names the part
  const report = crossCheckOutputs(p, en, 'en', undefined, { nestingLayout: () => null })
  const missing = report.checks.flatMap((c) => c.differences).find((d) => d.partId === 'sl')
  assert.ok(missing, 'the side is missing from the layout')
  assert.deepEqual(missing.said.map((s) => [s.kind, s.owner.id, s.path]), [['board', 'sl', 'name']])
  const cross = crossCheckFindings(report, p, en).filter((f) => f.partIds.includes('sl'))
  assert.ok(cross.length && cross.every((f) => f.said?.length === 1))
  // an entry not OK yet, whose statement has no English
  let d = model.emptyDesign('mr')
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus Multiplex', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }], { project: p, at: '2026-12-02', agent: 'person', via: 'script' }).design
  const design = designFindingsOf(designReport(d, p), { t: en, lang: 'en', unit: 'mm', index: modelIndex(p) })
  assert.equal(design.length, 1, 'entered by a script and not confirmed: not OK yet')
  assert.deepEqual(design[0].said.map((s) => [s.kind, s.owner.id, s.path]), [['entry', 'E1', 'statement']])
  // the print counts them: the side once (said by the cross-checks only), the statement once
  const page = printTextsOf(p, 'en')
  collectFindings(p, findingWords(p, en, 'en', page), { statics: null, drillings: null, steps: null, suggested: null, crossChecks: cross, design })
  assert.equal(page.tally().tagged, 2, printTextsLine(page.tally(), en))
})

// ── E88: the band of an output and every document speak of the entries' translations too ──────────────────────────

test('every output\'s band and every document of the set say when the entries\' translations changed since the release (E88)', async () => {
  const { useDesignStore, OFF } = await app('renderer/src/design/useDesignStore.ts')
  const { useReleaseMark } = await app('renderer/src/components/release/ReleaseMark.tsx')
  const { documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
  const en = await translator('en')
  const entry = (text) => ({ id: 'E1', kind: 'decision', status: 'decided', statement: 'Seiten aus Multiplex', translations: { en: { statement: { text, of: textHash('Seiten aus Multiplex') } } } })
  useProjectStore.getState().loadProject(structuredClone({ ...(await musterregal()), acceptedByWord: undefined }))
  useProjectStore.getState().setReleased(true, { entries: [entry('Sides of multiplex')] })
  const changed = { entries: [entry('Sides in multiplex')] }
  const said = 'Translations of the entries changed since the release (1 at the release, 1 now)'
  // the band: the entries file the window holds
  useDesignStore.setState({ ...OFF, status: 'loaded', design: { version: 1, projectId: 'mr', entries: changed.entries } })
  await i18n.changeLanguage('en')
  asDrawn()
  Object.assign(useDesignStore.getInitialState(), useDesignStore.getState())
  let mark = null
  const Probe = () => { mark = useReleaseMark(true); return null }
  renderToStaticMarkup(createElement(Probe))
  assert.equal(mark.state, 'released')
  assert.ok(mark.texts?.includes(said), JSON.stringify(mark.texts))
  // the set: the entries file a script reads beside the project, handed to every document's mark
  const project = useProjectStore.getState().project
  const set = documentSet(project, { ...defaultDocumentSettings(project), pictures: 'none' }, { t: en, lang: 'en', entries: changed }, ['cutList'])
  const html = set.files.find((f) => f.format === 'html')
  assert.ok(html.content.includes(said), 'the cut list says it in its mark')
  const plain = documentSet(project, { ...defaultDocumentSettings(project), pictures: 'none' }, { t: en, lang: 'en' }, ['cutList'])
  assert.ok(!plain.files.find((f) => f.format === 'html').content.includes('entries'), 'without the entries nothing is said of them')
  useDesignStore.setState({ ...OFF })
})

// ── E59: the names of the niche sizes are words of the language files ──────────────────────────────────────────────

test('a niche size is named by the words of the language files, as every word of the window (E59)', async () => {
  const { nicheName } = await app('renderer/src/utils/installation.ts')
  const words = { de: JSON.parse(readFileSync(srcPath('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')), en: JSON.parse(readFileSync(srcPath('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')) }
  for (const lang of ['de', 'en']) for (const dim of ['width', 'height', 'depth']) assert.equal(nicheName(dim, lang), words[lang].keyDims.niche[dim])
  const src = readFileSync(srcPath('../../src/renderer/src/utils/installation.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /Nische Breite|Niche width/, 'no word of the app kept in the code')
})

// ── E90: a part the model left without a name gets the app's word in both languages ────────────────────────────────

test('a new part without a name is named by the app\'s word in both languages, also one a model proposed (E90)', async () => {
  const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
  const { validateProject } = await app('renderer/src/utils/validateProject.ts')
  const { boardOfModel } = await app('renderer/src/services/sketch-parser.ts')
  const p = await musterregal()
  const s = scratchProjectStore(validateProject({ ...structuredClone(p), acceptedByWord: undefined, textLanguage: 'en', assemblies: [{ ...p.assemblies[0], boards: [] }] }))
  // a model's board without a name: no German word put in by the parser
  const read = boardOfModel({ width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, materialId: 'multiplex' }, 'board')
  assert.equal(read.name, '')
  const id = s.getState().addBoard('a1', read)
  const made = s.getState().project.assemblies[0].boards.find((b) => b.id === id)
  assert.equal(made.name, 'Board', 'the field in the language of the texts')
  assert.deepEqual(made.translations.de.name, { text: 'Brett', of: textHash('Board'), app: true }, 'the other language beside it, the app\'s, not unread')
  // a project that states no language: the German word, as loading gives it
  const plain = scratchProjectStore(validateProject({ ...structuredClone(p), acceptedByWord: undefined, textLanguage: undefined, assemblies: [{ ...p.assemblies[0], boards: [] }] }))
  const [one] = plain.getState().addBoardsBatch('a1', [read])
  assert.equal(plain.getState().project.assemblies[0].boards.find((b) => b.id === one).name, 'Brett')
})

// ── E73: a list entry taken away in the window takes its translation with it ──────────────────────────────────────

test('a cut-out, a wall fixing or a connection zone taken away takes its translation with it (E73)', async () => {
  const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
  const { validateProject } = await app('renderer/src/utils/validateProject.ts')
  const p = await musterregal()
  const side = { ...p.assemblies[0].boards[0], cutouts: [{ id: 'c1', x: 50, z: 100, width: 60, depth: 60, purpose: 'Kabel' }, { id: 'c2', x: 200, z: 100, width: 60, depth: 60, purpose: 'Lüftung' }],
    translations: { en: { name: { text: 'Left side', of: textHash('Seite links') }, 'cutouts[id:c1].purpose': { text: 'Cable', of: textHash('Kabel') }, 'cutouts[id:c2].purpose': { text: 'Vent', of: textHash('Lüftung') } } } }
  const s = scratchProjectStore(validateProject({ ...structuredClone(p), acceptedByWord: undefined, assemblies: [{ ...p.assemblies[0], boards: [side] }] }))
  const now = () => s.getState().project.assemblies[0].boards[0]
  s.getState().updateBoard('a1', 'sl', { cutouts: now().cutouts.filter((c) => c.id !== 'c1') })
  assert.deepEqual(Object.keys(now().translations.en).sort(), ['cutouts[id:c2].purpose', 'name'], 'the taken cut-out\'s purpose goes, the rest stays')
  // an edit that takes nothing away leaves every translation
  s.getState().updateBoard('a1', 'sl', { width: 20 })
  assert.deepEqual(Object.keys(now().translations.en).sort(), ['cutouts[id:c2].purpose', 'name'])
})
