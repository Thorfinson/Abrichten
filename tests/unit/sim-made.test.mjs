// A joint that cannot be made holds nothing (decision 0406), as the drilling list already says of it:
//  - a screw or nail too short to reach from the part it goes in through into the other (the drilling list: "too short …
//    not placed"): one rule for both, utils/drillings fastenerReaches over data/fasteners reachRest, also through a third
//    part (utils/fastenerPath pathReached);
//  - two parts that touch along an edge line or at a corner only (the drilling list: "the parts do not touch"); a joint at
//    a corner point was dropped without a word;
//  - a fastener row entered with a quantity of 0 (the drilling list: "no fastener entered"): reported as a screw joint
//    without its screw.
// Each is reported. Invented: a "Musterregal" frame of two posts and a rail.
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
const { collectDrillings, fastenerReaches } = await import('../../src/renderer/src/utils/drillings.ts')
const { contactText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const words = (lang) => translateFrom(JSON.parse(readFileSync(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const screws = (length, quantity = 2, extra = {}) => [{ id: 's', type: 'wood_screw', diameter: 5, length, quantity, headType: 'countersunk', material: 'steel', ...extra }]
const joint = (a, b, fasteners, extra = {}) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners, ...extra })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const post = (id, x) => board(id, 60, 700, 60, [x, 0, 0], { grainDirection: 'height' })
const rail = board('rail', 880, 60, 60, [60, 500, 0], { grainDirection: 'width', loadKg: 60 })
const drilled = (boards, joints) => collectDrillings({ assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards, joints }], customHardware: [] })

test('0406: a screw too short to reach through the post into the rail holds nothing, where the drilling list does not place it', () => {
  for (const length of [120, 61, 60, 20]) {
    const joints = [joint('p1', 'rail', screws(length), { fastenFrom: 'a' }), joint('p2', 'rail', screws(length), { fastenFrom: 'a' })]
    const boards = [post('p1', 0), post('p2', 940), rail]
    const s = run(boards, joints)
    const placed = !drilled(boards, joints).notes.some((n) => n.reason === 'tooShort')
    // one rule: the drilling list and the statics read it alike
    assert.equal(fastenerReaches(joints[0].fasteners[0], 'a', boards[0], rail), placed, `${length} mm`)
    const r = s.results.get('rail')
    if (placed) {
      assert.equal(r.status, 'ok', `${length} mm`)
      continue
    }
    // before: "ok", carried by both posts, though no screw reaches the rail
    assert.equal(r.status, 'unsupported', `${length} mm`)
    const reports = s.contacts.filter((c) => c.a === 'rail')
    assert.deepEqual(reports.map((c) => [c.b, c.kind, c.class]).sort(), [['p1', 'tooShort', 'unproven'], ['p2', 'tooShort', 'unproven']], `${length} mm`)
    assert.match(contactText(reports[0], words('en'), (id) => id).line, /too short to reach from the part they go in through into the other/)
    assert.match(contactText(reports[0], words('de'), (id) => id).line, /zu kurz sind, um aus dem Teil, durch das sie gehen, ins andere zu reichen/)
  }
})

test('0406: a nail too short to reach the rail holds nothing, and the drilling list says so too', () => {
  const nails = (length) => [{ id: 'n', type: 'nail', diameter: 3, length, quantity: 4, headType: 'flat', material: 'steel' }]
  const boards = [post('p1', 0), post('p2', 940), rail]
  for (const [length, holds] of [[90, true], [50, false]]) {
    const joints = [joint('p1', 'rail', nails(length), { type: 'butt', fastenFrom: 'a' }), joint('p2', 'rail', nails(length), { type: 'butt', fastenFrom: 'a' })]
    assert.equal(run(boards, joints).results.get('rail').status === 'ok', holds, `${length} mm`)
    // before: the drilling list said only that nails are not drilled, whatever their length
    assert.equal(drilled(boards, joints).notes.some((n) => n.reason === 'tooShort'), !holds, `${length} mm`)
  }
})

