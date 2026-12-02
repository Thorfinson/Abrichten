// A layer (a stone top glued on a carrier board) shows the higher of its own utilisation and its share of the carrier's
// bending, node by node, and the common sag where that is worse than its own (N9 of the audit of 2 Dec 2026). Before, its
// share replaced its own utilisation also where the share was lower, whenever the common sag was worse: a ceramic top
// with a load along a 40 mm overhang read 1.0 % where its own cantilever is 2.7 % by hand. Invented: a "Musterplatte".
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
globalThis.performance ??= { now: () => Date.now() }
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }

// two rails, a plywood carrier 600 deep screwed on them, a ceramic top 640 deep glued on it: 40 mm overhang at the front,
// with a strip of load 20 mm wide along its front edge
function top(kg) {
  const boards = [
    board('r1', 1000, 55, 35, [0, 0, 0], { grainDirection: 'width' }), board('r2', 1000, 55, 35, [0, 0, 565], { grainDirection: 'width' }),
    board('carrier', 1000, 18, 600, [0, 55, 0], { materialId: 'multiplex-birke', grainDirection: 'depth', role: 'worktop' }),
    board('top', 1000, 12, 640, [0, 73, 0], { materialId: 'keramik', role: 'worktop', loadKg: 0, loads: [{ id: 'tip', x: 0, z: 620, w: 1000, d: 20, kg }] })
  ]
  return run(boards, [joint('carrier', 'r1'), joint('carrier', 'r2'), joint('top', 'carrier', 'glued')]).results.get('top')
}

test('a layer keeps its own utilisation where its share of the carrier\'s bending is lower', () => {
  const r = top(100)
  // by hand: the overhang as a cantilever from the carrier's edge, the strip 30 mm out, its own weight 20 mm out
  const ker = getMaterialById('keramik')
  const M = (100 * GRAVITY * 30 + (1000 * 12 * 40 / 1e9) * ker.density * GRAVITY * 20) / 1000
  const hand = (6 * M) / (12 * 12) / ker.bendingStrength
  assert.ok(r.uMax >= 0.9 * hand && r.uMax <= 1.3 * hand, `${r.uMax} vs ${hand} by hand (before: 1.0 %, its share of the carrier's moment)`)
  // where it is worst: at the edge of the carrier, under the overhang
  assert.ok(Math.abs(r.maxLocal.b - 600) <= 25, `${r.maxLocal.b}`)
  // its field shows that utilisation, and its sag is the common one (the carrier sags more than the top alone would)
  assert.ok(Math.abs(Math.max(...r.field.u) - r.uMax) < 1e-6)
  assert.ok(r.spanMm > 0 && r.deflectionMm > 0, `span ${r.spanMm}, sag ${r.deflectionMm}`)
})

test('where its share of the carrier\'s bending is higher than its own, that share counts, as before', () => {
  // the same top over a carrier spanning 1000 mm between two rails at its ends: the common bending governs the layer
  const boards = [
    board('r1', 35, 55, 600, [0, 0, 0], { grainDirection: 'depth' }), board('r2', 35, 55, 600, [965, 0, 0], { grainDirection: 'depth' }),
    board('carrier', 1000, 18, 600, [0, 55, 0], { materialId: 'multiplex-birke', grainDirection: 'width', role: 'worktop' }),
    board('top', 1000, 12, 600, [0, 73, 0], { materialId: 'keramik', role: 'worktop', loadKg: 40 })
  ]
  const r = run(boards, [joint('carrier', 'r1'), joint('carrier', 'r2'), joint('top', 'carrier', 'glued')]).results.get('top')
  assert.equal(r.model, 'plate')
  assert.ok(r.uMax > 0.05, `${r.uMax}`)
  assert.ok(Math.abs(r.maxLocal.a - 500) < 100, `the share peaks mid-span: ${r.maxLocal.a}`)
})
