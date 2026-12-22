// Guards a step built on the bench (AssemblyStep.bench, utils/stepPieces, decision 0457): its joined parts are one piece
// for the insertion check, the reach of the tool and the motion; an angle between the piece and what stands is screwed to
// the piece first; the flag is kept by the file, part of the order, and kept or dropped by split and merge.
// And a step built on the bench that holds no part, where the glued pieces of the later steps are made (decision 0466).
// Invented data: a frame "Musterrahmen" that stands on a rail; battens glued in pairs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly, splitStep, mergeWithNext, boardStepState, stepHiddenIds } = await app('renderer/src/utils/assemblySteps.ts')
const { stepPieces, piecesOf } = await app('renderer/src/utils/stepPieces.ts')
const { insertionPaths } = await app('renderer/src/utils/insertionPaths.ts')
const { reachProblems } = await app('renderer/src/utils/drillingReach.ts')
const { stepFixings, stepBodies, fixingPlay } = await app('renderer/src/utils/stepFixings.ts')
const { stepMotion, benchBuild, buildOffset, BUILD_MS, BUILD_CAP_MS, BUILD_SLIDE_MM, MOVE_MS } = await app('renderer/src/utils/stepMotion.ts')
const { insertionLines, lineText, glueLines, lineParts, stepChecksHtml } = await app('renderer/src/utils/assemblyInstructions.ts')
const { sameAssemblyOrder } = await app('renderer/src/utils/assemblyOrderState.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth) => ({
  id, name: `Musterteil ${id}`, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99'
})
const screw = (id, quantity, length, extra = {}) => ({ id, type: 'wood_screw', diameter: 5, length, quantity, headType: 'countersunk', material: 'steel', ...extra })
const at = { x: 0, y: 0, z: 0 }
// a rail on the floor; a frame on it: a sill, two posts on the sill screwed from below, a tie between the posts on an
// angle; and a wall rail beside the frame, held to a post by an angle on it
const boards = [
  board('schiene', 0, 0, 0, 600, 40, 60),
  board('schwelle', 0, 40, 0, 600, 40, 60),
  board('pfosten1', 0, 80, 0, 60, 600, 60),
  board('pfosten2', 540, 80, 0, 60, 600, 60),
  board('riegel', 60, 300, 0, 480, 40, 60),
  board('leiste', 600, 120, 0, 400, 40, 60)
]
const joints = [
  { id: 'steht1', type: 'screw', boardA: 'schwelle', boardB: 'pfosten1', fastenFrom: 'a', position: at, fasteners: [screw('a', 2, 90)] },
  { id: 'steht2', type: 'screw', boardA: 'schwelle', boardB: 'pfosten2', fastenFrom: 'a', position: at, fasteners: [screw('b', 2, 90)] },
  { id: 'winkel1', type: 'butt', boardA: 'pfosten1', boardB: 'riegel', position: at, fasteners: [
    { id: 'w', type: 'angle_bracket', diameter: 35, length: 50, quantity: 1, headType: 'pan', material: 'steel' }, screw('s', 4, 30, { diameter: 4, fastenFrom: 'each' })] },
  { id: 'steht3', type: 'screw', boardA: 'riegel', boardB: 'pfosten2', position: at, fastenFrom: 'b', fasteners: [screw('e', 2, 90)] },
  { id: 'unten', type: 'screw', boardA: 'schiene', boardB: 'schwelle', fastenFrom: 'b', position: at, fasteners: [screw('c', 3, 60)] },
  { id: 'winkel2', type: 'butt', boardA: 'pfosten2', boardB: 'leiste', position: at, fasteners: [
    { id: 'w2', type: 'angle_bracket', diameter: 35, length: 50, quantity: 1, headType: 'pan', material: 'steel' }, screw('s2', 4, 30, { diameter: 4, fastenFrom: 'each' })] }
]
const FRAME = ['schwelle', 'pfosten1', 'pfosten2', 'riegel']
const project = (bench, steps = [['schiene'], FRAME, ['leiste']]) => ({
  id: 'p', name: 'Musterrahmen', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterrahmen', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids, ...(bench.includes(i) ? { bench: true } : {}) }))
})

