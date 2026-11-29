// "Can it be put in?", first stage of the backlog: a part that passes through a cutout closed all round. The insertion
// paths (utils/insertionPaths, decision 0141) answer it per step: a closed hole has no open side, so the part with the
// hole goes on only along the part that passes through it, and only while nothing closes that way. This pins it with
// known answers on an invented shelf unit "Musterregal": a post between a bottom and a top, and a shelf with a closed
// hole around the post.
//  - bottom, post and top first, the shelf last: no way is free — said as blocked, with the step that closed it;
//  - the shelf before the top: it goes on from above, over the post;
//  - the post after the shelf: it goes in from above, through the hole;
//  - the same shelf with a notch open to the front instead of a hole comes in from the back (its open side leading)
//    even when the top is on.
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
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { projectCollisions } = await import('../../src/renderer/src/utils/collision.ts')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const bottom = board('boden', 600, 18, 300, [0, 0, 0])
const top = board('deckel', 600, 18, 300, [0, 718, 0])
const post = board('pfosten', 40, 700, 40, [280, 18, 130])
// a hole 44 × 44 around the post, 2 mm of air on every side; or a notch from the post to the front edge
const hole = { id: 'k', x: 278, z: 128, width: 44, depth: 44 }
const notch = { id: 'k', x: 278, z: 128, width: 44, depth: 172 }
const shelf = (cutout) => board('fach', 600, 18, 300, [0, 300, 0], { cutouts: [cutout] })
const project = (boards, steps) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
})
const of = (p, id) => insertionPaths(p).find((x) => x.id === id)

test('a post in a closed hole is no collision, and the shelf cannot go on once the top is there', () => {
  const boards = [bottom, top, post, shelf(hole)]
  assert.deepEqual(projectCollisions({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }] }), [], 'the hole frees the post')
  const late = of(project(boards, [['boden', 'pfosten', 'deckel'], ['fach']]), 'fach')
  assert.equal(late.state, 'blocked')
  assert.equal(late.ways.top.state, 'blocked')
  assert.deepEqual(late.ways.top.by.map((b) => b.id), ['deckel'])
  // sideways the post is in the way: a closed hole has no open side
  for (const way of ['front', 'back', 'left', 'right']) assert.ok(late.ways[way].by.some((b) => b.id === 'pfosten'), way)
  assert.equal(late.closedAt, 0)
})

test('before the top it goes on from above, over the post; the post may also come last, through the hole', () => {
  const boards = [bottom, top, post, shelf(hole)]
  const early = of(project(boards, [['boden', 'pfosten'], ['fach'], ['deckel']]), 'fach')
  assert.equal(early.state, 'free')
  assert.equal(early.ways.top.state, 'free')
  assert.equal(early.ways.front.state, 'blocked')
  const postLast = of(project(boards, [['boden', 'fach'], ['pfosten'], ['deckel']]), 'pfosten')
  assert.equal(postLast.ways.top.state, 'free', 'through the hole')
  assert.equal(postLast.ways.front.state, 'blocked', 'the shelf is in the way')
})

test('a notch open to the front lets the shelf in from the back, whatever stands above', () => {
  const open = of(project([bottom, top, post, shelf(notch)], [['boden', 'pfosten', 'deckel'], ['fach']]), 'fach')
  assert.equal(open.state, 'free')
  assert.equal(open.ways.back.state, 'free', 'it comes from the back, the open side of its notch leading')
  assert.equal(open.ways.front.state, 'blocked', 'from the front the post meets the closed end of the notch')
})
