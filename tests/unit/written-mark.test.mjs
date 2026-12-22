// Guards what is written on a cut piece (Board.writtenMark, decision 0467): kept as written on the part, one short line;
// said behind the part's label in the chip that names it (components/ui/PartRef), on the model in place of it
// (utils/partRef partOnModel, the callouts of the step view) and in the parts tables of the printed instruction and the
// binder's pages of it; it names one piece of wood, so a copy, a variant and the second piece of a split part do not
// take it, a part moved to another assembly does and a new part may state its own; and it changes
// nothing that is cut: no release goes void, no plan set lists a change, no accepted finding opens again.
// Invented data: a shelf "Musterregal".
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { cleanMark } = await app('renderer/src/utils/partLabel.ts')
const { partOnModel, partRefs } = await app('renderer/src/utils/partRef.ts')
const { textsOf } = await app('renderer/src/utils/texts.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const { modelFingerprint } = await app('renderer/src/utils/planSetLog.ts')
const { findingBasis } = await app('renderer/src/utils/findingStates.ts')
const { variantCopy, withVariantInPlace, pairedByName } = await app('renderer/src/utils/variantCopy.ts')
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { assemblyInstructionHtml, writtenMarksColumn } = await app('renderer/src/utils/assemblyInstructions.ts')
const { partLines } = await app('renderer/src/utils/assemblySteps.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')

const board = (id, name, [w, h, d], [x, y, z], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra
})
const shelf = (marks = {}) => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'a', name: 'Regal', shortName: 'Regal', visible: true, joints: [], boards: [
      board('l1', 'Musterlatte', [50, 30, 900], [0, 0, 0], { partNo: 1, ...(marks.l1 === undefined ? {} : { writtenMark: marks.l1 }) }),
      board('l2', 'Musterlatte', [50, 30, 900], [200, 0, 0], { partNo: 2, ...(marks.l2 === undefined ? {} : { writtenMark: marks.l2 }) }),
      board('q', 'Musterquerholz', [150, 30, 50], [50, 0, 0], { partNo: 3 })
    ] },
    { id: 'n', name: 'Anbau', shortName: 'Anbau', visible: true, boards: [], joints: [] }
  ],
  assemblySteps: [{ id: 's1', title: 'Rahmen', boardIds: ['l1', 'l2'] }, { id: 's2', title: 'Querholz', boardIds: ['q'] }]
})
const store = () => useProjectStore.getState()
const parts = (id = 'a') => store().project.assemblies.find((a) => a.id === id).boards
const marked = () => shelf({ l1: '12b', l2: '9a' })

beforeEach(() => { setDesignLockSource(() => 'design'); store().loadProject(marked()) })

test('a mark is one short line, kept as written', () => {
  assert.equal(cleanMark(' 1 a '), '1 a')
  assert.equal(cleanMark('12\nb'), '12 b')
  assert.equal(cleanMark('x'.repeat(40)), 'x'.repeat(12), 'at most 12 characters, as the file format page says')
  assert.equal(cleanMark(7), '')
  assert.equal(marked().assemblies[0].boards[0].writtenMark, '12b')
  for (const nothing of ['', '   ', 7, null]) assert.equal(shelf({ l1: nothing }).assemblies[0].boards[0].writtenMark, undefined, JSON.stringify(nothing))
})

test('a part named by its number carries its mark, in both languages; on the model the mark stands, without one the number', () => {
  const p = marked()
  for (const lang of ['de', 'en']) {
    const refs = partRefs(p.assemblies, textsOf(p, lang))
    assert.equal(refs.get('l1').mark, '12b')
    assert.equal(partOnModel(refs.get('l1')), '12b')
    assert.equal('mark' in refs.get('q'), false)
    assert.equal(partOnModel(refs.get('q')), 'Regal 3')
    assert.equal(refs.get('l1').label, 'Regal 1', 'the label itself stays the cutting list\'s')
  }
})