test('0406: where the part a screw goes in through is not given, it holds where it reaches from either part', () => {
  // a batten 40 thick screwed face to face to a stud 60 thick, no direction: 50 mm reach from the batten (10 mm in), 40 mm
  // from neither
  const a = board('a', 40, 400, 60, [60, 300, 0]), b = board('b', 60, 700, 80, [0, 0, 0])
  assert.equal(fastenerReaches(screws(50)[0], undefined, a, b), true)
  assert.equal(fastenerReaches(screws(40)[0], undefined, a, b), false)
  // named, from the post: 50 mm does not reach through its 60 mm
  assert.equal(fastenerReaches(screws(50)[0], 'b', a, b), false)
  // a pocket screw and a bracket's own screws are not judged
  assert.equal(fastenerReaches({ type: 'pocket_screw', length: 20 }, undefined, a, b), undefined)
  assert.equal(fastenerReaches({ type: 'wood_screw', length: 20, fastenFrom: 'each' }, undefined, a, b), undefined)
})

test('0406: a rail touching its posts along an edge line only holds nothing, and says so', () => {
  // the rail lies above and in front of the posts: it meets each along one edge line
  const boards = [post('p1', 0), post('p2', 940), board('rail', 1000, 60, 40, [0, 700, 60], { grainDirection: 'width', loadKg: 60 })]
  const joints = [joint('rail', 'p1', screws(120)), joint('rail', 'p2', screws(120))]
  const s = run(boards, joints)
  // before: "ok", carried by both posts; the drilling list said "the parts do not touch"
  assert.equal(s.results.get('rail').status, 'unsupported')
  assert.deepEqual(s.contacts.filter((c) => c.a === 'rail').map((c) => [c.b, c.kind]).sort(), [['p1', 'edgeOnly'], ['p2', 'edgeOnly']])
  assert.ok(drilled(boards, joints).notes.every((n) => n.reason === 'noContact'))
  assert.match(contactText(s.contacts[0], words('en'), (id) => id).line, /touch along an edge line or at a corner only/)
})

test('0406: a joint between parts that meet at one corner point is reported, not dropped without a word', () => {
  const block = board('block', 100, 50, 100, [60, 700, 60])
  const s = run([post('p1', 0), block], [joint('block', 'p1', screws(120))])
  const r = s.results.get('block')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual((r.unproven ?? []).map((u) => [u.by, u.kind]), [['p1', 'edgeOnly']])
})

test('0406: fasteners entered with no pieces are none: the joint is a screw joint without its screw', () => {
  const s = run([post('p1', 0), post('p2', 940), rail], [joint('p1', 'rail', screws(120, 0), { fastenFrom: 'a' }), joint('p2', 'rail', screws(120, 0), { fastenFrom: 'a' })])
  // before: "ok", carried by both posts; the drilling list said "no fastener entered"
  assert.equal(s.results.get('rail').status, 'unsupported')
  assert.deepEqual(s.contacts.filter((c) => c.a === 'rail').map((c) => [c.b, c.kind, c.why.code]).sort(), [['p1', 'screwless', 'noScrew'], ['p2', 'screwless', 'noScrew']])
  // a part of a piece still counts
  assert.equal(run([post('p1', 0), post('p2', 940), rail], [joint('p1', 'rail', screws(120, 0.5), { fastenFrom: 'a' }), joint('p2', 'rail', screws(120, 0.5), { fastenFrom: 'a' })]).results.get('rail').status, 'ok')
})

test('0406: through a third part, a screw reaches from the part it names, as the drilling list drills it', () => {
  // a post, a batten 40 mm on its front, a 16 mm cladding in front: 60 mm from the cladding reach 4 mm into the post,
  // from the post's side they would end in the batten
  const boards = [board('post', 60, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('batten', 60, 600, 40, [0, 100, 60], { grainDirection: 'height' }),
    board('cladding', 260, 780, 16, [-100, 10, 100], { materialId: 'mdf' })]
  const held = (fastenFrom) => run(boards, [joint('batten', 'post', screws(100)), joint('cladding', 'post', screws(60), { fastenFrom })]).results.get('cladding')
  assert.equal(sim.jointAir(held('a')), null)
  assert.equal(sim.jointAir(held('b')).mm, 40)
})
