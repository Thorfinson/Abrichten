// A result from the web is kept in the entry itself (spec 11 parts 5 and 9; decision 0363): its address, its title, the
// day it was read and the passage — never the page, and no attachment. Known answers, on an invented shelf unit
// "Musterregal":
//  - the field `web`: { url, title?, readAt?, passage? }; the address is http or https, the day a date; anything else
//    is a problem of the file, said and never repaired; an unknown field in it is kept and named;
//  - an entries file without the field reads, stands and writes exactly as before: no door mark moves (criterion 15);
//  - `addEntry` takes it, `updateEntry` replaces it and takes it away; what an entry rests on is part of how it stands;
//  - without provenance the entry keeps its address and title — a source entry keeps its address — and loses the day
//    and the passage; the result reads as a valid file;
//  - the view an AI gets, the decisions log and the words in both languages say it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translator, WORDS } from '../../scripts/lib/app.mjs'

const model = await import('../../src/renderer/src/design/designModel.ts')
const { applyDesignAction, DesignRefusal, entryDoor, entryStanding, isWebAddress, readDesign, withoutProvenance } = model
const { webSourceLine } = await import('../../src/renderer/src/design/designText.ts')
const { designView, designViewText } = await import('../../src/renderer/src/design/designView.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designFileContent } = await import('../../src/shared/designFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const WEB = { url: 'https://hersteller.example/musterofen/einbau', title: 'Musterofen – Einbau', readAt: '2026-11-30T09:15:00.000Z', passage: 'Nischenbreite 560 bis 568 mm, Nischenhöhe mindestens 590 mm.' }
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const project = validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1)] }]
})
const ctx = (via = 'window', agent = 'person') => ({ project, at: '2026-11-30', agent, via })
const apply = (design, action, args, c = ctx()) => applyDesignAction(design, action, args, c).design
const refused = (design, action, args, c = ctx()) => { try { applyDesignAction(design, action, args, c); return null } catch (err) { if (err instanceof DesignRefusal) return err; throw err } }
const source = { kind: 'source', statement: 'Einbaumaße des Musterofens', web: WEB, links: [{ kind: 'part', id: 'sl' }] }
const start = () => apply(model.emptyDesign('musterregal'), 'addEntry', [source])

test('an entry with a result from the web reads; what is no result is a problem of the file, said and not repaired', () => {
  const file = (web) => ({ format: 'abrichten-entwurf', version: 1, entries: [{ id: 'E1', kind: 'source', statement: 'a', status: 'proposed', web }] })
  const ok = readDesign(file(WEB))
  assert.deepEqual([ok.problems, ok.unknown], [[], []])
  assert.deepEqual(ok.design.entries[0].web, WEB, 'the file as it is: nothing added, nothing taken')
  assert.deepEqual(readDesign(file({ url: WEB.url })).problems, [], 'an address alone is a result: the rest is not known')
  const problems = (web) => readDesign(file(web)).problems.map((p) => [p.code, p.where, p.field ?? null])
  assert.deepEqual(problems('https://hersteller.example'), [['value', 'E1.web', null]])
  assert.deepEqual(problems({ title: 'ohne Adresse' }), [['missing', 'E1.web', 'url']])
  // an address is http or https: a script's address, a file's or a text is no source
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///C:/x.pdf', 'hersteller.example/einbau', 'https://a b.example', '', 7]) {
    assert.deepEqual(problems({ ...WEB, url }), [['value', 'E1.web', 'url']], String(url))
    assert.equal(isWebAddress(url), false, String(url))
  }
  assert.equal(isWebAddress('http://hersteller.example/x?y=1#z'), true)
  assert.deepEqual(problems({ ...WEB, readAt: 'gestern' }), [['value', 'E1.web', 'readAt']])
  assert.deepEqual(problems({ ...WEB, readAt: '2026-11-30' }), [], 'a day is enough')
  assert.deepEqual(problems({ ...WEB, title: 7 }), [['value', 'E1.web', 'title']])
  assert.deepEqual(problems({ ...WEB, passage: ['a'] }), [['value', 'E1.web', 'passage']])
  // a field this build does not know is kept and named, never dropped
  const more = readDesign(file({ ...WEB, sprache: 'de' }))
  assert.deepEqual([more.problems, more.unknown], [[], ['E1.web.sprache']])
  assert.equal(more.design.entries[0].web.sprache, 'de')
})

