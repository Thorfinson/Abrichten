// A part's rating does not move with the order its parts are stored or processed in, nor with parts that share no load
// path with it (decision 0009), and what bears on the top of a standing board is its whole load there over the whole
// contact, not one node's piece (decision 0195, S52). A mark "carries nothing" on a part (decision 0220) changes nothing
// with the storage order, nor anything of a piece the part shares no load path with; where the loop of a frame has two
// states, the parts they rate differently are not known, with both ratings, never the worse as a rating (S58, decision
// 0311). Invented: a plinth frame of battens on
// edge under a sill, a cross batten, a post and a tall panel ("Sockelrahmen"), the same with a cladding strip in front,
// and a shelf unit "Regal" standing apart.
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

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints, payloadKg = 0) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints }) }
const SUB = { role: 'substructure' }

/**
 * A ring of battens 40 × 60 on edge, 10 mm above the floor on shims: front and back along x, a short side and a long left
 * side along z, screwed at the corners. A sill lies along the front batten and 20 mm onto the end of the short side, screwed
 * to both. A cross batten lies on the sill, a post stands on its front end, and a panel 740 high stands on the sill, screwed
 * to the cross batten and to the post: the three carry each other in a loop, and the panel, standing on 60 mm of its 520,
 * is held down by the post.
 */
