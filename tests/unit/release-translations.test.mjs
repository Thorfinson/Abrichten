// A release and the translations (spec 13 part P7, decision 0428). The release's fingerprint reads no translation
// (decision 0419); the release keeps a hash of them apart and says beside it when they changed. Known answers on an
// invented shelf unit "Musterregal", its texts written in German, some with their English beside them:
//  - releasing keeps the project file's translations (a hash and how many) apart from the fingerprint; a translation
//    added, changed or taken away afterwards leaves the release in force and is said beside it, with the counts then and
//    now; how many no person has read is said too; confirming one changes no translation;
//  - releasing again while the parts are the same takes in the translations of now; with nothing new it is a no-op;
//  - a release made before the translations were kept says "not recorded at the release" where there are translations,
//    never "changed", and nothing where there are none;
//  - the entries file: kept where the window hands it in, said where it is handed in again; a script's release keeps
//    none of it, and it then reads "not recorded";
//  - on paper: the HTML block, the CSV, the DXF and the SVG carry the lines; the one line says the release still holds;
//  - the mark names a part in its language (known defect E67, closed): the English label's word and the English name; a
//    part that is gone as the release kept it, with the tag of the language the texts are written in; the plan set's
//    change list and revision line the same, by the part's id each change now keeps;
//  - the file: the record read and kept, a broken one dropped and reported, an older build keeps it as an unknown field;
//  - a finding accepted by an entry stays accepted across a translation of its part and of the entry's reason, which
//    reads in the window's language.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { undo } = await app('renderer/src/services/history.ts')
const { releaseState, releaseSnapshot, releaseTexts, translationsNow, cleanRelease } = await app('renderer/src/utils/release.ts')
const { releaseMarkOf, withReleaseMark, markCsv, markDxf, markSvg } = await app('renderer/src/utils/releaseText.ts')
const { changeNames, changeText, changesSinceLastSet, revisionLine, validatePlanSets } = await app('renderer/src/utils/planSetLog.ts')
const { planSetRevision } = await app('renderer/src/utils/documentSet.ts')
const { printTextsOf } = await app('renderer/src/utils/textMarks.ts')
const { textHash, textsOf } = await app('renderer/src/utils/texts.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const de = await translator('de')
const en = await translator('en')

const store = () => useProjectStore.getState()
const tr = (text, extra = {}) => ({ text, ...extra })
const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
/** An English translation of a text, made to match it; `unread`: a script wrote it */
const english = (path, original, text, unread = false) => ({ en: { [path]: { text, of: textHash(original), ...(unread ? { unread: 'script' } : {}) } } })
const musterregal = (more = {}) => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'regal', name: 'Regal', visible: true, translations: english('name', 'Regal', 'Shelf'), boards: [
      board('links', 'Seite links', [0, 0, 0], [18, 700, 300], { translations: english('name', 'Seite links', 'Left side') }),
      board('rechts', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
      board('boden', 'Boden', [18, 0, 0], [564, 18, 300], { translations: english('name', 'Boden', 'Bottom', true) })
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'boden', boardB: 'links', position: { x: 9, y: 9, z: 150 }, fasteners: [] }] }
  ],
  ...more
})

beforeEach(() => {
  useUIStore.getState().setWorkspace('design')
  store().loadProject(musterregal())
})

