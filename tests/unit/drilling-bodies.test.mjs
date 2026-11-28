// Spec 05, item 5: fasteners with a body (angle brackets, flat connectors) are bodies in 3D, at the places the
// drilling list gives them along their joint (utils/drillingBodies.ts fastenerBodies), so they follow the parts.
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
const { fastenerBodies } = await import('../../src/renderer/src/utils/drillingBodies.ts')

const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
const side = board('side', 0, 0, 0, 18, 720, 300)
const shelf = board('shelf', 18, 300, 0, 564, 18, 300)
const fastener = (type, quantity = 2) => ({ id: 'f', type, diameter: 40, length: 40, quantity, headType: 'countersunk', material: 'steel' })
const joint = (type) => ({ id: 'j', type: 'butt', boardA: 'shelf', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [fastener(type)] })
const round = (b) => ({ centre: b.centre.map((n) => +n.toFixed(2)), size: b.size.map((n) => +n.toFixed(2)) })

test('an angle bracket is an L in the inner corner, at the places along the joint', () => {
  const bodies = fastenerBodies(joint('angle_bracket'), shelf, side).map(round)
  assert.equal(bodies.length, 4, 'two legs per bracket, two brackets')
  // the first bracket, 50 mm from the back: one leg flat on the side panel above the shelf, one on the shelf's top
  assert.deepEqual(bodies[0], { centre: [19, 338, 50], size: [2, 40, 40] })
  assert.deepEqual(bodies[1], { centre: [38, 319, 50], size: [40, 2, 40] })
  // it follows the shelf; above the side panel's middle it sits under the shelf (toward the middle, inside the carcass)
  const lifted = fastenerBodies(joint('angle_bracket'), { ...shelf, position: { x: 18, y: 400, z: 0 } }, side).map(round)
  assert.equal(lifted[1].centre[1], 399)
})

test('a flat connector is a plate across the seam; screws and parts that do not touch have no body', () => {
  const left = board('l', 0, 0, 0, 300, 18, 400), right = board('r', 300, 0, 0, 300, 18, 400)
  const plates = fastenerBodies({ ...joint('flat_connector'), boardA: 'l', boardB: 'r' }, left, right).map(round)
  assert.deepEqual(plates.map((p) => p.size), [[40, 2, 40], [40, 2, 40]])
  assert.deepEqual(plates[0].centre, [300, 19, 50])
  assert.deepEqual(fastenerBodies(joint('wood_screw'), shelf, side), [])
  assert.deepEqual(fastenerBodies(joint('angle_bracket'), board('far', 300, 600, 0, 100, 18, 100), side), [])
})
