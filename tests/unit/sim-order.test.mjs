// A part's rating does not move with the order its parts are stored or processed in, nor with parts that share no load
// path with it (decision 0009), and what bears on the top of a standing board is its whole load there over the whole
// contact, not one node's piece (decision 0195, S52). Invented: a plinth frame of battens on edge under a sill, a cross
// batten, a post and a tall panel ("Sockelrahmen"), and a shelf unit "Regal" standing apart.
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

test('the same parts stored in another order give the same ratings, numbers and loads', () => {
  const { boards, joints } = plinthFrame()
  const ids = boards.map((b) => b.id)
  const forward = ratings(run(boards, joints), ids)
  assert.deepEqual(ratings(run([...boards].reverse(), [...joints].reverse()), ids), forward)
  // …and with the two parts of every joint swapped
  assert.deepEqual(ratings(run(boards, joints.map((j) => ({ ...j, boardA: j.boardB, boardB: j.boardA }))), ids), forward)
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