test('a release keeps the translations apart from its fingerprint, and says beside it what changed in them', () => {
  store().setReleased(true)
  const r = store().project.release
  assert.equal(r.texts.project.count, 3, 'the assembly\'s name and two parts\' names')
  assert.match(r.texts.project.hash, /^[0-9a-f]{14}$/)
  assert.equal(r.texts.entries, undefined, 'no entries file handed in')
  assert.equal(r.fingerprint, releaseSnapshot(store().project).fingerprint)
  // one translation a script wrote and no person read: said, the release in force
  let mark = releaseMarkOf(store().project, de, 'de')
  assert.equal(mark.state, 'released')
  assert.deepEqual(mark.texts, ['1 Übersetzung von keiner Person gelesen (†)'])
  assert.match(mark.line, /^Freigegeben zum Zuschnitt am .+ · Stand [0-9a-f]{8} – Die Freigabe gilt weiter – 1 Übersetzung von keiner Person gelesen \(†\)$/)

  // a translation added: the release holds, and says the translations changed, with the counts
  assert.ok(store().setTexts({ board: 'rechts' }, 'en', { name: 'Right side' }))
  assert.equal(releaseState(store().project).state, 'released')
  mark = releaseMarkOf(store().project, de, 'de')
  assert.deepEqual(mark.texts, ['Übersetzungen seit der Freigabe geändert (bei der Freigabe 3, jetzt 4)', '1 Übersetzung von keiner Person gelesen (†)'])
  assert.deepEqual(releaseMarkOf(store().project, en, 'en').texts, ['Translations changed since the release (3 at the release, 4 now)', '1 translation not read by a person (†)'])
  // read by a person: no longer unread, and no translation changed by it
  const before = translationsNow(store().project).project.hash
  assert.ok(store().confirmTexts({ board: 'boden' }, 'en'))
  assert.equal(translationsNow(store().project).project.hash, before, 'confirming changes no translation')
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').texts, ['Übersetzungen seit der Freigabe geändert (bei der Freigabe 3, jetzt 4)'])
  // a translation changed and one taken away are changes too; the original changed voids the release, as before
  store().setTexts({ board: 'links' }, 'en', { name: 'Side, left' })
  store().setTexts({ board: 'rechts' }, 'en', { name: null })
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').texts, ['Übersetzungen seit der Freigabe geändert (bei der Freigabe 3, jetzt 3)'])
  store().setTexts({ board: 'links' }, 'de', { name: 'Seitenwand links' })
  const v = releaseMarkOf(store().project, de, 'de')
  assert.equal(v.state, 'void')
  assert.equal(v.texts, undefined, 'a release that no longer holds says what changed in the parts, not in the translations')
})

test('releasing again with the same parts takes in the translations of now; with nothing new it changes nothing', () => {
  store().setReleased(true)
  const first = store().project.release
  store().setReleased(true)
  assert.equal(store().project.release, first, 'nothing new: no-op')
  store().setTexts({ board: 'rechts' }, 'en', { name: 'Right side' })
  store().setReleased(true)
  const again = store().project.release
  assert.notEqual(again, first)
  assert.equal(again.fingerprint, first.fingerprint, 'the parts are the same')
  assert.equal(again.texts.project.count, 4)
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').texts, ['1 Übersetzung von keiner Person gelesen (†)'])
  undo()
  assert.equal(store().project.release, first, 'one undo step')
})

test('a release made before the translations were kept says they were not recorded, never that they changed', () => {
  const p = validateProject(musterregal())
  const { texts: _none, ...old } = { at: '2026-01-02T00:00:00.000Z', ...releaseSnapshot(p) }
  store().loadProject({ ...musterregal(), release: old })
  const mark = releaseMarkOf(store().project, de, 'de')
  assert.equal(mark.state, 'released')
  assert.deepEqual(mark.texts, ['Übersetzungen bei der Freigabe nicht festgehalten (jetzt 3)', '1 Übersetzung von keiner Person gelesen (†)'])
  // a project without translations and such a release: nothing to say, the mark as before
  const plain = validateProject({ ...musterregal(), textLanguage: undefined, assemblies: musterregal().assemblies.map((a) => ({ ...a, translations: undefined, boards: a.boards.map(({ translations: _t, ...b }) => b) })) })
  store().loadProject({ ...plain, release: { at: '2026-01-02T00:00:00.000Z', ...releaseSnapshot(plain) } })
  const quiet = releaseMarkOf(store().project, de, 'de')
  assert.equal(quiet.state, 'released')
  assert.equal(quiet.texts, undefined)
  assert.equal(quiet.line, quiet.title)
})

test('the entries file: kept where the window hands it in; a script\'s release keeps none of it and reads "not recorded"', () => {
  const entry = (text) => ({ id: 'E1', kind: 'decision', status: 'decided', statement: 'Seiten aus Eiche', translations: { en: { statement: { text, of: textHash('Seiten aus Eiche') } } } })
  const entries = { entries: [entry('Sides in oak')] }
  store().setReleased(true, entries)
  assert.equal(store().project.release.texts.entries.count, 1)
  const withEntries = (e) => releaseMarkOf(store().project, de, 'de', { entries: e }).texts
  assert.deepEqual(withEntries(entries), ['1 Übersetzung von keiner Person gelesen (†)'])
  const changed = { entries: [entry('Sides of oak')] }
  assert.deepEqual(withEntries(changed), ['Übersetzungen der Einträge seit der Freigabe geändert (bei der Freigabe 1, jetzt 1)', '1 Übersetzung von keiner Person gelesen (†)'])
  assert.deepEqual(releaseMarkOf(store().project, de, 'de').texts, ['1 Übersetzung von keiner Person gelesen (†)'], 'without the entries nothing is said of them')
  // releasing again with the entries of now takes them in; a script's release (no entries) keeps none of them
  store().setReleased(true, changed)
  assert.deepEqual(withEntries(changed), ['1 Übersetzung von keiner Person gelesen (†)'])
  store().setReleased(false)
  store().setReleased(true)
  assert.equal(store().project.release.texts.entries, undefined)
  assert.deepEqual(withEntries(changed), ['Übersetzungen der Einträge bei der Freigabe nicht festgehalten (jetzt 1)', '1 Übersetzung von keiner Person gelesen (†)'])
  // an entry's translation a script wrote: counted with the others no person read
  const unread = { entries: [{ ...entry('Sides in oak'), translations: { en: { statement: { text: 'Sides in oak', of: textHash('Seiten aus Eiche'), unread: 'script' } } } }] }
  assert.equal(translationsNow(store().project, unread).entries.unread, 1)
  assert.match(withEntries(unread).at(-1), /^1 Übersetzung der Einträge von keiner Person gelesen \(†\)$/)
  // no entries file beside the project: an empty one is kept
  assert.deepEqual(releaseTexts(store().project, { entries: [] }).entries, { hash: releaseTexts(store().project, { entries: [] }).entries.hash, count: 0 })
})

