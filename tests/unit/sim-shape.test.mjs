// The statics compute with a part's shape (services/static-sim buildMember): its smallest size is the plate's
// thickness, whichever dimension the part names as its sheet thickness for the workshop (Board.thicknessAxis,
// decision 0028). Before, naming the thickness took a shelf's payload away and rated it "ok" with u ≈ 0, and an
// apron flipped from critical to ok, by a label alone. Its cutouts stay where the named face puts them.
// Invented shelf unit "Regal".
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
const { simulateStatics, cutoutBoxes } = await import('../../src/renderer/src/services/static-sim.ts')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] },
  rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const screw = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screw })
/** The part between two screwed side panels of a "Regal", with 20 kg payload per shelf */
function rate(part) {
  const boards = [board('left', 18, 720, 300, [0, 0, 0]), board('right', 18, 720, 300, [582, 0, 0]), part]
  const r = simulateStatics(boards, { payloadKg: 20, joints: [joint(part.id, 'left'), joint(part.id, 'right')] }).results.get(part.id)
  return { status: r.status, u: Math.round(r.utilisation * 1000) / 1000, kg: Math.round(r.totalLoadN / 9.81) }
}

test('a named sheet thickness changes neither the payload nor the rating', () => {
  const shelf = board('shelf', 564, 18, 300, [18, 400, 0])
  const plain = rate(shelf)
  assert.ok(plain.kg >= 20, 'the shelf carries its payload')
  for (const axis of ['height', 'depth', 'width']) assert.deepEqual(rate({ ...shelf, thicknessAxis: axis }), plain, axis)
  // an apron 15 mm high cut from 18 mm sheet: rated as the 15 mm high part it is
  const apron = board('apron', 564, 15, 18, [18, 600, 0])
  assert.deepEqual(rate({ ...apron, thicknessAxis: 'depth' }), rate(apron))
})

test('a cutout stays where the named face puts it: through the named thickness', () => {
  const apron = board('apron', 600, 15, 18, [0, 0, 0], { thicknessAxis: 'depth', cutouts: [{ id: 'c', shape: 'rect', x: 100, z: 5, width: 50, depth: 5 }] })
  const [hole] = cutoutBoxes(apron)
  assert.deepEqual([hole.z0, hole.z1], [0, 18], 'through the 18 mm the part names, not through its 15 mm height')
})
