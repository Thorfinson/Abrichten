// Guards decision 0397: a joint's row of fasteners runs the way its region spans more of the part, so a screwed joint
// holds as a hinge (decision 0027) whichever way the part lies in the room and whatever the proportions of the region;
// and where a joint has to hold more than a hinge, the solver says what it held (FeOutcome.couples). Invented frames,
// spruce graded C16; hand values by the lever law.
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
const { solveLying, solveStanding, rowAlongA } = await import('../../src/renderer/src/services/static-fe.ts')
const { gradedMaterials } = await import('../../src/renderer/src/utils/materialGrades.ts')
const { permanentMaterial, getMaterialById } = await import('../../src/renderer/src/data/materials.ts')

const G = 9.81
const C16 = gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: 'C16' } } })
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', role: 'substructure', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints) => simulateStatics(boards, { payloadKg: 0, joints, customMaterials: C16 })
const handed = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9), `${msg}: ${a} ≠ ${b}`)

test('the row runs the way the region spans more of the part; a tie keeps the long way of the region', () => {
  // a 55 mm batten 975 long crossing a 55 mm post: across itself (along b), in either orientation of the numbers
  assert.equal(rowAlongA(55, 55, 975, 55), false)
  assert.equal(rowAlongA(55, 55, 55, 975), true)
  // a shelf screwed at its back edge onto a rail along it, and at its end onto a side's edge
  assert.equal(rowAlongA(600, 40, 600, 300), true)
  assert.equal(rowAlongA(19, 300, 600, 300), false)
  // the same share both ways: the long way of the region
  assert.equal(rowAlongA(60, 30, 600, 300), true)
})

/** A flat batten 35 × 55 with a load at its free end, screwed onto two cross rails as wide as itself (55), along x or z */
function overhang(alongX) {
  const l = 600, a = 300, c0 = 40, rw = 55
  const x1 = rw / 2, x2 = x1 + l, Lb = x2 + a + c0 / 2
  const B = (id, lu, h, lv, u, y, v, extra) => alongX ? board(id, lu, h, lv, [u, y, v], extra) : board(id, lv, h, lu, [v, y, u], extra)
  const g = (alongBatten) => (alongX ? (alongBatten ? 'width' : 'depth') : (alongBatten ? 'depth' : 'width'))
  const load = alongX ? { id: 'l', x: Lb - c0, z: 0, w: c0, d: 55, kg: 15 } : { id: 'l', x: 0, z: Lb - c0, w: 55, d: c0, kg: 15 }
  const boards = [
    B('c1', rw, 100, 300, 0, 0, -100, { grainDirection: g(false) }),
    B('c2', rw, 100, 300, x2 - rw / 2, 0, -100, { grainDirection: g(false) }),
    B('b', Lb, 35, 55, 0, 100, 0, { grainDirection: g(true), loads: [load] })
  ]
  const r = run(boards, [joint('b', 'c1'), joint('b', 'c2')]).results.get('b')
  // the lever law about the two rows of screws, at the rails' middles
  const P = 15 * G, w = (35 * 55) / 1e9 * 370 * G
  const R2 = (P * (l + a) + w * Lb * (Lb / 2 - x1)) / l
  return { r, R2, R1: P + w * Lb - R2 }
}

test('a batten screwed across two rails as wide as itself holds as a hinge whichever way it lies in the room', () => {
  const x = overhang(true), z = overhang(false)
  assert.equal(x.r.status, z.r.status)
  near(x.r.deflectionMm, z.r.deflectionMm, 0.01, 'the same sag both ways')
  near(x.r.uMax, z.r.uMax, 0.01, 'the same utilisation both ways')
  for (const { r, R1, R2 } of [x, z]) {
    near(handed(r, 'c2'), R2, 0.02, 'the rail under the overhang carries the lever-law load')
    near(-handed(r, 'c1'), -R1, 0.03, 'the far rail holds the lever-law pull')
  }
})

