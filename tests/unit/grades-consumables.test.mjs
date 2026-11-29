// Material grades and consumables (decisions 0154, 0155; utils/materialGrades, utils/consumables). Before: spruce was
// always computed as C24, whatever was bought, and old stock could not say "not known"; glue, oil, silicone and boxes of
// screws were nowhere in the order list. Known answers on an invented shelf "Musterregal":
//  - spruce graded C16: the statics computes it with C16's values (16 N/mm², E 8000, 370 kg/m³), a heavier load result
//    than C24; graded "unknown": its parts are not checked (the bending strength is not known), never a silent C24;
//  - a grade on a panel is kept but not applied; a class that is none is dropped on loading and reported;
//  - the store keeps one grade per material id, one undo step; gradedMaterials gives the same list for the same input;
//  - consumables: glue for the glued contact area, oil for the oiled part's surface and coats, sealant for sealed edges,
//    silicone cartridges for a bed joint, screws in boxes of 200 — each said as a guide value unless the project sets one;
//  - the order list carries them under "consumables", without a price, and the screws' line names its boxes.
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
const { gradedMaterial, gradedMaterials, cleanMaterialGrades } = await import('../../src/renderer/src/utils/materialGrades.ts')
const { getMaterialById, missingValues, STRENGTH_CLASSES } = await import('../../src/renderer/src/data/materials.ts')
const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { consumables, consumableQty, boxesOf, cleanConsumables, CONSUMABLE_GUIDE } = await import('../../src/renderer/src/utils/consumables.ts')
const { orderList, DEFAULT_ORDER_SETTINGS, orderLineCells } = await import('../../src/renderer/src/utils/orderList.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', ...extra })
const project = (boards, joints = [], extra = {}) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, joints, boards }], ...extra })

// a spruce board 938 long lying on two sides, loaded
function shelf(extra = {}) {
  return project([
    part('l', 19, 600, 300, 0, 0, 0), part('r', 19, 600, 300, 919, 0, 0),
    part('fach', 938, 27, 300, 0, 600, 0, { materialId: 'fichte', grainDirection: 'width', loadKg: 60 })
  ], [], extra)
}
const statusOf = (p, id) => { const { boards, options } = staticInputs(p); return simulateStatics(boards, { ...options, payloadKg: 20 }).results.get(id) }

test('a strength class has the values of EN 338; "unknown" has no strength', () => {
  const spruce = getMaterialById('fichte')
  const c16 = gradedMaterial(spruce, { strengthClass: 'C16' })
  assert.deepEqual([c16.bendingStrength, c16.eModul, c16.density, c16.compressiveStrength], [16, 8000, 370, 17])
  assert.deepEqual(gradedMaterial(spruce, { strengthClass: 'C24' }).bendingStrength, spruce.bendingStrength, 'the catalogue spruce is C24')
  assert.deepEqual(missingValues(gradedMaterial(spruce, { strengthClass: 'unknown' })), ['bendingStrength'])
  assert.equal(gradedMaterial(getMaterialById('mdf'), { strengthClass: 'C16' }), getMaterialById('mdf'), 'a panel is not graded')
  assert.ok(STRENGTH_CLASSES.length >= 16)
})

test('the statics computes a graded spruce with its class; "unknown" is not checked', () => {
  const c24 = statusOf(shelf(), 'fach')
  const c16 = statusOf(shelf({ materialGrades: { fichte: { strengthClass: 'C16', source: 'Händler, visuell' } } }), 'fach')
  assert.ok(c16.uMax > c24.uMax, `C16 is used more than C24 (${c16.uMax} > ${c24.uMax})`)
  const unknown = statusOf(shelf({ materialGrades: { fichte: { strengthClass: 'unknown' } } }), 'fach')
  assert.deepEqual([unknown.status, unknown.notChecked], ['notChecked', { reason: 'materialValues', missing: ['bendingStrength'] }])
  // the same list for the same input, the project's own list without grades
  const p = shelf({ materialGrades: { fichte: { strengthClass: 'C16' } } })
  assert.equal(gradedMaterials(p), gradedMaterials(p))
  const plain = shelf()
  assert.equal(gradedMaterials(plain), plain.customMaterials)
})

test('loading keeps a usable grade and drops one that is none, reported; the store sets and removes one', () => {
  assert.deepEqual(cleanMaterialGrades({ fichte: { strengthClass: 'C30', source: ' Sägewerk\n' }, kiefer: { strengthClass: 'C99' }, '': { strengthClass: 'C16' } }),
    { fichte: { strengthClass: 'C30', source: 'Sägewerk' } })
  const raw = shelf({ materialGrades: { fichte: { strengthClass: 'C99' } } })
  const changes = describeLoadChanges(raw, validateProject(structuredClone(raw)))
  assert.deepEqual(changes.map((c) => [c.kind, c.field]), [['removed', 'materialGrades']])
  const store = () => useProjectStore.getState()
  store().loadProject(shelf())
  const before = store().project
  store().setMaterialGrade('fichte', { strengthClass: 'C16', source: 'Händler' })
  assert.deepEqual(store().project.materialGrades, { fichte: { strengthClass: 'C16', source: 'Händler' } })
  store().setMaterialGrade('fichte', { strengthClass: 'C99' })
  assert.equal(store().project.materialGrades.fichte.strengthClass, 'C16', 'a class that is none changes nothing')
  store().setMaterialGrade('fichte', null)
  assert.equal(store().project.materialGrades, undefined)
  useProjectStore.temporal.getState().undo()
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before)
})

