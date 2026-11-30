// Deleting a project material or hardware item that boards still use.
// Before: one click, no question; the boards
// weighed 0 kg and dropped out of the statics, and the cost list left an unknown hardware item out without a word.
// Then a question that could still delete it (decision 0012); since decision 0156 an item in use is replaced before it
// is deleted and is not deleted otherwise (utils/replaceItem, tests/unit/replace-and-cutout-drawing.test.mjs).
// Known answers:
//  - the count names how many boards would be left without it, in every assembly, ticked or not;
//    0 when a built-in item with the same id takes over (then nothing is left without one);
//  - delete, then undo: everything is back;
//  - the cost list shows an unknown hardware item as missing (its quantity, no price) instead of leaving it out;
//  - guard: the panels delete only through askRemoval, and CostPanel skips no unknown hardware.
// Deleting, and the cost list's print and CSV:
//  - askRemoval deletes at once what nothing uses or a built-in item takes over; what boards use is not deleted: the
//    replacement dialog opens with the item;
//  - print and CSV come from one table (utils/costExport.ts): a missing item has "–" for unit price and total,
//    like the panel, and both carry the note that the total is too low; labour and overhead are lines in both.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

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
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const usage = await import('../../src/renderer/src/utils/usage.ts')
const { askRemoval } = await import('../../src/renderer/src/services/confirmRemoval.ts')
const { useModellingStore } = await import('../../src/renderer/src/store/useModellingStore.ts')
const cost = await import('../../src/renderer/src/utils/costExport.ts')

const store = () => useProjectStore.getState()
const board = (id, materialId, hardware) => ({ id, name: id, width: 600, height: 720, depth: 18, materialId, position: { x: 0, y: 0, z: 0 }, ...(hardware ? { hardware } : {}) })
const mat = (id) => ({ id, name: id, nameEn: id, category: 'solid', density: 700, eModul: 11000, bendingStrength: 80, defaultThickness: [18], color: '#ccbb99' })
const hw = (id) => ({ id, name: id, nameEn: id, category: 'handles', unitPrice: 4 })

beforeEach(() => {
  store().loadProject({
    customMaterials: [mat('eigen'), mat('buche')],
    customHardware: [hw('griff')],
    assemblies: [
      { id: 'A', name: 'A', visible: true, joints: [], boards: [board('a1', 'eigen', [{ hardwareId: 'griff', quantity: 2 }]), board('a2', 'eigen'), board('a3', 'buche')] },
      { id: 'B', name: 'B', visible: false, joints: [], boards: [board('b1', 'eigen', [{ hardwareId: 'griff', quantity: 1 }])] }
    ]
  })
  useProjectStore.temporal.getState().clear()
})

test('the question counts every board left without the material, ticked or not', () => {
  assert.equal(usage.boardsLeftWithoutMaterial(store().project, 'eigen'), 3)
})

test('a project material over a built-in one with the same id leaves no board without one', () => {
  assert.equal(usage.boardsLeftWithoutMaterial(store().project, 'buche'), 0)
})

test('the question counts every board left without the hardware item', () => {
  assert.equal(usage.boardsLeftWithoutHardware(store().project, 'griff'), 2)
})

test('delete a material and a hardware item, undo twice: everything is back', () => {
  const before = JSON.stringify(store().project)
  store().removeCustomMaterial('eigen')
  store().removeCustomHardware('griff')
  assert.equal(store().project.customMaterials.some((m) => m.id === 'eigen'), false)
  useProjectStore.temporal.getState().undo()
  useProjectStore.temporal.getState().undo()
  assert.equal(JSON.stringify(store().project), before)
})

test('the cost list shows an unknown hardware item as missing, with its quantity and no price', () => {
  store().removeCustomHardware('griff')
  const rows = usage.hardwareCostRows(store().project.assemblies.filter((a) => a.visible !== false), store().project.customHardware, { byRole: false, lang: 'de' })
  assert.equal(rows.length, 1)
  assert.deepEqual({ id: rows[0].hardwareId, qty: rows[0].qty, cost: rows[0].cost, missing: rows[0].missing }, { id: 'griff', qty: 2, cost: 0, missing: true })
})

