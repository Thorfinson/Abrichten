// A sum with a missing price says it is incomplete (decision 0272).
// Before: the cost list counted a hardware item without a price as 0,00 and added it, and its total read
// "Gesamtkosten €926,51" in bold although materials and hardware had no price; the note said "a material has no price"
// whatever the number. Known answers on an invented shelf "Musterregal":
//  - a hardware item's price of 0 is no price: the file cannot tell it from one never given (loading turns a missing
//    price into 0, the form saves an empty field as 0); a catalogue item has its price; a missing item has none;
//  - a line without a price shows "Kein Preis" and "–", never 0,00, and adds nothing;
//  - the total reads "mind. … – unvollständig (n Materialien, m Beschläge ohne Preis)" in panel, CSV and print, each
//    material and item counted once although grouped by role it stands on several lines;
//  - the "no price" notes name what has none; a complete table reads its plain amount;
//  - the variant comparison says "too low" for an unpriced hardware item too.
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { hardwareItems, hardwarePrice } = await import('../../src/renderer/src/data/hardware.ts')
const { hardwareCostRows } = await import('../../src/renderer/src/utils/usage.ts')
const cost = await import('../../src/renderer/src/utils/costExport.ts')
const { summarizeVariant } = await import('../../src/renderer/src/utils/variants.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const catalogue = hardwareItems.find((h) => h.category === 'hinges')
const open = { id: 'own-pad', name: 'Stellfuß (Produkt offen)', nameEn: 'Levelling foot (product open)', category: 'other', unitPrice: 0 }
const part = (id, role, hardware) => ({ id, name: id, width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', role, hardware })
const shelf = (boards) => [{ id: 'a', name: 'Musterregal', visible: true, boards, joints: [] }]

const TEXT = {
  money: (v) => `${v.toFixed(2).replace('.', ',')} €`, area: (v) => `${v} m²`, roleLabel: (r) => r ?? '–',
  type: { material: 'Material', hardware: 'Beschlag' }, missing: 'fehlt', guidePrice: 'Richtwert', noPrice: 'Kein Preis',
  notes: { guide: 'Richtwert.', missing: 'Beschlag fehlt.', noPrice: 'Material ohne Preis: Eigene Platte.', hardwareNoPrice: 'Beschlag ohne Preis: Stellfuß.' },
  incompleteTotal: (amount, g) => `mind. ${amount} – unvollständig (${g.materials.length} Materialien, ${g.hardware.length} Beschläge ohne Preis)`,
  extrasHeading: 'Arbeit'
}
const HEADER = { type: 'Typ', name: 'Name', qty: 'Menge', unit: 'Einheitspreis', total: 'Gesamt', role: 'Rolle' }

test('a hardware price of 0 is no price; a catalogue item has its price; a missing item has none', () => {
  assert.equal(hardwarePrice(open), undefined)
  assert.equal(hardwarePrice({ unitPrice: Number.NaN }), undefined)
  assert.equal(hardwarePrice(undefined), undefined)
  assert.equal(hardwarePrice(catalogue), catalogue.unitPrice)
  assert.ok(hardwareItems.every((h) => hardwarePrice(h) !== undefined), 'every catalogue item has a guide price')
  // a project file without a price loads it as 0: the two cannot be told apart, so both read "no price"
  const loaded = validateProject({ assemblies: [], customHardware: [{ id: 'x', name: 'x', nameEn: 'x', category: 'other' }] })
  assert.equal(loaded.customHardware[0].unitPrice, 0)
  assert.equal(hardwarePrice(loaded.customHardware[0]), undefined)

  const rows = hardwareCostRows(shelf([part('p1', undefined, [{ hardwareId: open.id, quantity: 4 }, { hardwareId: catalogue.id, quantity: 2 }, { hardwareId: 'gone', quantity: 1 }])]), [open], { byRole: false, lang: 'de' })
  const by = Object.fromEntries(rows.map((r) => [r.hardwareId, r]))
  assert.deepEqual([by[open.id].noPrice, by[open.id].cost, by[open.id].missing], [true, 0, false])
  assert.deepEqual([by[catalogue.id].noPrice, by[catalogue.id].cost], [false, 2 * catalogue.unitPrice])
  assert.deepEqual([by.gone.noPrice, by.gone.missing], [true, true])
})

/** A table grouped by role: an unpriced material and the open item on two roles each, one priced line */
function table() {
  const hw = hardwareCostRows(shelf([part('p1', 'carcass', [{ hardwareId: open.id, quantity: 2 }]), part('p2', 'shelf', [{ hardwareId: open.id, quantity: 2 }, { hardwareId: catalogue.id, quantity: 2 }])]),
    [open], { byRole: true, lang: 'de' })
  const mat = (role) => ({ kind: 'material', row: { materialId: 'eigen', role, name: 'Eigene Platte', areaSqm: 1, cost: 0 }, unitPrice: 0, guide: false, noPrice: true })
  const priced = { kind: 'material', row: { materialId: 'spanplatte', role: 'carcass', name: 'Spanplatte', areaSqm: 2, cost: 24 }, unitPrice: 12, guide: true }
  const lines = [mat('carcass'), priced, mat('shelf'), ...hw.map((row) => ({ kind: 'hardware', row }))]
  const total = cost.cents(lines.reduce((s, l) => s + l.row.cost, 0))
  return { byRole: true, groups: ['carcass', 'shelf'].map((role) => ({ role, items: lines.filter((l) => l.row.role === role) })), extras: [], total }
}

test('a line without a price shows "Kein Preis" and "–", never 0,00, and adds nothing', () => {
  const t = table()
  const openLine = t.groups[0].items.find((l) => l.kind === 'hardware' && l.row.hardwareId === open.id)
  assert.deepEqual(cost.costLineCells(openLine, TEXT), { type: 'Beschlag', name: 'Stellfuß (Produkt offen)', qty: 2, unit: 'Kein Preis', total: '–', guide: false })
  assert.equal(cost.lineHasNoPrice(openLine), true)
  // the sum is the priced lines only: the chipboard and the two hinges
  assert.equal(t.total, cost.cents(24 + 2 * catalogue.unitPrice))
})

test('the total says it is incomplete and what has no price, each counted once, in CSV and print', () => {
  const t = table()
  assert.deepEqual(cost.costGaps(t), { materials: ['Eigene Platte'], hardware: ['Stellfuß (Produkt offen)'] })
  const amount = TEXT.money(t.total)
  const expected = `mind. ${amount} – unvollständig (1 Materialien, 1 Beschläge ohne Preis)`
  assert.equal(cost.costTotalText(t, TEXT), expected)
  const rows = cost.costCsvRows(t, TEXT, HEADER)
  // grouped: type, role, name, qty, unit, total — the total row carries the incomplete total, not the bare sum
  assert.ok(rows.some((r) => r.at(-1) === expected), 'the CSV total reads incomplete')
  assert.ok(!rows.some((r) => r.at(-1) === amount), 'never the bare sum')
  // both notes, each naming what has no price
  assert.deepEqual(rows.slice(-3), [['Richtwert.'], ['Material ohne Preis: Eigene Platte.'], ['Beschlag ohne Preis: Stellfuß.']])
  const printed = cost.costPrintParts(t, TEXT)
  assert.equal(printed.total, expected)
  assert.equal(printed.complete, false)
  assert.match(printed.body, /<td>Stellfuß \(Produkt offen\)<\/td><td>2<\/td><td>–<\/td>/)
})

test('a complete table reads its plain amount; a missing item has its own note, not the "no price" one', () => {
  const t = table()
  const priced = { ...t, groups: t.groups.map((g) => ({ ...g, items: g.items.filter((l) => !cost.lineHasNoPrice(l)) })) }
  assert.deepEqual(cost.costGaps(priced), { materials: [], hardware: [] })
  assert.equal(cost.costTotalText(priced, TEXT), TEXT.money(priced.total))
  assert.equal(cost.costPrintParts(priced, TEXT).complete, true)
  const missing = hardwareCostRows(shelf([part('p1', undefined, [{ hardwareId: 'gone', quantity: 1 }])]), [], { byRole: false, lang: 'de' })
  const m = { byRole: false, groups: [{ role: undefined, items: missing.map((row) => ({ kind: 'hardware', row })) }], extras: [], total: 0 }
  assert.deepEqual(cost.costNotes(m, TEXT), ['Beschlag fehlt.'])
  assert.equal(cost.costTotalText(m, TEXT), 'mind. 0,00 € – unvollständig (0 Materialien, 1 Beschläge ohne Preis)')
})

test('the variant comparison says "too low" for a hardware item without a price too', () => {
  const project = { id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x', customHardware: [open],
    assemblies: shelf([part('p1', undefined, [{ hardwareId: open.id, quantity: 4 }])]) }
  assert.equal(summarizeVariant(project, 20, 'de').cost.noPrice, true)
  const priced = { ...project, customHardware: [{ ...open, unitPrice: 3 }] }
  assert.equal(summarizeVariant(priced, 20, 'de').cost.noPrice, false)
})
