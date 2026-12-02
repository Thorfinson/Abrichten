// Who carries whom of two joined parts where one rests on the other (decision 0404, after 0312):
//  - a member whose end rests on a part it is joined to, and that does not stand without it, is carried there where that
//    part has a way of its own to what stands and is held without it: the end of a batten screwed to the side of a rail
//    lapped onto two posts, the end of a rail screwed through a sheet into a post. "The nearer one carries" does not turn
//    such a frame joint round any more (the rail hung on the batten's end, and the batten read a cantilever);
//  - a part carries what lies on it and is screwed to it where it has its own way to what stands, not through that part
//    and not by hanging on what lies on it, and is held without it: a post standing on a block screwed to a rail carries
//    the board screwed down into it, though the board also lies on rails and counts as nearer;
//  - a batten held at one corner only is not held without the batten whose end meets its other corner: two battens that
//    meet at a corner are still decided by their distance (tests/unit/sim-order.test.mjs, the plinth frame);
//  - the suggested assembly order reads the same carriers.
// Invented frames of a "Musterregal": posts, rails, battens, a sheet, a board.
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
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const screws = (quantity = 2, length = 80) => [{ id: 's', type: 'wood_screw', diameter: 5, length, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, fasteners = screws(), extra = {}) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners, ...extra })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const reasons = (r) => (r.unsure ?? []).map((u) => u.reason)
const post = (id, x, z, h = 700) => board(id, 60, h, 60, [x, 0, z], { grainDirection: 'height' })
/** status, utilisation (‰) and load (N/10) of every part: what must not depend on the order of the file */
const ratings = (s) => Object.fromEntries([...s.results].map(([id, r]) => [id, [r.status, Math.round(r.uMax * 1000), Math.round(r.totalLoadN / 10)]]))
/** the same model with its parts and joints stored the other way round, and A and B of every joint swapped */
const turned = (boards, joints) => [[...boards].reverse(), [...joints].reverse().map((j) => ({ ...j, boardA: j.boardB, boardB: j.boardA,
  ...(j.fastenFrom ? { fastenFrom: j.fastenFrom === 'a' ? 'b' : 'a' } : {}) }))]

/**
 * A front rail 1000 × 60 × 40 lapped onto the fronts of two posts and screwed to them (it hangs on its screws), a back post,
 * and a cross batten 40 × 60 × 600 with `kg` from the back post to the middle of the front rail's back face, screwed to both
 */
function lapped(kg = 40) {
  const boards = [post('pL', 0, 0), post('pR', 940, 0), board('front', 1000, 60, 40, [0, 500, 60], { grainDirection: 'width' }),
    post('back', 470, -600), board('cross', 40, 60, 600, [480, 500, -540], { grainDirection: 'depth', loadKg: kg })]
  const joints = [joint('front', 'pL'), joint('front', 'pR'), joint('back', 'cross'), joint('cross', 'front')]
  return { boards, joints }
}

test('0404: the end of a batten screwed to a rail lapped onto two posts is carried by the rail, not the rail by the batten', () => {
  const { boards, joints } = lapped(150)
  const s = run(boards, joints)
  const cross = s.results.get('cross'), front = s.results.get('front')
  // before: the cross batten counted as standing (it rests steadily on the back post and the rail), the rail as one joint
  // away: the rail hung on the batten's end, the batten was a cantilever of 600 mm from the back post, critical (143 %),
  // and the rail and its posts were rated without its load (0.1 %, 1 kg)
  assert.equal(cross.cantilever, false)
  assert.deepEqual(reasons(cross), [])
  assert.ok(Math.abs(kgTo(cross, 'front') - kgTo(cross, 'back')) < 1 && kgTo(cross, 'front') > 70, `${kgTo(cross, 'front').toFixed(1)} / ${kgTo(cross, 'back').toFixed(1)} kg`)
  assert.ok(Math.abs(kgTo(front, 'cross')) < 0.05, 'the rail hands the batten nothing')
  assert.ok(kgTo(front, 'pL') > 35 && kgTo(front, 'pR') > 35)
  // the same as a rail that sits between its posts: the same batten, the rail with the same load
  assert.ok(Math.abs(front.totalLoadN / 9.81 - 76.3) < 1, `${(front.totalLoadN / 9.81).toFixed(1)} kg`)
  assert.deepEqual([s.critical, s.unsupported], [0, 0])
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
  // in any order of the file (decision 0009)
  assert.deepEqual(ratings(run(...turned(boards, joints))), ratings(s))
})

/** Two posts 60 × 700 × 60, 940 apart; a rail 60 × 60 with 60 kg between them; at the first post a sheet `t` thick between
 *  the post and the rail's end, the rail screwed through the post and the sheet (a joint through a third part, decision
 *  0123); `byHand`: the same joints drawn post–sheet and sheet–rail */
function throughSheet(t, byHand = false) {
  const boards = [post('p1', 0, 0), post('p2', 940, 0), board('sheet', t, 400, 60, [60, 300, 0], { materialId: t < 10 ? 'hdf' : 'multiplex-birke', role: 'visible' }),
    board('rail', 880 - t, 60, 60, [60 + t, 500, 0], { grainDirection: 'width', loadKg: 60 })]
  const through = (a, b) => joint(a, b, screws(2, 120), { fastenFrom: 'a' })
  const joints = byHand ? [joint('p1', 'sheet'), joint('sheet', 'rail'), through('p2', 'rail')] : [through('p1', 'rail'), through('p2', 'rail')]
  return { boards, joints }
}

