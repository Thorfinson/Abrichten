// Guards the motion of the shown step's parts (utils/stepMotion, components/views3d/StepMotion3D, decision 0351):
// what moves and from where — only along a way the insertion check found —, in which order, for how long and when;
// and that the motion is the view's alone: it writes no state, builds nothing, ends on a press or a key, and no printed
// or drawn picture reads the scene it moves. Invented parts: a shelf unit "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { partWays, stepArrows } = await import('../../src/renderer/src/utils/stepWays.ts')
const { MOVE_MS, STAGGER_MS, MOTION_CAP_MS, orderInStep, stepMotion, motionProgress, startsMotion } = await import('../../src/renderer/src/utils/stepMotion.ts')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: `Musterteil ${id}`, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const project = (steps, boards) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, boards, joints: [] }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
})
const SIDES = [board('links', 18, 720, 300, [0, 0, 0]), board('rechts', 18, 720, 300, [582, 0, 0])]
const shelves = (n) => Array.from({ length: n }, (_, k) => board(`f${k}`, 564, 18, 280, [18, 100 + 100 * k, 0]))
// a box open to the front: bottom, top, two sides and a back
const OPEN_BOX = [board('u', 600, 18, 300, [0, 0, 0]), board('o', 600, 18, 300, [0, 318, 0]), board('l', 18, 300, 300, [0, 18, 0]), board('r', 18, 300, 300, [582, 18, 0]), board('h', 600, 336, 18, [0, 0, -18])]

/** The motion of step `index` as the step view makes it: the ways and arrows from the insertion check, then the order */
function motionOf(p, index) {
  const plan = planAssembly(p)
  const insertion = insertionPaths(p)
  const ways = partWays(insertion, index)
  const ids = plan.steps[index].boards.map((x) => x.board.id)
  const arrows = stepArrows(plan, index, ways)
  return { ids, ways, arrows, insertion, motion: stepMotion(orderInStep(ids, insertion, ways), arrows.filter((a) => a.known)) }
}

test('a part starts where its arrow starts and moves into place: along the way the check found, and no other', () => {
  const p = project([['links', 'rechts'], shelves(5).map((s) => s.id)], [...SIDES, ...shelves(5)])
  const { motion, arrows } = motionOf(p, 1)
  const [front, top] = arrows
  assert.deepEqual([front.way, top.way], ['front', 'top'])
  const round = (v) => Math.round(v * 1000) / 1000
  const length = round(front.from[2] - front.to[2])
  assert.ok(length >= 80 && length <= 450)
  // the four lower shelves share one arrow and each starts that far out in front; the top one that far above
  assert.deepEqual(motion.parts.map((x) => [x.id, x.from.map(round)]), [
    ['f0', [0, 0, length]], ['f1', [0, 0, length]], ['f2', [0, 0, length]], ['f3', [0, 0, length]], ['f4', [0, length, 0]]
  ])
  // a straight line along one axis: turning and tilting are not checked and are not shown
  for (const part of motion.parts) assert.equal(part.from.filter((v) => v !== 0).length, 1)
})

test('a part without a free way does not move, nor does one whose way is not known', () => {
  // boxed in on every side: no way
  const shut = project([[...OPEN_BOX.map((b) => b.id), 'v'], ['innen']], [...OPEN_BOX, board('v', 600, 336, 18, [0, 0, 300]), board('innen', 500, 18, 250, [50, 150, 25])])
  assert.deepEqual(motionOf(shut, 1).motion.parts, [{ id: 'innen', from: null, delay: 0 }])
  // from above it may be blocked by a brace turned at an angle: not known — the dashed arrow moves nothing
  const brace = board('strebe', 500, 18, 60, [50, 400, 120], { rotation: { x: 0, y: 0, z: 20 } })
  const open = OPEN_BOX.filter((b) => b.id !== 'o')
  const maybe = project([[...open.map((b) => b.id), 'v', 'strebe'], ['innen']], [...open, board('v', 600, 336, 18, [0, 0, 300]), brace, board('innen', 500, 18, 250, [50, 150, 25])])
  const m = motionOf(maybe, 1)
  assert.deepEqual(m.arrows.map((a) => [a.way, a.known]), [['top', false]])
  assert.deepEqual(m.motion.parts, [{ id: 'innen', from: null, delay: 0 }])
  // handed every arrow by mistake, the motion still takes only the free ones
  assert.deepEqual(stepMotion(['innen'], m.arrows).parts, [{ id: 'innen', from: null, delay: 0 }])
  // without an arrow no part has a way to move along; without a result of the check the order is the step's
  assert.deepEqual(orderInStep(['f1', 'f0'], null, null), ['f1', 'f0'])
  assert.deepEqual(stepMotion(['f1', 'f0'], []).parts.map((x) => x.from), [null, null])
  // an arrow names a part that is not in the order: nothing is added
  assert.deepEqual(stepMotion([], [{ from: [0, 0, 100], to: [0, 0, 0], way: 'front', ids: ['x'], known: true }]), { parts: [], total: 0 })
})

