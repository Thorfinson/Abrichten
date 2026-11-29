// A fastener of aluminium (a rivet, an aluminium screw). Before: a fastener's material was steel, stainless steel or
// brass; any other was read as steel, so the fastener list and the order list named the wrong thing to buy.
// Known answers on an invented shelf unit "Musterregal" with one joint of four aluminium nails:
//  - loading keeps "aluminium" and reports nothing; a material the app does not know is read as steel and reported;
//  - the fastener list and the order list name it, in both languages.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { orderList, DEFAULT_ORDER_SETTINGS } = await app('renderer/src/utils/orderList.ts')

const board = (id, x) => ({ id, name: id, width: 18, height: 720, depth: 300, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ffffff' })
const regal = (material) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [board('links', 0), board('rechts', 18)],
    joints: [{ id: 'j', type: 'butt', boardA: 'links', boardB: 'rechts', position: { x: 18, y: 360, z: 150 }, fasteners: [{ id: 'f', type: 'nail', diameter: 3, length: 30, quantity: 4, headType: 'pan', material }] }] }]
})

test('aluminium is kept on loading; a material the app does not know is read as steel, and that is reported', () => {
  const raw = regal('aluminium')
  const p = validateProject(structuredClone(raw))
  assert.equal(p.assemblies[0].joints[0].fasteners[0].material, 'aluminium')
  assert.deepEqual(describeLoadChanges(raw, p).filter((c) => c.field.endsWith('material')), [])
  const odd = regal('titan')
  const read = validateProject(structuredClone(odd))
  assert.equal(read.assemblies[0].joints[0].fasteners[0].material, 'steel')
  assert.deepEqual(describeLoadChanges(odd, read).filter((c) => c.field.endsWith('material')).map((c) => [c.kind, c.before, c.after]), [['changed', 'titan', 'steel']])
})

test('the order list and the fastener list have a word for it in both languages', async () => {
  const de = await translator('de'), en = await translator('en')
  assert.equal(de('cutting.fmat_aluminium'), 'Aluminium')
  assert.equal(en('cutting.fmat_aluminium'), 'aluminium')
  const p = validateProject(regal('aluminium'))
  const lines = orderList(p, DEFAULT_ORDER_SETTINGS, 'de').lines.filter((l) => l.group === 'fastener')
  assert.equal(lines.length, 1)
  assert.equal(lines[0].fastener.material, 'aluminium')
  assert.equal(de(`cutting.fmat_${lines[0].fastener.material}`), 'Aluminium', 'the word the order list prints for it')
})
