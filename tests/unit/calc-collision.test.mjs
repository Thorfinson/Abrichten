// Guards utils/collision.ts: a back panel sitting in the grooves of the parts it is joined to by a dado/rabbet
// joint is not a collision. The groove is the one the outputs cut (utils/machining jointGroove): in the joint's
// host (boardA), as deep as the let-in part reaches in. Through the host it is a collision; where the depth is not
// known (a part turned at an angle) or the groove fits only in the other part, the answer is unknown, neither a
// collision nor clear (decision 0100).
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
const { detectCollisions3D, detectCollisionsAndUnknowns, projectCollisions, projectCollisionUnknowns } = await import('../../src/renderer/src/utils/collision.ts')
const { jointGroove, isBuilt } = await import('../../src/renderer/src/utils/machining.ts')

const board = (id, w, h, d, pos) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff'
})
const joint = (type, a, b) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })

// 600 × 720 × 570 carcass, 18 mm, 6 mm back 8 mm deep in grooves 6 mm from the back edge
const side = board('side', 18, 720, 570, [0, 0, 0])
const bottom = board('bottom', 564, 18, 570, [18, 0, 0])
const back = board('back', 580, 700, 6, [10, 10, 558])

test('a grooved back overlaps the parts it sits in', () => {
  assert.equal(detectCollisions3D([side, bottom, back]).length, 2)
})

test('dado joints make the groove overlap intended', () => {
  // the host first (boardA), as the joint dialog and the carcass generator make it: the groove is cut there
  const joints = [joint('dado', 'side', 'back'), joint('rabbet', 'bottom', 'back')]
  assert.deepEqual(detectCollisionsAndUnknowns([side, bottom, back], joints), { collisions: [], unknowns: [] })
  // a butt joint does not excuse the overlap
  assert.equal(detectCollisions3D([side, bottom, back], [joint('butt', 'side', 'back')]).length, 2)
})

test('the groove is as deep as the outputs cut it, not half the thickness (E28)', () => {
  // 15 mm into the 18 mm side: the shop drawing, the cut list and the DXF cut a groove 15 mm deep there, so the
  // overlap is that groove (the half-thickness rule called it a collision, which no output said)
  const deep = board('back', 594, 700, 6, [3, 10, 558])
  const g = jointGroove(side, deep, { id: 'j', type: 'dado' }, 1)
  assert.ok(isBuilt(g))
  assert.equal(g.t1 - g.t0, 15)
  assert.deepEqual(detectCollisionsAndUnknowns([side, deep], [joint('dado', 'side', 'back')]), { collisions: [], unknowns: [] })
  // through the side: no groove can take it, a collision
  const through = board('back', 600, 700, 6, [-2, 10, 558])
  assert.equal(detectCollisions3D([side, through], [joint('dado', 'side', 'back')]).length, 1)
  assert.equal(isBuilt(jointGroove(side, through, { id: 'j', type: 'dado' }, 1)), false)
})

test('a groove that would fit only in the let-in part is unknown, neither a collision nor clear', () => {
  // the joint names the back as the host: the outputs cut nothing into the side, and the back cannot take a
  // groove through its whole thickness; the side could. Said apart, so it is neither excused nor a false collision
  const r = detectCollisionsAndUnknowns([side, back], [joint('dado', 'back', 'side')])
  assert.deepEqual(r.collisions, [])
  assert.deepEqual(r.unknowns.map((u) => [u.reason, u.jointId]), [['otherHost', 'back-side']])
  // the old test case: 15 mm into the side under the reversed joint, unknown as well, not clear
  const deep = board('back', 594, 700, 6, [3, 10, 558])
  assert.deepEqual(detectCollisionsAndUnknowns([side, deep], [joint('dado', 'back', 'side')]).unknowns.map((u) => u.reason), ['otherHost'])
})

test('a part turned at an angle: the groove depth is not known, so the overlap is unknown', () => {
  const turned = { ...back, rotation: { x: 1, y: 0, z: 0 } }
  const r = detectCollisionsAndUnknowns([side, turned], [joint('dado', 'side', 'back')])
  assert.deepEqual(r.collisions, [])
  assert.deepEqual(r.unknowns.map((u) => u.reason), ['turned'])
  // without a groove joint the same overlap is a collision, turned or not
  assert.equal(detectCollisions3D([side, turned]).length, 1)
})

test('the collision check excuses exactly the grooves the outputs build', () => {
  // the back moved step by step into and through the side: excused exactly where jointGroove builds a groove
  for (let x = -4; x <= 17; x += 1) {
    const b = board('back', 580, 700, 6, [x, 10, 558])
    const r = detectCollisionsAndUnknowns([side, b], [joint('dado', 'side', 'back')])
    const g = jointGroove(side, b, { id: 'j', type: 'dado' }, 1)
    const clear = r.collisions.length === 0 && r.unknowns.length === 0
    assert.equal(clear, isBuilt(g) || g.problems.includes('noDepth'), `back at x = ${x}`)
    assert.equal(r.unknowns.length, 0, `back at x = ${x}`)
  }
})

test('the project asks once: collisions and the unknown ones of the parts that count', () => {
  const project = { assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [side, back], joints: [joint('dado', 'back', 'side')] }] }
  assert.deepEqual(projectCollisions(project), [])
  assert.equal(projectCollisionUnknowns(project).length, 1)
  assert.equal(projectCollisionUnknowns({ assemblies: [{ ...project.assemblies[0], visible: false }] }).length, 0)
})

test('boards that only touch through float dust do not collide; a real overlap does', () => {
  // 1435 + 52.3 ends a hair past 1487.3, where the next board starts (found by a random search)
  const left = board('left', 52.3, 70, 15, [1435, 0, 0])
  const right = board('right', 13.5, 70, 15, [1487.3, 0, 0])
  assert.deepEqual(detectCollisions3D([left, right]), [])
  const into = board('into', 13.5, 70, 15, [1487.3 - 0.5, 0, 0])
  assert.equal(detectCollisions3D([left, into]).length, 1)
})