test('the order within a step is the insertion check\'s: a part whose way passes another goes in before it', () => {
  // two shelves in the open box, one behind the other, the front one named first in the step: the rear one's only way
  // (from the front) passes the front one, so it goes in first
  const boards = [...OPEN_BOX, board('vorn', 500, 18, 100, [50, 150, 175]), board('hinten', 500, 18, 100, [50, 150, 25])]
  const p = project([OPEN_BOX.map((b) => b.id), ['vorn', 'hinten']], boards)
  const { insertion, ways, ids, motion } = motionOf(p, 1)
  const rear = insertion.find((x) => x.id === 'hinten')
  assert.equal(rear.orderInStep, true)
  assert.deepEqual(rear.ways.front.sameStep, ['vorn'])
  assert.deepEqual(ids, ['vorn', 'hinten'])
  assert.deepEqual(orderInStep(ids, insertion, ways), ['hinten', 'vorn'])
  assert.deepEqual(motion.parts.map((x) => [x.id, x.delay]), [['hinten', 0], ['vorn', STAGGER_MS]])
  // where the check says nothing, the step's own order holds
  const free = project([['links', 'rechts'], ['f2', 'f0', 'f1']], [...SIDES, ...shelves(3)])
  assert.deepEqual(motionOf(free, 1).motion.parts.map((x) => x.id).slice(0, 1), ['f2'])
  // two parts in each other's way: no order puts that right — the step's order, and it ends
  const way = (sameStep) => ({ state: 'free', by: [], sameStep })
  const shut = { state: 'blocked', by: [], sameStep: [] }
  const ring = ['a', 'b'].map((id, i) => ({ id, step: 0, state: 'free', ways: { front: way([i ? 'a' : 'b']), top: shut, left: shut, right: shut, back: shut } }))
  const ringWays = new Map([['a', { kind: 'free', way: 'front' }], ['b', { kind: 'free', way: 'front' }]])
  assert.deepEqual(orderInStep(['a', 'b'], ring, ringWays), ['a', 'b'])
  // a chain c → b → a, named the other way round
  const chain = [['a', []], ['b', ['a']], ['c', ['b']]].map(([id, later]) => ({ id, step: 0, state: 'free', ways: { front: way(later), top: shut, left: shut, right: shut, back: shut } }))
  assert.deepEqual(orderInStep(['a', 'b', 'c'], chain, new Map(['a', 'b', 'c'].map((id) => [id, { kind: 'free', way: 'front' }]))), ['c', 'b', 'a'])
})

test('about 0.9 s a part, one after the other, and the whole within 2.5 s however many parts', () => {
  assert.deepEqual([MOVE_MS, MOTION_CAP_MS], [900, 2500])
  const of = (n) => stepMotion(Array.from({ length: n }, (_, i) => `t${i}`), [])
  assert.deepEqual(of(0), { parts: [], total: 0 })
  assert.equal(of(1).total, MOVE_MS)
  assert.deepEqual(of(3).parts.map((p) => p.delay), [0, STAGGER_MS, 2 * STAGGER_MS])
  assert.equal(of(3).total, MOVE_MS + 2 * STAGGER_MS)
  for (const n of [9, 15, 40, 164]) {
    const m = of(n)
    assert.ok(Math.abs(m.total - MOTION_CAP_MS) < 1e-6, `${n} parts end at the cap`)
    assert.ok(Math.abs(m.parts[n - 1].delay + MOVE_MS - MOTION_CAP_MS) < 1e-6, 'the last part still has its whole time')
    assert.ok(m.parts.every((p, i) => i === 0 || p.delay > m.parts[i - 1].delay), 'still one after the other')
  }
})

test('eased: a part waits at its start, comes in fast, settles, and stays', () => {
  assert.equal(motionProgress(200, 0), 0)
  assert.equal(motionProgress(200, 200), 0)
  assert.equal(motionProgress(200, 200 + MOVE_MS), 1)
  assert.equal(motionProgress(200, 99999), 1)
  let last = 0
  for (let t = 0; t <= MOVE_MS; t += 50) {
    const k = motionProgress(0, t)
    assert.ok(k >= last && k >= 0 && k <= 1)
    last = k
  }
  assert.ok(motionProgress(0, MOVE_MS / 2) > 0.8, 'most of the way in the first half')
})

test('only a step shown after an earlier one starts the motion', () => {
  assert.equal(startsMotion(2, 3), true)
  assert.equal(startsMotion(0, 40), true, 'a jump forward plays the step shown')
  assert.equal(startsMotion(3, 3), false)
  assert.equal(startsMotion(3, 2), false, 'stepping back plays nothing')
  assert.equal(startsMotion(null, 0), false, 'entering the workspace plays nothing')
  assert.equal(startsMotion(-1, 5), false)
})

