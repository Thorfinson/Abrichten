// Guards the reading of a member's moment where it is largest (audit finding of 2 Dec 2026, N10): under a load narrower than
// an element the peak lies between two grid lines; read at the lines beside it, a batten under a 40 mm block was 1 to 2.6 %
// low. A beam on edge is read at its loads and at fine steps along it (services/static-fe sectionUtilisation), a lying one
// has a grid line at the middle of a narrow load. Invented: a batten 35 × 55 of spruce graded C16 screwed between two posts.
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
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { gradedMaterials } = await import('../../src/renderer/src/utils/materialGrades.ts')

const G = 9.81
const C16 = gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: 'C16' } } })
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', role: 'substructure', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })

/** The batten between two posts with 50 kg on 40 mm at its middle, on edge (a block on its top) or flat (a placed load) */
function batten(L, edge) {
  const h = edge ? 55 : 35, d = edge ? 35 : 55, c0 = 40
  const boards = [
    board('p1', 55, 900, 55, [-55, 0, 0], { grainDirection: 'height' }), board('p2', 55, 900, 55, [L, 0, 0], { grainDirection: 'height' }),
    board('b', L, h, d, [0, 800 - h, 0], { grainDirection: 'width', ...(edge ? {} : { loads: [{ id: 'l', x: L / 2 - c0 / 2, z: 0, w: c0, d: 55, kg: 50 }] }) })
  ]
  if (edge) boards.push(board('blk', c0, 30, 35, [L / 2 - c0 / 2, 800, 0], { grainDirection: 'width', loadKg: 50 }))
  const r = simulateStatics(boards, { payloadKg: 0, joints: [joint('b', 'p1'), joint('b', 'p2')], customMaterials: C16 }).results.get('b')
  // by hand: M = P L / 4 − P c / 8 + q L² / 8 over the span between the joints' rows, σ = M / W against 0.6 × 16
  const b = edge ? 35 : 55, self = (L * b * h) / 1e9 * 370 * G, P = 50 * G + (edge ? (c0 * 30 * 35) / 1e9 * 370 * G : 0)
  const M = (P * L) / 4 - (P * c0) / 8 + (self * L) / 8
  return { r, hand: M / ((b * h * h) / 6) / (0.6 * 16) }
}

test('the moment under a load narrower than an element is read where it peaks, not at the grid lines beside it', () => {
  for (const edge of [true, false]) {
    for (const L of [800, 1000, 1200]) {
      const { r, hand } = batten(L, edge)
      // never low, and close: on edge by the forces in its sections (exact), flat by its plate (within 2 %)
      assert.ok(r.uMax >= hand * 0.998, `${edge ? 'on edge' : 'flat'} ${L}: ${r.uMax} under ${hand}`)
      assert.ok(r.uMax <= hand * 1.02, `${edge ? 'on edge' : 'flat'} ${L}: ${r.uMax} over ${hand}`)
    }
  }
})
