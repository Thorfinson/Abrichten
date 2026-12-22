// A part that does not bend (an appliance placeholder, a part of unknown material, a part turned at an angle, a small block)
// shares its load out to its supports by statics, and is asked whether they hold it (decision 0411; N2 and C4 of the audit
// of 2 Dec 2026). Before, it shared its load by contact area (a box on a narrow rail at its front and a wide board at its
// back gave the rail 61 N of a hand value of 192 N), and an appliance placeholder had no row: it was never asked whether
// its supports held it, and air under it was said nowhere. Invented: a "Musterküche" bay, a box, blocks, a shelf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
const { unsureText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints = [], extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints, ...extra }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / GRAVITY
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`)

// two side panels with a narrow rail at the front and a board at the back, screwed between them; a box on both
function bay(backDepth, box) {
  const side = (id, x) => board(id, 18, 600, 550, [x, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' })
  return {
    boards: [side('s1', -18), side('s2', 600),
      board('back', 600, 18, backDepth, [0, 282, 0], { materialId: 'multiplex-birke', grainDirection: 'width' }),
      board('rail', 600, 55, 35, [0, 245, 515], { grainDirection: 'width' }),
      board('box', 600, 600, 550, [0, 300, 0], { role: 'appliance', weightKg: 60, ...box })],
    joints: [joint('back', 's1'), joint('back', 's2'), joint('rail', 's1'), joint('rail', 's2')]
  }
}

test('a part that does not bend shares its weight out to its supports by the lever law, not by contact area', () => {
  for (const [what, box] of [['an appliance placeholder', { materialId: 'stahl' }], ['thick metal that may be solid or hollow', { materialId: 'stahl', role: undefined }], ['a part of unknown material', { materialId: 'gibt-es-nicht' }]]) {
    for (const backDepth of [300, 100, 35]) {
      const { boards, joints } = bay(backDepth, box)
      const s = run(boards, joints)
      const r = s.results.get('box')
      // by hand: the weight at the middle of the box (z 275), the supports at their middles
      const zb = backDepth / 2, zr = 515 + 35 / 2
      const onRail = (60 * (275 - zb)) / (zr - zb)
      near(kgTo(r, 'rail'), onRail, 0.01, `${what}, back ${backDepth}: the rail`)
      near(kgTo(r, 'back'), 60 - onRail, 0.01, `${what}, back ${backDepth}: the back`)
      near(s.balance.floorN, s.balance.inN, 0.05, 'the balance closes')
    }
  }
  // before, the rail got 61 N of 192 N with the board 300 deep (−68 %), and read 2.2 % where it carries 6.6 % (spruce C24)
  const r = run(...Object.values(bay(300, { materialId: 'stahl' }))).results.get('rail')
  assert.ok(r.uMax > 0.06, `${r.uMax}`)
})

test('an appliance placeholder has a row: not rated, held or not, with the air under it and where its weight goes', () => {
  const ply = { materialId: 'multiplex-birke', role: 'carcass' }
  const sides = [board('sideL', 18, 700, 560, [0, 0, 0], { ...ply, grainDirection: 'height' }), board('sideR', 18, 700, 560, [582, 0, 0], { ...ply, grainDirection: 'height' })]
  const sup = (id, z, depth = 30, y = 400) => board(id, 564, 60, depth, [18, y, z], { grainDirection: 'width' })
  const J = (ids) => ids.flatMap((id) => [joint('sideL', id), joint('sideR', id)])
  const sink = board('sink', 500, 200, 500, [50, 460, 30], { materialId: 'stahl', role: 'appliance', weightKg: 40 })
  // on two supports: held, not rated, no colour, the lever law between them
  const held = run([...sides, sup('supB', 30), sup('supF', 500), sink], J(['supB', 'supF']))
  const r = held.results.get('sink')
  assert.equal(r.appliance, true)
  assert.equal(r.status, 'ok')
  assert.equal(r.model, 'none')
  assert.deepEqual(r.carriedBy.map((c) => [c.to, c.by]), [['supB', 'rests'], ['supF', 'rests']])
  assert.equal(held.critical + held.warning + held.unsupported, 0)
  // the front support drawn 2 mm lower: air under the sink there, and its weight lies beside its one support
  const air = run([...sides, sup('supB', 30), sup('supF', 500, 30, 398), sink], J(['supB', 'supF'])).results.get('sink')
  assert.equal(air.status, 'unsupported')
  assert.equal(air.unsupported, 'offCentre')
  assert.deepEqual(air.air.map((a) => [a.kind, a.mm, a.by]), [['below', 2, 'supF']])
  // only the back support: a 30 mm strip at its back edge does not hold it (before: "holds", the strip carried it all)
  assert.equal(run([...sides, sup('supB', 30), sink], J(['supB'])).results.get('sink').unsupported, 'offCentre')
  // a wide support at the back and a narrow one at the front: back 61 %, front 39 % by hand (supports at z 130 and 515)
  const split = run([...sides, sup('supB', 30, 200), sup('supF', 500), sink], J(['supB', 'supF'])).results.get('sink')
  near(kgTo(split, 'supB'), 40 * (515 - 280) / (515 - 130), 0.01, 'the wide back support')
  near(kgTo(split, 'supF'), 40 * (280 - 130) / (515 - 130), 0.01, 'the narrow front support')
})

test('an oven drawn with only its front edge on the floor sheet has no adequate support (before: "holds")', () => {
  const ply = { materialId: 'multiplex-birke', role: 'carcass' }
  const sides = [board('sideL', 18, 700, 560, [0, 0, 0], { ...ply, grainDirection: 'height' }), board('sideR', 18, 700, 560, [582, 0, 0], { ...ply, grainDirection: 'height' })]
  const floor = board('floor', 564, 18, 560, [18, 100, 0], { ...ply, grainDirection: 'width' })
  const oven = (z) => board('oven', 560, 580, 550, [20, 118, z], { materialId: 'stahl', role: 'appliance', weightKg: 35 })
  const J = [joint('sideL', 'floor'), joint('sideR', 'floor')]
  const forward = run([...sides, floor, oven(530)], J)
  assert.equal(forward.results.get('oven').status, 'unsupported')
  assert.equal(forward.results.get('oven').appliance, true)
  assert.equal(forward.results.get('floor').totalLoadN / GRAVITY < 10, true, 'the floor sheet does not carry the oven')
  assert.ok(forward.balance.stuckN / GRAVITY > 34, 'its weight does not reach the floor')
  // in its place it stands, the same in any order of the parts and joints
  const s = run([...sides, floor, oven(0)], J), turned = run([oven(0), floor, ...[...sides].reverse()], [...J].reverse())
  for (const id of ['oven', 'floor', 'sideL', 'sideR']) {
    near(turned.results.get(id).totalLoadN, s.results.get(id).totalLoadN, 1e-6, id); assert.equal(turned.results.get(id).status, s.results.get(id).status)
  }
})

test('where the parts it rests on are more than statics fixes, each that may take more is unsure, with the most it may take', () => {
  // a box of 40 kg on four blocks standing on the floor under its corners: on equal springs a quarter each, but it may
  // rock onto two of them across a diagonal: half on each
  const block = (id, x, z) => board(id, 60, 100, 60, [x, 0, z], { grainDirection: 'height' })
  const box = board('box', 600, 400, 500, [0, 100, 0], { materialId: 'stahl', role: 'appliance', weightKg: 40 })
  const s = run([block('b1', 0, 0), block('b2', 540, 0), block('b3', 0, 440), block('b4', 540, 440), box])
  const r = s.results.get('box')
  for (const id of ['b1', 'b2', 'b3', 'b4']) {
    near(kgTo(r, id), 10, 0.01, `${id} on equal springs`)
    const u = s.results.get(id).unsure.find((x) => x.reason === 'anteil')
    assert.ok(u && u.withId === 'box' && Math.abs(u.kg - 10) < 0.05 && Math.abs(u.maxKg - 20) < 0.05, JSON.stringify(s.results.get(id).unsure))
    assert.match(unsureText(u, en, (x) => x), /carries 10 kg of box, .*up to 20 kg of it could come here/)
  }
  const t = r.unsure.find((x) => x.reason === 'teilung')
  assert.ok(t && t.count === 4 && Math.abs(t.maxKg - 20) < 0.05, JSON.stringify(r.unsure))
  // a shelf of unknown material on four pins between two sides: what each side gets is fixed by statics, no doubt
  const ply = { materialId: 'multiplex-birke', role: 'carcass', grainDirection: 'height' }
  const pins = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
  const shelf = run([board('l', 18, 700, 300, [0, 0, 0], ply), board('r', 18, 700, 300, [582, 0, 0], ply), board('fach', 564, 18, 300, [18, 300, 0], { materialId: 'gibt-es-nicht', weightKg: 8, role: 'carcass', ...pins })])
  const f = shelf.results.get('fach')
  near(kgTo(f, 'l'), 4, 0.01, 'left'); near(kgTo(f, 'r'), 4, 0.01, 'right')
  assert.equal((f.unsure ?? []).some((u) => u.reason === 'teilung'), false)
  assert.equal((shelf.results.get('l').unsure ?? []).some((u) => u.reason === 'anteil'), false)
})

test('a block screwed to the face of a post hangs on that joint: its moment is said, not checked; its load goes on', () => {
  // a small block lying against a post, screwed to it, a rail resting on the block and screwed to a second post
  const posts = [board('post1', 60, 400, 60, [0, 0, 0], { grainDirection: 'height' }), board('post2', 60, 480, 60, [1000, 0, 0], { grainDirection: 'height' })]
  const s = run([...posts, board('block', 60, 40, 60, [60, 400 - 40, 0], { grainDirection: 'width' }), board('rail', 940, 40, 60, [60, 400, 0], { grainDirection: 'width', loadKg: 30 })],
    [joint('block', 'post1'), joint('rail', 'post2')])
  const b = s.results.get('block')
  near(b.reactions.reduce((a, x) => a + x.F, 0), b.totalLoadN, 1e-6, 'all of it goes to the post')
  assert.ok(kgTo(b, 'post1') > 14)
  assert.ok(b.unsure.some((u) => u.reason === 'eingespannt' && u.withId === 'post1'), JSON.stringify(b.unsure))
  assert.ok(s.results.get('post1').unsure.some((u) => u.reason === 'einspannung' && u.withId === 'block'))
})

test('the statics of a part that does not bend: the lever law, three points, a load off the line of two rails', () => {
  const pt = (x, z, rect = { x0: x, x1: x, z0: z, z1: z }, pulls = false) => ({ x, z, rect, pulls })
  // two points: the lever law
  const two = sim.rigidReactions([pt(0, 0), pt(1000, 0)], 100, { x: 250, z: 0 })
  near(two.R[0], 75, 1e-9, 'near'); near(two.R[1], 25, 1e-9, 'far'); assert.equal(two.rank, 2)
  // three points not on a line: exact
  const three = sim.rigidReactions([pt(0, 0), pt(1000, 0), pt(0, 1000)], 90, { x: 300, z: 300 })
  near(three.R[0], 36, 1e-9, 'a'); near(three.R[1], 27, 1e-9, 'b'); near(three.R[2], 27, 1e-9, 'c'); assert.equal(three.rank, 3)
  // the load beside the line of two points: no state, unless their regions reach it (two rails along x)
  assert.equal(sim.rigidReactions([pt(0, 0), pt(0, 500)], 100, { x: 50, z: 250 }), null)
  const rails = sim.rigidReactions([pt(300, 0, { x0: 0, x1: 600, z0: -10, z1: 10 }), pt(300, 500, { x0: 0, x1: 600, z0: 490, z1: 510 })], 100, { x: 450, z: 100 })
  near(rails.R[0], 80, 1e-9, 'front rail'); near(rails.R[1], 20, 1e-9, 'back rail')
  near(rails.at[0].x, 450, 1e-9, 'acts along the rail where the load is')
  // a contact that would pull lets go; a joint pulls
  assert.equal(sim.rigidReactions([pt(0, 0), pt(100, 0)], 100, { x: 300, z: 0 }), null)
  const hanging = sim.rigidReactions([pt(0, 0, undefined, true), pt(100, 0)], 100, { x: 300, z: 0 })
  near(hanging.R[0], -200, 1e-9, 'the joint pulls'); near(hanging.R[1], 300, 1e-9, 'the contact presses')
})

test('a run that reads only who carries whom keeps every support of a part that does not bend', () => {
  // the support graph of the suggested order (utils/assemblySteps supportStatics): a part of no rating on two supports,
  // its weight beyond one of them, still names both
  const posts = [board('p1', 40, 300, 40, [0, 0, 0]), board('p2', 40, 300, 40, [200, 0, 0])]
  const top = board('top', 600, 20, 40, [0, 300, 0], { materialId: 'gibt-es-nicht', weightKg: 1 })
  const only = run([...posts, top], [], { supportsOnly: true }).results.get('top')
  assert.deepEqual([...new Set(only.reactions.map((x) => x.to))].sort(), ['p1', 'p2'])
  // the numbers of the same part: its weight lies beside its supports, so it has no adequate support
  assert.equal(run([...posts, top]).results.get('top').status, 'unsupported')
})
