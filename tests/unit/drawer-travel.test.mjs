// The pulled-out check (spec 04). Before, collisions were looked for in the closed state only: a drawer that runs
// into a post in front of the cabinet when it is pulled out, or into the back panel when push-to-open presses it in,
// showed no collision. Now utils/drawerTravel moves the drawer along its travel and asks the one collision rule
// (utils/collision detectCollisions3D) at positions closer together than its thinnest part, so nothing is passed
// over; at 0 travel the answer is today's collisions. Two checks: in use (every part) and during assembly (only
// what is installed up to the drawer's step). Invented cabinet "Musterregal", invented sizes.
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
const travel = await import('../../src/renderer/src/utils/drawerTravel.ts')
const { projectCollisions } = await import('../../src/renderer/src/utils/collision.ts')
const { drawerBoxParts } = await import('../../src/renderer/src/utils/drawerBox.ts')

const board = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z },
  rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const runner = (pushGapMm) => ({ id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, nominalLengthMm: 450,
  ...(pushGapMm !== undefined ? { drawerBox: { pushGapMm } } : {}) })

/** A carcass 600 wide with a back panel at z 30–38, a drawer box (z 40–540) with its front (z 540–559), and a post
 *  standing in front of the cabinet at z 700–740. */
function project({ pushGapMm, steps } = {}) {
  const box = drawerBoxParts(540, 120, 500, { x: 30, y: 50, z: 40 }).map((p) => board(`box-${p.key}`, p.width, p.height, p.depth, p.position.x, p.position.y, p.position.z,
    { role: 'drawer', ...(p.key === 'bottom' ? { hardware: [{ hardwareId: 'ms', quantity: 1 }] } : {}) }))
  return {
    id: 'p', name: 'Musterregal', customHardware: [runner(pushGapMm)],
    ...(steps ? { assemblySteps: steps } : {}),
    assemblies: [
      { id: 'carcass', name: 'Musterregal', visible: true, joints: [], boards: [
        board('side-l', 18, 720, 560, 0, 0, 0), board('side-r', 18, 720, 560, 582, 0, 0),
        board('bottom', 564, 18, 560, 18, 0, 0), board('back', 564, 680, 8, 18, 20, 30)
      ] },
      { id: 'drawer', name: 'Schubkasten', visible: true, joints: [], boards: [...box, board('front', 560, 130, 19, 20, 45, 540, { role: 'visible' })] },
      { id: 'room', name: 'Pfosten', visible: true, joints: [], boards: [board('post', 40, 700, 40, 200, 0, 700)] }
    ]
  }
}
const drawerIds = (p) => p.assemblies.find((a) => a.id === 'drawer').boards.map((b) => b.id)

test('a collision only when pulled out: closed nothing, pulled out the post', () => {
  const p = project()
  assert.deepEqual(projectCollisions(p), [], 'closed, nothing collides')
  const motion = travel.drawerMotion(p, drawerIds(p))
  assert.equal(motion.axis, '+z', 'pulled towards the front, the box part with the runner says so')
  assert.equal(motion.runner.nominalLengthMm, 450)
  assert.equal(motion.lengthMm, 519)
  const check = travel.pulledOutCheck(p, motion, 450)
  assert.deepEqual(check.closed, [])
  const post = check.hits.filter((h) => h.otherId === 'post')
  assert.ok(post.length > 0, JSON.stringify(check.hits))
  const first = Math.min(...post.map((h) => h.atMm))
  // the front reaches the post after 700 − 559 = 141 mm; the positions are less than a thinnest part apart
  assert.ok(first > 141 && first <= 141 + check.stepMm, `first hit at ${first}, step ${check.stepMm}`)
  assert.ok(check.stepMm < 16, 'closer than the 16 mm box front, so no part is passed over')
  assert.deepEqual(check.hits.filter((h) => h.otherId !== 'post'), [], 'nothing else in the way')
  // not far enough out: nothing
  assert.deepEqual(travel.pulledOutCheck(p, motion, 100).hits, [])
})