test('on paper: the HTML block, the CSV, the DXF and the SVG carry the lines; its one line says the release still holds', () => {
  store().setReleased(true)
  store().setTexts({ board: 'rechts' }, 'en', { name: 'Right side' })
  const mark = releaseMarkOf(store().project, en, 'en')
  const html = withReleaseMark('<html><head><title>Liste</title></head><body><p>x</p></body></html>', mark)
  assert.match(html, /<ul class="release-mark-texts"[^>]*><li>Translations changed since the release \(3 at the release, 4 now\)<\/li><li>1 translation not read by a person \(†\)<\/li><\/ul><\/div>/)
  assert.match(html, /<div class="release-mark-page" data-release="released">Released for cutting on .+ – The release still holds – Translations changed/)
  assert.ok(!html.includes('<title>['), 'still released: no draft word in the title')
  const csv = markCsv('a;b', mark).split('\n')
  assert.deepEqual(csv.slice(-2), ['"Translations changed since the release (3 at the release, 4 now)"', '"1 translation not read by a person (†)"'])
  assert.ok(markDxf('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF', mark).includes('999\nTranslations changed since the release (3 at the release, 4 now)'))
  assert.ok(markSvg('<svg width="10" height="10" viewBox="0 0 10 10"></svg>', mark).includes('>1 translation not read by a person (†)</text>'))
})

test('the mark names a part in its language; a part that is gone as the release kept it, with its tag (E67)', () => {
  store().setReleased(true)
  store().updateBoard('regal', 'boden', { width: 560 })
  store().removeBoard('regal', 'rechts')
  store().updateJoint('regal', 'j1', { type: 'glued' })
  const words = (t, lang, tx) => releaseMarkOf(store().project, t, lang, tx ? { tx } : {}).changes
  assert.deepEqual(words(en, 'en'), ['Shelf 3 Bottom† (sizes)', 'Regal 2 Seite rechts [DE] removed', 'joint Shelf 3 – Shelf 1 changed'])
  assert.deepEqual(words(de, 'de'), ['Regal 3 Boden (Maße)', 'Regal 2 Seite rechts entfernt', 'Verbindung Regal 3 – Regal 1 geändert'])
  // the window's resolver: the same words, as the window shows a text where only plain text fits
  assert.deepEqual(words(en, 'en', textsOf(store().project, 'en')), ['Shelf 3 Bottom† (sizes)', 'Regal 2 Seite rechts [DE] removed', 'joint Shelf 3 – Shelf 1 changed'])
  // a project that states no language for its texts: every name as written, no tag
  store().setReleased(false)
  store().loadProject({ ...musterregal(), textLanguage: undefined })
  store().setReleased(true)
  store().removeBoard('regal', 'rechts')
  assert.deepEqual(words(en, 'en'), ['Regal 2 Seite rechts removed'])
})

