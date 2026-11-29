// A planing allowance for boards cut from glued sheets (decision 0205). Before, only bar stock could be bought rough
// (decision 0202): a glued sheet of solid wood was ordered at the finished thickness, and its parts were laid out at
// their finished size, though such boards are cut out oversize, planed to thickness and then trimmed. Now a sheet form
// may state a planing allowance on the thickness and an allowance per part in length and width. Known answers on an
// invented "Musterregal" with four beech boards of 990 × 290 × 18 on glued sheets of 2000 × 600:
//  - at the finished size four boards fit one sheet; cut out 10 mm longer and wider only one fits, so four sheets;
//  - the layout places the rough sizes and says so on every sheet; the order list orders 21 mm and names 18 mm;
//  - the cut list keeps the finished sizes, and the cross-checks of the outputs still agree;
//  - a material without the fields is laid out and ordered as before.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const order = await app('renderer/src/utils/orderList.ts')
const { orderText } = await app('renderer/src/utils/orderListDocument.ts')
const { nestBoards } = await app('renderer/src/utils/nesting.ts')
const { nestingSheetSvg, sheetGroupNotes } = await app('renderer/src/utils/nestingDocument.ts')
const { crossCheckOutputs } = await app('renderer/src/utils/outputCrossCheck.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { binderOptions, defaultDocumentSettings, dayDate } = await app('renderer/src/utils/documentSet.ts')
const t = await translator('de')

const board = (n) => ({ id: `b${n}`, name: `Brett ${n}`, width: 990, height: 18, depth: 290, position: { x: 0, y: n * 40, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'buche', color: '#c8a070' })
const project = (stock) => validateProject({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  ...(stock ? { materialStock: { buche: stock } } : {}),
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: [1, 2, 3, 4].map(board) }]
})
const GLUED = [{ kind: 'sheet', lengthMm: 2000, widthMm: 600, allowanceMm: 3, lengthAllowanceMm: 10 }]
const PLAIN = [{ kind: 'sheet', lengthMm: 2000, widthMm: 600 }]
const settings = order.DEFAULT_ORDER_SETTINGS
const nest = (p) => nestBoards(p.assemblies[0].boards, 2800, 2070, 3, false, undefined, { stock: p.materialStock }).groups[0]

test('boards cut out longer and wider take more sheets, and the layout places the rough sizes', () => {
  const plain = nest(project(PLAIN)), rough = nest(project(GLUED))
  assert.deepEqual([plain.sheets.length, plain.allowanceMm, plain.trimMm], [1, 0, 0])
  assert.deepEqual([rough.sheets.length, rough.thickness, rough.allowanceMm, rough.trimMm], [4, 18, 3, 10])
  assert.deepEqual(rough.sheets[0].placed.map((p) => [p.w, p.h]), [[1000, 300]])
  assert.deepEqual(plain.sheets[0].placed.map((p) => [p.w, p.h]), [[990, 290], [990, 290], [990, 290], [990, 290]])
  assert.deepEqual(sheetGroupNotes(rough, t), [
    'Platte 21 mm dick, auf 18 mm gehobelt (Hobelzugabe 3 mm).',
    'Rohzuschnitt: jedes Teil liegt 10 mm länger und breiter als sein Fertigmaß und wird nach dem Hobeln besäumt.'
  ])
  assert.deepEqual(sheetGroupNotes(plain, t), [])
  const p = project(GLUED)
  assert.match(nestingSheetSvg(rough, 0, new Map(), t, releaseMarkOf(p, t, 'de')), /Rohzuschnitt: jedes Teil liegt 10 mm länger und breiter/)
})

test('the order list orders the raw thickness and names the finished one', () => {
  const p = project(GLUED)
  const list = order.orderList(p, settings, 'de')
  const line = list.lines.find((l) => l.key === 'sheet:buche:18')
  assert.deepEqual(line.unit, { kind: 'sheet', widthMm: 2000, heightMm: 600, thicknessMm: 21 })
  assert.equal(line.qty, 4)
  assert.deepEqual(line.rough, { thicknessMm: 18, allowanceMm: 3, lengthAllowanceMm: 10 })
  const cells = order.orderLineCells(line, orderText(t, 'de'))
  assert.equal(cells.unit, 'Platte 2000 × 600 × 21 mm')
  assert.match(cells.name, /roh; fertig 18 mm dick, Hobelzugabe 3 mm, je Teil \+ 10 mm in Länge und Breite/)
  assert.ok(list.notes.includes('roughSheet'))
  // only a trim allowance: the thickness is the finished one, and the line says what each part is cut larger by
  const trimOnly = order.orderList(project([{ kind: 'sheet', lengthMm: 2000, widthMm: 600, lengthAllowanceMm: 10 }]), settings, 'de').lines.find((l) => l.key === 'sheet:buche:18')
  assert.equal(trimOnly.unit.thicknessMm, 18)
  assert.match(order.orderLineCells(trimOnly, orderText(t, 'de')).name, /\(je Teil \+ 10 mm in Länge und Breite\)/)
  // without the fields: as before
  const plain = order.orderList(project(PLAIN), settings, 'de')
  const before = plain.lines.find((l) => l.key === 'sheet:buche:18')
  assert.deepEqual([before.unit.thicknessMm, before.qty, before.rough], [18, 1, undefined])
  assert.equal(plain.notes.includes('roughSheet'), false)
})

test('the cut list keeps the finished sizes, the outputs still agree, and the binder says the rough cut', () => {
  const p = project(GLUED)
  const report = crossCheckOutputs(p, t, 'de')
  for (const id of ['parts', 'sheets']) assert.deepEqual(report.checks.find((c) => c.id === id).differences, [], id)
  const s = defaultDocumentSettings(p)
  const html = binderHtml(p, binderOptions(p, { sections: ['nesting'], date: dayDate(s.date), sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3, grain: 'width' }, bars: s.bars, rows: s.rows, planSections: [], revision: '' }, t, 'de'),
    { t, lang: 'de', release: releaseMarkOf(p, t, 'de') })
  assert.match(html, /Platte 21 mm dick, auf 18 mm gehobelt/)
})
