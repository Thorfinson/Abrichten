// Stock on hand as quantities set against the need (decision 0203). Before, a part could only say that it is made
// from stock on hand (Board.origin 'stock'); two sheets lying in the workshop could not be stated, so the order list
// ordered every sheet the layout takes. Now the project states whole sheets, whole bars or m² on hand
// (Project.stockOnHand), and the order list sets them against the need. Known answers on an invented "Musterregal":
//  - 30 shelves of 1200 × 600 take five sheets of 2800 × 2070; two on hand: three are ordered, the line says its need,
//    and the price is that of three;
//  - enough on hand: the line stays and orders 0;
//  - parts marked as from stock take from the quantity first; what they take beyond it is said, not ordered;
//  - bars by their finished section, m² by the area;
//  - loading keeps usable entries and reports the rest; a quantity does not change the model state the list names;
//  - the cross-check of the outputs still compares the layout's sheets with the line's need.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const order = await app('renderer/src/utils/orderList.ts')
const { orderText } = await app('renderer/src/utils/orderListDocument.ts')
const { cleanStockOnHand, stockKey } = await app('renderer/src/utils/stockForms.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { crossCheckOutputs } = await app('renderer/src/utils/outputCrossCheck.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { editProject } = await import('../../scripts/edit-project.mjs')
const t = await translator('de')

const board = (id, w, h, d, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const shelves = (n, extra = {}, from = 0) => Array.from({ length: n }, (_, i) => board(`Boden ${from + i + 1}`, 1200, 18, 600, extra))
const project = (boards, extra = {}) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  materialPrices: { 'multiplex-birke': 30 }, assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards }], ...extra
})
const settings = order.DEFAULT_ORDER_SETTINGS
const sheets = (kind, materialId, thicknessMm, qty) => ({ kind, materialId, thicknessMm, qty })
const line = (list, key) => list.lines.find((l) => l.key === key)

test('five sheets needed, two on hand: three are ordered, and the line says its need', () => {
  const plain = order.orderList(project(shelves(30)), settings, 'de')
  assert.equal(line(plain, 'sheet:multiplex-birke:18').qty, 5, 'six shelves a sheet')
  const list = order.orderList(project(shelves(30), { stockOnHand: [sheets('sheet', 'multiplex-birke', 18, 2)] }), settings, 'de')
  const l = line(list, 'sheet:multiplex-birke:18')
  assert.deepEqual({ qty: l.qty, need: l.need, onHand: l.onHand }, { qty: 3, need: 5, onHand: 2 })
  assert.equal(l.total, Math.round(l.unitPrice * 3 * 100) / 100, 'priced for what is ordered')
  assert.equal(list.total, l.total)
  assert.ok(list.notes.includes('onHand'))
  assert.match(order.orderLineCells(l, orderText(t, 'de')).name, /Bedarf 5, 2 auf Lager/)
  assert.equal(order.orderLineCells(l, orderText(t, 'de')).qty, 3)
})

test('enough on hand: the line stays and orders nothing', () => {
  const list = order.orderList(project(shelves(30), { stockOnHand: [sheets('sheet', 'multiplex-birke', 18, 8)] }), settings, 'de')
  const l = line(list, 'sheet:multiplex-birke:18')
  assert.deepEqual({ qty: l.qty, need: l.need, onHand: l.onHand, total: l.total }, { qty: 0, need: 5, onHand: 5, total: 0 })
})

test('the parts marked as from stock take from the quantity first; what is left is set against the bought sheets', () => {
  // 7 shelves from stock take 2 sheets, 30 bought take 5; 3 on hand: one is left for the bought ones
  const boards = [...shelves(7, { origin: 'stock' }), ...shelves(30, {}, 7)]
  const list = order.orderList(project(boards, { stockOnHand: [sheets('sheet', 'multiplex-birke', 18, 3)] }), settings, 'de')
  const fromStock = line(list, 'stock:sheet:multiplex-birke:18'), bought = line(list, 'sheet:multiplex-birke:18')
  assert.deepEqual({ qty: fromStock.qty, onHand: fromStock.onHand, short: fromStock.short }, { qty: 2, onHand: 3, short: undefined })
  assert.deepEqual({ qty: bought.qty, need: bought.need, onHand: bought.onHand }, { qty: 4, need: 5, onHand: 1 })
  assert.match(order.orderLineCells(fromStock, orderText(t, 'de')).name, /3 auf Lager/)
})

