// An entry's id is never given twice (design/designModel.ts addEntry, decision 0235): it is refused when an entry of the
// file has it or had it, and only then. Before, an id of the app's series ("E7") below the highest number was refused
// as "already used" also when no entry ever had it, so a log could not be brought in with its own numbers.
// Known answers, on an invented shelf unit "Musterregal":
//  - a log brought in with its own numbers, in any order: a higher number passes over the ones below it, and the file
//    keeps those as never given (freeEntryNos); a lower one that is free may then be named; the app's own next number
//    is the one after the highest, always;
//  - an id an entry has is refused, also the same number written otherwise ("E07" beside "E7");
//  - a number an entry had and no longer has (taken out of the file by hand) stays refused: it is not among the free;
//  - a file with gaps written before the free numbers were kept: its gaps count as given;
//  - an id the file still points at — a relation, a bundle — had an entry and is refused, whatever its form;
//  - the field reads as part of the file, and what is no list of ranges is a problem;
//  - through the script, as through the window.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'

const model = await app('renderer/src/design/designModel.ts')
const { refusalText } = await app('renderer/src/design/designText.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { editDesign } = await import('../../scripts/edit-design.mjs')
const de = await translator('de')

const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    { id: 'sl', name: 'Seite links', width: 18, height: 700, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c' }
  ] }]
})
const project = validateProject(musterregal())
const ctx = { project, at: '2026-03-02', agent: 'person', via: 'script' }
const entry = (id, statement = `Eintrag ${id ?? 'ohne eigene Nummer'}`) => ({ ...(id ? { id } : {}), kind: 'decision', statement })
const add = (design, id, extra = {}) => model.applyDesignAction(design, 'addEntry', [{ ...entry(id), ...extra }], ctx)
const code = (fn) => { try { fn() } catch (e) { if (e instanceof model.DesignRefusal) return e.code; throw e } return 'applied' }
const ids = (design) => design.entries.map((e) => e.id)
const reads = (design) => model.readDesign(JSON.parse(JSON.stringify(design)))

test('a log is brought in with its own numbers, in any order; the app\'s next number stays the one after the highest', () => {
  let d = model.emptyDesign(project.id)
  // the log's newest decision first: the numbers below it were never given, and the file says so
  d = add(d, 'E5').design
  assert.equal(d.lastEntryNo, 5)
  assert.deepEqual(d.freeEntryNos, [[1, 4]])
  // a lower number that is free: taken, and no longer free
  d = add(d, 'E3').design
  assert.deepEqual(ids(d), ['E5', 'E3'])
  assert.deepEqual(d.freeEntryNos, [[1, 2], [4, 4]])
  assert.equal(d.lastEntryNo, 5, 'the highest number stays the highest')
  // the same id again: an entry has it
  assert.equal(code(() => add(d, 'E3')), 'idTaken')
  assert.equal(code(() => add(d, 'E03')), 'idTaken', 'the same number written otherwise is the same number')
  // without a number of its own, an entry gets the one after the highest, never a free one below
  const auto = add(d, undefined)
  assert.equal(auto.returned, 'E6')
  assert.deepEqual(auto.design.freeEntryNos, [[1, 2], [4, 4]])
  // the rest of the log; with the last free number taken the list is gone from the file
  for (const id of ['E1', 'E4', 'E2']) d = add(d, id).design
  assert.deepEqual(ids(d), ['E5', 'E3', 'E1', 'E4', 'E2'])
  assert.equal('freeEntryNos' in d, false)
  assert.equal(d.lastEntryNo, 5)
  assert.deepEqual(reads(d).problems, [])
  // a number far above passes over a range, kept as one range
  const far = add(d, 'E1000').design
  assert.deepEqual(far.freeEntryNos, [[6, 999]])
  assert.deepEqual(add(far, 'E500').design.freeEntryNos, [[6, 499], [501, 999]])
  assert.equal(add(far, undefined).returned, 'E1001')
})

