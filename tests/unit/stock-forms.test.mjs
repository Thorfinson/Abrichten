// Stock forms per material and where a part comes from (decisions 0134, 0135). Nesting and the order list used one
// sheet size for all materials and laid out stone, aluminium profiles, shims and cork as sheets. Now each material
// says how it is bought (sheets of its size, bars of its length, by the piece, by the m², cut by a supplier), the
// sheet layout nests only sheet material at its own size, a supplier's cut is an order with finished sizes, profiles
// go on bars, pieces are counted; a part may come from stock, be cut by the supplier, made after a site survey or
// bought ready, and the order list groups by it. Invented kitchen run "Musterzeile", invented sizes and suppliers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { nestBoards } = await import('../../src/renderer/src/utils/nesting.ts')
const { planBars, DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')
const { orderList, orderSections, DEFAULT_ORDER_SETTINGS } = await import('../../src/renderer/src/utils/orderList.ts')
const { partSupply, stockFormsOf } = await import('../../src/renderer/src/utils/stockForms.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')
const { isSawn } = await import('../../src/renderer/src/utils/cuttingDims.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

let n = 0
const board = (w, h, d, extra = {}) => ({ id: `b${++n}`, name: `Teil ${n}`, width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', ...extra })
const cork = { id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 50, bendingStrength: 1, defaultThickness: [4], color: '#c96', grain: false }
const shim = { id: 'keil', name: 'Keil', nameEn: 'Shim', category: 'panel', density: 500, eModul: 1000, bendingStrength: 5, defaultThickness: [5], color: '#ca8', grain: false }
const project = (boards, extra = {}) => ({
  id: 'p', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x', customMaterials: [cork, shim],
  assemblies: [{ id: 'a', name: 'Musterzeile', visible: true, joints: [], boards }], ...extra
})
const lines = (list, group) => list.lines.filter((l) => l.group === group)

test('stone, glass and metal are cut by the supplier by default: never nested, a cut order with finished sizes', () => {
  const top = board(1200, 30, 600, { materialId: 'granit' })
  const shelf = board(564, 18, 300)
  const r = nestBoards([top, shelf], 2800, 2070, 3)
  assert.deepEqual(r.leftOut.map((p) => [p.boardId, p.reason]), [[top.id, 'supplierCut']])
  assert.deepEqual(r.groups.map((g) => g.materialId), ['spanplatte'])
  const list = orderList(project([top, shelf]), DEFAULT_ORDER_SETTINGS, 'de')
  assert.deepEqual(lines(list, 'supplier').map((l) => [l.name, l.qty, l.unit, l.supplier ?? null]), [['Granit', 1, { kind: 'cut', lengthMm: 1200, widthMm: 600, thicknessMm: 30 }, null]])
  assert.ok(list.notes.includes('supplierCut'))
  // the project names the supplier: the cut order is under its name
  const named = orderList(project([top], { materialStock: { granit: [{ kind: 'supplierCut', supplier: 'Steinmetz Muster' }] } }), DEFAULT_ORDER_SETTINGS, 'de')
  assert.equal(lines(named, 'supplier')[0].supplier, 'Steinmetz Muster')
})

test('a material on its own sheet size: nested on it, ordered as it; the others keep the panel size', () => {
  const stock = { spanplatte: [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] }
  const parts = [board(800, 18, 600), board(800, 18, 600, { materialId: 'mdf' })]
  const r = nestBoards(parts, 2800, 2070, 3, false, undefined, { stock })
  const by = Object.fromEntries(r.groups.map((g) => [g.materialId, [g.sheetWidth, g.sheetHeight, g.ownSize, g.sheets[0].width]]))
  assert.deepEqual(by, { spanplatte: [2500, 1250, true, 2500], mdf: [2800, 2070, false, 2800] })
  const list = orderList(project(parts, { materialStock: stock, materialPrices: { spanplatte: 10 } }), DEFAULT_ORDER_SETTINGS, 'de')
  const chip = lines(list, 'sheet').find((l) => l.name === 'Spanplatte')
  assert.deepEqual([chip.unit.widthMm, chip.unit.heightMm, chip.unitPrice, chip.ownSize], [2500, 1250, 31.25, true])
})

test('aluminium profiles on bars of their own length; metal without a form is a supplier cut', () => {
  const profile = board(1000, 40, 20, { materialId: 'aluminium' })
  assert.equal(partSupply({ materialId: 'aluminium', width: 40, thickness: 20 }, getMaterialById('aluminium')).kind, 'supplierCut')
  const stock = { aluminium: [{ kind: 'bar', lengthMm: 6000 }] }
  assert.deepEqual(nestBoards([profile], 2800, 2070, 3, false, undefined, { stock }).leftOut.map((p) => p.reason), ['barStock'])
  const groups = planBars([{ name: 'Profil', materialId: 'aluminium', length: 1000, width: 40, thickness: 20 }], DEFAULT_BAR_SETTINGS, undefined, stock)
  assert.deepEqual(groups.map((g) => [g.materialId, g.stockMm, g.bars.length]), [['aluminium', 6000, 1]])
  const list = orderList(project([profile], { materialStock: stock }), DEFAULT_ORDER_SETTINGS, 'de')
  assert.deepEqual(lines(list, 'bar').map((l) => l.unit), [{ kind: 'bar', lengthMm: 6000, widthMm: 40, thicknessMm: 20 }])
  // solid wood keeps its old rule: battens on bars, a thin front from a sheet
  assert.deepEqual(stockFormsOf('fichte', getMaterialById('fichte')).map((f) => f.kind), ['bar', 'sheet'])
  assert.equal(partSupply({ materialId: 'fichte', width: 45, thickness: 45 }, getMaterialById('fichte')).kind, 'bar')
  assert.equal(partSupply({ materialId: 'fichte', width: 90, thickness: 18 }, getMaterialById('fichte')).kind, 'sheet')
})

test('shims are counted by the piece, cork summed by the m² and priced per m²', () => {
  const stock = { keil: [{ kind: 'piece' }], kork: [{ kind: 'area' }] }
  const shims = [1, 2, 3, 4].map(() => board(60, 5, 40, { materialId: 'keil' }))
  const corks = [board(600, 4, 300, { materialId: 'kork' }), board(600, 4, 300, { materialId: 'kork' })]
  const r = nestBoards([...shims, ...corks], 2800, 2070, 3, false, [cork, shim], { stock })
  assert.equal(r.groups.length, 0, 'nothing of it on sheets')
  assert.deepEqual([...new Set(r.leftOut.map((p) => p.reason))], ['piece', 'area'])
  const list = orderList(project([...shims, ...corks], { materialStock: stock, materialPrices: { kork: 20 } }), DEFAULT_ORDER_SETTINGS, 'de')
  assert.deepEqual(lines(list, 'piece').map((l) => [l.name, l.qty, l.unit]), [['Keil', 4, { kind: 'cut', lengthMm: 60, widthMm: 40, thicknessMm: 5 }]])
  assert.deepEqual(lines(list, 'area').map((l) => [l.name, l.qty, l.unitPrice, l.total]), [['Kork', 0.36, 20, 7.2]])
  assert.ok(list.notes.includes('areaPrice'))
})

test('where a part comes from: stock apart and not ordered, a supplier or survey part not nested, bought ready not sawn', () => {
  const fromStock = board(800, 18, 600, { origin: 'stock' })
  const bought = board(800, 18, 600)
  const bySupplier = board(700, 18, 500, { origin: 'supplier' })
  const survey = board(2400, 38, 620, { origin: 'survey', materialId: 'eiche' })
  const ready = board(560, 6, 300, { origin: 'ready', materialId: 'floatglas' })
  assert.equal(isSawn(ready), false)
  const parts = [fromStock, bought, bySupplier, survey, ready]
  const r = nestBoards(parts, 2800, 2070, 3)
  assert.deepEqual(r.groups.map((g) => [g.materialId, g.fromStock, g.sheets.flatMap((s) => s.placed.map((p) => p.boardId))]),
    [['spanplatte', true, [fromStock.id]], ['spanplatte', false, [bought.id]]])
  assert.deepEqual(r.leftOut.map((p) => [p.boardId, p.reason]), [[bySupplier.id, 'supplierCut'], [survey.id, 'survey'], [ready.id, 'notSawn']])
  const list = orderList(project(parts, { materialPrices: { spanplatte: 10 } }), DEFAULT_ORDER_SETTINGS, 'de')
  assert.deepEqual(lines(list, 'stock').map((l) => [l.name, l.qty, l.total ?? null]), [['Spanplatte', 1, null]])
  assert.deepEqual(lines(list, 'sheet').map((l) => [l.qty, l.total]), [[1, 57.96]])
  assert.equal(list.total, 57.96, 'stock on hand is not in the total')
  assert.deepEqual(lines(list, 'survey').map((l) => l.unit), [{ kind: 'cut', lengthMm: 2400, widthMm: 620, thicknessMm: 38 }])
  assert.deepEqual(lines(list, 'item').map((l) => l.qty), [1])
  // grouped by where they come from: stock, bought material, the supplier, the survey, bought ready
  const words = { group: {}, origin: { stock: 'Lager', purchase: 'Gekauft', supplier: 'Lieferant', survey: 'Aufmaß', ready: 'Fertig' } }
  const byOrigin = orderList(project(parts), { ...DEFAULT_ORDER_SETTINGS, groupBy: 'origin' }, 'de')
  assert.deepEqual(orderSections(byOrigin, words).map((s) => [s.title, s.lines.map((l) => l.group)]), [
    ['Lager', ['stock']], ['Gekauft', ['sheet']], ['Lieferant', ['supplier']], ['Aufmaß', ['survey']], ['Fertig', ['item']]
  ])
})

// "From stock" was ignored for a material the supplier cuts: a stone top or an aluminium sheet on hand stood in the
// supplier's cut order and was bought again. It is listed with the stock on hand now, at its finished size, and the
// list says that cutting it is in no order.
test('a part from stock of a material the supplier cuts is not ordered: listed with the stock on hand, its cutting said', () => {
  const top = board(1200, 30, 600, { materialId: 'granit', origin: 'stock' })
  const second = board(900, 30, 600, { materialId: 'granit' })
  const supply = (b, stock) => partSupply({ materialId: b.materialId, origin: b.origin, width: 600, thickness: 30 }, getMaterialById(b.materialId), stock)
  assert.deepEqual(supply(top), { kind: 'supplierCut', fromStock: true })
  assert.deepEqual(supply(second), { kind: 'supplierCut' })
  const p = project([top, second], { materialStock: { granit: [{ kind: 'supplierCut', supplier: 'Steinmetz Muster' }] } })
  const list = orderList(p, DEFAULT_ORDER_SETTINGS, 'de')
  // only the bought one is in the stonemason's order
  assert.deepEqual(lines(list, 'supplier').map((l) => [l.qty, l.unit.lengthMm, l.supplier, l.parts]), [[1, 900, 'Steinmetz Muster', [second.name]]])
  assert.deepEqual(lines(list, 'stock').map((l) => [l.name, l.qty, l.unit, l.origin, l.total ?? null, l.parts]),
    [['Granit', 1, { kind: 'cut', lengthMm: 1200, widthMm: 600, thicknessMm: 30 }, 'stock', null, [top.name]]])
  assert.ok(list.notes.includes('stock') && list.notes.includes('stockCut') && list.notes.includes('supplierCut'))
  // grouped by where the parts come from, it stands under the stock on hand
  const words = { group: {}, origin: { stock: 'Lager', purchase: 'Gekauft', supplier: 'Lieferant', survey: 'Aufmaß', ready: 'Fertig' } }
  const byOrigin = orderList(p, { ...DEFAULT_ORDER_SETTINGS, groupBy: 'origin' }, 'de')
  assert.deepEqual(orderSections(byOrigin, words).map((s) => [s.title, s.lines.map((l) => l.unit.lengthMm)]), [['Lager', [1200]], ['Lieferant', [900]]])
  // it is still never nested, and without any from stock the list has no such note
  assert.deepEqual(nestBoards([top], 2800, 2070, 3).leftOut.map((x) => x.reason), ['supplierCut'])
  assert.equal(orderList(project([second]), DEFAULT_ORDER_SETTINGS, 'de').notes.includes('stockCut'), false)
  // a part the designer hands to the supplier (origin "supplier") is ordered, whatever its material
  assert.deepEqual(supply({ ...top, origin: 'supplier' }), { kind: 'supplierCut' })
})

// Raw and finished sizes (decision 0202): solid wood bought rough is ordered wider and thicker than the finished part and
// cut longer than it; the order list ordered the finished section, and the bar plan packed the finished lengths.
test('bars bought rough: the raw section is ordered, each piece takes its allowance in length on the bar', async () => {
  const { cleanStockForm } = await import('../../src/renderer/src/utils/stockForms.ts')
  const { barRawText } = await import('../../src/renderer/src/utils/cutListDocument.ts')
  const { orderLineCells } = await import('../../src/renderer/src/utils/orderList.ts')
  const battens = [1, 2, 3, 4].map(() => board(45, 45, 1480, { materialId: 'fichte' }))
  const bars = (stock) => planBars(battens.map((b) => ({ name: b.name, materialId: b.materialId, length: 1480, width: 45, thickness: 45 })), DEFAULT_BAR_SETTINGS, undefined, stock)
  // bought at the finished section: two pieces of 1480 on a 3 m bar (2 × 1480 + a 5 mm cut within 2980)
  const plain = bars({ fichte: [{ kind: 'bar', lengthMm: 3000 }] })
  assert.deepEqual(plain.map((g) => [g.bars.length, g.allowanceMm, g.lengthAllowanceMm]), [[2, 0, 0]])
  // bought rough, 5 mm on the section and 30 mm per piece: 2 × 1510 + 5 no longer fits, one piece per bar
  const stock = { fichte: [{ kind: 'bar', lengthMm: 3000, allowanceMm: 5, lengthAllowanceMm: 30 }] }
  const rough = bars(stock)
  assert.deepEqual(rough.map((g) => [g.bars.length, g.width, g.thickness, g.allowanceMm, g.lengthAllowanceMm]), [[4, 45, 45, 5, 30]])
  assert.deepEqual(rough[0].bars.map((b) => [b.pieces.length, b.restMm]), Array(4).fill([1, 1465]), 'the rest after a piece of 1510 and its cut')
  const de = (k, o) => (o ? `${k} ${JSON.stringify(o)}` : k)
  assert.equal(barRawText(rough[0], de), 'cutting.barRaw {"width":50,"thickness":50,"mm":5}, cutting.barRawLength {"mm":30}')
  assert.equal(barRawText(plain[0], de), '')
  // a piece that fits a bar only without its allowance is too long for it
  const long = planBars([{ name: 'Holm', materialId: 'fichte', length: 2970, width: 45, thickness: 45 }], DEFAULT_BAR_SETTINGS, undefined, stock)
  assert.deepEqual([long[0].bars.length, long[0].tooLong.length], [0, 1])
  // the order list orders the raw section and names the finished one; its key stays the finished section's
  const list = orderList(project(battens, { materialStock: stock }), DEFAULT_ORDER_SETTINGS, 'de')
  const line = lines(list, 'bar')[0]
  assert.deepEqual([line.key, line.qty, line.unit], ['bar:fichte:45:45', 4, { kind: 'bar', lengthMm: 3000, widthMm: 50, thicknessMm: 50 }])
  assert.deepEqual(line.rough, { widthMm: 45, thicknessMm: 45, allowanceMm: 5, lengthAllowanceMm: 30 })
  assert.ok(list.notes.includes('rough'))
  const cells = orderLineCells(line, { group: {}, unit: (u) => `${u.widthMm}x${u.thicknessMm}`, money: String, noPrice: '-', missing: '', guide: '', forItems: String, alsoNames: String,
    notCounted: String, rounded: String, fastener: String, notes: {}, rough: (r) => `fertig ${r.widthMm}x${r.thicknessMm}` })
  assert.deepEqual([cells.unit, cells.name], ['50x50', 'Fichte (fertig 45x45)'])
  const before = orderList(project(battens, { materialStock: { fichte: [{ kind: 'bar', lengthMm: 3000 }] } }), DEFAULT_ORDER_SETTINGS, 'de')
  assert.deepEqual([lines(before, 'bar')[0].qty, lines(before, 'bar')[0].unit.widthMm, lines(before, 'bar')[0].rough, before.notes.includes('rough')], [2, 45, undefined, false])
  // an allowance is a bar's or a sheet's (a glued sheet planed to thickness, decision 0205): on another kind it is
  // dropped, and one out of range too
  assert.deepEqual(cleanStockForm({ kind: 'sheet', lengthMm: 2500, allowanceMm: 5, lengthAllowanceMm: 30 }), [{ kind: 'sheet', lengthMm: 2500, allowanceMm: 5, lengthAllowanceMm: 30 }])
  assert.deepEqual(cleanStockForm({ kind: 'piece', allowanceMm: 5, lengthAllowanceMm: 30 }), [{ kind: 'piece' }])
  assert.deepEqual(cleanStockForm({ kind: 'bar', allowanceMm: 0, lengthAllowanceMm: 5000 }), [{ kind: 'bar' }])
  assert.deepEqual(cleanStockForm({ kind: 'bar', allowanceMm: 4, lengthAllowanceMm: 50 }), [{ kind: 'bar', allowanceMm: 4, lengthAllowanceMm: 50 }])
  const raw = project(battens, { materialStock: { fichte: [{ kind: 'bar', allowanceMm: -3 }] } })
  const changes = describeLoadChanges(raw, validateProject(structuredClone(raw))).filter((c) => /materialStock/.test(c.field))
  assert.deepEqual(changes.map((c) => [c.kind, c.field]), [['removed', 'materialStock.fichte[0].allowanceMm']])
})

test('loading keeps usable stock forms and origins and reports the rest', () => {
  const raw = project([board(800, 18, 600, { origin: 'cellar' })], {
    materialStock: { spanplatte: [{ kind: 'sheet', lengthMm: 2500, widthMm: -3 }, { kind: 'roll' }], mdf: [{ kind: 'beam' }], kork: 'none' }
  })
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual(loaded.materialStock, { spanplatte: [{ kind: 'sheet', lengthMm: 2500 }] })
  assert.equal(loaded.assemblies[0].boards[0].origin, undefined)
  const changes = describeLoadChanges(raw, loaded).filter((c) => !/At$/.test(c.field)).map((c) => [c.kind, c.field])
  assert.deepEqual(changes, [
    ['removed', 'origin'], ['removed', 'materialStock.spanplatte[0].widthMm'], ['removed', 'materialStock.spanplatte[1]'], ['removed', 'materialStock.mdf'],
    ['removed', 'materialStock.kork']
  ])
})