test('the plan set names a part in the line\'s language, by the id each change keeps; one recorded before, as recorded', () => {
  assert.ok(store().recordPlanSet() >= 1)
  store().updateBoard('regal', 'boden', { width: 560 })
  store().removeBoard('regal', 'rechts')
  const p = store().project
  const since = changesSinceLastSet(p)
  assert.deepEqual(since.map((c) => [c.kind, c.id, c.label]), [['changed', 'boden', 'Regal 3 Boden'], ['removed', 'rechts', 'Regal 2 Seite rechts']])
  const inEnglish = changeNames(p, printTextsOf(p, 'en'))
  assert.deepEqual(since.map((c) => changeText(c, en, inEnglish)), ['Shelf 3 Bottom† changed (size)', 'Regal 2 Seite rechts [DE] removed'])
  assert.deepEqual(since.map((c) => changeText(c, de, changeNames(p, printTextsOf(p, 'de')))), ['Regal 3 Boden geändert (Maße)', 'Regal 2 Seite rechts entfernt'])
  // recorded before the id was kept: as recorded, with its tag
  assert.equal(changeText({ kind: 'changed', label: 'Regal 3 Boden', what: ['size'] }, en, inEnglish), 'Regal 3 Boden [DE] changed (size)')
  // the revision line of the sheets, as the panel, the binder and a script's set write it
  store().recordPlanSet()
  const r = store().project.planSets.revisions.at(-1)
  assert.equal(r.changes[0].id, 'boden')
  assert.match(revisionLine(r, en, 'en', false, changeNames(store().project, printTextsOf(store().project, 'en'))), /since rev\. 1: Shelf 3 Bottom† changed \(size\); Regal 2 Seite rechts \[DE\] removed$/i)
  assert.match(planSetRevision(store().project, new Date('2026-02-01'), en, 'en').line, /Shelf 3 Bottom† changed \(size\)/)
  // read from a file: an id that is no id is dropped, the change named as recorded
  const log = validatePlanSets({ revisions: [{ n: 1, date: '2026-01-02', fingerprint: 'ab', changes: [{ kind: 'removed', label: 'Regal 9 Brett', id: 7 }, { kind: 'added', label: 'Regal 1 Seite', id: 'links' }] }], parts: {}, jointsHash: '' })
  assert.deepEqual(log.revisions[0].changes, [{ kind: 'removed', label: 'Regal 9 Brett' }, { kind: 'added', label: 'Regal 1 Seite', id: 'links' }])
})

test('the file: the record read and kept, a broken one dropped and reported, an older build keeps it as an unknown field', () => {
  store().setReleased(true)
  const saved = JSON.parse(JSON.stringify(store().project))
  const loaded = validateProject(structuredClone(saved))
  assert.deepEqual(describeLoadChanges(saved, loaded), [])
  assert.deepEqual(loaded.release.texts, saved.release.texts)
  // unknown fields in it stay
  assert.equal(cleanRelease({ ...saved.release, texts: { ...saved.release.texts, later: 1 } }).texts.later, 1)
  // a broken record: dropped and reported, the release holds and reads "not recorded"
  const broken = structuredClone(saved)
  broken.release.texts = { project: { hash: 'zz', count: 3 } }
  const read = validateProject(structuredClone(broken))
  assert.equal(read.release.texts, undefined)
  assert.equal(releaseState(read).state, 'released')
  assert.deepEqual(describeLoadChanges(broken, read).map((c) => formatLoadChange(c, 'de')), ['Projekt: Freigabe zum Zuschnitt, Übersetzungen bei der Freigabe entfernt ({"project":{"hash":"zz","count":3}})'])
  // an entries file's record that does not read: left out, the project file's kept
  const half = structuredClone(saved)
  half.release.texts.entries = { hash: '0a', count: -1 }
  assert.deepEqual(validateProject(structuredClone(half)).release.texts, saved.release.texts)
  // a build before the field: the same field under a name this build does not know stands in for it
  const older = JSON.parse(JSON.stringify(saved).replace('"texts":', '"textsLater":'))
  const kept = validateProject(structuredClone(older))
  assert.deepEqual(kept.release.textsLater, saved.release.texts)
  assert.equal(releaseState(kept).state, 'released', 'the release holds there as here')
  const said = describeLoadChanges(older, kept)
  assert.deepEqual(said.map((c) => [c.kind, c.field]), [['unknown', 'release.textsLater']])
  assert.ok(!said.some(isLoadChange))
})

