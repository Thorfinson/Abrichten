// Guards decision 0398: a part bears at the middle of what it rests on, so it spans between the middles of its bearings, as
// a hand calculation takes a span; an edge that faces an overhang stays where it is; a support that touches a joint holding
// the part as a hinge bears on that joint's row; a load over a bearing is no shear in the member (EN 1995-1-1 6.1.7(3)).
// Invented frames of a "Musterregal", spruce graded C16; hand values by beam theory with the span named.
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
const { bearingSpan, solveLying } = await import('../../src/renderer/src/services/static-fe.ts')
const { permanentMaterial, getMaterialById } = await import('../../src/renderer/src/data/materials.ts')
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
const run = (boards, joints = [], payloadKg = 0) => simulateStatics(boards, { payloadKg, joints, customMaterials: C16 })
const handed = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9), `${msg}: ${a} ≠ ${b}`)
// C16 long-term: f_m = 16 × 0.6, E = 8000 / 1.6
const FM = 16 * 0.6, E = 8000 / 1.6, RHO = 370

test('the bearing: its middle from an edge that faces a span, a depth in at most; an edge facing an overhang stays', () => {
  // a 55 mm post under a member 35 deep, spans on both sides: its middle
  assert.deepEqual(bearingSpan(500, 555, 1200, 35), [527.5, 527.5])
  // a span on one side only: from that side to the middle
  assert.deepEqual(bearingSpan(0, 55, 1200, 35, false, true), [0, 27.5])
  // a wide block under a thin shelf: a depth in from each edge
  assert.deepEqual(bearingSpan(300, 400, 800, 19), [319, 381])
  // on the part's outline an edge stays; nothing beyond: the whole of it
  assert.deepEqual(bearingSpan(0, 55, 55, 35), [0, 55])
  assert.deepEqual(bearingSpan(30, 60, 100, 100, false, false), [30, 60])
})

test('a batten resting on two posts spans between the posts\' middles, flat and on edge (EN practice, the hand papers)', () => {
  for (const [edge, lcc, kg] of [[true, 600, 100], [true, 1000, 60], [false, 600, 60], [false, 1000, 30]]) {
    const b = edge ? 35 : 55, h = edge ? 55 : 35, pw = 55, Lb = lcc + pw
    const post = (id, x) => board(id, pw, 700, b, [x, 0, 0], { grainDirection: 'height' })
    const r = run([post('p1', 0), post('p2', lcc), board('b', Lb, h, b, [0, 700, 0], { grainDirection: 'width', loadKg: kg })]).results.get('b')
    // a beam of length Lb on two points lcc apart, the ends o beyond them
    const w = (kg * G + Lb * b * h / 1e9 * RHO * G) / Lb, o = pw / 2, W = (b * h * h) / 6, I = (b * h ** 3) / 12
    const M = (w * lcc * lcc) / 8 - (w * o * o) / 2
    // on edge the plane model has the sag of shear too: 1.2 w l² / 8 G A with G = E / 16
    const d = (5 * w * lcc ** 4) / (384 * E * I) - (w * o * o * lcc * lcc) / (16 * E * I) + (edge ? (1.2 * w * lcc * lcc) / (8 * (E / 16) * b * h) : 0)
    assert.equal(r.spanMm, lcc, 'the span between the middles')
    near(r.uMax, M / W / FM, 0.02, `bending ${edge ? 'on edge' : 'flat'} ${lcc}`)
    near(r.deflectionMm, d, 0.05, `sag ${edge ? 'on edge' : 'flat'} ${lcc}`)
  }
})

test('a batten on edge screwed to the faces of two posts is held where the screws are, at the posts\' middles', () => {
  for (const [lcc, pw] of [[600, 55], [600, 35]]) {
    const Lb = lcc + pw
    const post = (id, x) => board(id, pw, 900, 55, [x, 0, 35], { grainDirection: 'height' })
    const r = run([post('p1', 0), post('p2', lcc), board('b', Lb, 55, 35, [0, 745, 0], { grainDirection: 'width', loadKg: 100 })],
      [joint('b', 'p1'), joint('b', 'p2')]).results.get('b')
    const w = (100 * G + Lb * 35 * 55 / 1e9 * RHO * G) / Lb, o = pw / 2
    near(r.uMax, ((w * lcc * lcc) / 8 - (w * o * o) / 2) / ((35 * 55 * 55) / 6) / FM, 0.02, `posts ${pw} wide`)
    assert.equal(r.spanMm, lcc)
  }
})

test('over a middle post a continuous batten has the support moment w·l²/8 of the posts\' middles', () => {
  const l = 600, pw = 55, Lb = 2 * l + pw
  const post = (id, xc) => board(id, pw, 700, 35, [xc - pw / 2, 0, 0], { grainDirection: 'height' })
  const r = run([post('p1', 0), post('p2', l), post('p3', 2 * l), board('b', Lb, 55, 35, [-pw / 2, 700, 0], { grainDirection: 'width', loadKg: 150 })]).results.get('b')
  const w = (150 * G + Lb * 35 * 55 / 1e9 * RHO * G) / Lb
  // before: 21.1 % against 31.3 %, the clear spans and the moment rounded over the post's width
  near(r.uMax, (w * l * l) / 8 / ((35 * 55 * 55) / 6) / FM, 0.04, 'the moment over the middle post')
  near(handed(r, 'p2'), 1.25 * w * l, 0.02, 'the middle post carries 10/8 w l')
})

