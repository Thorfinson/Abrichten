// Replace before delete (decision 0156, utils/replaceItem) and cutouts edited on the part drawing (decision 0158,
// utils/cutoutDrawing). Before: deleting a material that parts used asked "really?" and then left the parts with a
// material that was gone — 0 kg in the statics (S23); the count named boards only. And cutouts were typed in a form only.
// Known answers on an invented shelf "Musterregal":
//  - what uses a material: every part, ticked or not, its price, stock forms and grade; a built-in one with the same id
//    takes over, so it needs no replacement;
//  - replaced and deleted in one step: every part on the new material (its colour too), the old material, its price,
//    stock forms and grade gone; undo brings it all back;
//  - a hardware item replaced: the pieces moved (added to the same item where a part has both), its bridged gap gone with
//    it; taken off every part: none left;
//  - the drawing: the outline with its notch, the holes as the DXF cuts them; a drag on the sheet moves the cutout on
//    the face, it stays on the face and keeps its reference edges; updateCutout is one undo step.
import { test, beforeEach } from 'node:test'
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
const { materialUsers, hardwareUsers, needsReplacement } = await import('../../src/renderer/src/utils/replaceItem.ts')
const { drawingShapes, sheetToFace, movedCutout } = await import('../../src/renderer/src/utils/cutoutDrawing.ts')
const { faceCutout } = await import('../../src/renderer/src/utils/geometry.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const store = () => useProjectStore.getState()
const part = (id, materialId, extra = {}) => ({ id, name: id, width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#ddd', ...extra })
const own = { id: 'eigen', name: 'Eigene Platte', nameEn: 'Own board', category: 'panel', density: 650, eModul: 3000, bendingStrength: 15, defaultThickness: [18], color: '#abcdef', grain: false }
const griff = { id: 'griff', name: 'Griff', nameEn: 'Handle', category: 'handles', unitPrice: 4 }
const knopf = { id: 'knopf', name: 'Knopf', nameEn: 'Knob', category: 'handles', unitPrice: 2 }

beforeEach(() => {
  store().loadProject({
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    customMaterials: [own], customHardware: [griff, knopf], materialPrices: { eigen: 30 }, materialStock: { eigen: [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] },
    hardwareBridges: { griff: [1, 2] },
    assemblies: [
      { id: 'a', name: 'Regal', visible: true, joints: [], boards: [
        part('f1', 'eigen', { hardware: [{ hardwareId: 'griff', quantity: 2 }, { hardwareId: 'knopf', quantity: 1 }] }),
        part('f2', 'eigen', { hardware: [{ hardwareId: 'griff', quantity: 1, edge: 'e2' }],
          cutouts: [{ id: 'n', x: 0, z: 0, width: 50, depth: 40 }, { id: 'h', x: 300, z: 100, width: 80, depth: 60, uFrom: 'max' }, { id: 'r', x: 100, z: 200, width: 30, depth: 30, shape: 'circle' }] })
      ] },
      { id: 'b', name: 'Variante', visible: false, joints: [], boards: [part('f3', 'eigen')] }
    ]
  })
})

test('what uses a material or a hardware item: every part, ticked or not, and what the project keeps by its id', () => {
  const m = materialUsers(store().project, 'eigen')
  assert.deepEqual([m.parts.map((p) => [p.id, p.counts]), m.price, m.stock, m.grade, m.builtInTakesOver], [[['f1', true], ['f2', true], ['f3', false]], true, true, false, false])
  assert.equal(needsReplacement(m), true)
  const h = hardwareUsers(store().project, 'griff')
  assert.deepEqual([h.parts.map((p) => p.id), h.pieces, h.bridges], [['f1', 'f2'], 3, true])
  assert.equal(needsReplacement(materialUsers(store().project, 'mdf')), false, 'nothing uses it')
})

test('a material replaced and deleted in one step: every part on the new one, the old one with its price and stock gone', () => {
  const before = store().project
  store().replaceMaterial('eigen', 'mdf', true)
  const p = store().project
  assert.deepEqual(p.assemblies.flatMap((a) => a.boards).map((b) => [b.materialId, b.color]), [['mdf', '#C4A882'], ['mdf', '#C4A882'], ['mdf', '#C4A882']])
  assert.deepEqual([p.customMaterials, p.materialPrices, p.materialStock], [[], undefined, undefined])
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before, 'one undo step')
  store().replaceMaterial('eigen', 'gibtsnicht', true)
  assert.equal(store().project, before, 'no such material: nothing changes')
})

test('a hardware item replaced: pieces moved and added up, its bridged gap gone; or taken off every part', () => {
  store().replaceHardware('griff', 'knopf', true)
  const [f1, f2] = store().project.assemblies[0].boards
  assert.deepEqual(f1.hardware, [{ hardwareId: 'knopf', quantity: 3 }], 'f1 had 2 handles and a knob: 3 knobs')
  assert.deepEqual(f2.hardware, [{ hardwareId: 'knopf', quantity: 1, edge: 'e2' }], 'the edge it sat at stays')
  assert.deepEqual([store().project.customHardware.map((h) => h.id), store().project.hardwareBridges], [['knopf'], undefined])
  store().replaceHardware('knopf', null, false)
  assert.deepEqual(store().project.assemblies[0].boards.map((b) => b.hardware), [undefined, undefined])
})

test('the drawing shows the outline with its notch and the holes as cut; a drag moves the cutout on the face, from its edges', () => {
  const f2 = store().project.assemblies[0].boards[1]
  const s = drawingShapes(f2)
  assert.equal(s.outline.points.length, 6, 'a rectangle with a corner notch: six corners')
  assert.equal(s.holes.length, 1)
  assert.deepEqual(s.circles.map((c) => [c.id, c.r]), [['r', 15]])
  // a lying part: x across the sheet, its back (v = 0) at the top, so down the sheet is +v
  assert.deepEqual(sheetToFace(f2, 10, 20), { du: 10, dv: 20 })
  // the hole measured from the right edge, moved 10 to the right on the sheet: 10 nearer that edge
  const moved = movedCutout(f2, f2.cutouts[1], 10, 0)
  assert.deepEqual(moved, { x: 290, z: 100, uFrom: 'max', vFrom: 'min' })
  // pushed past the edge: it stops at the edge (a notch then), never off the part
  const far = movedCutout(f2, f2.cutouts[1], -1000, -1000)
  assert.deepEqual(faceCutout(f2, { ...f2.cutouts[1], ...far }).x, 0)
  const before = store().project
  store().updateCutout('a', 'f2', 'h', moved)
  assert.equal(store().project.assemblies[0].boards[1].cutouts[1].x, 290)
  store().updateCutout('a', 'f2', 'h', { width: -5, x: Infinity })
  assert.equal(store().project.assemblies[0].boards[1].cutouts[1].x, 290, 'values a file would refuse are ignored')
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before)
})