test('a known hardware item costs quantity × unit price and is not missing', () => {
  const rows = usage.hardwareCostRows(store().project.assemblies, store().project.customHardware, { byRole: false, lang: 'de' })
  assert.deepEqual({ qty: rows[0].qty, cost: rows[0].cost, missing: rows[0].missing }, { qty: 3, cost: 12, missing: false })
})

test('guard: the panels delete through askRemoval only, and the cost list skips no unknown hardware', async () => {
  const src = (f) => readFile(new URL(`../../src/renderer/src/components/panels/${f}`, import.meta.url), 'utf8')
  const [m, h, c] = await Promise.all([src('MaterialsPanel.tsx'), src('HardwarePanel.tsx'), src('CostPanel.tsx')])
  for (const [name, text, action, kind] of [['MaterialsPanel', m, 'removeCustomMaterial', 'material'], ['HardwarePanel', h, 'removeCustomHardware', 'hardware']]) {
    assert.doesNotMatch(text, new RegExp(`${action}\\(`), `${name} deletes only through askRemoval, which offers a replacement first`)
    assert.match(text, new RegExp(`askRemoval\\('${kind}'`), name)
  }
  assert.doesNotMatch(c, /if \(!hw\) continue/, 'CostPanel must not skip unknown hardware')
})

// ── Deleting, print and CSV ─────────────────────────────────────────────────

test('askRemoval deletes at once what nothing uses or a built-in item takes over; what boards use opens the replacement', () => {
  useModellingStore.getState().close()
  assert.equal(askRemoval('material', 'eigen', 'Eigen'), false, 'three boards use it: not deleted')
  assert.ok(store().project.customMaterials.some((m) => m.id === 'eigen'))
  assert.deepEqual([useModellingStore.getState().tool, useModellingStore.getState().replace], ['replace', { kind: 'material', id: 'eigen', name: 'Eigen' }])
  useModellingStore.getState().close()
  assert.equal(askRemoval('hardware', 'griff', 'Griff'), false)
  assert.equal(useModellingStore.getState().replace.kind, 'hardware')
  useModellingStore.getState().close()
  assert.equal(askRemoval('material', 'buche', 'Buche'), true, 'a built-in item takes over: deleted at once')
  assert.equal(store().project.customMaterials.some((m) => m.id === 'buche'), false)
  assert.equal(useModellingStore.getState().tool, null)
})

test('in the assembly workspace nothing is asked and nothing is deleted, materials as hardware (E8)', async () => {
  const lock = await import('../../src/renderer/src/store/designLock.ts')
  const told = []
  useModellingStore.getState().close()
  lock.setDesignLockSource(() => 'assembly')
  lock.setDesignLockedNotice((kind) => told.push(kind))
  try {
    assert.equal(askRemoval('material', 'eigen', 'Eigen'), false)
    assert.equal(askRemoval('hardware', 'griff', 'Griff'), false)
    assert.equal(askRemoval('material', 'buche', 'Buche'), false, 'also when nothing uses it')
    assert.equal(store().project.customMaterials.length, 2)
    assert.equal(useModellingStore.getState().tool, null)
    assert.deepEqual(told, ['change', 'change', 'change'])
  } finally {
    lock.setDesignLockSource(() => 'design')
    lock.setDesignLockedNotice(() => {})
  }
})

