// A part turned at an angle (decision 0309, S48): its contacts are those of its real box, and it is not rated from its
// bounding box, which is larger than it: "not checked", its load handed on to what it touches. What rests on it or hangs
// on it says that the contact is taken as that box. Invented data: a "Musterregal" frame with a knee brace and a diagonal.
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
const { notCheckedText, unsureText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { boxGap, orientedBox, turnedGap } = await import('../../src/renderer/src/utils/orientedBox.ts')
const { readFileSync } = await import('node:fs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 100, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
const run = (boards, joints, payloadKg = 0) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints }) }

test('the gap between two boxes by their separating axes: apart, touching at a corner, reaching in', () => {
  const a = board('a', 100, 100, 400, [0, 0, 0]), b = board('b', 100, 100, 100, [110, 0, 0])
  assert.ok(Math.abs(boxGap(orientedBox(a), orientedBox(b)) - 10) < 1e-9)
  assert.equal(turnedGap(a, b), 0, 'neither is turned: the bounding boxes stand')
  // a bar 300 × 40 turned 45° about y, its corner (at z = 50 + 130 · √½) on the face x = 100 of a: it touches
  const c = Math.SQRT1_2, L = 300, t = 40
  const corner = 100 + (L / 2) * c + (t / 2) * c
  const bar = board('bar', L, 40, t, [corner - L / 2, 0, 50 - t / 2], { rotation: { x: 0, y: 45, z: 0 } })
  assert.ok(Math.abs(boxGap(orientedBox(a), orientedBox(bar))) < 1e-6, `${boxGap(orientedBox(a), orientedBox(bar))}`)
  const into = { ...bar, position: { ...bar.position, x: bar.position.x - 5 } }
  assert.ok(boxGap(orientedBox(a), orientedBox(into)) < -3)
})

/** Two beams on posts meeting at a corner in plan, a knee brace at 45° between them, a board lying on the beams and the brace */
function corner() {
  const H = 700, c = Math.SQRT1_2, L = 280, t = 36, h = 56
  // the brace's centre on the diagonal of the corner, the corners of its ends on the beams' inner faces (x = 36, z = 36)
  const reach = (L / 2) * c + (t / 2) * c, centre = 36 + reach
  const posts = [board('postC', 36, H, 36, [0, 0, 0], { grainDirection: 'height' }), board('postX', 36, H, 36, [764, 0, 0], { grainDirection: 'height' }), board('postZ', 36, H, 36, [0, 0, 764], { grainDirection: 'height' })]
  const beamX = board('beamX', 800, h, 36, [0, H, 0], { grainDirection: 'width' }), beamZ = board('beamZ', 36, h, 764, [0, H, 36], { grainDirection: 'depth' })
  const brace = board('brace', L, h, t, [centre - L / 2, H, centre - t / 2], { grainDirection: 'width', rotation: { x: 0, y: -45, z: 0 } })
  const top = board('top', 400, 19, 400, [0, H + h, 0], { materialId: 'multiplex-birke', role: 'worktop' })
  const joints = [joint('beamX', 'postC'), joint('beamX', 'postX'), joint('beamZ', 'postC'), joint('beamZ', 'postZ'), joint('beamZ', 'beamX'),
    joint('brace', 'beamX'), joint('brace', 'beamZ'), joint('top', 'beamX'), joint('top', 'beamZ')]
  return run([...posts, beamX, beamZ, brace, top], joints, 25)
}

test('a knee brace at 45° is not rated from its bounding box: not checked, its load handed to the beams it touches', () => {
  const s = corner()
  const brace = s.results.get('brace')
  assert.equal(brace.status, 'notChecked')
  assert.deepEqual(brace.notChecked, { reason: 'turned' })
  assert.match(notCheckedText(brace, en), /turned by other than 90°/)
  // what it carries goes on, none of it is lost
  const handed = brace.reactions.reduce((sum, r) => sum + r.F, 0)
  assert.ok(Math.abs(handed - brace.totalLoadN) < 0.01 && brace.reactions.every((r) => r.to === 'beamX' || r.to === 'beamZ'), JSON.stringify(brace.reactions))
  // the top lying on it says that that contact is the brace's bounding box
  const top = s.results.get('top')
  const on = (top.unsure ?? []).filter((u) => u.reason === 'schief')
  assert.deepEqual(on.map((u) => u.withId), ['brace'])
  assert.match(unsureText(on[0], en, (id) => id), /rests on or is held by brace, which is turned at an angle/)
  const b = s.balance
  assert.ok(Math.abs(b.inN - b.floorN - b.wallN - b.droppedN - b.stuckN) < 0.5 && Math.abs(b.stuckN) < 0.5, JSON.stringify(b))
})

test('a beam over a diagonal rests on it only where the corner of the diagonal reaches it, not on its bounding box', () => {
  // a beam 760 long with 30 kg on two posts 640 apart; a diagonal at 38° screwed to the two posts only, its upper corner
  // just under the beam, 25 mm from the right post: its bounding box reaches the beam's underside over the whole span
  // (S48: before, the beam "rested" on that box over its span, span 0, sag 0, ok 0 %)
  const H = 600, t = 40, angle = 38, c = Math.cos((angle * Math.PI) / 180), sn = Math.sin((angle * Math.PI) / 180)
  const length = (640 - t * sn) / c, cx = 380, cy = H - (length / 2) * sn - (t / 2) * c
  const diag = board('diag', length, t, 40, [cx - length / 2, cy - t / 2, 10], { grainDirection: 'width', rotation: { x: 0, y: 0, z: angle } })
  const boards = [board('postL', 60, H, 60, [0, 0, 0], { grainDirection: 'height' }), board('postR', 60, H, 60, [700, 0, 0], { grainDirection: 'height' }),
    board('beam', 760, 60, 40, [0, H, 10], { grainDirection: 'width', loadKg: 30 }), diag]
  const s = run(boards, [joint('beam', 'postL'), joint('beam', 'postR'), joint('diag', 'postL'), joint('diag', 'postR')])
  const beam = s.results.get('beam')
  // where it bears on the diagonal at all, it is at the diagonal's corner
  for (const r of beam.reactions.filter((x) => x.to === 'diag')) assert.ok(r.x > 650, `at x = ${r.x}`)
  assert.ok(beam.spanMm > 580 && beam.deflectionMm > 0.1, `span ${beam.spanMm}, sag ${beam.deflectionMm}`)
  assert.equal(s.results.get('diag').status, 'notChecked')
  // the beam says that a contact of it is taken where the diagonal's box is
  assert.deepEqual((beam.unsure ?? []).filter((u) => u.reason === 'schief').map((u) => u.withId), beam.reactions.some((x) => x.to === 'diag') ? ['diag'] : [])
})