test('the motion is the view\'s alone: visual, ended by a press or a key, read by no picture', async () => {
  const root = srcPath('../../src/renderer/src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => relative(root, `${root}/${f}`))
  const sources = Object.fromEntries(await Promise.all(files.map(async (f) => [f, (await readFile(`${root}/${f}`, 'utf8')).replace(/\r\n/g, '\n')])))
  const readers = files.filter((f) => /showStepMotion|stepReplay|replayStep|from '[^']*\/(StepMotion3D|stepMotion)'/.test(sources[f])).sort()
  // the band's switch, the timeline's replay button, the store, the view and its fixings (decision 0454), the hand
  // move's picture on the screen (whether its fixings slide in; it is never printed) — and nothing that prints,
  // selects or frames
  assert.deepEqual(readers, [
    'components/panels/AssemblyLevels.tsx',
    'components/panels/AssemblyWorkspace.tsx',
    'components/views3d/StepFixings3D.tsx',
    'components/views3d/StepMotion3D.tsx',
    'components/views3d/StepPicture3D.tsx',
    'store/useUIStore.ts'
  ])

  const motion = sources['components/views3d/StepMotion3D.tsx']
  // visual only: it knows the parts by their meshes, not the model — no project, no selection, no camera
  assert.doesNotMatch(motion, /useProjectStore|selectBoard|selectedBoardIds|frameParts|triggerFitView|setAssemblyStep|viewHiddenIds/)
  // per frame through refs: no React state anywhere in it, no geometry, no check
  assert.doesNotMatch(motion, /\buseState\b|\buseReducer\b/)
  assert.doesNotMatch(motion, /Geometry\(/)
  assert.doesNotMatch(motion, /\b(insertionPaths|reachProblems|insertionOf|planAssembly)\(/)
  // a press or a key ends it at once, heard on the window before anything else
  assert.match(motion, /window\.addEventListener\('pointerdown', end, true\)/)
  assert.match(motion, /window\.addEventListener\('keydown', end, true\)/)
  // in place means in place for whatever picks next: the mesh's place in the room is brought up to date
  assert.match(motion, /p\.mesh\.position\.copy\(p\.home\)\n\s*\/\/[^\n]*\n\s*p\.mesh\.updateMatrixWorld\(true\)/)
  // what it faded it gives back as it was
  assert.match(motion, /f\.material\.opacity = f\.opacity\n\s*f\.material\.transparent = f\.transparent/)
  // every change of what it was made from, and leaving the view, ends it
  assert.match(motion, /useLayoutEffect\(\(\) => finish, \[motion, finish\]\)/)
  // the replay button plays whatever the switch says; a step forward only with the switch
  // — once the ways are known, and what was asked for before is kept for the step it was asked for (decision 0465)
  assert.match(motion, /const asked = was !== null && \(replay !== was\.replay \|\| \(live\.current\.on && startsMotion\(was\.index, index\)\) \|\| \(was\.asked && was\.index === index\)\)/)
  assert.match(motion, /if \(asked && known\) start\(\)/)
  // while the check's result for the model as it is has not arrived, nothing is known and nothing plays: the view hands
  // the motion no part, and a motion without parts does not start
  const picture = sources['components/views3d/StepPicture3D.tsx']
  assert.match(picture, /const NO_MOTION: StepMotion = \{ parts: \[\], total: 0 \}/)
  assert.match(picture, /ways && checks \? stepMotion\(orderInStep\(ids, checks\.insertion, ways\), allArrows\.filter\(\(a\) => a\.known\), piecesOf\(stepPieces\(\{ assemblies \}, plan\)\)\.map\(\(p\) => p\.ids\), Math\.max\(bench\?\.total \?\? 0, build\?\.total \?\? 0\), build\) : NO_MOTION/)
  assert.match(motion, /if \(parts\.length === 0\) return/)

  // the pictures draw scenes of their own from the model: nothing that prints or draws a picture reads the view's scene
  const pictures = files.filter((f) => /^utils\/(assembly(Snapshots|LinePictures|Instructions)|instructionDocument|binder|binderDrawings|documentSet|stepView)\.ts$/.test(f))
  assert.ok(pictures.length >= 5, 'the picture and print modules are found')
  for (const f of pictures) assert.doesNotMatch(sources[f], /@react-three\/fiber|useThree|__r3f|getObjectByName/, `${f} reads the view's scene`)
  assert.match(sources['utils/assemblySnapshots.ts'], /const scene = new THREE\.Scene\(\)/)
  assert.match(sources['utils/assemblySnapshots.ts'], /renderer = new THREE\.WebGLRenderer\(/)
  // no module outside the canvas reaches into a canvas' scene at all
  const reach = files.filter((f) => f.startsWith('utils/') && /useThree|__r3f/.test(sources[f]))
  assert.deepEqual(reach, [])

  // what the view hides keeps its one rule, and framing reads the model
  const store = sources['store/useUIStore.ts']
  assert.match(store, /return s\.workspace === 'assembly' \? stepHiddenIds\(project, s\.assemblyStep\) : new Set\(s\.hiddenParts\)/)
  assert.match(sources['components/CameraController.tsx'], /return fitBounds\(chosen\.length \? chosen : boards\)/)
  // off where the system asks for less motion, until the person chooses
  assert.match(store, /showStepMotion: storedChoice\(STEP_MOTION_KEY\) \?\? !prefersReducedMotion\(\),/)
  assert.match(store, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/)
})
