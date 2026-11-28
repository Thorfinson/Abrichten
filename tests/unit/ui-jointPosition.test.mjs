// Guards computeJointPosition (utils/geometry.ts): both joint dialogs place a joint at the
// centre of the region where the two boards touch, so JointGrooves3D draws the dado at the shelf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { computeJointPosition } = await import('../../src/renderer/src/utils/geometry.ts')
const { jointGroove, stepWorldBox } = await import('../../src/renderer/src/utils/machining.ts')
// the groove a dado or rabbet joint asks of its host, as a box of the room (what JointGrooves3D draws)
const grooveBox = (host, letIn) => {
  const g = jointGroove(host, letIn, { id: 'j', type: 'dado' }, 1)
  return g.problems.length ? null : stepWorldBox(host, g)
}

const board = (x, y, z, width, height, depth, rotation = { x: 0, y: 0, z: 0 }) => ({
  id: `${x}-${y}-${z}`, name: 'b', width, height, depth,
  position: { x, y, z }, rotation, materialId: 'buche', color: '#fff'
})

test('shelf against a side panel: joint sits at the centre of the shelf end, not above it', () => {
  const side = board(0, 0, 0, 18, 720, 560)
  const shelf = board(18, 300, 0, 564, 18, 560)
  assert.deepEqual(computeJointPosition(side, shelf), { x: 18, y: 309, z: 280 })
  assert.deepEqual(computeJointPosition(shelf, side), { x: 18, y: 309, z: 280 }, 'order of the boards does not matter')
})

test('a shelf let into a dado overlaps the side: centre of the overlap volume', () => {
  const side = board(0, 0, 0, 18, 720, 560)
  const shelf = board(10, 300, 20, 500, 18, 500)
  assert.deepEqual(computeJointPosition(side, shelf), { x: 14, y: 309, z: 270 })
})

test('boards with a gap: midpoint of the gap on that axis', () => {
  const a = board(0, 0, 0, 100, 100, 100)
  const b = board(110, 20, 0, 100, 40, 100)
  assert.deepEqual(computeJointPosition(a, b), { x: 105, y: 40, z: 50 })
})

// One groove depth (spec 08): the groove is where the shelf reaches into the side, as deep as it reaches in. It used
// to be drawn at 35 % of the side's thickness (6.3 mm) also where the shelf only touched the side, which the cut
// list and the DXF could not take over; now a shelf that only touches gives no groove (its depth is not known).
test('dado groove: horizontal, at shelf height, as deep as the shelf reaches into the side panel', () => {
  const side = board(0, 0, 0, 18, 720, 560)
  const shelf = board(12, 300, 0, 564, 18, 560)
  const { centre, size } = grooveBox(side, shelf)
  // 6 mm into x from the inner face at x = 18; 18 high at y 300–318; full 560 deep
  assert.deepEqual(size.map((n) => +n.toFixed(2)), [6, 18, 560])
  assert.deepEqual(centre.map((n) => +n.toFixed(2)), [15, 309, 280])

  const rightSide = board(582, 0, 0, 18, 720, 560)
  const intoRight = board(18, 300, 0, 570, 18, 560)
  assert.equal(+grooveBox(rightSide, intoRight).centre[0].toFixed(2), 585, 'right side: groove on its left face')
  assert.equal(grooveBox(side, board(18, 300, 0, 564, 18, 560)), null, 'a shelf that only touches: no groove, its depth is not known')
})

test('rabbet for a back panel: runs along the side height, as wide as the back is thick', () => {
  const side = board(0, 0, 0, 18, 720, 560)
  const back = board(10, 0, 548, 580, 720, 6)
  const { centre, size } = grooveBox(side, back)
  assert.deepEqual(size.map((n) => +n.toFixed(2)), [8, 720, 6])
  assert.deepEqual(centre.map((n) => +n.toFixed(2)), [14, 360, 551])
})

test('rotated boards use their rotated bounding box', () => {
  // 600 × 18 × 560 shelf turned 90° about Z stands upright: x 291–309, y -291–309 around its centre
  const upright = board(0, 0, 0, 600, 18, 560, { x: 0, y: 0, z: 90 })
  const floor = board(-500, -309, 0, 1600, 18, 560)
  const p = computeJointPosition(upright, floor)
  assert.ok(Math.abs(p.x - 300) < 1e-9, `x=${p.x}`)
  assert.ok(Math.abs(p.y - -291) < 1e-9, `y=${p.y}`)
  assert.ok(Math.abs(p.z - 280) < 1e-9, `z=${p.z}`)
})

// E28: the groove is drawn where the boards touch now, not at the position stored with the joint (moving a
// part does not move the stored position, and the dark groove used to stay where it was)
test('a groove follows its shelf when the shelf moves; the overlay reads the boards, not joint.position', async () => {
  const side = board(0, 0, 0, 18, 720, 560)
  const moved = board(12, 400, 0, 564, 18, 560)
  assert.equal(grooveBox(side, moved).centre[1], 409)
  const { readFile } = await import('node:fs/promises')
  const { srcPath } = await import('./src-paths.mjs')
  const src = await readFile(srcPath('../../src/renderer/src/components/overlays/JointGrooves3D.tsx', import.meta.url), 'utf8')
  assert.match(src, /jointMachiningOf\(assemblies\)/)
  assert.doesNotMatch(src, /joint\.position/)
})