test('0404: a rail screwed through a sheet into a post is carried at that end by the sheet, also where the sheet is too thin to hold an end alone', () => {
  for (const [t, byHand] of [[6, false], [18, false], [6, true]]) {
    const { boards, joints } = throughSheet(t, byHand)
    const s = run(boards, joints)
    const rail = s.results.get('rail'), sheet = s.results.get('sheet')
    // before: the sheet hung on the rail's end (6 mm: the two were equally far from what stands and carried nothing for each
    // other), and the rail hung on the other post alone as a cantilever of 874 mm, warning, 54 %
    assert.equal(rail.cantilever, false, `${t} mm`)
    assert.deepEqual(reasons(rail), [], `${t} mm`)
    assert.ok(kgTo(rail, 'sheet') > 25 && kgTo(rail, 'p2') > 25, `${t} mm: ${kgTo(rail, 'sheet').toFixed(1)} / ${kgTo(rail, 'p2').toFixed(1)} kg`)
    assert.ok(kgTo(sheet, 'p1') > 25, `${t} mm: the sheet hands ${kgTo(sheet, 'p1').toFixed(1)} kg to its post`)
    assert.equal(rail.status, 'ok', `${t} mm`)
    assert.deepEqual(ratings(run(...turned(boards, joints))), ratings(s), `${t} mm, the other order`)
  }
})

/**
 * A plywood board 580 × 24 × 100 with 30 kg, lying on rail B (on two posts of its own) at one end, on a post near the other
 * end, and on the near end of rail A, which lies on a post at its far end only and is screwed up into the board. The post
 * stands on a block screwed to the back of a low rail on two short posts (its way to the floor goes through a joint). The
 * board is screwed to rail A, rail B and down into the post (`postScrewed`)
 */
function onBlock(postScrewed = true) {
  const sq = (id, x, y, z, h) => board(id, 60, h, 60, [x, y, z], { grainDirection: 'height' })
  const boards = [
    board('railL', 580, 60, 60, [0, 240, 80], { grainDirection: 'width' }), sq('pL1', 0, 0, 80, 240), sq('pL2', 520, 0, 80, 240),
    board('block', 60, 60, 60, [80, 240, 20], { grainDirection: 'height' }), sq('post', 80, 300, 20, 400),
    board('board', 580, 24, 100, [0, 700, 0], { materialId: 'multiplex-birke', role: 'carcass', grainDirection: 'width', loadKg: 30 }),
    board('railB', 60, 60, 600, [520, 640, -250], { grainDirection: 'depth' }), sq('pB1', 520, 0, -250, 640), sq('pB2', 520, 0, 290, 640),
    board('railA', 60, 60, 600, [0, 640, 0], { grainDirection: 'depth' }), sq('pAfar', 0, 0, 540, 640)
  ]
  const joints = [joint('block', 'railL', screws(2, 100)), joint('board', 'railA', screws(2, 60)), joint('board', 'railB', screws(2, 60)),
    ...(postScrewed ? [joint('board', 'post', screws(2, 60))] : [])]
  return { boards, joints }
}

test('0404: a post on a screwed block carries the board screwed down into it, though the board counts as nearer to what stands', () => {
  const { boards, joints } = onBlock()
  const s = run(boards, joints)
  const b = s.results.get('board'), p = s.results.get('post')
  // before: the post hung on the board (its way to the floor goes through the block's joint, the board rests steadily on
  // rail B), the board kept rail B alone, a cantilever of 520 mm, critical (35 %, 8.3 mm of 3.5 mm), and rail B read
  // "no adequate support" with the whole load stuck in it
  assert.equal(b.cantilever, false)
  assert.ok(kgTo(b, 'post') > 15 && kgTo(b, 'railB') > 8, `${kgTo(b, 'post').toFixed(1)} / ${kgTo(b, 'railB').toFixed(1)} kg`)
  assert.ok(Math.abs(kgTo(p, 'board')) < 0.05, 'the post hands nothing up into the board')
  assert.ok(kgTo(s.results.get('block'), 'railL') > 15)
  assert.deepEqual([s.critical, s.unsupported], [0, 0])
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
  // the same as the board only resting on the post: the screws change nothing of who carries whom
  const loose = run(...Object.values(onBlock(false)))
  assert.ok(Math.abs(kgTo(loose.results.get('board'), 'post') - kgTo(b, 'post')) < 0.5)
  assert.deepEqual(ratings(run(...turned(boards, joints))), ratings(s))
})

test('0404: a part does not carry by hanging on what lies on it', () => {
  // as above without the post: rail A's near end hangs on a short post that hangs from the board, which lies on rail A.
  // Neither carries the board there: the board's end has nothing under it, as before
  const hanger = board('hanger', 60, 200, 60, [60, 500, 20], { grainDirection: 'height' })
  const { boards } = onBlock()
  const keep = boards.filter((x) => ['board', 'railB', 'pB1', 'pB2', 'railA', 'pAfar'].includes(x.id))
  const s = run([...keep, hanger], [joint('board', 'hanger', screws(2, 60)), joint('railA', 'hanger', screws(2, 80)), joint('board', 'railB', screws(2, 60))])
  assert.equal(s.results.get('railA').status, 'unsupported')
  assert.ok(s.results.get('board').loadPath, 'the board says that its load does not reach the floor')
})

test('0404: the suggested order puts the sheet a rail\'s end is screwed through before the rail', async () => {
  const { supportGraph } = await import('../../src/renderer/src/utils/assemblySteps.ts')
  const { boards, joints } = throughSheet(6)
  const project = { id: 'p', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards, joints }], customHardware: [] }
  const g = supportGraph(project)
  // before: the rail waited for the second post only, and the sheet was suggested after the rail screwed through it
  assert.ok(g.carriers.get('rail').has('sheet'), JSON.stringify([...g.carriers.get('rail')]))
  assert.ok(!g.carriers.get('sheet').has('rail'))
})
