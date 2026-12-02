// A load that enters a part where the part has a hole or a notch is handed on whole, and the load balance never sends to the
// floor what a part's calculation does not hand on (C1 of the audit of 2 Dec 2026). Before, a rail laid into notches at the
// tops of two posts was carried by the posts (their load counted it) but their plane-stress model dropped it: the pieces of a
// line load over the notch's cells were left out, so each post handed on its own weight only, what it stood on was rated
// without the rail, and the difference went to the floor or stayed "stuck" unseen. Invented: posts, battens, a "Musterregal".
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
const { loadPieces } = await import('../../src/renderer/src/utils/fe/planeStress.ts')
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const run = (boards, joints = [], payloadKg = 0) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints }) }
const sum = (xs) => xs.reduce((s, x) => s + x.F, 0)
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`)

// a post 80 wide, 30 thick, with a notch 40 wide and 60 deep in the middle of its top; the rail lies in the notch
const notched = (id, z, y0) => board(id, 80, 700, 30, [0, y0, z], { grainDirection: 'height', cutouts: [{ id: 'n', x: 20, z: 640, width: 40, depth: 60, shape: 'rect' }] })
// the control: the same post 60 shorter, the rail on its top
const shorter = (id, z, y0) => board(id, 80, 640, 30, [0, y0, z], { grainDirection: 'height' })
const rail = (kg, y0) => board('rail', 40, 60, 600, [20, y0 + 640, 0], { grainDirection: 'depth', loadKg: kg })
// each post stands in the middle of a batten that spans 800 mm between two blocks
const batten = (id, z) => board(id, 900, 40, 30, [-410, 100, z], { grainDirection: 'width' })
const blocks = (z) => [board(`bl${z}`, 50, 100, 30, [-410, 0, z], { grainDirection: 'height' }), board(`br${z}`, 50, 100, 30, [440, 0, z], { grainDirection: 'height' })]
const frame = (post) => [post('p1', 0, 140), post('p2', 570, 140), rail(200, 140), batten('b1', 0), batten('b2', 570), ...blocks(0), ...blocks(570)]

test('a post hands on the rail that lies in the notch at its top, and what it stands on carries it', () => {
  const s = run(frame(notched))
  const p = s.results.get('p1'), b = s.results.get('b1')
  // the post carries half the rail and its own weight, and hands on all of it (before: its own weight only, 0.7 kg)
  near(sum(p.reactions), p.totalLoadN, 1e-6 * p.totalLoadN, 'the post hands on what it carries')
  assert.ok(p.totalLoadN / GRAVITY > 100, `${p.totalLoadN / GRAVITY}`)
  // the batten under it is rated with that load, as under a post the rail lies on top of (before: 1.1 kg, ok at 1.6 %)
  const control = run(frame(shorter)).results.get('b1')
  near(b.totalLoadN, control.totalLoadN, 0.01 * control.totalLoadN, 'the batten carries what it carries under the shorter post')
  assert.equal(b.status, control.status)
  near(b.uMax, control.uMax, 0.02 * control.uMax, 'its utilisation')
  assert.equal(b.status, 'critical', 'a batten 40 × 30 over 800 mm breaks under 100 kg in its middle')
  // nothing is lost: everything put in reaches the floor, and no part says that it hands on less than it carries
  near(s.balance.floorN, s.balance.inN, 0.05, 'the balance closes on the floor')
  assert.ok(Math.abs(s.balance.stuckN) < 0.05, JSON.stringify(s.balance))
  assert.ok(![...s.results.values()].some((r) => (r.unsure ?? []).some((u) => u.reason === 'verloren')))
})

test('a post with a notch standing on the floor hands the floor the rail, not only its own weight', () => {
  const s = run([notched('p1', 0, 0), notched('p2', 570, 0), rail(200, 0)])
  const p = s.results.get('p1')
  const toFloor = p.reactions.filter((r) => r.to === null).reduce((a, r) => a + r.F, 0)
  near(toFloor, p.totalLoadN, 1e-6 * p.totalLoadN, 'what reaches the floor under the post')
  assert.ok(toFloor / GRAVITY > 100)
  // the same whatever order the parts are stored in
  const turned = run([rail(200, 0), notched('p2', 570, 0), notched('p1', 0, 0)]).results.get('p1')
  near(turned.totalLoadN, p.totalLoadN, 1e-9, 'load'); near(turned.uMax, p.uMax, 1e-9, 'utilisation')
})

test('a line load at the height of a hole enters the material under it; a load with no material under it, the nearest', () => {
  // a grid 3 cells along (0, 20, 60, 80) and 3 high (0, 640, 680, 700); the middle top two cells are a notch
  const g = { xa: [0, 20, 60, 80], xb: [0, 640, 680, 700], cells: Uint8Array.from([1, 1, 1, 1, 0, 1, 1, 0, 1]) }
  const total = (ps) => ps.reduce((s, p) => s + p.share, 0)
  // on the notch's bottom line: on the top edge of the cell under it
  const bottom = loadPieces(g, { a0: 20, a1: 60, b: 640, F: 1000 })
  assert.deepEqual(bottom.map((p) => [p.i, p.j, p.eta]), [[1, 0, 1]])
  near(total(bottom), 1, 1e-12, 'all of it')
  // 0.3 mm above the bottom, inside the notch's row: it falls onto the bottom, all of it
  const above = loadPieces(g, { a0: 20, a1: 60, b: 640.3, F: 1000 })
  assert.deepEqual(above.map((p) => [p.i, p.j, p.eta]), [[1, 0, 1]])
  // wider than the notch: the cells beside it at its height, the notch's column on its bottom, by length
  const wide = loadPieces(g, { a0: 0, a1: 80, b: 660, F: 1000 })
  assert.deepEqual(wide.map((p) => [p.i, p.j, p.eta, Math.round(p.share * 100)]), [[0, 1, 0, 25], [1, 0, 1, 50], [2, 1, 0, 25]])
  // a point on the notch's side edge belongs to the cell beside it
  const edge = loadPieces(g, { a0: 20, a1: 20, b: 660, F: 1000 })
  assert.deepEqual(edge.map((p) => [p.i, p.j]), [[0, 1]])
  // a part with a hole right through a column: a load over it goes to the nearest material, as a point
  const hollow = { xa: [0, 20, 60, 80], xb: [0, 40, 80], cells: Uint8Array.from([1, 0, 1, 1, 0, 1]) }
  const over = loadPieces(hollow, { a0: 30, a1: 40, b: 60, F: 1000 })
  assert.equal(over.length, 1)
  near(total(over), 1, 1e-12, 'all of it')
})

test('the load balance never sends to the floor what a part\'s own solution does not hand on', () => {
  // a part on the floor whose solution hands the floor 60 N of the 100 N it keeps: 40 N are lost, not on the floor
  const lost = sim.balanceShare(100, true, true, false, { floorN: 60, wallN: 0 })
  assert.deepEqual(lost, { floorN: 60, wallN: 0, stuckN: 40, lostN: 40 })
  // float noise of a solution stays on the floor
  const noise = sim.balanceShare(100, true, true, false, { floorN: 100 - 1e-6, wallN: 0 })
  assert.equal(noise.lostN, 0); near(noise.floorN, 100, 1e-12, 'floor')
  // a part on the floor that its joints pull up by more than it weighs hands the floor less than nothing, as before
  assert.deepEqual(sim.balanceShare(-30, true, true, false, { floorN: -30, wallN: 0 }), { floorN: -30, wallN: 0, stuckN: 0, lostN: 0 })
  // without a solution of its own (a lying part on the floor) the rest goes where it stands; on a wall alone, to the wall
  assert.deepEqual(sim.balanceShare(50, true, true, false), { floorN: 50, wallN: 0, stuckN: 0, lostN: 0 })
  assert.deepEqual(sim.balanceShare(50, true, false, true), { floorN: 0, wallN: 50, stuckN: 0, lostN: 0 })
  // on the floor and a wall: each what the solution hands it
  assert.deepEqual(sim.balanceShare(50, true, true, true, { floorN: 30, wallN: 20 }), { floorN: 30, wallN: 20, stuckN: 0, lostN: 0 })
  // without a way down it stays in the part, what is lost too
  assert.deepEqual(sim.balanceShare(50, false, false, false, { floorN: 0, wallN: 0 }), { floorN: 0, wallN: 0, stuckN: 50, lostN: 50 })
})

test('a lying sheet hands on a load over its cutout: placed on it, and from a part resting across the hole', () => {
  // a shelf 600 × 300 with a hole 200 × 100 in its middle, screwed between two sides; 20 kg placed right over the hole
  const side = (id, x) => board(id, 18, 700, 300, [x, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' })
  const shelf = (extra) => board('shelf', 600, 18, 300, [18, 400, 0], { materialId: 'multiplex-birke', grainDirection: 'width', role: 'carcass', loadKg: 0,
    cutouts: [{ id: 'h', x: 200, z: 100, width: 200, depth: 100, shape: 'rect' }], ...extra })
  const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]
  const joints = ['l', 'r'].map((id) => ({ id: `shelf-${id}`, type: 'screw', boardA: 'shelf', boardB: id, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS }))
  const placed = run([side('l', 0), side('r', 618), shelf({ loads: [{ id: 'p', x: 250, z: 120, w: 100, d: 60, kg: 20 }] })], joints).results.get('shelf')
  near(sum(placed.reactions), placed.totalLoadN, 1e-6 * placed.totalLoadN, 'a load placed over the hole')
  assert.ok(placed.totalLoadN / GRAVITY > 20)
  // a box resting on the shelf across the hole, 15 kg
  const s = run([side('l', 0), side('r', 618), shelf(), board('box', 300, 150, 200, [168, 418, 50], { materialId: 'multiplex-birke', grainDirection: 'width', weightKg: 15 })], joints)
  const r = s.results.get('shelf')
  near(sum(r.reactions), r.totalLoadN, 1e-6 * r.totalLoadN, 'a part resting across the hole')
  near(s.balance.floorN, s.balance.inN, 0.05, 'the balance closes')
})