test('a part tips about the edge of what it rests on: a box over the outer edge of two battens side by side still stands', () => {
  // a box 200 × 100 × 100 on two battens 30 wide side by side under its back 60 mm; its middle is 50 mm from its back
  const posts = [board('pL', 60, 400, 60, [0, 0, 0], { grainDirection: 'height' }), board('pR', 60, 400, 60, [1060, 0, 0], { grainDirection: 'height' })]
  const battens = [board('bA', 1120, 80, 30, [0, 400, 0], { grainDirection: 'width' }), board('bB', 1120, 80, 30, [0, 400, 30], { grainDirection: 'width' })]
  const box = board('box', 200, 100, 100, [460, 480, 0], { materialId: 'granit', weightKg: 60, role: undefined })
  const s = run([...posts, ...battens, box], [joint('bA', 'pL'), joint('bA', 'pR'), joint('bB', 'pL'), joint('bB', 'pR')])
  assert.notEqual(s.results.get('box').status, 'unsupported')
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.5, JSON.stringify(s.balance))
})

test('a beam screwed to a post and resting on a block beside it bears on one line there: no clamp, no pull', () => {
  // a flat beam 55 × 35 over 720 mm; at one end it rests on a block (20 mm of its width) and is screwed onto a post (the
  // other 35 mm), at the other end screwed onto a post under its far 35 mm only; cross members hand their load at its free
  // edge, so the screws must hold it against tipping (the fastened mode). Before: the near post's row of screws pulled and
  // the block, or the post's own region, pushed a few millimetres beside it, a clamp the hinge reading does not assume
  const material = permanentMaterial(getMaterialById('fichte'))
  const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 })
  const fe = solveLying({
    box: { x0: 0, y0: 850, z0: 0, x1: 55, y1: 885, z1: 720 }, material, grain: 'z', cutouts: [], covers: [], placed: [], layers: [], payloadN: 0, selfN: 5,
    received: [{ rect: rect(0, 2, 0, 55), y: 885, F: 190, from: 'crossA' }, { rect: rect(0, 2, 665, 720), y: 885, F: 160, from: 'crossB' },
      { rect: rect(0, 55, 300, 400), y: 885, F: 100, from: 'top' }],
    supports: [
      { kind: 'joint', rect: rect(20, 55, 0, 55), y0: 850, y1: 850 },
      { kind: 'below', rect: rect(0, 20, 0, 35), y0: 850, y1: 850 },
      { kind: 'joint', rect: rect(20, 55, 665, 720), y0: 850, y1: 850 }
    ]
  })
  assert.equal(fe?.jointMode, 'fastened')
  const pullAt = (si) => fe.reactions.filter((r) => r.support === si && r.F < 0).reduce((s, r) => s - r.F, 0)
  assert.ok(pullAt(0) < 5, `the near post pulls ${pullAt(0)} N (without the row the block would push beside: 79 N)`)
  const on = (si) => fe.reactions.filter((r) => r.support === si).reduce((s, r) => s + r.F, 0)
  assert.ok(on(1) > 100, `the block carries its share at the near end: ${on(1)} N`)
  // they bear on one line across the end: the row of the post's screws
  for (const r of fe.reactions.filter((x) => x.support <= 1)) assert.ok(Math.abs((r.rect.z0 + r.rect.z1) / 2 - 27.5) < 6, `at z ${(r.rect.z0 + r.rect.z1) / 2}`)
})

test('a post standing on a batten over a pad is no shear in the batten between them (EN 1995-1-1 6.1.7(3))', () => {
  // a plinth batten 40 × 60 on edge on two pads; a post with 330 kg stands over the inner edge of one pad
  const pad = (id, z) => board(id, 40, 10, 60, [0, 0, z], { materialId: 'hdf', role: 'plinth' })
  const boards = [pad('pad1', 300), pad('pad2', 1200), board('batten', 40, 60, 1500, [0, 10, 0], { grainDirection: 'depth' }),
    board('post', 40, 700, 60, [0, 70, 1190], { grainDirection: 'height', loadKg: 330 })]
  const batten = run(boards, [joint('post', 'batten')]).results.get('batten')
  // its bearing on the pad, by hand: what the pad carries over the pad and 30 mm beyond each side, across the grain
  // (C16: f_c,90,k of EN 338 for the class, long-term)
  const onPad = handed(batten, 'pad2')
  const shear = (1.5 * onPad) / (40 * 60)
  assert.ok(batten.uMax < shear / (3.2 * 0.6 * 0.67), `not read as the whole post load in shear: ${batten.uMax}`)
})