test('the chip of every list shows both, the callouts on the model the one rule', async () => {
  const source = (f) => readFile(srcPath(`../../src/renderer/src/${f}`, import.meta.url), 'utf8')
  assert.match(await source('components/ui/PartRef.tsx'), /\{info\.label\}\{info\.mark && /)
  assert.match(await source('components/views3d/StepPicture3D.tsx'), /text: partOnModel\(ref\)/)
})

test('the printed instruction has a column for the marks where a part of the table has one', () => {
  const t = (key, v) => (v ? `${key} ${JSON.stringify(v)}` : key)
  const print = (p) => assemblyInstructionHtml(p, planAssembly(p), { steps: [] }, t, 'de')
  const html = print(marked())
  // the cover and step 1; step 2's one part has nothing written on it
  assert.equal(html.split('<th>montage.writtenMark</th>').length - 1, 2)
  // parts of one size are one row, though a hole may tell them apart: each mark with its part's number, in their order
  assert.equal(html.split('<td data-written-mark><b>Regal 1: 12b, Regal 2: 9a</b></td>').length - 1, 2)
  assert.equal(print(shelf()).includes('montage.writtenMark'), false, 'nothing written: the tables as before')
})

test('the column is one rule for the instruction and the binder: a part without a mark is not hidden, a mark is escaped', () => {
  const p = marked()
  const [l1, l2, q] = p.assemblies[0].boards
  const labels = new Map([['l1', 'Regal 1'], ['l2', 'Regal 2'], ['q', 'Regal 3']])
  const cells = (boards) => { const lines = partLines(boards); const c = writtenMarksColumn(p, lines, labels, (k) => k); return [c.head, ...lines.map(c.cell)] }
  assert.deepEqual(cells([l1]), ['<th>montage.writtenMark</th>', '<td data-written-mark><b>12b</b></td>'], 'one part: the mark alone')
  assert.deepEqual(cells([q]), ['', ''])
  assert.deepEqual(cells([l2, q]).slice(1), ['<td data-written-mark><b>9a</b></td>', '<td data-written-mark><b></b></td>'])
  const some = { assemblies: [{ ...p.assemblies[0], boards: [{ ...l1, writtenMark: undefined }, { ...l2, writtenMark: '<b>&' }] }] }
  assert.equal(writtenMarksColumn(some, partLines([l1, l2]), labels, (k) => k).cell(partLines([l1, l2])[0]), '<td data-written-mark><b>Regal 2: &lt;b&gt;&amp;</b></td>', 'the row says which part has the mark')
  const t = (k) => k
  const binder = (project) => binderHtml(project, { sections: ['assembly'], date: new Date('2026-01-02T12:00:00Z'), workshop: { operations: [], notes: [] } }, { t, lang: 'de', release: releaseMarkOf(project, t, 'de') })
  assert.ok(binder(p).includes('<td data-written-mark><b>Regal 1: 12b, Regal 2: 9a</b></td>'))
  assert.equal(binder(p).split('<th>montage.writtenMark</th>').length - 1, 1, 'only the step with marked parts has the column')
  assert.doesNotMatch(binder(shelf()), /writtenMark|data-written-mark/)
})

test('compared in place of the original, a variant says nothing about the marks', () => {
  const p = marked()
  const [a] = p.assemblies
  const copy = variantCopy(a, 'v', () => 'f')
  const variant = { ...a, id: copy.id, boards: copy.boards.map((b) => (b.id === copy.ids.get('q') ? { ...b, writtenMark: '7c' } : b)), joints: copy.joints }
  const state = withVariantInPlace({ ...p, assemblies: [...p.assemblies, variant] }, 'a', copy.id, copy.ids)
  assert.deepEqual(state.assemblies[0].boards.map((b) => [b.id, b.partNo, b.writtenMark]), [['l1', 1, '12b'], ['l2', 2, '9a'], ['q', 3, undefined]])
  assert.ok(pairedByName(a, variant).size > 0)
})

test('a copy is another piece of wood: it takes no mark; the original keeps its own', () => {
  const made = [store().duplicateBoard('a', 'l1'), ...store().duplicateBoards('a', ['l1', 'l2'])]
  for (const id of made) assert.equal('writtenMark' in parts().find((b) => b.id === id), false, id)
  assert.equal(variantCopy(store().project.assemblies[0], 'v', () => 'f').boards.some((b) => 'writtenMark' in b), false)
  assert.equal(parts().find((b) => b.id === 'l1').writtenMark, '12b')
})

test('a new part may state its mark: a piece cut and marked is added in one go', () => {
  const batten = (mark) => { const { id: _i, partNo: _n, ...rest } = board('x', 'Musterlatte neu', [50, 30, 500], [900, 0, 0]); return { ...rest, writtenMark: mark } }
  const made = [store().addBoard('a', batten('19a')), ...store().addBoardsBatch('a', [batten('19b')])]
  assert.deepEqual(made.map((id) => parts().find((b) => b.id === id).writtenMark), ['19a', '19b'])
  assert.equal(parts(store().addAssemblyWithBoards('Zweites', [batten('19c')]))[0].writtenMark, '19c')
})

test('split, the first piece keeps the mark; moved to another assembly, the part takes it along', () => {
  const second = store().splitBoard('a', 'l1', { axis: 'z', at: 400 })
  assert.ok(second)
  assert.equal(parts().find((b) => b.id === 'l1').writtenMark, '12b')
  assert.equal(parts().find((b) => b.id === second).writtenMark, undefined)
  store().moveBoardsToAssembly('a', ['l2'], 'n')
  assert.equal(parts('n')[0].writtenMark, '9a')
})

test('a mark changes nothing that is cut: release, plan set and a finding\'s basis stay', () => {
  const plain = shelf(), withMarks = marked()
  assert.equal(releaseSnapshot(withMarks).fingerprint, releaseSnapshot(plain).fingerprint)
  assert.equal(modelFingerprint(withMarks), modelFingerprint(plain))
  const basis = (p) => findingBasis({ partIds: ['l1', 'l2'] }, new Map(p.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b])))
  assert.equal(basis(withMarks), basis(plain))
})

test('the mark belongs to the part: the design workspace writes it, the assembly workspace reads it', () => {
  setDesignLockSource(() => 'assembly')
  store().updateBoard('a', 'l1', { writtenMark: '1a' })
  assert.equal(parts()[0].writtenMark, '12b')
  setDesignLockSource(() => 'design')
  store().updateBoard('a', 'l1', { writtenMark: '1a' })
  assert.equal(parts()[0].writtenMark, '1a')
})
