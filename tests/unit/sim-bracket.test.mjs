// A block fixed to the side of a post under the end of a rail (decisions 0312, 0313; S41).
//  - The block carries the rail also where the rail is screwed to it: a part that lies on another and needs it is carried
//    by it where that other has a way of its own to what stands; it does not hang on what it carries.
//  - Such a block, held by its joint to the post alone, reaching no farther from the post than the joint is high, on at
//    least two screws, is carried in shear by that joint: rated by the shear through it and the bearing on it, not as a
//    cantilever clamped at the post; the post has the moment of its lever in its own calculation; the screws' strength is
//    not checked, and the block says what they hold.
//  - An overloaded block is critical; a badly joined one (one screw, glue alone, too long for its joint) keeps the
//    reading of a cantilever and is not "ok" without a doubt.
// Invented: a frame "Musterregal" of two posts, a seat block and a rail.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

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
const { bracketOf, BRACKET_REACH } = await import('../../src/renderer/src/services/static-bracket.ts')
const { unsureText, carriedByLines, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const words = (lang) => translateFrom(JSON.parse(readFileSync(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const screws = (quantity, diameter = 5, length = 80) => [{ id: 's', type: 'wood_screw', diameter, length, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, fasteners = screws(2), type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const reasons = (r) => (r.unsure ?? []).map((u) => u.reason)

/**
 * Two posts 40 × 800 × 60 on the floor, 1000 apart along z. A seat block 40 × 100 × 50 is fixed flat to the side of the
 * first, its top at 520; a rail 40 × 60 × 1000 on edge lies with one end on the block and is screwed to the second post
 * with the other, and carries `railKg` on its top. `blockJoint`: the joint of block and post; `railToBlock`: one screw
 * from the rail into the block (S41); `block`: other sizes of the block [height, reach]; `postAcross`: the first post
 * turned, so that the block sits on its broad face.
 */
function frame({ railKg = 60, blockJoint = joint('block', 'post1'), railToBlock = true, block = [100, 50], postAcross = false } = {}) {
  const [bh, reach] = block
  const boards = [
    postAcross ? board('post1', 60, 800, 40, [-10, 0, 20], { grainDirection: 'height' }) : board('post1', 40, 800, 60, [0, 0, 0], { grainDirection: 'height' }),
    board('post2', 40, 800, 60, [0, 0, 1060], { grainDirection: 'height' }),
    board('block', 40, bh, reach, [0, 520 - bh, 60], { grainDirection: 'height' }),
    board('rail', 40, 60, 1000, [0, 520, 60], { grainDirection: 'depth', loadKg: railKg })
  ]
  return run(boards, [blockJoint, joint('rail', 'post2'), ...(railToBlock ? [joint('rail', 'block', screws(1, 5, 70))] : [])])
}

test('0312 (S41): the block carries the rail that lies on it, also where the rail is screwed to it', () => {
  for (const railToBlock of [false, true]) {
    const s = frame({ railToBlock })
    const rail = s.results.get('rail'), block = s.results.get('block')
    // before, with the screw: the block hung on the rail (its weight went up into it), the rail kept the far post alone,
    // was a cantilever of 1000 mm and critical
    assert.equal(rail.cantilever, false, `screwed: ${railToBlock}`)
    assert.ok(kgTo(rail, 'block') > 25 && kgTo(rail, 'post2') > 25, `${kgTo(rail, 'block').toFixed(1)} / ${kgTo(rail, 'post2').toFixed(1)} kg`)
    assert.ok(kgTo(block, 'post1') > 25, `the block hands ${kgTo(block, 'post1').toFixed(1)} kg to the post`)
    assert.ok(Math.abs(kgTo(block, 'rail')) < 0.05, 'and nothing to the rail')
    assert.notEqual(rail.status, 'critical')
    assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
  }
})

test('0312: a part held only by what rests on it still hangs on it', () => {
  // a batten screwed under a top that lies on two sides: nothing else holds the batten, so it hangs under the top
  const boards = [
    board('links', 18, 700, 300, [0, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' }),
    board('rechts', 18, 700, 300, [582, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' }),
    board('deckel', 600, 18, 300, [0, 700, 0], { materialId: 'multiplex-birke', grainDirection: 'width', role: 'carcass', loadKg: 20 }),
    board('leiste', 400, 30, 40, [100, 670, 130], { grainDirection: 'width' })
  ]
  const s = run(boards, [joint('deckel', 'links'), joint('deckel', 'rechts'), joint('leiste', 'deckel')])
  assert.ok(kgTo(s.results.get('leiste'), 'deckel') > 0.1, 'the batten hands its weight up into the top')
  assert.ok(Math.abs(kgTo(s.results.get('deckel'), 'leiste')) < 0.05, 'the top hands the batten nothing')
})

test('0313: a seat block on two screws is carried in shear by its joint: ok, and it says what the screws hold', () => {
  const s = frame()
  const block = s.results.get('block'), post = s.results.get('post1')
  // before: a cantilever clamped at the post ("hangs as a cantilever on its joint"), rated by its bending across its grain
  assert.equal(block.status, 'ok', `${Math.round(block.uMax * 100)} %`)
  assert.deepEqual(reasons(block), ['konsole'])
  assert.equal(block.bracket.to, 'post1')
  assert.equal(block.bracket.screws, 2)
  assert.ok(Math.abs(block.bracket.kg - kgTo(block, 'post1')) < 0.1)
  assert.ok(block.bracket.leverMm > 25 && block.bracket.leverMm <= 50, `the load acts ${block.bracket.leverMm} mm off the face`)
  // rated by the shear through it: τ = 1.5 V / A against k_cr · f_v,k of its class under a permanent load (spruce, C24:
  // 0.67 × 4.0 × 0.6, decision 0399; it was f_m / 6 without k_cr, 0.048 where this is 0.072), and by the bearing on its top
  const V = block.totalLoadN, shear = (1.5 * V) / (40 * 100) / (0.67 * 4.0 * 0.6), bearing = kgTo(s.results.get('rail'), 'block') * 9.81 / (40 * 50) / (21 * 0.6)
  assert.ok(Math.abs(block.uMax - Math.max(shear, bearing)) < 0.005, `${block.uMax} against shear ${shear}, bearing ${bearing}`)
  // its support: a joint whose strength is not checked
  assert.deepEqual(block.carriedBy.map((c) => [c.to, c.by, c.proof, c.basis]), [['post1', 'joint', 'assumed', 'joint']])
  assert.match(unsureText(block.unsure[0], words('en'), (id) => id, (v) => v.toFixed(1)), /^unsure: fixed to the side of post1 as a block and carried in shear by that joint, not bent as a cantilever: [\d.]+ kg on 2 screws \([\d.]+ kg each\), acting \d+ mm off the face\. The strength of the screws is not checked$/)
  assert.match(unsureText(block.unsure[0], words('de'), (id) => id, (v) => v.toFixed(1)), /^unsicher: sitzt als Klotz seitlich an post1 .* auf 2 Schrauben \(je [\d.]+ kg\), \d+ mm vor der Fläche\. Die Festigkeit der Schrauben wird nicht geprüft$/)
  assert.match(carriedByLines(block, words('en'), (id) => id)[0], /assumed: the joint's strength is not checked/)
  // the post is no carrier of a cantilever any more: the moment of the block's lever is in its own calculation
  assert.deepEqual(reasons(post), [])
  assert.equal(block.bracket.momentTaken, true)
  const moment = block.totalLoadN * block.bracket.leverMm, share = moment / ((40 * 60 ** 2) / 6) / (24 * 0.6)
  assert.ok(post.uMax >= share, `the post is at ${post.uMax}, of which the block's moment is ${share}`)
  assert.equal(post.status, 'ok')
})

test('0313: a block on the broad face of a post: its moment is across the post\'s plane, and the post says that it is not computed', () => {
  // the same frame with the first post turned: the block then sits on its broad face, the moment bends the post across its
  // plane, which the check does not compute: the post says so and is not "ok" without a doubt
  const across = frame({ postAcross: true })
  const block = across.results.get('block'), post = across.results.get('post1')
  assert.equal(block.status, 'ok')
  assert.equal(block.bracket.momentTaken, false)
  assert.deepEqual(reasons(post), ['konsolmoment'])
  assert.match(unsureText(post.unsure[0], words('en'), (id) => id), /^unsure: block is fixed to it as a block; the moment that block's load brings is across this part's plane and not in its calculation$/)
})

test('0313: an overloaded block is critical', () => {
  const s = frame({ railKg: 2000 })
  const block = s.results.get('block')
  assert.equal(block.status, 'critical', `${Math.round(block.uMax * 100)} %`)
  assert.ok(block.uMax >= 1)
  assert.ok(s.critical >= 1)
})

test('0313: a badly joined block keeps the reading of a cantilever and is not ok without a doubt', () => {
  const cases = {
    'one screw': { blockJoint: joint('block', 'post1', screws(1)) },
    'glue alone': { blockJoint: joint('block', 'post1', [], 'glued') },
    'two nails': { blockJoint: joint('block', 'post1', [{ id: 'n', type: 'nail', diameter: 2.8, length: 65, quantity: 2, headType: 'flat', material: 'steel' }], 'butt') },
    'longer than its joint is high': { block: [60, 150] }
  }
  for (const [name, opts] of Object.entries(cases)) {
    const s = frame(opts)
    const block = s.results.get('block'), post = s.results.get('post1')
    assert.equal(block.bracket, undefined, name)
    assert.ok(reasons(block).includes('eingespannt'), `${name}: ${block.status}, ${reasons(block)}`)
    assert.ok(reasons(post).includes('einspannung'), `${name}: the post says that it carries a cantilever`)
  }
  // without any fastener a butt joint holds nothing: nothing holds the block
  const loose = frame({ blockJoint: joint('block', 'post1', [], 'butt'), railToBlock: false })
  assert.equal(loose.results.get('block').status, 'unsupported')
})

test('0313: what a block is: its supports, its proportions and its screws', () => {
  const box = { x0: 0, x1: 40, y0: 420, y1: 520, z0: 60, z1: 110 }
  const jointAt = { kind: 'joint', by: 0, rect: { x0: 0, x1: 40, z0: 60, z1: 60 }, y0: 420, y1: 520 }
  const post = () => ({ box: { x0: 0, x1: 40, y0: 0, y1: 800, z0: 0, z1: 60 }, lying: false, along: 'z', rated: true })
  const two = () => [{ type: 'wood_screw', quantity: 2 }]
  const part = (extra = {}) => ({ box, lying: false, along: 'z', supports: [jointAt], ...extra })
  const b = bracketOf(part(), two, post)
  assert.deepEqual([b.carrier, b.side, b.face, b.reach, b.y0, b.y1, b.screws, b.inPlane], [0, -1, 60, 50, 420, 520, 2, true])
  assert.equal(BRACKET_REACH, 1)
  // it also rests on something, it lies, its joint only presses, it is fixed to two parts: no block
  assert.equal(bracketOf(part({ supports: [jointAt, { kind: 'below', by: 1, rect: { x0: 0, x1: 40, z0: 60, z1: 110 }, y0: 400, y1: 400 }] }), two, post), null)
  assert.equal(bracketOf(part({ lying: true }), two, post), null)
  assert.equal(bracketOf(part({ supports: [{ ...jointAt, pushOnly: true }] }), two, post), null)
  assert.equal(bracketOf(part({ supports: [jointAt, { ...jointAt, by: 2 }] }), two, post), null)
  // as high as it reaches: still a block; 1 mm less of joint: a cantilever
  assert.ok(bracketOf(part({ supports: [{ ...jointAt, y0: 470 }] }), two, post))
  assert.equal(bracketOf(part({ supports: [{ ...jointAt, y0: 471 }] }), two, post), null)
  // one screw, or fasteners that hold no pull along their axis
  assert.equal(bracketOf(part(), () => [{ type: 'wood_screw', quantity: 1 }], post), null)
  assert.equal(bracketOf(part(), () => [{ type: 'nail', quantity: 6 }, { type: 'dowel_pin', quantity: 2 }], post), null)
  assert.ok(bracketOf(part(), () => [{ type: 'wood_screw', quantity: 1 }, { type: 'confirmat', quantity: 1 }], post))
  // the part it is fixed to lies, stands across, or is not rated: its moment is not taken there
  for (const c of [{ lying: true }, { along: 'x' }, { rated: false }]) assert.equal(bracketOf(part(), two, () => ({ ...post(), ...c })).inPlane, false)
  // the same block turned, its broad face on the post (decision 0408): it reaches out across its own plane
  const flat = { box: { x0: 0, x1: 50, y0: 420, y1: 520, z0: 60, z1: 100 }, lying: false, along: 'x', supports: [{ ...jointAt, rect: { x0: 0, x1: 50, z0: 60, z1: 60 } }] }
  const f = bracketOf(flat, two, post)
  assert.deepEqual([f.axis, f.side, f.face, f.reach, f.across, f.inPlane], ['z', -1, 60, 40, [0, 50], true])
  assert.equal(b.axis, 'z', 'edge on it reaches along its plane')
})

test('0408: a seat block with its broad face on the post is a block, with its doubt and its lever in the post', () => {
  // two posts 60 × 60 along x, a rail with 60 kg between them, lying with one end on a block 35 × 100 × 55 cut from a
  // batten: edge on (35 across the post's face, reaching 55 from it) or flat on (55 across, reaching 35: its broad face
  // on the post)
  const boards = (flat) => [board('post1', 60, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('post2', 60, 800, 60, [1000, 0, 0], { grainDirection: 'height' }),
    flat ? board('block', 35, 100, 55, [60, 420, 2.5], { grainDirection: 'height' }) : board('block', 55, 100, 35, [60, 420, 12.5], { grainDirection: 'height' }),
    board('rail', 940, 60, 60, [60, 520, 0], { grainDirection: 'width', loadKg: 60 })]
  for (const flat of [false, true]) {
    const s = run(boards(flat), [joint('block', 'post1'), joint('rail', 'post2')])
    const block = s.results.get('block'), post = s.results.get('post1')
    // before, flat on: "ok" without a note, read in its plane as resting over its whole broad face; the post had no lever
    assert.deepEqual(reasons(block), ['konsole'], `flat: ${flat}`)
    assert.ok(Math.abs(block.bracket.leverMm - (flat ? 35 : 55)) < 0.5, `flat: ${flat}, lever ${block.bracket.leverMm}`)
    assert.equal(block.bracket.momentTaken, true, `flat: ${flat}`)
    const share = (block.totalLoadN * block.bracket.leverMm) / ((60 * 60 ** 2) / 6) / (24 * 0.6)
    assert.ok(post.uMax >= share, `flat: ${flat}: the post is at ${post.uMax}, of which the block's moment is ${share}`)
  }
  // a door hung by a joint along one edge of its broad face on a side is no block: a cantilever in its own plane
  const door = run([board('seite', 18, 720, 500, [0, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }),
    board('tuer', 596, 716, 19, [2, 2, -19], { materialId: 'mdf' })], [joint('tuer', 'seite', screws(4))]).results.get('tuer')
  assert.equal(door.bracket, undefined)
  assert.ok(reasons(door).includes('eingespannt'), JSON.stringify(door.unsure))
  // one screw, glue alone, two nails: a cantilever either way, the post carries one
  for (const blockJoint of [joint('block', 'post1', screws(1)), joint('block', 'post1', [], 'glued'), joint('block', 'post1', [{ id: 'n', type: 'nail', diameter: 2.8, length: 65, quantity: 2, headType: 'flat', material: 'steel' }], 'butt')]) {
    const s = run(boards(true), [blockJoint, joint('rail', 'post2')])
    assert.ok(reasons(s.results.get('block')).includes('eingespannt'), `${blockJoint.type}: ${reasons(s.results.get('block'))}`)
    assert.ok(reasons(s.results.get('post1')).includes('einspannung'), `${blockJoint.type}`)
  }
})