test('a step built on the bench: the parts joined in it are one piece, in the order of the step', () => {
  assert.deepEqual(piecesOf(stepPieces(project([]), planAssembly(project([])))), [])
  const p = project([1])
  assert.deepEqual(piecesOf(stepPieces(p, planAssembly(p))), [{ ids: FRAME, bench: true }])
  // parts of the step that are not joined to each other are pieces of their own; one alone is none
  const apart = project([1], [['schiene'], ['schwelle', 'pfosten1', 'leiste'], ['pfosten2', 'riegel']])
  assert.deepEqual(piecesOf(stepPieces(apart, planAssembly(apart))), [{ ids: ['schwelle', 'pfosten1'], bench: true }])
})

test('the reach of the tool: the rail under the frame is in the way of a screw from below, unless the frame is built on the bench', () => {
  const inWay = reachProblems(project([])).filter((r) => r.blockerId === 'schiene').map((r) => r.jointId)
  assert.ok(inWay.includes('steht1') && inWay.includes('steht2'), `${inWay}`)
  assert.deepEqual(reachProblems(project([1])).filter((r) => r.blockerId === 'schiene'), [])
  // a part of the piece in the way of the piece's own fastening in place comes in with it: no order within the step helps
  const tie = (bench) => reachProblems(project(bench)).find((r) => r.jointId === 'unten' && r.blockerId === 'riegel')
  assert.equal(tie([]).sameStep, true)
  assert.equal(tie([1]).sameStep, false)
  // the frame's fastening onto the rail is still made, and still asked, where it stands
  const p = { ...project([1]), assemblies: [{ ...project([1]).assemblies[0], boards: [...boards, board('sperre', 200, 100, 0, 200, 40, 60)] }] }
  const blocked = { ...p, assemblySteps: [{ id: 's', title: 'Sperre', boardIds: ['schiene', 'sperre'] }, ...p.assemblySteps.slice(1)] }
  assert.ok(reachProblems(blocked).some((r) => r.jointId === 'unten' && r.blockerId === 'sperre'))
})

test('an angle between the piece and what stands: its screws into the part of the step are driven on the bench', () => {
  // a box hangs close over the wall rail: no room for the screw down into the rail where it hangs
  const over = board('kasten', 605, 250, 0, 380, 80, 60)
  const withBox = (bench) => { const p = project(bench, [['schiene', 'kasten'], FRAME, ['leiste']]); return { ...p, assemblies: [{ ...p.assemblies[0], boards: [...boards, over] }] } }
  const of = (p) => reachProblems(p).filter((r) => r.jointId === 'winkel2' && r.blockerId === 'kasten').map((r) => r.throughId)
  assert.deepEqual(of(withBox([])), ['leiste'])
  assert.deepEqual(of(withBox([2])), [])
  // the angle comes in with the rail, and so do its screws into the rail; those into the post are driven in place
  const p = project([2])
  const plan = planAssembly(p)
  assert.deepEqual(stepBodies(p, plan, 2).map((b) => b.bench), ['leiste'])
  const fx = stepFixings(p, plan, 2)
  const onBench = fx.filter((f) => f.bench === 'leiste'), inPlace = fx.filter((f) => f.bench === null)
  assert.ok(onBench.length === 2 && onBench.every((f) => f.into[1] === -1), JSON.stringify(fx))
  assert.ok(inPlace.length === 2 && inPlace.every((f) => f.into[0] === -1), JSON.stringify(fx))
})

