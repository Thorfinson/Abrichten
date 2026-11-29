// The grid of one board must not make a result (S14, S33), rebuilt with invented frames:
//  - S14: a beam bearing on a strip a few millimetres wide of a post's top, and a rail screwed to the post whose region ends
//    a few millimetres below the top. The rail's load entered on a line just below the top, so the post's grid had a row a
//    few millimetres high under the beam's load, and its cell corners read that concentrated load several times over: the
//    post went from 95 % to 370 % for the rail ending 5 mm below the top instead of 1 mm, with the same forces
//    (services/static-fe rowSnap).
//  - S33: a square batten screwed at its side, with its end on a support, was reported to have no solution in the plate
//    model. It is swept here over sizes, directions, sides and supports; every case solves.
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
const { rowSnap } = await import('../../src/renderer/src/services/static-fe.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk' }]
const j = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREW })
const GX = { grainDirection: 'width' }, GY = { grainDirection: 'height' }

/** Two 60 × 60 posts, a beam with 300 kg bearing on a strip `w` mm wide of each post's top, a rail screwed between the posts
 *  whose top is `d` mm below the posts' top */
function frame(w, d) {
  const H = 800
  return {
    boards: [
      bd('p1', 0, 60, 0, H, 0, 60, GY), bd('p2', 1000, 1060, 0, H, 0, 60, GY),
      bd('beam', 60 - w, 1000 + w, H, H + 80, 0, 60, { ...GX, loadKg: 300 }),
      bd('rail', 60, 1000, H - d - 60, H - d, 60, 80, GX)
    ],
    joints: [j('rail', 'p1'), j('rail', 'p2')]
  }
}
const post = (w, d) => {
  const { boards, joints } = frame(w, d)
  sim.clearStaticCache()
  return sim.simulateStatics(boards, { payloadKg: 0, joints }).results.get('p1')
}

test('S14: a rail ending a few millimetres below a post top does not multiply the beam bearing on that top', () => {
  for (const w of [2, 5, 10]) {
    let last = null
    for (const d of [0.5, 1, 2, 3, 4, 5, 7.5, 10, 15, 20, 30, 40]) {
      const r = post(w, d)
      // it may pass from a warning to ok as the rail moves down, step by step; it never jumps, and never breaks
      if (last) assert.ok(Math.abs(r.uMax - last.u) <= 0.06, `strip ${w} mm: ${(last.u * 100).toFixed(1)} % with the rail ${last.d} mm below the top, ${(r.uMax * 100).toFixed(1)} % at ${d} mm`)
      assert.notEqual(r.status, 'critical', `strip ${w} mm, rail ${d} mm below the top: ${(r.uMax * 100).toFixed(1)} %`)
      last = { d, u: r.uMax }
    }
  }
})

test('S14: the post under a 2 mm strip reads the bearing stress there, whatever the rail', () => {
  // about 149 kg of the beam on 2 × 60 mm of spruce, along the grain: 1460 N / 120 mm² = 12.2 N/mm² against the long-term
  // compressive strength 21 × 0.6 = 12.6 N/mm²: 97 %, the same for every grid
  const bearing = ((152.4 - 60 * 60 * 800 / 1e9 * 420) * 9.81) / (2 * 60) / (21 * 0.6)
  for (const d of [1, 3, 5, 10, 20, 40]) {
    const r = post(2, d)
    assert.ok(Math.abs(r.uMax - bearing) < 0.02, `rail ${d} mm below the top: ${(r.uMax * 100).toFixed(1)} %, bearing ${(bearing * 100).toFixed(1)} %`)
    assert.equal(r.maxAt.y, 800, 'at the top, where the beam bears')
  }
})

test('rowSnap: a height next to a stronger load line or the outline goes onto it; heights apart, and cutouts, stay', () => {
  // a 800 mm high board: elements of 33 mm, so heights closer than 16.7 mm to a load line or the edge are taken onto it
  const snap = rowSnap([{ y: 800, F: 1500 }, { y: 797, F: 10 }, { y: 400, F: 50 }], 800, 800)
  assert.equal(snap(797), 800, 'the weak load line next to the top goes onto the top')
  assert.equal(snap(790), 800, 'a joint region ending 10 mm below the top too')
  assert.equal(snap(410), 400, 'a height next to a load line in the middle goes onto it')
  assert.equal(snap(370), 370, 'one further away stays')
  assert.equal(snap(5), 0, 'next to the foot: onto the foot')
  assert.equal(snap(400.5), 400.5, 'on the line already (within the node tolerance): as it is')
})

test('S33: a square batten screwed at its side, its end on a support or not, solves in every direction and size', () => {
  const failed = []
  for (const s of [30, 40, 45, 60]) for (const axis of ['x', 'z']) for (const far of [false, true]) for (const block of ['far', 'near', 'none']) for (const kg of [0, 10]) {
    const L = 600, y = 400
    const boards = axis === 'x'
      ? [bd('batten', 60, 60 + L, y, y + s, 0, s, { ...GX, loadKg: kg }),
        far ? bd('post', 60, 120, 0, 800, -60, 0, GY) : bd('post', 60, 120, 0, 800, s, s + 60, GY),
        ...(block === 'none' ? [] : [block === 'far' ? bd('block', 60 + L - 50, 60 + L, 0, y, 0, s) : bd('block', 60, 110, 0, y, 0, s)])]
      : [bd('batten', 0, s, y, y + s, 60, 60 + L, { grainDirection: 'depth', loadKg: kg }),
        far ? bd('post', -60, 0, 0, 800, 60, 120, GY) : bd('post', s, s + 60, 0, 800, 60, 120, GY),
        ...(block === 'none' ? [] : [block === 'far' ? bd('block', 0, s, 0, y, 60 + L - 50, 60 + L) : bd('block', 0, s, 0, y, 60, 110)])]
    sim.clearStaticCache()
    const r = sim.simulateStatics(boards, { payloadKg: 0, joints: [j('batten', 'post')] }).results.get('batten')
    if (r.status === 'unsupported' || !Number.isFinite(r.uMax)) failed.push(`${s} mm along ${axis}, post ${far ? 'behind' : 'in front'}, block ${block}, ${kg} kg: ${r.status}`)
    // held only by the screws at one end: a cantilever on its joint, said
    if (block === 'none') assert.ok((r.unsure ?? []).some((u) => u.reason === 'eingespannt'), `${s} mm along ${axis}: a cantilever is marked`)
  }
  assert.deepEqual(failed, [])
})