function plinthFrame({ rename = (id) => id } = {}) {
  const b = (id, w, h, d, pos, x = {}) => board(rename(id), w, h, d, pos, x)
  const shim = (id, w, d, x, z) => b(id, w, 10, d, [x, 0, z], { materialId: 'hdf', role: 'plinth' })
  const boards = [
    b('ringFront', 2000, 60, 40, [40, 10, 500], { grainDirection: 'width', ...SUB }),
    b('ringSide', 40, 60, 460, [2000, 10, 40], { grainDirection: 'depth', ...SUB }),
    b('ringBack', 2040, 60, 40, [0, 10, 0], { grainDirection: 'width', ...SUB }),
    b('ringLeft', 40, 60, 2000, [0, 10, 40], { grainDirection: 'depth', ...SUB }),
    shim('shimF', 60, 40, 1980, 500), shim('shimL1', 40, 60, 0, 100), shim('shimL2', 40, 60, 0, 1900),
    b('sill', 1980, 40, 60, [60, 70, 480], { grainDirection: 'width', ...SUB }),
    b('cross', 60, 40, 600, [1100, 110, 0], { grainDirection: 'depth', ...SUB }),
    b('post', 60, 700, 40, [1100, 150, 560], { grainDirection: 'height', ...SUB }),
    b('panel', 18, 740, 520, [1160, 110, 60], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' })
  ]
  const j = (a, c) => joint(rename(a), rename(c))
  const joints = [j('ringBack', 'ringSide'), j('ringBack', 'ringLeft'), j('ringFront', 'ringSide'), j('ringFront', 'ringLeft'),
    j('ringFront', 'sill'), j('ringSide', 'sill'), j('sill', 'cross'), j('cross', 'post'), j('cross', 'panel'), j('post', 'panel')]
  return { boards, joints }
}
const ratings = (s, ids) => Object.fromEntries(ids.map((id) => { const r = s.results.get(id); return [id, [r.status, Math.round(r.uMax * 1000), Math.round(r.totalLoadN * 10)]] }))

test('S52: the end of a batten a sill leans on is rated by the bearing of the whole contact, not by one node\'s piece', () => {
  const { boards, joints } = plinthFrame()
  const s = run(boards, joints)
  const side = s.results.get('ringSide')
  // the whole frame weighs some 15 kg. Before: critical, 187 %: the sill handed the batten's end a push at one node
  // beside pulls at the next two, and the pushing piece alone was read as bearing, on that node's patch
  assert.equal(side.status, 'ok', `${Math.round(side.uMax * 100)} %`)
  assert.ok(side.uMax < 0.5, `${Math.round(side.uMax * 100)} %`)
  assert.equal(s.critical, 0)
})

test('S52: no part is critical in one processing order of the loop and far below it in the other', () => {
  // the post and the panel end at the same height: which of them the loop is broken at follows their ids, so renaming
  // one turns the order round. The two orders may differ (then the part says so, "depends on how a loop is broken"),
  // but not between a few per cent and several hundred
  for (const rename of [(id) => id, (id) => (id === 'post' ? 'apost' : id), (id) => (id === 'panel' ? 'zpanel' : id)]) {
    const { boards, joints } = plinthFrame({ rename })
    const s = run(boards, joints)
    for (const r of s.results.values()) {
      const other = (r.unsure ?? []).find((u) => u.reason === 'wahl')
      if (other) assert.ok(r.uMax < 1 || other.uOther > 0.5 * r.uMax, `${r.boardId}: ${Math.round(r.uMax * 100)} % one way, ${Math.round(other.uOther * 100)} % the other`)
    }
  }
})

test('every batten of the frame keeps what it stands on: none is without support, and all of the load reaches the floor', () => {
  // the two battens that meet at the corner without a shim (the back batten and the short side) hold each other end to
  // side at one level: the short one carries the long one's end, as before. Carrying every end that needs the part it
  // meets (tried with decision 0312) made the back batten a cantilever of two metres, whose clamping couple on the left
  // batten read that batten off its shims: "no adequate support", 13 kg stuck
  for (const { boards, joints } of [plinthFrame(), claddedFrame({ mark: true }), claddedFrame({ mark: false })]) {
    const s = run(boards, joints)
    assert.equal(s.unsupported, 0, [...s.results.values()].filter((r) => r.status === 'unsupported').map((r) => r.boardId).join(', '))
    assert.ok(Math.abs(s.balance.stuckN) < 0.05 && Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
    assert.equal(s.results.get('ringBack').cantilever, false)
    assert.equal(s.results.get('ringLeft').status, 'ok')
  }
})

test('the same parts stored in another order give the same ratings, numbers and loads', () => {
  const { boards, joints } = plinthFrame()
  const ids = boards.map((b) => b.id)
  const forward = ratings(run(boards, joints), ids)
  assert.deepEqual(ratings(run([...boards].reverse(), [...joints].reverse()), ids), forward)
  // …and with the two parts of every joint swapped
  assert.deepEqual(ratings(run(boards, joints.map((j) => ({ ...j, boardA: j.boardB, boardB: j.boardA }))), ids), forward)
})

/**
 * The frame above as a bay that carries an appliance (the panel 120 kg, entered as its weight), with two more shims under
 * its front batten, and a cladding strip 1400 × 110 × 12 standing on the floor in front of the sill and the front batten,
 * screwed to both, up to the sill's top: the panel's foot reaches over it. `mark`: the strip says that it carries nothing
 * (Board.carriesNothing, decision 0220).
 */
function claddedFrame({ mark, rename = (id) => id } = {}) {
  const { boards, joints } = plinthFrame({ rename })
  const r = rename
  const shim = (id, x) => board(r(id), 60, 10, 40, [x, 0, 500], { materialId: 'hdf', role: 'plinth' })
  const strip = board(r('strip'), 1400, 110, 12, [600, 0, 540], { materialId: 'mdf', role: 'plinth', ...(mark ? { carriesNothing: true } : {}) })
  return {
    boards: [...boards.map((b) => (b.id === r('panel') ? { ...b, weightKg: 120 } : b)), shim('shimF2', 1100), shim('shimF3', 40), strip],
    joints: [...joints, joint(r('strip'), r('sill')), joint(r('strip'), r('ringFront'))]
  }
}
const BATTENS = ['ringFront', 'ringSide', 'sill']
/** The utilisation of a part in the other processing order of a loop: from its note, or from the two ratings of a part that
 *  is not known for the loop (decision 0311); undefined where the two orders agree */
const otherOrder = (r) => (r.unsure ?? []).find((u) => u.reason === 'wahl')?.uOther ?? (r.notChecked?.reason === 'loop' ? r.notChecked.ways[1].uMax : undefined)
/** Parts (of `ids`, else all) rated critical in one processing order of a loop and at less than half of it in the other */
const flips = (s, ids) => [...s.results.values()].flatMap((r) => {
  const other = otherOrder(r)
  if (ids && !ids.includes(r.boardId)) return []
  return r.status === 'critical' && other !== undefined && r.uMax >= 1 && other <= 0.5 * r.uMax ? [`${r.boardId}: ${Math.round(r.uMax * 100)} % one way, ${Math.round(other * 100)} % the other`] : []
})

test('S58 control: without the mark, the battens of the cladded frame hold in both processing orders of the loop', () => {
  const s = run(...Object.values(claddedFrame({ mark: false })))
  for (const id of BATTENS) {
    const r = s.results.get(id)
    const other = otherOrder(r)
    // the front batten is ok in both orders (before decision 0314 a peak at the edge of a shim read 85 % one way, a
    // warning), the side batten 4 % (3 %). The sill read 74 % (25 %) by its bending at its grid lines. Since decision 0412
    // the panel's foot presses it across its grain, and in the order where the loop's couple runs through the panel (7.1 kN
    // on its foot, S58) that bearing is 100 %, in the other 25 %; its moment read where it peaks (audit finding N10) is 104 %
    // in one order: two ratings, so the sill is not known for the loop (decision 0311), never critical
    assert.notEqual(r.status, 'critical', `${id}: ${Math.round(r.uMax * 100)} %`)
    if (id === 'sill') { assert.ok(r.uMax < 1 || r.notChecked?.reason === 'loop', `sill: ${Math.round(r.uMax * 100)} %`); continue }
    assert.ok(r.uMax < 1, `${id}: ${Math.round(r.uMax * 100)} %`)
    assert.ok(other === undefined || other < 1, `${id}: the other order ${Math.round((other ?? 0) * 100)} %`)
  }
  // the cross batten itself, inside the loop, reads 196 % one way and 0 % the other without the mark: the two states of
  // the loop are there before the mark, the mark carries them into the battens (next test)
  assert.deepEqual(flips(s, BATTENS), [])
})

test('S58: with the strip marked "carries nothing", no part is critical in one processing order of the loop and far below it in the other', () => {
  // Before decision 0311 the worse order was the rating: the side batten critical at 250 % with 3,984 N (the other order
  // 3 %), the sill 136 % (3 %), the front batten 193 % (30 %), and the cross batten 194 % (0 %), as without the mark. Now
  // each of them is not known, with both ratings (tests/unit/sim-loops.test.mjs); but for the front batten, whose 193 %
  // was a peak at the edge of a shim: rated by its sections (decision 0314) it is ok in both. The two states are still there:
  // In one order the rule for pulls (decision 0122) makes the cross batten's joint to the panel press only, and the loop
  // settles where the cross batten pulls the sill up beside the panel by some 6,400 N while the panel presses it down by
  // some 7,600 N, five times what the frame weighs; in the other order it makes the panel's joint to the post press only,
  // and the loop settles at about 1,200 N. Unmarked, the sill is held at its front edge by its joint to the strip, which
  // takes that couple where it enters; marked, the sill is held on the middle line of the front batten only, and hands the
  // couple along itself to the 20 mm it lies on the side batten with
  const s = run(...Object.values(claddedFrame({ mark: true })))
  assert.deepEqual(flips(s), [])
  assert.equal(s.critical, 0)
  for (const id of ['ringSide', 'sill', 'cross']) assert.equal(s.results.get(id).notChecked?.reason, 'loop', `${id}: ${s.results.get(id).status}`)
  assert.equal(s.results.get('ringFront').status, 'ok')
})

test('S58: with the strip marked, the same parts stored in another order give the same ratings, numbers and loads', () => {
  const { boards, joints } = claddedFrame({ mark: true })
  const ids = boards.map((b) => b.id)
  const forward = ratings(run(boards, joints), ids)
  assert.deepEqual(ratings(run([...boards].reverse(), [...joints].reverse()), ids), forward)
  assert.deepEqual(ratings(run(boards, joints.map((j) => ({ ...j, boardA: j.boardB, boardB: j.boardA }))), ids), forward)
})

test('S58: setting or removing the mark on a part that shares no load path with the frame changes none of its ratings', () => {
  const { boards, joints } = claddedFrame({ mark: true })
  const ids = boards.map((b) => b.id)
  const alone = ratings(run(boards, joints, 20), ids)
  // a shelf unit "Regal" three metres away with a plinth facing standing on the floor in front of it, screwed to its sides
  const regal = (mark) => [
    board('links', 18, 1800, 300, [5000, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }), board('rechts', 18, 1800, 300, [5582, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }),
    board('boden', 564, 18, 300, [5018, 100, 0], { materialId: 'multiplex-birke', grainDirection: 'width' }), board('deckel', 564, 18, 300, [5018, 1782, 0], { materialId: 'multiplex-birke', grainDirection: 'width' }),
    board('blende', 600, 100, 12, [5000, 0, 300], { materialId: 'mdf', role: 'plinth', ...(mark ? { carriesNothing: true } : {}) })
  ]
  const rj = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts'), joint('blende', 'links'), joint('blende', 'rechts')]
  for (const mark of [false, true]) assert.deepEqual(ratings(run([...regal(mark), ...boards], [...rj, ...joints], 20), ids), alone, `facing marked: ${mark}`)
})

test('parts that share no load path with a piece leave its ratings, numbers and loads as they are', () => {
  const { boards, joints } = plinthFrame()
  const ids = boards.map((b) => b.id)
  const alone = ratings(run(boards, joints, 20), ids)
  // a shelf unit "Regal" three metres away: two sides on the floor, a bottom and a top screwed between them, loaded
  const regal = [
    board('links', 18, 1800, 300, [5000, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }), board('rechts', 18, 1800, 300, [5582, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }),
    board('boden', 564, 18, 300, [5018, 100, 0], { materialId: 'multiplex-birke', grainDirection: 'width' }), board('deckel', 564, 18, 300, [5018, 1782, 0], { materialId: 'multiplex-birke', grainDirection: 'width' })
  ]
  const rj = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')]
  const withRegal = run([...regal, ...boards], [...rj, ...joints], 20)
  assert.deepEqual(ratings(withRegal, ids), alone)
  // a loose shelf in the unit that carries each other with nothing: a part without support far away changes nothing either
  const loose = board('fach', 564, 18, 300, [5018, 900, 0], { materialId: 'multiplex-birke', grainDirection: 'width' })
  assert.deepEqual(ratings(run([...regal, loose, ...boards], [...rj, ...joints], 20), ids), alone)
})
