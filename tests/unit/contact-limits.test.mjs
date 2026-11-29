// Two touching limits, one per question (S9, decision 0160): the collision check asks whether the workshop would cut a
// part too big (an overlap above 0.01 mm), the statics whether a contact carries (0.5 mm is rounding, 5 mm explained air,
// a groove deeper than 1 mm holds). They are a deliberate pair. Where they must agree they do, swept here with an invented
// shelf between two side panels:
//  - an end the collision check reports reaching into a side holds nothing in the statics, unless a groove excuses it;
//  - a groove the statics holds by is excused by the collision check;
//  - a groove the collision check cannot place (the let-in part entered as the host) holds nothing in the statics.
// And where they differ on purpose: a part drawn 0.3 mm into the part below is a collision and still rests on it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { srcPath } from './src-paths.mjs'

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
const { detectCollisionsAndUnknowns, TOUCH_MM } = await import('../../src/renderer/src/utils/collision.ts')

const board = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })
const joint = (type, a, b) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })

/** A 19 mm shelf between two 18 mm side panels, reaching `o` mm into each (negative: a gap) */
const cabinet = (o) => [
  board('left', 0, 18, 0, 720, 0, 300), board('right', 582, 600, 0, 720, 0, 300),
  board('shelf', 18 - o, 582 + o, 340, 359, 0, 300)
]
const statics = (boards, joints) => {
  sim.clearStaticCache()
  return sim.simulateStatics(boards, { payloadKg: 10, joints })
}
/** The collision check's verdict on the shelf and the left side: a collision, not known, or clear */
const verdict = (boards, joints) => {
  const { collisions, unknowns } = detectCollisionsAndUnknowns(boards, joints)
  const pair = (x) => [x.boardIdA, x.boardIdB].sort().join('|') === 'left|shelf'
  if (collisions.some(pair)) return 'collision'
  return unknowns.some(pair) ? 'unknown' : 'clear'
}
/** The shelf holds at the left side: a support of it there */
const holdsAtLeft = (s) => (s.results.get('shelf').reactions ?? []).some((r) => r.to === 'left') && s.results.get('shelf').status !== 'unsupported'

const OVERLAPS = [-0.4, 0, 0.005, 0.02, 0.3, 0.5, 0.9, 1.0, 1.1, 1.5, 3, 6, 9]

test('the pair of limits: the collision check reports less than the statics rounds, and the drilling rules touch as the statics does', () => {
  assert.ok(TOUCH_MM < sim.CONTACT_LIMITS.touchMm, 'every overlap the statics rounds away beyond 0.01 mm is still a collision')
  assert.deepEqual(sim.CONTACT_LIMITS, { touchMm: 0.5, explainedMm: 5, grooveMm: 1, lookInMm: 25, runnerMm: 30, floorMm: 0.5 })
  // the drilling list and the way of a fastener through a third part keep their own constant: it must be the statics' one
  for (const file of ['utils/drillings.ts', 'utils/fastenerPath.ts']) {
    const src = readFileSync(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')
    const m = /const TOUCH_MM = ([\d.]+)/.exec(src)
    assert.ok(m, `${file} names its touching limit`)
    assert.equal(Number(m[1]), sim.CONTACT_LIMITS.touchMm, `${file} touches as the statics does`)
  }
})

test('no joint: an end the collision check reports in a side holds nothing in the statics', () => {
  for (const o of OVERLAPS) {
    const b = cabinet(o)
    const v = verdict(b, [])
    const s = statics(b, [])
    if (v === 'collision') {
      assert.ok(!holdsAtLeft(s), `${o} mm into the side: a collision, and no support`)
      assert.ok((s.results.get('shelf').unproven ?? []).some((u) => u.by === 'left' && (u.kind === 'overlap' || u.kind === 'end')), `${o} mm: the contact is reported`)
    }
    // an end that only touches or reaches in without a joint is never a support, whatever the collision check says
    assert.ok(!holdsAtLeft(s), `${o} mm: no joint, no support`)
  }
})

test('a dado with the side as host: where the statics holds by the groove, the collision check excuses it', () => {
  for (const o of OVERLAPS) {
    const b = cabinet(o)
    const joints = [joint('dado', 'left', 'shelf'), joint('dado', 'right', 'shelf')]
    const v = verdict(b, joints)
    const s = statics(b, joints)
    if (holdsAtLeft(s)) assert.equal(v, 'clear', `${o} mm: held by the groove, so the groove is excused`)
    // deeper than 1 mm the groove holds, and the outputs cut it
    if (o > sim.CONTACT_LIMITS.grooveMm) assert.ok(holdsAtLeft(s) && v === 'clear', `${o} mm: a groove the outputs cut holds (${v})`)
    // a groove of 1 mm or less is cut and excused, but holds nothing: the statics is the stricter one there
    if (o > TOUCH_MM && o <= sim.CONTACT_LIMITS.grooveMm) assert.ok(!holdsAtLeft(s) && v === 'clear', `${o} mm: excused, not held`)
  }
})

test('a dado entered the wrong way round (the shelf as host): the statics holds nothing, the collision check never says clear', () => {
  for (const o of OVERLAPS.filter((x) => x > 1)) {
    const b = cabinet(o)
    const joints = [joint('dado', 'shelf', 'left'), joint('dado', 'shelf', 'right')]
    const v = verdict(b, joints)
    const s = statics(b, joints)
    assert.ok(!holdsAtLeft(s), `${o} mm: no groove the outputs cut, no support`)
    assert.notEqual(v, 'clear', `${o} mm: the collision check cannot place the groove either`)
  }
})

test('where they differ on purpose: a part drawn 0.3 mm into the one below is a collision and still rests on it', () => {
  const rest = (gap) => [board('bottom', 0, 600, 0, 19, 0, 300), board('box', 100, 300, 19 + gap, 219 + gap, 50, 250, { materialId: 'fichte' })]
  for (const [gap, collides, rests] of [[-0.3, true, true], [-3, true, true], [0, false, true], [0.3, false, true], [0.6, false, false]]) {
    const b = rest(gap)
    const { collisions } = detectCollisionsAndUnknowns(b, [])
    assert.equal(collisions.length > 0, collides, `${gap} mm: collision`)
    const s = statics(b, [])
    assert.equal((s.results.get('box')?.reactions ?? []).some((r) => r.to === 'bottom'), rests, `${gap} mm: rests on the bottom`)
  }
})