// glued shelf on a rail, an oiled top, a melamine back with sealed edges, a stone top on a silicone bed, screws
function workshop(extra = {}) {
  return project([
    part('fach', 564, 18, 300, 18, 300, 0),
    part('leiste', 564, 40, 20, 18, 260, 0),
    part('deckel', 600, 19, 300, 0, 720, 0, { materialId: 'eiche', finish: { kind: 'oiled' } }),
    part('ruecken', 600, 720, 8, 0, 0, -8, { finish: { kind: 'melamine', sealedEdges: true } }),
    part('stein', 600, 20, 300, 0, 739, 0, { materialId: 'granit' })
  ], [
    { id: 'jg', type: 'glued', boardA: 'fach', boardB: 'leiste', position: { x: 0, y: 0, z: 0 }, fasteners: [] },
    { id: 'jb', type: 'bed', boardA: 'stein', boardB: 'deckel', position: { x: 0, y: 0, z: 0 }, fasteners: [] },
    { id: 'js', type: 'screw', boardA: 'deckel', boardB: 'ruecken', position: { x: 0, y: 0, z: 0 },
      fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 30, quantity: 250, headType: 'countersunk', material: 'steel' }] }
  ], extra)
}

test('consumables from the model: glue, oil, edge sealant, silicone; each a guide value unless the project sets one', () => {
  const c = Object.fromEntries(consumables(workshop()).map((x) => [`${x.kind}${x.finish ? `:${x.finish}` : ''}`, x]))
  assert.deepEqual(Object.keys(c).sort(), ['edgeSealant', 'finish:oiled', 'glue', 'silicone'])
  // the shelf lies on the rail along 564 × 20 mm: 0.01128 m², × 0.15 kg/m²
  assert.deepEqual([c.glue.basis, c.glue.amount, c.glue.guide, consumableQty(c.glue)], [0.0113, 0.0017, true, 0.1])
  // the oiled top: both faces and its edges, 0.3942 m², × 0.05 l/m² × 2 coats
  assert.deepEqual([c['finish:oiled'].basis, c['finish:oiled'].amount, c['finish:oiled'].coats], [0.3942, 0.0394, 2])
  // the melamine back's sealed edges: 2 × (600 + 720) mm = 2.64 m
  assert.equal(c.edgeSealant.basis, 2.64)
  // the stone's bed along 600 mm: 12 ml → one cartridge
  assert.deepEqual([c.silicone.basis, consumableQty(c.silicone), c.silicone.unit], [0.6, 1, 'cartridge'])
  // the project's own rate: no guide value then
  const own = Object.fromEntries(consumables(workshop({ consumables: { glueKgPerSqm: 0.3 } })).map((x) => [x.kind, x]))
  assert.deepEqual([own.glue.rate, own.glue.guide], [0.3, false])
  assert.deepEqual(boxesOf('wood_screw', 250, workshop()), { per: CONSUMABLE_GUIDE.piecesPerBox, count: 2, guide: true })
  assert.deepEqual(boxesOf('wood_screw', 250, { consumables: { piecesPerBox: 100 } }), { per: 100, count: 3, guide: false })
  assert.equal(boxesOf('dowel_pin', 250, {}), undefined, 'dowels are not bought by the box here')
  assert.deepEqual(cleanConsumables({ glueKgPerSqm: -1, finishCoats: 2.4, piecesPerBox: 'viele', other: 1 }), { finishCoats: 2, other: 1 }, 'out of bounds dropped, unknown kept')
})

test('the order list: consumables in a group of their own, without a price; the screws by the box', () => {
  const list = orderList(workshop(), DEFAULT_ORDER_SETTINGS, 'de')
  const groups = list.lines.filter((l) => l.group === 'consumable')
  const by = Object.fromEntries(groups.map((l) => [l.key, [l.qty, l.unit.unit, l.total ?? null]]))
  assert.deepEqual(by, { 'c:glue:': [0.1, 'kg', null], 'c:finish:oiled': [0.1, 'l', null], 'c:edgeSealant:': [0.1, 'l', null], 'c:silicone:': [1, 'cartridge', null] })
  assert.ok(list.notes.includes('consumable'))
  const screws = list.lines.find((l) => l.group === 'fastener')
  assert.deepEqual([screws.qty, screws.box], [250, { per: 200, count: 2, guide: true }])
  const words = { group: {}, unit: (u) => u.kind, money: String, noPrice: '—', missing: '!', guide: 'g', forItems: String, alsoNames: String, notCounted: String, rounded: String,
    fastener: () => 'Schraube 4 × 30', notes: {}, box: (b) => `${b.count} Pakete à ${b.per}`, consumable: (c) => `Verbrauch ${c.kind}` }
  assert.equal(orderLineCells(screws, words).name, 'Schraube 4 × 30 (2 Pakete à 200)')
  assert.equal(orderLineCells(groups.find((l) => l.key === 'c:glue:'), words).name, 'Verbrauch glue (0.0017)')
})
