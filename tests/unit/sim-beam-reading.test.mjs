// A slender standing part is rated by the forces in its sections and by its bearings, not by the local stress of its grid
// (decision 0314): at the edge of a rigid support, and under a concentrated piece, the grid's stress is singular and
// read "critical" where the member holds by hand.
//  - A plinth batten on a pad under a post over the pad's edge: the bearing by hand, not the peak at the edge.
//  - A post under the end of a beam that bears on the edge of its top: compression and bending of its section.
//  - Real overload stays critical: a batten bent at mid-span, a bearing pressed over its strength.
//  - A panel, and a part held sideways by its joint, keep the reading of the grid.
// Invented: a plinth "Mustersockel" and a frame of posts.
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
const { beamShare } = await import('../../src/renderer/src/services/static-fe.ts')
const { alongSections, uprightSections } = await import('../../src/renderer/src/utils/fe/sections.ts')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} against ${b}`)
// spruce as the catalogue has it (C24), under a permanent load: bending 24, compression 21, across the grain 0.12 of it
const F_M = 24 * 0.6, F_C90 = 21 * 0.12 * 0.6, F_C0 = 21 * 0.6

/**
 * A plinth batten 40 × 60 × 1500 on edge on two pads 60 long, 840 apart. A post stands on it over the inner edge of the
 * second pad and carries `postKg`; a block at mid-span carries `midKg`.
 */
function plinth({ postKg = 330, midKg = 0 } = {}) {
  const pad = (id, z) => board(id, 40, 10, 60, [0, 0, z], { materialId: 'hdf', role: 'plinth' })
  const boards = [
    pad('pad1', 300), pad('pad2', 1200),
    board('batten', 40, 60, 1500, [0, 10, 0], { grainDirection: 'depth' }),
    board('post', 40, 700, 60, [0, 70, 1190], { grainDirection: 'height', loadKg: postKg }),
    ...(midKg ? [board('mid', 40, 40, 60, [0, 70, 750], { grainDirection: 'depth', loadKg: midKg })] : [])
  ]
  return run(boards, [joint('post', 'batten'), ...(midKg ? [joint('mid', 'batten')] : [])])
}

test('0314: a batten on a pad under a post over the pad\'s edge is rated by its bearing, not by the peak at the edge', () => {
  const s = plinth()
  const batten = s.results.get('batten')
  // before: critical, 106 %, at the batten's underside over the inner edge of the pad: 3.2 kN went into one node of the
  // rigid pad, and the stress in the cell beside it was compared with the strength across the grain
  assert.equal(batten.status, 'ok', `${Math.round(batten.uMax * 100)} %`)
  // by hand (EN 1995-1-1 6.1.5): what the pad carries over the pad and 30 mm on each side of it, across the grain
  const onPad = batten.reactions.filter((r) => r.to === 'pad2').reduce((sum, r) => sum + r.F, 0)
  const bearing = onPad / (40 * (60 + 30 + 30)) / F_C90
  assert.ok(bearing > 0.4 && bearing < 0.5, `the bearing on the pad by hand: ${bearing}`)
  near(batten.uMax, bearing, 0.1, 'the batten is at its bearing')
  assert.equal(s.critical, 0)
})

test('0314: a bearing pressed over its strength is still critical', () => {
  const s = plinth({ postKg: 1200 })
  const batten = s.results.get('batten')
  assert.equal(batten.status, 'critical', `${Math.round(batten.uMax * 100)} %`)
  const onPad = batten.reactions.filter((r) => r.to === 'pad2').reduce((sum, r) => sum + r.F, 0)
  near(batten.uMax, onPad / (40 * 120) / F_C90, 0.1, 'by its bearing')
})

test('0314: a batten bent over its strength at mid-span is still critical, at what a hand calculation gives', () => {
  const s = plinth({ postKg: 20, midKg: 600 })
  const batten = s.results.get('batten')
  assert.equal(batten.status, 'critical', `${Math.round(batten.uMax * 100)} %`)
  // 600 kg at the middle of the 900 mm between the pads' middles (the span a hand calculation takes, decision 0398; it was
  // the 840 mm between their inner edges): M = F·l / 4, σ = M / W with W = 40 · 60² / 6
  const byHand = ((600 * 9.81 * 900) / 4 / ((40 * 60 ** 2) / 6)) / F_M
  assert.ok(byHand > 3)
  near(batten.uMax, byHand, 0.12, 'its bending')
  // and it sags as before: the grid still gives the deflection
  assert.ok(batten.deflectionMm > batten.allowableDeflectionMm)
})

/**
 * A post 40 × 700 × 60 on a sill on the floor. A beam lies with its end on the outer 20 mm of the post's top and with its
 * other end on a second post, and carries 2 × `kg`: about `kg` on the first post, 20 mm off its middle.
 */
function postUnderBeam(kg) {
  const boards = [
    board('sill', 40, 40, 400, [0, 0, -170], { grainDirection: 'depth' }),
    board('post', 40, 700, 60, [0, 40, 0], { grainDirection: 'height' }),
    board('far', 40, 740, 60, [0, 0, 980], { grainDirection: 'height' }),
    board('beam', 40, 60, 1000, [0, 740, 40], { grainDirection: 'depth', loadKg: 2 * kg })
  ]
  return run(boards, [joint('post', 'sill'), joint('beam', 'post'), joint('beam', 'far')])
}

test('0314: a post under a beam end on the edge of its top is rated by its section and its bearing, not by a peak at its foot', () => {
  const s = postUnderBeam(600)
  const post = s.results.get('post')
  // before: critical, 402 %, at the foot: the post leans onto one edge of the rigid sill, and the stress across its grain in
  // the cell there was compared with a sixtieth of its bending strength
  assert.equal(post.status, 'ok', `${Math.round(post.uMax * 100)} %`)
  // by hand: N / A + M / W in compression along the grain, and the bearing of the beam on 20 mm of the top
  const N = post.totalLoadN
  const section = (N / (40 * 60) + (N * 20) / ((40 * 60 ** 2) / 6)) / F_C0
  const bearing = N / (40 * 20) / F_C0
  assert.ok(N > 5000, `the post carries ${N} N`)
  assert.ok(post.uMax >= 0.95 * Math.max(section, bearing) && post.uMax < 1.3 * Math.max(section, bearing), `${post.uMax} against section ${section}, bearing ${bearing}`)
})

test('0314: an overloaded post is still critical', () => {
  const post = postUnderBeam(3000).results.get('post')
  assert.equal(post.status, 'critical', `${Math.round(post.uMax * 100)} %`)
})

test('0314: what is a beam: from three depths in part, from four in full; a panel and a block keep the grid', () => {
  assert.equal(beamShare(1500, 60), 1)
  assert.equal(beamShare(60, 700), 1)
  assert.equal(beamShare(240, 60), 1)
  assert.equal(beamShare(210, 60), 0.5)
  assert.equal(beamShare(180, 60), 0)
  assert.equal(beamShare(300, 720), 0)
  assert.equal(beamShare(50, 120), 0)
  // a side panel 300 × 720 under a shelf keeps its rating to the last digit: tests/unit/sim-grain.test.mjs
})

test('0314: small changes give small changes: a batten growing from a panel into a beam does not jump', () => {
  // a batten 60 high on two pads with 100 kg at its middle, from 150 to 300 mm long: its rating moves steadily
  const at = (L) => {
    const boards = [
      board('a', 40, 10, 20, [0, 0, 0], { materialId: 'hdf', role: 'plinth' }), board('b', 40, 10, 20, [0, 0, L - 20], { materialId: 'hdf', role: 'plinth' }),
      board('batten', 40, 60, L, [0, 10, 0], { grainDirection: 'depth' }),
      board('load', 40, 40, 20, [0, 70, L / 2 - 10], { grainDirection: 'depth', loadKg: 100 })
    ]
    return run(boards, [joint('load', 'batten')]).results.get('batten').uMax
  }
  let last = at(150)
  for (let L = 160; L <= 300; L += 10) {
    const u = at(L)
    assert.ok(Math.abs(u - last) < 0.35 * Math.max(u, last) + 0.02, `${L - 10} mm: ${last}, ${L} mm: ${u}`)
    last = u
  }
})

test('0314: the forces in the cuts of a beam and of a post, by statics', () => {
  // a beam of 1000 on two supports with 600 N at 250: reactions 450 and 150, the moment under the load 450 · 250
  const cut = alongSections([0, 250, 500, 1000], 1000, [{ a0: 250, a1: 250, F: 600 }, { a0: 0, a1: 0, F: -450 }, { a0: 1000, a1: 1000, F: -150 }], 0)
  assert.deepEqual([...cut.M].map(Math.round), [0, 112500, 75000, 0])
  assert.deepEqual([...cut.V].map(Math.round), [450, 450, 150, 150])
  // a spread load: 1 N/mm over the whole length, as its own weight
  const own = alongSections([0, 500, 1000], 1000, [{ a0: 0, a1: 0, F: -500 }, { a0: 1000, a1: 1000, F: -500 }], 1000)
  assert.deepEqual([...own.M].map(Math.round), [0, 125000, 0])
  // a post 700 high, 60 wide: 1000 N on its top 20 off its middle, its foot at 0
  const up = uprightSections([0, 350, 700], 700, 30, [{ a: 50, b: 700, F: 1000 }, { a: 30, b: 0, F: -1000 }], 0)
  assert.deepEqual([[...up.N[1]], [...up.M[1]]], [[1000, 1000, 0], [20000, 20000, 0]])
  assert.deepEqual([[...up.N[0]], [...up.M[0]]], [[0, 1000, 1000], [20000, 20000, 20000]])
})