test('more marked as from stock than is on hand: said on the stock line, never ordered silently', () => {
  const boards = [...shelves(7, { origin: 'stock' }), ...shelves(6, {}, 7)]
  const list = order.orderList(project(boards, { stockOnHand: [sheets('sheet', 'multiplex-birke', 18, 1)] }), settings, 'de')
  const fromStock = line(list, 'stock:sheet:multiplex-birke:18'), bought = line(list, 'sheet:multiplex-birke:18')
  assert.deepEqual({ qty: fromStock.qty, onHand: fromStock.onHand, short: fromStock.short }, { qty: 2, onHand: 1, short: 1 })
  assert.deepEqual({ qty: bought.qty, need: bought.need }, { qty: 1, need: undefined }, 'the bought line is as before')
  assert.ok(list.notes.includes('stockShort'))
  assert.match(order.orderLineCells(fromStock, orderText(t, 'de')).name, /1 auf Lager, es fehlen 1/)
})

test('bars by their finished section, m² by the area', () => {
  const battens = Array.from({ length: 6 }, (_, i) => board(`Leiste ${i + 1}`, 1500, 45, 45, { materialId: 'fichte' }))
  const cork = [board('Kork 1', 1000, 4, 500, { materialId: 'kork' }), board('Kork 2', 1000, 4, 500, { materialId: 'kork' })]
  const p = project([...battens, ...cork], {
    customMaterials: [{ id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 10, bendingStrength: 1, defaultThickness: [4], color: '#b08050', grain: false }],
    materialStock: { kork: [{ kind: 'area' }] },
    stockOnHand: [{ kind: 'bar', materialId: 'fichte', thicknessMm: 45, widthMm: 45, qty: 1 }, sheets('area', 'kork', 4, 0.4)]
  })
  const list = order.orderList(p, settings, 'de')
  const bars = line(list, 'bar:fichte:45:45'), area = line(list, 'area:kork:4')
  assert.deepEqual({ qty: bars.qty, need: bars.need, onHand: bars.onHand }, { qty: 2, need: 3, onHand: 1 }, 'two battens of 1500 a bar of 4000')
  assert.deepEqual({ qty: area.qty, need: area.need, onHand: area.onHand }, { qty: 0.6, need: 1, onHand: 0.4 })
  assert.equal(stockKey(p.stockOnHand[0]), bars.key, 'a quantity is named as its line is')
})

test('loading keeps usable quantities and reports the rest', () => {
  const raw = project(shelves(1), { stockOnHand: [
    sheets('sheet', 'multiplex-birke', 18, 2), sheets('sheet', 'multiplex-birke', 18, 4), sheets('sheet', 'multiplex-birke', 12, 1.5),
    sheets('pallet', 'multiplex-birke', 18, 1), { kind: 'bar', materialId: 'fichte', thicknessMm: 45, qty: 2 }, sheets('area', 'kork', 4, 0), sheets('area', 'kork', 4, 2.5)
  ] })
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual(loaded.stockOnHand, [sheets('sheet', 'multiplex-birke', 18, 2), sheets('area', 'kork', 4, 2.5)])
  const changes = describeLoadChanges(raw, loaded).filter((c) => c.field.startsWith('stockOnHand'))
  assert.equal(changes.length, 5, 'a second entry for the same sheets, half a sheet, an unknown kind, a bar without its width, a quantity of 0')
  assert.equal(cleanStockOnHand('two sheets'), undefined)
  assert.equal(cleanStockOnHand([]), undefined)
})

test('a quantity on hand is about the workshop: the model state the list names stays, and the outputs still agree', () => {
  const plain = project(shelves(30)), stated = project(shelves(30), { stockOnHand: [sheets('sheet', 'multiplex-birke', 18, 2)] })
  assert.equal(order.orderList(plain, settings, 'de').model, order.orderList(stated, settings, 'de').model)
  const report = crossCheckOutputs(validateProject(structuredClone(stated)), t, 'de')
  assert.deepEqual(report.checks.find((c) => c.id === 'sheets').differences, [])
})

test('a script states the stock on hand through the store, and the result opens unchanged', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-stock-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(project(shelves(2)))))
  const sha = createHash('sha256').update(await readFile(file)).digest('hex')
  const r = await editProject(file, { expectedSha256: sha, actions: [{ action: 'setStockOnHand', args: [[sheets('sheet', 'multiplex-birke', 18, 2), sheets('sheet', 'multiplex-birke', 18, 9)]] }] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const written = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(written.stockOnHand, [sheets('sheet', 'multiplex-birke', 18, 2)])
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))), [])
})