/** The table of the panel, after the hardware item was deleted: material, then the missing item, with labour */
function tableAfterDelete() {
  store().removeCustomHardware('griff')
  const p = store().project
  const visible = p.assemblies.filter((a) => a.visible !== false)
  const hw = usage.hardwareCostRows(visible, p.customHardware, { byRole: false, lang: 'de' })
  return {
    byRole: false,
    groups: [{ role: undefined, items: [
      { kind: 'material', row: { materialId: 'eigen', name: 'Eigen', areaSqm: 1, cost: 40 }, unitPrice: 40, guide: true },
      ...hw.map((row) => ({ kind: 'hardware', row }))
    ] }],
    extras: [{ label: 'Arbeit', detail: '2h × 50,00 €', amount: 100 }],
    total: 140
  }
}
const TEXT = {
  money: (v) => `${v.toFixed(2).replace('.', ',')} €`, area: (v) => `${v} m²`, roleLabel: () => '',
  type: { material: 'Material', hardware: 'Beschlag' }, missing: 'fehlt', guidePrice: 'Richtwert',
  notes: { guide: 'Richtwert = Ladenpreis.', missing: 'Ein Beschlag fehlt. Die Summe ist darum zu niedrig.' },
  // since decision 0272 a total with a line without a price says it is incomplete
  incompleteTotal: (amount) => `mind. ${amount} – unvollständig`,
  extrasHeading: 'Arbeitskosten & Overhead'
}
const HEADER = { type: 'Typ', name: 'Name', qty: 'Menge', unit: 'Einheitspreis', total: 'Gesamt', role: 'Rolle' }

test('the CSV shows a missing hardware item with "–" like the panel, and says the total is too low', () => {
  const rows = cost.costCsvRows(tableAfterDelete(), TEXT, HEADER)
  assert.deepEqual(rows.find((r) => r[0] === 'Beschlag'), ['Beschlag', 'griff (fehlt)', 2, '–', '–'])
  assert.deepEqual(rows.find((r) => r[0] === 'Arbeit'), ['Arbeit', '2h × 50,00 €', '', '', '100,00 €'])
  assert.deepEqual(rows.slice(-2), [['Richtwert = Ladenpreis.'], ['Ein Beschlag fehlt. Die Summe ist darum zu niedrig.']])
  assert.equal(cost.NO_PRICE, '–')
})

test('the print shows the same: "–", the note, and labour as a line', () => {
  const { body, notes } = cost.costPrintParts(tableAfterDelete(), TEXT)
  assert.match(body, /<tr><td>Beschlag<\/td><td>griff \(fehlt\)<\/td><td>2<\/td><td>–<\/td><\/tr>/)
  assert.match(body, /<td>Arbeit<\/td><td>2h × 50,00 €<\/td><td><\/td><td>100,00 €<\/td>/)
  assert.match(notes, /<p>\* Richtwert = Ladenpreis\.<\/p><p>Ein Beschlag fehlt\. Die Summe ist darum zu niedrig\.<\/p>/)
})

test('printed by role, labour and overhead get a heading row of their own, not the last group\'s', () => {
  // without it they hung under the last role group, read as part of it
  const t = { ...tableAfterDelete(), byRole: true }
  t.extras.push({ label: 'Overhead', detail: '10%', amount: 14 })
  const { body } = cost.costPrintParts(t, { ...TEXT, roleLabel: () => 'Korpus' })
  assert.match(body, /<tr class="g"><td colspan="3">Arbeitskosten &amp; Overhead<\/td><td>114,00 €<\/td><\/tr><tr><td>Arbeit<\/td>/)
  assert.equal(body.match(/<tr class="g">/g).length, 2, 'one row for the role group, one for labour and overhead')
  // not grouped: no heading, as before
  assert.doesNotMatch(cost.costPrintParts(tableAfterDelete(), TEXT).body, /Arbeitskosten/)
})

test('without a missing item there is no such note', () => {
  const t = tableAfterDelete()
  t.groups[0].items = t.groups[0].items.filter((l) => l.kind === 'material')
  assert.deepEqual(cost.costNotes(t, TEXT), ['Richtwert = Ladenpreis.'])
})

test('guard: CostPanel prints and exports through costExport, and has no own "–"', async () => {
  const c = await readFile(new URL('../../src/renderer/src/components/panels/CostPanel.tsx', import.meta.url), 'utf8')
  assert.match(c, /costPrintParts\(table, text\)/)
  assert.match(c, /costCsvRows\(table, text,/)
  assert.doesNotMatch(c, /'–'/, 'the panel uses NO_PRICE, the same sign as print and CSV')
})