test('a number an entry had and no longer has stays refused; so do the gaps of a file that keeps no free numbers', () => {
  // three entries numbered by the app: every number up to 3 was given
  let d = model.emptyDesign(project.id)
  for (let i = 0; i < 3; i++) d = add(d, undefined).design
  assert.deepEqual([ids(d), d.lastEntryNo, d.freeEntryNos], [['E1', 'E2', 'E3'], 3, undefined])
  // an entry taken out of the file by hand: the lowest, the middle one, the highest
  for (const gone of ['E1', 'E2', 'E3']) {
    const without = { ...d, entries: d.entries.filter((e) => e.id !== gone) }
    assert.equal(code(() => add(without, gone)), 'idUsed', `${gone} had an entry: it does not come back with another meaning`)
    assert.equal(add(without, undefined).returned, 'E4')
  }
  // and beside a log brought in: E2 was given and taken out, E4 never was
  let log = add(add(model.emptyDesign(project.id), 'E5').design, 'E2').design
  log = { ...log, entries: log.entries.filter((e) => e.id !== 'E2') }
  assert.equal(code(() => add(log, 'E2')), 'idUsed')
  assert.equal(add(log, 'E4').returned, 'E4')

  // a file written before the free numbers were kept, with gaps of its own: they count as given, and the refusal says why
  const older = { ...model.emptyDesign(project.id), lastEntryNo: 7, entries: [add(model.emptyDesign(project.id), 'E1').design.entries[0], add(model.emptyDesign(project.id), 'E7').design.entries[0]] }
  assert.deepEqual(reads(older).problems, [])
  assert.equal(code(() => add(older, 'E4')), 'idUsed')
  assert.equal(refusalText({ code: 'idUsed', params: { id: 'E4' } }, de),
    'Die Kennung E4 ist nicht frei: Bis zur höchsten vergebenen Nummer gilt jede als vergeben, die die Datei nicht als nie vergeben führt. Kennungen werden nicht wieder verwendet.')
  assert.equal(add(older, 'E9').returned, 'E9')
  assert.deepEqual(add(older, 'E9').design.freeEntryNos, [[8, 8]])
})

test('an id the file still points at had an entry: refused, whatever its form', () => {
  // an entry with an id of the writer's own, which another entry depends on and a bundle names
  let d = add(model.emptyDesign(project.id), 'Q-1').design
  d = add(d, 'E1', { relations: [{ kind: 'dependsOn', to: 'Q-1' }] }).design
  d = model.applyDesignAction(d, 'addBundle', [{ title: 'Erste Runde', entries: ['Q-1'] }], ctx).design
  assert.equal(code(() => add(d, 'Q-1')), 'idTaken')
  // taken out by hand: the relation and the bundle still name it
  const without = { ...d, entries: d.entries.filter((e) => e.id !== 'Q-1') }
  assert.equal(code(() => add(without, 'Q-1')), 'idPointedAt')
  assert.equal(refusalText({ code: 'idPointedAt', params: { id: 'Q-1', by: 'E1' } }, de),
    'Die Kennung Q-1 war schon vergeben: E1 zeigt noch auf sie, und kein Eintrag hat sie mehr. Kennungen werden nicht wieder verwendet.')
  const onlyBundle = { ...without, entries: without.entries.map(({ relations: _r, ...e }) => e) }
  assert.equal(code(() => add(onlyBundle, 'Q-1')), 'idPointedAt')
  // nothing points at it any more: an id of the writer's own that no entry has is free, as before
  const { bundles: _b, ...bare } = onlyBundle
  assert.equal(add(bare, 'Q-1').returned, 'Q-1')
  assert.equal(add(bare, 'Q-2').returned, 'Q-2')
})

test('the free numbers are a field of the file: read, kept, and a problem when they are no ranges', () => {
  const d = add(model.emptyDesign(project.id), 'E5').design
  const read = reads(d)
  assert.deepEqual([read.problems, read.unknown], [[], []])
  assert.deepEqual(model.withoutProvenance(d).freeEntryNos, [[1, 4]], 'a file to publish keeps them: its ids keep their meaning')
  for (const bad of ['1-4', [1, 4], [[4, 1]], [[0, 2]], [[1, 2.5]], [[1, 2], [2, 3]], [[3, 4], [1, 1]]]) {
    const r = model.readDesign({ ...JSON.parse(JSON.stringify(d)), freeEntryNos: bad })
    assert.deepEqual(r.problems.map((p) => [p.code, p.field]), [['value', 'freeEntryNos']], JSON.stringify(bad))
    assert.equal(r.design, null, 'a file with a problem is not used')
  }
})

test('through the script: a log\'s entries with their own numbers, newest first', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-entry-ids-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  const r = await editDesign(file, { expectedSha256: null, agent: 'person', by: 'Planerin', at: '2026-03-02',
    actions: ['E12', 'E3', 'E7'].map((id) => ({ action: 'addEntry', args: [entry(id)] })) })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.actions.map((a) => a.returned), ['E12', 'E3', 'E7'])
  const written = JSON.parse(await readFile(join(dir, 'Musterregal.abrichten.entwurf.json'), 'utf8'))
  assert.equal(written.lastEntryNo, 12)
  assert.deepEqual(written.freeEntryNos, [[1, 2], [4, 6], [8, 11]])
  // a number an entry has is refused, with the window's words, and nothing is written
  const again = await editDesign(file, { expectedSha256: r.sha256After, agent: 'person', actions: [{ action: 'addEntry', args: [entry('E7')] }] })
  assert.equal(again.ok, false)
  assert.equal(again.error.message, 'Die Kennung E7 gibt es schon.')
})