test('a finding accepted by an entry stays accepted across a translation of its part and of the entry\'s reason', async () => {
  const { collectFindings, withDesignFindings } = await app('renderer/src/utils/findings.ts')
  const { applyStates, boardsById, findingsNow } = await app('renderer/src/utils/findingStates.ts')
  const model = await app('renderer/src/design/designModel.ts')
  const { designReport } = await app('renderer/src/design/designChecks.ts')
  const { modelIndex } = await app('renderer/src/design/designRefs.ts')
  const { designFindingsOf, findingAcceptancesOf } = await app('renderer/src/components/findings/designFindingList.ts')
  // a shelf that reaches 8 mm into the left side: a collision
  const p0 = validateProject({ ...musterregal(), assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('links', 'Seite links', [0, 0, 0], [18, 700, 300]), board('fb', 'Fachboden', [10, 300, 0], [564, 18, 300])
  ] }] })
  const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null, design: null }
  const checks = (p) => collectFindings(p, { t: de, lang: 'de', unit: 'mm', part: (id) => id }, SOURCES)
  const ctx = (p) => ({ project: p, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'window', findings: findingsNow(checks(p), p) })
  const key = checks(p0).findings.find((f) => f.kind === 'collision').key
  let design = model.applyDesignAction(model.emptyDesign(p0.id), 'addEntry', [{ kind: 'decision', status: 'inModel', statement: 'Befund angenommen', reason: 'Nut wird vor Ort gefräst', links: [{ kind: 'finding', id: key }] }], ctx(p0)).design
  design = model.applyDesignAction(design, 'confirm', ['E1'], ctx(p0)).design
  design = model.applyDesignAction(design, 'translateEntry', ['E1', 'en', { reason: 'The groove is milled on site' }], ctx(p0)).design
  const stateIn = (p, lang) => {
    const base = checks(p)
    const n = findingsNow(base, p)
    const report = designReport(design, p, n)
    const w = { t: lang === 'de' ? de : en, lang, unit: 'mm', index: modelIndex(p, n) }
    const f = applyStates(withDesignFindings(base, designFindingsOf(report, w)), boardsById(p), { acceptances: findingAcceptancesOf(report, w) }).findings.find((x) => x.key === key)
    return [f.state, f.acceptance?.reason]
  }
  assert.deepEqual(stateIn(p0, 'de'), ['accepted', 'Nut wird vor Ort gefräst'])
  assert.deepEqual(stateIn(p0, 'en'), ['accepted', 'The groove is milled on site'])
  // the part's name translated: its mark is the same, the finding stays accepted
  const p1 = { ...p0, assemblies: p0.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'fb' ? { ...b, translations: english('name', 'Fachboden', 'Shelf board') } : b)) })) }
  assert.deepEqual(stateIn(p1, 'en'), ['accepted', 'The groove is milled on site'])
})

test('a part that is gone is said in the language the record kept it in, not the one the project states now (E89)', () => {
  // the right side's texts are written in English in this German project (its own base)
  store().loadProject(musterregal({ assemblies: musterregal().assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'rechts' ? { ...b, name: 'Right side', translations: { base: 'en' } } : b)) })) }))
  store().setReleased(true)
  assert.deepEqual(store().project.release.texts.in, { lang: 'de', parts: { rechts: 'en' } })
  store().removeBoard('regal', 'rechts')
  const words = (t, lang) => releaseMarkOf(store().project, t, lang).changes
  assert.deepEqual(words(de, 'de'), ['Regal 2 Right side [EN] entfernt'], 'its own language, with its tag in a German mark')
  assert.deepEqual(words(en, 'en'), ['Regal 2 Right side removed'], 'and none in an English one')
  // a release made before the project stated a language: its records as written, also once a language is stated
  store().setReleased(false)
  store().loadProject({ ...musterregal(), textLanguage: undefined })
  store().setReleased(true)
  assert.deepEqual(store().project.release.texts.in, {})
  store().setTextLanguage('de')
  store().removeBoard('regal', 'rechts')
  assert.deepEqual(words(en, 'en'), ['Regal 2 Seite rechts removed'], 'not taken to be in the language stated since')
  // the file keeps the record and reads it back; a release of an older build without it keeps today's reading
  const back = cleanRelease(JSON.parse(JSON.stringify(store().project.release)))
  assert.deepEqual(back.texts.in, {})
  // a plan set: a change of a part that is gone names it in the language its set was printed with
  store().loadProject(musterregal({ assemblies: musterregal().assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'rechts' ? { ...b, name: 'Right side', translations: { base: 'en' } } : b)) })) }))
  store().recordPlanSet()
  assert.deepEqual(store().project.planSets.textsIn, { lang: 'de', parts: { rechts: 'en' } })
  store().removeBoard('regal', 'rechts')
  const [gone] = changesSinceLastSet(store().project)
  assert.deepEqual([gone.kind, gone.label, gone.lang], ['removed', 'Regal 2 Right side', 'en'])
  assert.equal(changeText(gone, de, changeNames(store().project, printTextsOf(store().project, 'de'))), 'Regal 2 Right side [EN] entfernt')
  assert.deepEqual(validatePlanSets(JSON.parse(JSON.stringify(store().project.planSets))).textsIn, { lang: 'de', parts: { rechts: 'en' } })
})
