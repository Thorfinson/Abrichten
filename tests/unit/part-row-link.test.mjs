// Guards the link between a row and its part in a docked output (decision 0328): a row names its part in
// `data-part-id` (components/manufacturing/partRows), the docked frame's one hook reads it
// (components/manufacturing/partRowLink usePartRowLink), and a panel only writes the attribute — so a panel that
// rebuilds its rows keeps the link by keeping the attribute. Invented parts of a "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { PART_ROW, partIdsByRow, partIdsOfValue, sheetOfPart } = await import('../../src/renderer/src/components/manufacturing/partRows.ts')
const { partLabels, partOrder } = await import('../../src/renderer/src/utils/partLabel.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')

const board = (id, name, partNo) => ({ id, name, partNo, width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
const regal = { id: 'regal', name: 'Musterregal', shortName: 'Regal', visible: true, joints: [], boards: [board('a1', 'Musterboden unten', 1), board('a2', 'Musterboden mitte', 2), board('a3', 'Musterboden oben', 3)] }
// a second assembly with the same short word: its parts share their labels with the first one's
const anbau = { id: 'anbau', name: 'Musteranbau', shortName: 'Regal', visible: true, joints: [], boards: [board('b1', 'Musterseite', 1)] }

test('a row of the cut list names its part by its label', () => {
  const ids = partIdsByRow([regal])
  const labels = partLabels([regal])
  assert.equal(ids({ labels: [labels.get('a2')] }), 'a2')
  assert.equal(ids({ label: labels.get('a3') }), 'a3', 'an item row has one label')
  assert.equal(ids({ labels: ['Kein Teil 9'] }), undefined, 'a label that names no part gives no attribute')
  assert.equal(ids({ labels: [] }), undefined)
})

test('a row of identical parts names them all, with a space between', () => {
  const ids = partIdsByRow([regal])
  const labels = partLabels([regal])
  assert.equal(ids({ labels: [labels.get('a1'), labels.get('a3')], nr: partOrder([regal]).get('a1') }), 'a1 a3')
})

test('two parts that share a label are told apart by the row\'s sort key', () => {
  const both = [regal, anbau]
  const labels = partLabels(both), order = partOrder(both)
  assert.equal(labels.get('a1'), labels.get('b1'), 'the invented assemblies share a label')
  const ids = partIdsByRow(both)
  assert.equal(ids({ labels: [labels.get('a1')], nr: order.get('a1') }), 'a1')
  assert.equal(ids({ labels: [labels.get('b1')], nr: order.get('b1') }), 'b1')
  // without the key the paper cannot tell them apart either: the row stands for both
  assert.equal(ids({ labels: [labels.get('a1')] }), 'a1 b1')
})

test('the attribute is read as one id, or as several', () => {
  const known = new Set(['a1', 'a2', 'ein teil'])
  assert.deepEqual(partIdsOfValue('a1', known), ['a1'])
  assert.deepEqual(partIdsOfValue('a1 a2', known), ['a1', 'a2'])
  assert.deepEqual(partIdsOfValue('ein teil', known), ['ein teil'], 'an id with a space in it is one id')
  assert.deepEqual(partIdsOfValue('a1 fort', known), ['a1'], 'a part that is gone is left out')
  assert.deepEqual(partIdsOfValue(null, known), [])
  assert.equal(PART_ROW, '[data-part-id]')
})

test('the sheet a part lies on is found by its group and sheet', () => {
  const result = { groups: [
    { sheets: [{ placed: [{ boardId: 'a1' }] }, { placed: [{ boardId: 'a2' }] }] },
    { sheets: [{ placed: [{ boardId: 'a3' }] }] }
  ] }
  assert.deepEqual(sheetOfPart(result, 'a2'), { group: 0, sheet: 1 })
  assert.deepEqual(sheetOfPart(result, 'a3'), { group: 1, sheet: 0 })
  assert.equal(sheetOfPart(result, 'b1'), null, 'a part on no sheet')
  assert.equal(sheetOfPart(null, 'a1'), null)
  assert.equal(sheetOfPart(result, null), null)
})

test('the docked frame has the one hook; a panel only names its rows\' parts', async () => {
  const frame = await read('components/manufacturing/OutputFrame.tsx')
  assert.match(frame, /usePartRowLink\(pane\)/, 'the docked frame links')
  assert.match(frame, /onClick=\{link\.onClick\}/)
  assert.match(frame, /onKeyDown=\{link\.onKeyDown\}/)
  const dialogBranch = frame.slice(frame.indexOf('export function OutputFrame'), frame.indexOf('function DockedOutput'))
  assert.doesNotMatch(dialogBranch, /usePartRowLink/, 'a dialog does not: nothing changes in the design workspace')
  const hook = await read('components/manufacturing/partRowLink.ts')
  assert.match(hook, /showFindingPart\(\{ partIds: ids \}\)/, 'a row is followed to its part as a finding is: selected and framed')
  assert.match(hook, /MutationObserver/, 'the marks follow rows a panel renders anew')
  // the four panels with a link: the cut list's rows, the drilling list's parts, the sheet layout's pieces, and the
  // shop drawings' one sheet (a sandboxed page: the part shown is the one chosen)
  // by their ids, the same in both languages (spec 13: a row's labels follow the outputs' language)
  const cut = await read('components/panels/CuttingList.tsx')
  assert.match(cut, /data-part-id=\{r\.ids\.join\(' '\)\} data-testid="cut-row"/, 'sawn rows')
  assert.match(cut, /data-part-id=\{r\.ids\.join\(' '\)\} data-testid="cut-item"/, 'item rows: a bought piece drawn from several parts names them all')
  // the drilling list is a tree of parts (decision 0332; it was a table with a group of hole rows per part): a part's
  // row names its part, and the part chosen in the model is unfolded
  const boring = await read('components/panels/BoringPanel.tsx')
  assert.match(boring, /<div role="treeitem" aria-level=\{1\}[^>]*data-part-id=\{part\.id\}/, 'a part\'s row names its part')
  assert.equal((boring.match(/data-part-id=/g) ?? []).length, 1, 'the rows under a part name none: the hook marks one row a part')
  assert.match(boring, /useLinkedPart\(\)/)
  assert.match(await read('components/manufacturing/SheetPieceLinks.tsx'), /data-part-id=\{p\.boardId\}/)
  assert.match(await read('components/panels/NestingPanel.tsx'), /<SheetPieceLinks /)
  const drawings = await read('components/panels/ShopDrawingsPanel.tsx')
  assert.match(drawings, /useLinkedPart\(\)/)
  assert.match(drawings, /chooseLinkedPart\(/)
})