test('the insertion check asks the piece as one: its parts are not in each other\'s way, and all share its ways', () => {
  // a beam over the first post: alone the second post comes from above, the piece does not
  const beam = board('balken', 0, 700, 0, 60, 40, 60)
  const roofed = (bench) => { const p = project(bench, [['schiene', 'balken'], FRAME, ['leiste']]); return { ...p, assemblies: [{ ...p.assemblies[0], boards: [...boards, beam] }] } }
  const way = (p, id) => insertionPaths(p).find((x) => x.id === id)
  assert.equal(way(roofed([]), 'pfosten2').ways.top.state, 'free')
  assert.ok(way(roofed([]), 'schwelle').ways.top.sameStep.length > 0)
  const one = way(roofed([1]), 'pfosten2')
  assert.equal(one.ways.top.state, 'blocked')
  assert.deepEqual(one.piece, FRAME)
  assert.equal(one.bench, true)
  for (const id of FRAME) {
    assert.deepEqual(way(roofed([1]), id).ways, one.ways)
    assert.deepEqual(one.ways.front.sameStep, [])
  }
  // the panel and the print say it, once per piece
  const t = (k, v) => `${k}|${v?.parts ?? ''}`
  const said = insertionLines(insertionPaths(project([1])), 1, t).filter((l) => l.kind === 'bench')
  assert.equal(said.length, 1)
  assert.equal(said[0].lead, 'montage.lead.bench|')
  for (const id of FRAME) assert.match(lineText(said[0], (x) => x), new RegExp(id))
})

test('the step view: the piece waits outside while its screws are driven, then moves in as one; then what fastens it', () => {
  const p = project([1])
  const plan = planAssembly(p)
  const fx = stepFixings(p, plan, 1), bodies = stepBodies(p, plan, 1)
  assert.ok(fx.filter((f) => f.jointId !== 'unten').every((f) => FRAME.includes(f.bench)))
  assert.ok(fx.filter((f) => f.jointId === 'unten').every((f) => f.bench === null))
  assert.deepEqual(bodies.map((b) => b.bench !== null), [true])
  const bench = fixingPlay(fx, 0, null, bodies.length, true)
  fx.forEach((f, i) => assert.equal(bench.delay[i] !== null, f.bench !== null))
  const motion = stepMotion(FRAME, [{ ids: ['pfosten1'], known: true, from: [0, 300, 0], to: [0, 0, 0] }], piecesOf(stepPieces(p, plan)).map((x) => x.ids), bench.total)
  assert.ok(motion.parts.every((m) => m.delay === bench.total && m.from[1] === 300))
  assert.equal(motion.total, bench.total + MOVE_MS)
  const after = fixingPlay(fx, motion.total, null, 0)
  fx.forEach((f, i) => assert.equal(after.delay[i] === null, f.bench !== null))
  assert.ok(after.delay.filter((d) => d !== null).every((d) => d >= motion.total))
  // a hand move plays its line, also one driven on the bench
  assert.ok(fixingPlay(fx, 0, fx.find((f) => f.bench).line).delay.some((d) => d !== null))
})

test('the file keeps the flag; anything but true is dropped and reported; split, merge and the state of the order', () => {
  const p = project([1])
  assert.equal(validateProject(p).assemblySteps[1].bench, true)
  assert.equal('bench' in validateProject(p).assemblySteps[0], false)
  const raw = structuredClone(p)
  raw.assemblySteps[0].bench = 'ja'
  assert.equal(validateProject(raw).assemblySteps[0].bench, undefined)
  assert.match(JSON.stringify(describeLoadChanges(raw, validateProject(raw))), /bench/)
  const steps = p.assemblySteps
  assert.equal(sameAssemblyOrder(steps, steps.map((s) => ({ ...s }))), true)
  assert.equal(sameAssemblyOrder(steps, project([]).assemblySteps), false)
  const split = splitStep(steps, 's1', ['riegel'], { id: 'neu', title: 'Rest' })
  assert.deepEqual(split.map((s) => s.bench === true), [false, true, true, false])
  assert.equal(mergeWithNext(split, 's1')[1].bench, true)
  assert.equal('bench' in mergeWithNext(steps, 's1')[1], false)
})

