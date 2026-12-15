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
const { stepFixings, drawsFixing, fixingPlay, driveProgress, headAt, driveMs, SCREW_MS, NAIL_MS, FIXING_CAP_MS, FIXING_PAUSE_MS, FIXING_STAGGER_MS } = await app('renderer/src/utils/stepFixings.ts')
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
  // a part turned at an angle: nothing placed
  const turned = project([screwed], [side, { ...bottom, rotation: { x: 0, y: 20, z: 0 } }, back])
  assert.deepEqual(stepFixings(turned, planAssembly(turned), 1), [])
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
  assert.deepEqual(fixingPlay(many, 0, 7), { delay: many.map(() => null), total: 0 })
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