test('at 0 travel the result equals today\'s collisions', () => {
  const p = project()
  // a shelf pushed into the box so that something collides when closed
  p.assemblies[0].boards.push(board('shelf', 564, 18, 300, 18, 100, 100))
  const today = projectCollisions(p)
  assert.ok(today.length > 0)
  assert.deepEqual(travel.shiftedCollisions(p, drawerIds(p), { x: 0, y: 0, z: 0 }), today)
  const check = travel.pulledOutCheck(p, travel.drawerMotion(p, drawerIds(p)), 0)
  const mine = today.filter((c) => drawerIds(p).includes(c.boardIdA) !== drawerIds(p).includes(c.boardIdB))
  assert.equal(check.closed.length, mine.length, 'what the drawer hits when closed is today\'s list')
  assert.deepEqual(check.hits, [])
})

test('push-to-open presses the drawer in by its gap: then it meets the back panel', () => {
  // box back at z 40, back panel up to z 38: 2 mm free
  const without = project()
  assert.deepEqual(travel.pulledOutCheck(without, travel.drawerMotion(without, drawerIds(without)), 100).hits, [])
  const withGap = project({ pushGapMm: 3 })
  const check = travel.pulledOutCheck(withGap, travel.drawerMotion(withGap, drawerIds(withGap)), 100)
  assert.equal(check.fromMm, -3)
  // the box's back and its two sides (they run the full depth) meet the back panel, pressed in by 3 mm
  assert.deepEqual(check.hits.map((h) => [h.movingId, h.otherId, h.atMm]).sort(), [['box-back', 'back', -3], ['box-sideLeft', 'back', -3], ['box-sideRight', 'back', -3]])
})

test('during assembly only what is installed up to the drawer\'s step is in the way, and only its parts by then move', () => {
  const carcass = ['side-l', 'side-r', 'bottom', 'back']
  const steps = [
    { id: 's1', title: 'Korpus', boardIds: carcass },
    { id: 's2', title: 'Schubkasten', boardIds: drawerIds(project()).filter((id) => id !== 'front') },
    { id: 's3', title: 'Front und Pfosten', boardIds: ['front', 'post'] }
  ]
  const p = project({ steps })
  const motion = travel.drawerMotion(p, drawerIds(p))
  assert.ok(travel.pulledOutCheck(p, motion, 450).hits.some((h) => h.otherId === 'post'), 'in use the post is in the way')
  const put = travel.insertionCheck(p, motion, 450)
  assert.equal(put.step, 1)
  assert.ok(!put.moving.includes('front'), 'the front comes later')
  assert.deepEqual(put.check.hits, [], 'when the box goes in, the post is not there yet')
  assert.equal(travel.insertionCheck(project(), motion, 450), null, 'no steps: no assembly order to check against')
})

test('the direction turns with the drawer; a part turned at an angle gives none', () => {
  assert.equal(travel.depthAxisOf(board('a', 10, 10, 10, 0, 0, 0)), '+z')
  assert.equal(travel.depthAxisOf(board('a', 10, 10, 10, 0, 0, 0, { rotation: { x: 0, y: 90, z: 0 } })), '+x')
  assert.equal(travel.depthAxisOf(board('a', 10, 10, 10, 0, 0, 0, { rotation: { x: 0, y: -90, z: 0 } })), '-x')
  assert.equal(travel.depthAxisOf(board('a', 10, 10, 10, 0, 0, 0, { rotation: { x: 0, y: 30, z: 0 } })), null)
  assert.equal(travel.depthAxisOf(board('a', 10, 10, 10, 0, 0, 0, { rotation: { x: 90, y: 0, z: 0 } })), null)
  const p = project()
  const motion = { ...travel.drawerMotion(p, drawerIds(p)), axis: null }
  assert.equal(travel.travelCheck(p, motion, 450), null, 'without a direction nothing is checked, nothing is said to be free')
})