test('an entries file without the field reads, stands and writes as before', () => {
  const before = { format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 1, entries: [
    { id: 'E1', kind: 'source', statement: 'Datenblatt', status: 'proposed', provenance: { source: 'Anleitung, Seite 12', sourceKind: 'manufacturer' }, links: [{ kind: 'part', id: 'sl' }] }
  ] }
  const text = designFileContent(before)
  const read = readDesign(JSON.parse(text))
  assert.deepEqual([read.problems, read.unknown], [[], []])
  assert.equal(designFileContent(read.design), text, 'the same bytes: nothing is added to a file that has none of this')
  // how it stands is what it was before the field was there: an entry with and without an empty place for it
  const e = read.design.entries[0]
  assert.equal(entryStanding(e), entryStanding({ ...e, web: undefined }))
  assert.notEqual(entryStanding(e), entryStanding({ ...e, web: WEB }))
})

test('a new entry brings its result; updateEntry replaces it and takes it away; it is part of how the entry stands', () => {
  const design = start()
  const e1 = design.entries[0]
  assert.deepEqual(e1.web, WEB)
  assert.equal(e1.status, 'proposed')
  assert.equal(entryDoor(e1), 'window')
  // what is no result is refused, in the words of a file's problem
  assert.equal(refused(model.emptyDesign('musterregal'), 'addEntry', [{ ...source, web: { ...WEB, url: 'javascript:alert(1)' } }]).code, 'invalid')
  assert.equal(refused(model.emptyDesign('musterregal'), 'addEntry', [{ ...source, web: { ...WEB, seite: 3 } }]).code, 'unknownField')
  // replaced, and taken away
  const other = apply(design, 'updateEntry', ['E1', { web: { ...WEB, passage: 'Nischentiefe mindestens 550 mm.' } }])
  assert.equal(other.entries[0].web.passage, 'Nischentiefe mindestens 550 mm.')
  assert.notEqual(entryStanding(other.entries[0]), entryStanding(e1), 'another passage is another entry: a door mark no longer holds')
  const none = apply(design, 'updateEntry', ['E1', { web: null }])
  assert.equal('web' in none.entries[0], false)
  assert.equal(refused(design, 'updateEntry', ['E1', { web: WEB }]).code, 'noChange')
  // a script that changes the passage makes the entry the script's, as any change of what an entry says
  const byScript = apply(design, 'updateEntry', ['E1', { web: { ...WEB, title: 'Anders' } }], ctx('script', 'ai'))
  assert.equal(entryDoor(byScript.entries[0]), 'script')
})

test('without provenance a source entry keeps its address and title, and loses the day and the passage', () => {
  const design = start()
  const bare = withoutProvenance(design)
  assert.deepEqual(bare.entries[0].web, { url: WEB.url, title: WEB.title })
  assert.deepEqual(readDesign(JSON.parse(designFileContent(bare))).problems, [], 'what is published reads as a valid file')
  assert.equal(entryDoor(bare.entries[0]), entryDoor(design.entries[0]), 'the entry reads through the same door as before')
  assert.deepEqual(design.entries[0].web, WEB, 'the file given is not touched')
})

test('the view an AI gets and the decisions log name where it was read, when, and the passage', async () => {
  for (const lang of ['de', 'en']) {
    const t = await translator(lang)
    const design = start()
    const line = webSourceLine(WEB, t)
    assert.ok(line.includes(WEB.title) && line.includes(WEB.url) && line.includes('2026-11-30'), line)
    assert.ok(webSourceLine({ url: WEB.url }, t).includes(t('design.web.readAtUnknown')), 'a result without a day says that it is not known')
    const view = designViewText(designView(design, project, { partIds: ['sl'] }, t, lang), t, 'Musterregal.abrichten.entwurf.json')
    assert.ok(view.includes(`${t('design.web.label')}: ${line}`), view)
    assert.ok(view.includes(`${t('design.web.passage')}: ${WEB.passage}`), view)
    const words = { t, lang, unit: 'mm', index: modelIndex(project) }
    const log = decisionsLogMarkdown(design, words, { provenance: true, name: 'Musterregal.abrichten.entwurf.json' })
    assert.ok(log.includes(`- ${t('design.web.label')}: `) && log.includes('2026-11-30') && log.includes('hersteller.example'), log)
    assert.ok(log.includes(`- ${t('design.web.passage')}: Nischenbreite 560 bis 568 mm`), log)
    const published = decisionsLogMarkdown(design, words, { provenance: false, name: 'Musterregal.abrichten.entwurf.json' })
    assert.ok(published.includes('hersteller.example') && !published.includes('2026-11-30') && !published.includes('Nischenbreite'), published)
  }
})

test('the words exist in both languages', () => {
  for (const lang of ['de', 'en']) {
    for (const key of ['label', 'titled', 'readAt', 'readAtUnknown', 'passage']) assert.equal(typeof WORDS[lang].design.web[key], 'string', `${lang} design.web.${key}`)
  }
})
