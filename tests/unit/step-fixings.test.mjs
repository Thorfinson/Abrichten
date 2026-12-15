// Guards the fixings of a step (utils/stepFixings, components/views3d/StepFixings3D, decision 0454): each screw and nail
// a step drives, where the drilling list places it — its head on the face the tool is put on, its point as deep as it is
// long —, never one the drilling list does not place; the order and timing of driving them in after the step's parts;
// and the hand move's picture that draws them (utils/assemblyLinePictures handMoveSvg), going in only where asked.
// Invented data: a shelf "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { stepFixings, stepBodies, drawsFixing, fixingPlay, driveProgress, bodyProgress, headAt, driveMs, SCREW_MS, NAIL_MS, BODY_MS, FIXING_CAP_MS, FIXING_PAUSE_MS, FIXING_STAGGER_MS } = await app('renderer/src/utils/stepFixings.ts')
const { reachProblems } = await app('renderer/src/utils/drillingReach.ts')
const { stepChecks } = await app('renderer/src/utils/buildStates.ts')
const { madeOnBench } = await app('renderer/src/utils/restingOn.ts')
const { stepMotion } = await app('renderer/src/utils/stepMotion.ts')
const { handMoveSvg } = await app('renderer/src/utils/assemblyLinePictures.ts')
const { collectDrillings, DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: `Musterteil ${id}`, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const screw = (quantity, extra = {}) => ({ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity, headType: 'countersunk', material: 'steel', ...extra })
const nail = (quantity) => ({ id: 'n', type: 'nail', diameter: 1.5, length: 25, quantity, headType: 'countersunk', material: 'steel' })
// a side standing at x 0–18 and a bottom against its inner face; a back panel nailed onto the back of both
const side = board('seite', 0, 0, 0, 18, 720, 300)
const bottom = board('boden', 18, 0, 0, 564, 18, 300)
const back = board('rueckwand', 0, 0, -3, 582, 720, 3)
const project = (joints, boards = [side, bottom, back], steps = [['seite'], ['boden'], ['rueckwand']]) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
})
const screwed = { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite', position: { x: 0, y: 0, z: 0 }, fasteners: [screw(3)] }
const round = (p) => p.map((v) => Math.round(v * 10) / 10)

test('a step\'s screws: at the drilling list\'s places, the head on the face the tool is put on, as deep as they are long', () => {
  const p = project([screwed])
  const plan = planAssembly(p)
  // the joint is made in the step of its second part, the bottom
  assert.deepEqual(stepFixings(p, plan, 0), [])
  const fx = stepFixings(p, plan, 1)
  assert.equal(fx.length, 3)
  // through the side from its outer face (x 0) into the bottom's edge, 50, 150 and 250 from the back, 9 up
  assert.deepEqual(fx.map((f) => round(f.head)), [[0, 9, 50], [0, 9, 150], [0, 9, 250]])
  assert.deepEqual(fx.map((f) => f.into), Array(3).fill([1, 0, 0]))
  assert.deepEqual(fx.map((f) => round(f.tip)), [[40, 9, 50], [40, 9, 150], [40, 9, 250]])
  assert.deepEqual(fx.map((f) => [f.type, f.diameter, f.length, f.line, f.jointId]), Array(3).fill(['wood_screw', 4, 40, 0, 'j1']))
  // the same places the drilling list gives the side (one list, decision 0030)
  const places = collectDrillings(p, { ...DEFAULT_ROWS, mode: 'off' }).places.filter((pl) => pl.jointId === 'j1' && pl.placed)
  assert.deepEqual(places.map((pl) => [pl.point.y, pl.point.z]).sort(), fx.map((f) => [f.head[1], f.head[2]]).sort())
  // where it is when part of the way in: out along its axis by what is still outside
  assert.deepEqual(round(headAt(fx[0], 0)), [-40, 9, 50])
  assert.deepEqual(round(headAt(fx[0], 0.5)), [-20, 9, 50])
  assert.deepEqual(round(headAt(fx[0], 1)), [0, 9, 50])
})

test('a fixing is drawn only where the drilling list places it; dowels, cams, pocket screws and brackets are no fixings', () => {
  // the parts apart: the drilling list places nothing, so nothing is drawn (the step panel says why)
  const apart = project([screwed], [side, board('boden', 40, 0, 0, 564, 18, 300), back])
  assert.deepEqual(stepFixings(apart, planAssembly(apart), 1), [])
  // nails are fixings too: through the back panel into the side, driven from the back
  const nailed = project([{ id: 'j2', type: 'butt', boardA: 'seite', boardB: 'rueckwand', fastenFrom: 'b', position: { x: 0, y: 0, z: 0 }, fasteners: [nail(4)] }])
  const nails = stepFixings(nailed, planAssembly(nailed), 2)
  assert.equal(nails.length, 4)
  assert.ok(nails.every((f) => f.type === 'nail' && f.head[2] === -3 && f.into[2] === 1 && f.tip[2] === 22))
  for (const t of ['dowel_pin', 'biscuit', 'cam_lock', 'pocket_screw', 'angle_bracket', 'joist_hanger', 'flat_connector']) assert.equal(drawsFixing(t), false, t)
  for (const t of ['wood_screw', 'confirmat', 'nail']) assert.equal(drawsFixing(t), true, t)
  // a step without the parts or without joints: none
  assert.deepEqual(stepFixings(project([]), planAssembly(project([])), 1), [])
  assert.deepEqual(stepFixings(project([screwed]), planAssembly(project([screwed])), 9), [])
})

test('the fixings come in the order of the step\'s list of fasteners, each with its line', () => {
  // two lines: 2 screws 4 × 40 and 1 screw 5 × 50, written in the other order on the joint
  const two = { ...screwed, fasteners: [screw(1, { id: 'g', diameter: 5, length: 50 }), screw(2)] }
  const p = project([two])
  const fx = stepFixings(p, planAssembly(p), 1)
  assert.deepEqual(fx.map((f) => [f.diameter, f.line]), [[4, 0], [4, 0], [5, 1]])
})

test('driving them in: after the parts, one after the other, within the cap; a line alone; a screw evenly, a nail fast first', () => {
  const p = project([screwed])
  const fx = stepFixings(p, planAssembly(p), 1)
  const play = fixingPlay(fx, 2000)
  assert.deepEqual(play.delay, [2000 + FIXING_PAUSE_MS, 2000 + FIXING_PAUSE_MS + FIXING_STAGGER_MS, 2000 + FIXING_PAUSE_MS + 2 * FIXING_STAGGER_MS])
  assert.equal(play.total, 2000 + FIXING_PAUSE_MS + 2 * FIXING_STAGGER_MS + SCREW_MS)
  // nothing before: they start at once
  assert.equal(fixingPlay(fx, 0).delay[0], 0)
  // many: still within the cap after they start
  const many = Array.from({ length: 80 }, (_, i) => ({ ...fx[0], line: i % 2 }))
  const all = fixingPlay(many, 0)
  assert.ok(all.total <= FIXING_CAP_MS + 1e-6, `${all.total}`)
  assert.ok(all.delay.every((d, i) => i === 0 || d > all.delay[i - 1]))
  // one line: only its pieces play, the others stand in their place
  const line = fixingPlay(many, 0, 1)
  assert.ok(line.delay.every((d, i) => (i % 2 === 1 ? typeof d === 'number' : d === null)))
  assert.deepEqual(fixingPlay(many, 0, 7), { delay: many.map(() => null), bodies: null, total: 0 })
  // a screw evenly, a nail quick at first; both 0 while waiting and 1 when in
  assert.equal(driveMs('wood_screw'), SCREW_MS)
  assert.equal(driveMs('nail'), NAIL_MS)
  assert.equal(driveProgress('wood_screw', 100, 50), 0)
  assert.equal(driveProgress('wood_screw', 0, SCREW_MS / 2), 0.5)
  assert.ok(driveProgress('nail', 0, NAIL_MS / 2) > 0.5)
  assert.equal(driveProgress('nail', 0, NAIL_MS * 3), 1)
})

test('the hand move\'s picture draws its fixings, and they go in only where the motion is on', () => {
  const p = project([screwed])
  const plan = planAssembly(p)
  const fx = stepFixings(p, plan, 1)
  const still = handMoveSvg(p, plan, 1, ['boden', 'seite'], fx, false)
  assert.match(still, /<g data-fixings="3">/)
  assert.equal([...still.matchAll(/<g data-fixing="wood_screw"/g)].length, 3)
  assert.doesNotMatch(still, /@keyframes|<style>/)
  const moving = handMoveSvg(p, plan, 1, ['boden', 'seite'], fx, true)
  assert.match(moving, /@keyframes fx-in/)
  // where the system asks for less motion, the picture does not move either
  assert.match(moving, /prefers-reduced-motion: reduce/)
  assert.equal([...moving.matchAll(/class="fx" style="animation-delay:\d+ms;--t:700ms;--dx:-?[\d.]+px;--dy:-?[\d.]+px"/g)].length, 3)
  // without fixings the picture is as before
  assert.equal(handMoveSvg(p, plan, 1, ['boden', 'seite']), handMoveSvg(p, plan, 1, ['boden', 'seite'], [], true))
  assert.doesNotMatch(handMoveSvg(p, plan, 1, ['boden', 'seite']), /data-fixing/)
  // the same project gives the same picture
  assert.equal(handMoveSvg(p, plan, 1, ['boden', 'seite'], fx, true), moving)
})

test('the fixings in the view are the view\'s alone: drawn over the model, never picked, ended by a press or a key', async () => {
  const src = await readFile(srcPath('../../src/renderer/src/components/views3d/StepFixings3D.tsx', import.meta.url), 'utf8')
  assert.match(src, /raycast=\{NO_RAY\}/)
  assert.match(src, /depthTest: false/)
  assert.match(src, /addEventListener\('pointerdown', end, true\)/)
  assert.match(src, /addEventListener\('keydown', end, true\)/)
  // the canvas says while they go in, with an attribute of its own (the parts' motion has its own)
  assert.match(src, /dataset\.stepFixing = 'running'/)
  assert.doesNotMatch(src, /useProjectStore|setState\(|useState\(/)
})

test('a step\'s angles come onto their parts out of their corner first, then their screws go in (decision 0456)', () => {
  // the bottom held to the side by an angle in the inner corner under it, its two screws into each part
  const angled = { id: 'j3', type: 'butt', boardA: 'boden', boardB: 'seite', position: { x: 0, y: 0, z: 0 }, fasteners: [
    { id: 'w', type: 'angle_bracket', diameter: 35, length: 50, quantity: 2, headType: 'pan', material: 'steel' },
    { id: 's', type: 'wood_screw', diameter: 4, length: 15, quantity: 4, headType: 'pan', material: 'steel', fastenFrom: 'each' }] }
  const p = project([angled])
  const plan = planAssembly(p)
  assert.deepEqual(stepBodies(p, plan, 0), [])
  const bodies = stepBodies(p, plan, 1)
  assert.equal(bodies.length, 2)
  // each an L of two legs, coming in from the open side of its corner: away from the side (+x) and away from the bottom
  for (const b of bodies) {
    assert.equal(b.boxes.length, 2)
    assert.ok(b.into[0] < 0, `${b.into}`)
    assert.ok(Math.abs(Math.hypot(...b.into) - 1) < 1e-9)
  }
  const fx = stepFixings(p, plan, 1)
  assert.ok(fx.length > 0)
  const play = fixingPlay(fx, 1000, null, bodies.length)
  assert.equal(play.bodies, 1000 + FIXING_PAUSE_MS)
  assert.ok(play.delay.every((d) => d >= 1000 + FIXING_PAUSE_MS + BODY_MS), `${play.delay}`)
  // a line alone: the angles stand in their place
  assert.equal(fixingPlay(fx, 0, 0, bodies.length).bodies, null)
  // no screws, only angles: they come on all the same
  assert.deepEqual(fixingPlay([], 500, null, 2), { delay: [], bodies: 500 + FIXING_PAUSE_MS, total: 500 + FIXING_PAUSE_MS + BODY_MS })
  assert.equal(bodyProgress(0, 0), 0)
  assert.equal(bodyProgress(0, BODY_MS), 1)
  assert.ok(bodyProgress(0, BODY_MS / 2) > 0.5)
})

test('two battens glued along their length are made on the bench: their screws are not driven in the step, nor asked for the reach (decision 0455)', () => {
  // a rail on the side, a second batten glued under it along its whole length and pressed with screws from below
  const rail = board('leiste', 18, 400, 0, 564, 35, 55)
  const batten = board('latte', 18, 365, 0, 564, 35, 55)
  const lid = board('deckel', 18, 300, 0, 564, 18, 300)
  const glued = { id: 'j4', type: 'glued', boardA: 'latte', boardB: 'leiste', fastenFrom: 'a', position: { x: 0, y: 0, z: 0 }, fasteners: [screw(4, { diameter: 5, length: 60 })] }
  const held = { id: 'j5', type: 'screw', boardA: 'leiste', boardB: 'seite', position: { x: 0, y: 0, z: 0 }, fasteners: [screw(2, { id: 'h', diameter: 5, length: 80 })] }
  // a lid below closes the way from below before the battens go in
  const p = project([glued, held], [side, rail, batten, lid], [['seite'], ['deckel'], ['leiste', 'latte']])
  assert.equal(madeOnBench(p, glued), true)
  // the piece comes glued: the step that puts it in is no hold point for that glue
  assert.equal(stepChecks(p, planAssembly(p), 2).items.some((i) => i.kind === 'glue'), false)
  assert.equal(madeOnBench(p, held), false)
  const fx = stepFixings(p, planAssembly(p), 2)
  const bench = fx.filter((f) => f.jointId === 'j4')
  assert.ok(bench.length > 0 && bench.every((f) => f.bench))
  assert.ok(fx.filter((f) => f.jointId === 'j5').every((f) => !f.bench))
  // not driven in the step: they come in with their piece, already in
  const play = fixingPlay(fx, 1000)
  fx.forEach((f, i) => assert.equal(play.delay[i] === null, f.bench !== null))
  // the lid in their tool's way is no problem of the step: they were driven on the bench
  assert.deepEqual(reachProblems(p).filter((r) => r.jointId === 'j4'), [])
  // one piece goes in as one: at one time, along one way
  const motion = stepMotion(['leiste', 'deckel', 'latte'], [{ ids: ['latte'], known: true, from: [0, -100, 0], to: [0, 0, 0] }], [['latte', 'leiste']])
  const at = Object.fromEntries(motion.parts.map((m) => [m.id, m]))
  assert.equal(at.leiste.delay, at.latte.delay)
  assert.deepEqual(at.leiste.from, [0, -100, 0])
  assert.deepEqual(at.latte.from, [0, -100, 0])
  assert.ok(at.deckel.delay > at.leiste.delay)
})

test('a part turned at an angle: its screws go through its cut end straight into the part it meets, their points inside (decision 0456)', () => {
  // a brace at 45° in front of the side, its end against the side's face (x 18), screwed with 2 × 5 × 100
  const brace = { ...board('strebe', 18, 300, 100, 300, 55, 35), rotation: { x: 0, y: 0, z: 45 } }
  // put its lower left end against the side's face: its middle beyond it, its box reaching into the side
  const braced = { id: 'j6', type: 'screw', boardA: 'strebe', boardB: 'seite', position: { x: 0, y: 0, z: 0 }, fasteners: [screw(2, { id: 'b', diameter: 5, length: 100 })] }
  const p = project([braced], [side, { ...brace, position: { x: -20, y: 300, z: 100 } }], [['seite'], ['strebe']])
  const fx = stepFixings(p, planAssembly(p), 1)
  assert.equal(fx.length, 2)
  // along the normal of the side's inner face, into the side
  assert.ok(fx.every((f) => f.into[0] === -1 && f.into[1] === 0 && f.into[2] === 0), JSON.stringify(fx.map((f) => f.into)))
  // each point inside the side (x 0–18), never out of its far face
  assert.ok(fx.every((f) => f.tip[0] >= 0 && f.tip[0] <= 18), JSON.stringify(fx.map((f) => f.tip)))
  // spread across the cut end, not one on the other
  assert.notDeepEqual(round(fx[0].head), round(fx[1].head))
  // two parts turned at an angle: none
  const both = project([braced], [{ ...side, rotation: { x: 0, y: 0, z: 10 } }, { ...brace, position: { x: -20, y: 300, z: 100 } }], [['seite'], ['strebe']])
  assert.deepEqual(stepFixings(both, planAssembly(both), 1), [])
})

/** A brace at 45° whose end, cut to it, lies on a rail's front face (z = `rail`), screwed to it with `quantity` screws.
 *  Its box is the stock piece: the corner the cut takes off reaches into the rail */
const cornerBrace = (length, [w, h, d], rail, quantity = 2) => {
  const wall = board('leiste1', 0, 0, 0, 1000, 60, rail)
  const strut = { ...board('kopfband', 400 - w / 2, 0, rail + ((w - d) / 2) * Math.SQRT1_2 - d / 2, w, h, d), rotation: { x: 0, y: -45, z: 0 } }
  const j = { id: 'jb', type: 'screw', boardA: 'kopfband', boardB: 'leiste1', position: { x: 0, y: 0, z: 0 }, fastenFrom: 'a', fasteners: [screw(quantity, { id: 'kb', diameter: 5, length })] }
  return project([j], [wall, strut], [['leiste1'], ['kopfband']])
}
/** How far a point stands outside a part turned about the upright axis, mm (0: on it or in it) */
const outside = (b, [x, , z]) => {
  const a = (b.rotation.y * Math.PI) / 180, dx = x - (b.position.x + b.width / 2), dz = z - (b.position.z + b.depth / 2)
  const u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a)
  return Math.max(0, Math.abs(u) - b.width / 2, Math.abs(v) - b.depth / 2)
}

test('a screw through a cut end sits where it is long enough for both parts and its head lies on the turned part (decision 0462)', () => {
  // 25 to 35 mm of brace before the rail of 55: a screw of 70 fits near the middle, its head on the brace
  const p = cornerBrace(70, [300, 60, 35], 55)
  const fx = stepFixings(p, planAssembly(p), 1)
  const brace = p.assemblies[0].boards.find((b) => b.id === 'kopfband')
  assert.equal(fx.length, 2)
  for (const f of fx) {
    assert.ok(outside(brace, f.head) < 0.5, `the head lies on the brace: ${outside(brace, f.head)}`)
    assert.ok(f.tip[2] >= 2 - 1e-6 && f.tip[2] < 55, `the point stays in the rail: ${f.tip[2]}`)
  }
  // side by side along the axis the brace is turned about, so both go equally deep, five diameters apart
  assert.equal(round(fx[0].head)[0], round(fx[1].head)[0])
  assert.ok(Math.abs(fx[0].head[1] - fx[1].head[1]) >= 25 - 1e-6)
  // a brace too low for two side by side: one behind the other along the cut
  const low = cornerBrace(70, [300, 35, 55], 55)
  const lx = stepFixings(low, planAssembly(low), 1)
  assert.equal(round(lx[0].head)[1], round(lx[1].head)[1])
  assert.ok(Math.abs(lx[0].head[0] - lx[1].head[0]) >= 25 - 1e-6)
})

test('a screw too long for the place shows so: its point stops in the last part behind, its head stands out', () => {
  const p = cornerBrace(120, [300, 60, 35], 55)
  const brace = p.assemblies[0].boards.find((b) => b.id === 'kopfband')
  const alone = stepFixings(p, planAssembly(p), 1)
  assert.ok(alone.every((f) => f.tip[2] >= 1 && f.tip[2] <= 3 && outside(brace, f.head) > 5), JSON.stringify(alone.map((f) => f.tip)))
  // a second batten behind the rail takes the point in: the same screw fits
  const p2 = { ...p, assemblies: [{ ...p.assemblies[0], boards: [...p.assemblies[0].boards, board('dahinter', 0, 0, -60, 1000, 60, 60)] }] }
  const steps = [...p.assemblySteps]; steps[0] = { ...steps[0], boardIds: [...steps[0].boardIds, 'dahinter'] }
  const both = stepFixings({ ...p2, assemblySteps: steps }, planAssembly({ ...p2, assemblySteps: steps }), 1)
  assert.ok(both.every((f) => f.tip[2] < 0 && outside(brace, f.head) < 0.5), JSON.stringify(both.map((f) => f.tip)))
  // put in later, it is not there to take the point
  const later = { ...p2, assemblySteps: [...p.assemblySteps, { id: 's9', title: 'Musterschritt 3', boardIds: ['dahinter'] }] }
  assert.ok(stepFixings(later, planAssembly(later), 1).every((f) => f.tip[2] >= 1), 'a part of a later step takes no screw')
})