test('the step view shows a bench piece being put together: part by part, each along its way onto what is there, then its screws, then in as one (decision 0464)', () => {
  const p = project([1])
  const plan = planAssembly(p)
  const build = benchBuild(p, plan, 1)
  // in the order of the step: the first part lies there, every other comes onto it from a side that is free
  assert.deepEqual([...build.parts.keys()], FRAME)
  const of = (id) => build.parts.get(id)
  assert.equal(of('schwelle').from, null)
  assert.deepEqual(of('pfosten1').from, [0, BUILD_SLIDE_MM, 0])
  for (const id of FRAME.slice(1)) assert.equal(Math.hypot(...of(id).from), BUILD_SLIDE_MM, id)
  const starts = FRAME.map((id) => of(id).delay)
  assert.ok(starts.every((d, i) => i === 0 ? d === 0 : d > starts[i - 1]), starts.join())
  assert.equal(build.total, starts.at(-1) + BUILD_MS)
  assert.ok(build.total <= BUILD_CAP_MS)
  // its screws wait for the last part, and the piece for its screws
  const fixings = stepFixings(p, plan, 1)
  const bench = fixingPlay(fixings, build.total, null, 1, true)
  assert.ok(bench.bodies >= build.total)
  const motion = stepMotion(FRAME, [{ ids: FRAME, from: [0, 300, 0], to: [0, 0, 0], known: true }], [FRAME], bench.total, build)
  assert.ok(motion.parts.every((x) => x.delay === bench.total && x.build === build.parts.get(x.id)))
  assert.equal(motion.total, bench.total + MOVE_MS)
  // how far out of the piece a part is: all the way before its turn, in its place after
  assert.deepEqual(buildOffset(of('pfosten1'), 0), { seen: 0, out: [0, BUILD_SLIDE_MM, 0] })
  assert.deepEqual(buildOffset(of('pfosten1'), build.total), { seen: 1, out: [0, 0, 0] })
  // a step not built on the bench has none
  assert.equal(benchBuild(project([]), planAssembly(project([])), 1), null)
})

test('parts glued before come onto a bench piece together', () => {
  const twin = { ...board('riegel2', 60, 340, 0, 480, 40, 60) }
  const glue = { id: 'leim', type: 'glued', boardA: 'riegel', boardB: 'riegel2', position: at, fasteners: [] }
  const base = project([1], [['schiene'], ['schwelle', 'pfosten1', 'riegel', 'pfosten2', 'riegel2'], ['leiste']])
  const p = { ...base, assemblies: [{ ...base.assemblies[0], boards: [...boards, twin], joints: [...joints, glue] }] }
  const build = benchBuild(p, planAssembly(p), 1)
  assert.deepEqual(build.parts.get('riegel'), build.parts.get('riegel2'))
  assert.equal(new Set([...build.parts.values()].map((x) => x.delay)).size, 4)
})

// two battens glued along their length, twice, and an angle profile of steel drawn as two plates, which is bought as one
const glue = (id, boardA, boardB) => ({ id, type: 'glued', boardA, boardB, position: at, fasteners: [] })
const battens = [
  board('doppel1b', 0, 0, 60, 800, 60, 60), board('doppel1a', 0, 0, 0, 1000, 60, 60),
  board('doppel2a', 0, 600, 0, 1000, 60, 60), board('doppel2b', 0, 540, 0, 900, 60, 60),
  { ...board('profil1', 0, 1000, 0, 500, 2, 20), materialId: 'stahl' }, { ...board('profil2', 0, 1002, 0, 500, 20, 2), materialId: 'stahl', pieceOf: 'profil1' },
  board('einzel', 0, 1200, 0, 500, 60, 60)
]
const gluedProject = (steps) => ({
  ...project([]),
  assemblies: [{ id: 'a', name: 'Musterrahmen', visible: true, boards: battens, joints: [glue('g1', 'doppel1a', 'doppel1b'), glue('g2', 'doppel2a', 'doppel2b'), glue('g3', 'profil1', 'profil2')] }],
  assemblySteps: steps.map(([bench, ...ids], i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids, ...(bench ? { bench: true } : {}) }))
})
const gluedIn = (p) => planAssembly(p).steps.map((s) => s.glued.map((piece) => piece.map((x) => x.board.id)))
const LATER = [[false, 'einzel'], [false, 'doppel2a', 'doppel2b'], [false, 'doppel1a', 'doppel1b', 'profil1', 'profil2']]