test('a rail on edge screwed to the faces of two posts reads the same for a post 1 mm narrower or wider than its height', () => {
  const l = 600, a = 300, c0 = 40
  const read = (pw) => {
    const x1 = pw / 2, x2 = x1 + l, Lb = x2 + a + c0 / 2
    const boards = [
      board('p1', pw, 900, 55, [0, 0, 35], { grainDirection: 'height' }),
      board('p2', pw, 900, 55, [x2 - pw / 2, 0, 35], { grainDirection: 'height' }),
      board('b', Lb, 55, 35, [0, 745, 0], { grainDirection: 'width' }),
      board('blk', c0, 30, 35, [Lb - c0, 800, 0], { grainDirection: 'width', loadKg: 30 })
    ]
    const r = run(boards, [joint('b', 'p1'), joint('b', 'p2')]).results.get('b')
    const P = 30 * G + (c0 * 30 * 35) / 1e9 * 370 * G, w = (35 * 55) / 1e9 * 370 * G
    const R2 = (P * (l + a) + w * Lb * (Lb / 2 - x1)) / l
    return { r, R2, R1: P + w * Lb - R2 }
  }
  const narrow = read(54), same = read(55), wide = read(56)
  for (const k of [same, wide]) {
    assert.equal(k.r.status, narrow.r.status)
    near(k.r.deflectionMm, narrow.r.deflectionMm, 0.01, 'the same end sag')
    near(handed(k.r, 'p2'), k.R2, 0.02, 'the post under the overhang carries the lever-law load')
    near(-handed(k.r, 'p1'), -k.R1, 0.02, 'the far post holds the lever-law pull')
  }
})

test('where a joint has to hold more than a hinge, the solver says which mode held the part and the moment it needed', () => {
  // a flat batten 600 long screwed onto one block at its end: no hinge holds it, the joint holds the cantilever
  const material = permanentMaterial(getMaterialById('fichte'))
  const box = { x0: 0, y0: 100, z0: 0, x1: 600, y1: 135, z1: 55 }
  const selfN = 600 * 35 * 55 / 1e9 * 420 * G
  const lying = solveLying({
    box, material, grain: 'x', cutouts: [], covers: [], placed: [], received: [], layers: [], payloadN: 0, selfN,
    supports: [{ kind: 'joint', rect: { x0: 0, x1: 55, z0: 0, z1: 55 }, y0: 100, y1: 100 }]
  })
  assert.ok(lying && (lying.jointMode === 'fastenedArea' || lying.jointMode === 'clamped'), `held beyond a hinge: ${lying?.jointMode}`)
  assert.equal(lying.couples?.length, 1)
  // its whole weight acts 300 mm from the end, the row of screws is in the middle of the block, 27.5 mm in
  near(lying.couples[0].momentNmm, selfN * (300 - 27.5), 0.03, 'the moment the joint holds')
  // a joint that holds as a hinge says nothing of a couple
  const two = solveLying({
    box, material, grain: 'x', cutouts: [], covers: [], placed: [], received: [], layers: [], payloadN: 0, selfN,
    supports: [{ kind: 'joint', rect: { x0: 0, x1: 55, z0: 0, z1: 55 }, y0: 100, y1: 100 }, { kind: 'joint', rect: { x0: 545, x1: 600, z0: 0, z1: 55 }, y0: 100, y1: 100 }]
  })
  assert.ok(two && (two.jointMode === 'contact' || two.jointMode === 'fastened'))
  assert.equal(two.couples, undefined)
  // a rail on edge screwed at one end to a post's face: the same in its plane
  const rail = solveStanding({
    box: { x0: 0, y0: 700, z0: 0, x1: 600, y1: 755, z1: 35 }, along: 'x', material, grain: 'x', weightN: selfN, received: [], bucklingN: null,
    supports: [{ kind: 'joint', rect: { x0: 0, x1: 55, z0: 35, z1: 35 }, y0: 700, y1: 755 }]
  })
  assert.ok(rail && (rail.jointMode === 'fastenedArea' || rail.jointMode === 'clamped'), `held beyond a hinge: ${rail?.jointMode}`)
  near(rail.couples[0].momentNmm, selfN * (300 - 27.5), 0.03, 'the moment the joint holds in the plane')
})