test('a bench step without a part is where the glued pieces of the later steps are made (decision 0466)', () => {
  // in the order they are needed, the longest batten of each first; a bought profile is not glued
  const p = gluedProject([[true], ...LATER])
  assert.deepEqual(gluedIn(p), [[['doppel2a', 'doppel2b'], ['doppel1a', 'doppel1b']], [], [], []])
  // not without the flag, not once the step holds a part, not for pieces that are in already or are in no step
  assert.deepEqual(gluedIn(gluedProject([[false], ...LATER]))[0], [])
  assert.deepEqual(gluedIn(gluedProject([[true, 'einzel'], ...LATER.slice(1)]))[0], [])
  assert.deepEqual(gluedIn(gluedProject([LATER[1], [true], LATER[2]])), [[], [['doppel1a', 'doppel1b']], []])
  assert.deepEqual(gluedIn(gluedProject([[true], LATER[1]]))[0], [['doppel2a', 'doppel2b']])
  // two such steps: each piece is made in the last one before it goes in
  assert.deepEqual(gluedIn(gluedProject([[true], LATER[1], [true], LATER[2]])), [[['doppel2a', 'doppel2b']], [], [['doppel1a', 'doppel1b']], []])
  // battens that go in at different steps are glued in place, not before
  assert.deepEqual(gluedIn(gluedProject([[true], [false, 'doppel1a'], [false, 'doppel1b']]))[0], [])
})

test('the step shows those pieces as its own, and the steps after it hide them until they go in', () => {
  const p = gluedProject([[true], ...LATER])
  const glued = ['doppel1a', 'doppel1b', 'doppel2a', 'doppel2b']
  assert.deepEqual(battens.map((b) => b.id).filter((id) => boardStepState(p, 0, id, true) === 'current').sort(), glued)
  assert.deepEqual([...stepHiddenIds(p, 0)].sort(), ['einzel', 'profil1', 'profil2'])
  assert.deepEqual([...stepHiddenIds(p, 1)].sort(), [...glued, 'profil1', 'profil2'].sort())
  assert.equal(boardStepState(p, 1, 'doppel1a', true), 'hidden')
  // what is installed stays where it was; the glue goes on here, so the joints within the pieces are this step's, and
  // the plates of the bought profile are joined at no step (decision 0472)
  const plan = planAssembly(p)
  assert.deepEqual(plan.steps.map((s) => [s.boards.length, s.joints.map((j) => j.id)]), [[0, ['g1', 'g2']], [1, []], [2, []], [4, []]])
})

test('the battens come onto each other, one piece after the other, and stay', () => {
  const p = gluedProject([[true], ...LATER])
  const plan = planAssembly(p)
  const build = benchBuild(p, plan, 0)
  assert.deepEqual([...build.parts.keys()], ['doppel2a', 'doppel2b', 'doppel1a', 'doppel1b'])
  assert.equal(build.parts.get('doppel2a').from, null, 'the first batten of a piece only fades in')
  assert.ok(build.parts.get('doppel2b').from && build.parts.get('doppel1b').from)
  const motion = stepMotion([...build.parts.keys()], [], [], build.total, build)
  assert.ok(motion.parts.every((m) => m.from === null && m.build), 'nothing goes in at this step')
})

test('the step says which parts are one piece and where each goes in, in the panel and in the print', () => {
  const p = gluedProject([[true], ...LATER])
  const plan = planAssembly(p)
  const t = (key, v = {}) => `${key}|${v.parts ?? ''}|${v.step ?? ''}|`
  assert.deepEqual(glueLines(plan, 0, t).map(lineParts), [['doppel2a', 'doppel2b'], ['doppel1a', 'doppel1b']])
  assert.deepEqual(glueLines(plan, 0, t).map((l) => lineText(l, (id) => id).match(/\|(\d+)\|/)?.[1]), ['3', '4'])
  assert.deepEqual(glueLines(plan, 2, t), [])
  assert.match(stepChecksHtml(p, plan, 0, {}, t, 'de', (id) => `[${id}]`), /\[doppel1a\]/)
})
