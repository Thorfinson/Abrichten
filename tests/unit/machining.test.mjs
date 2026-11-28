// Spec 08: machining on a part that does not go through (utils/machining.ts). A step keeps its place from its
// reference edge when the part changes size; a step that does not fit is said, not built; a dado or rabbet joint
// asks its host for the groove where the other part reaches in, as deep as it reaches in, and never a guessed
// depth; a miter joint marks both parts with the angle and the long point.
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
const { placeStep, jointGroove, miterMarks, machiningFromJoints, partMachining, describeMachining } = await import('../../src/renderer/src/utils/machining.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'buche', color: '#fff', ...extra
})
const t = (key, o) => (o ? `${key}${JSON.stringify(o)}` : key)

// the worktop of the acceptance test: 35 mm thick, a drip groove 4 × 3 mm on the underside, 10 mm behind the front edge
const drip = { id: 'g', kind: 'groove', edge: 'e2', face: 'min', offset: 10, width: 4, depth: 3 }
const worktop = (depth) => board('top', 0, 900, 0, 1200, 35, depth, { machining: [drip] })

test('a groove keeps its place from its reference edge when the part changes size', () => {
  const g = placeStep(worktop(600), drip, 1)
  // E2 of a lying part is its front edge (v = depth): the groove lies 10–14 mm behind it, through, on the underside
  assert.deepEqual([g.v0, g.v1, g.u0, g.u1, g.t0, g.t1, g.through, g.problems], [586, 590, 0, 1200, 0, 3, true, []])
  const deeper = placeStep(worktop(650), drip, 1)
  assert.deepEqual([deeper.v0, deeper.v1], [636, 640], 'the front edge moved by 50 mm, the groove with it')
})

test('a step that does not fit its part is said and not built', () => {
  const T = worktop(600)
  assert.deepEqual(placeStep(T, { ...drip, depth: 35 }, 1).problems, ['deeper'])
  assert.deepEqual(placeStep(T, { ...drip, offset: 598 }, 1).problems, ['outside'])
  assert.deepEqual(placeStep(T, { ...drip, length: 1000, start: 300 }, 1).problems, ['longer'])
  assert.deepEqual(placeStep(T, { id: 'r', kind: 'rebate', edge: 'e1', face: 'max', width: 600, depth: 10 }, 1).problems, ['outside'])
  assert.deepEqual(placeStep(T, { id: 'c', kind: 'chamfer', edge: 'e2', face: 'max', size: 40 }, 1).problems, ['tooBig'])
  const stopped = placeStep(T, { ...drip, length: 400, start: 100, startFrom: 'max' }, 1)
  assert.deepEqual([stopped.u0, stopped.u1, stopped.through], [700, 1100, false], 'a stopped groove measured from the edge end')
  const round = placeStep(T, { id: 'r', kind: 'round', edge: 'e2', face: 'max', size: 3 }, 1)
  assert.deepEqual([round.v0, round.v1, round.t0, round.t1], [597, 600, 32, 35])
})

test('the groove of a dado joint is where the shelf reaches into the side, as deep as it reaches in', () => {
  const side = board('side', 0, 0, 0, 18, 720, 560)
  const shelf = board('shelf', 10, 300, 0, 572, 18, 560)
  const g = jointGroove(side, shelf, { id: 'j', type: 'dado' }, 1)
  // the side's face is height × depth; the groove runs front to back at 300–318 up, 8 mm deep into its right face
  assert.equal(g.step.kind, 'groove')
  assert.deepEqual([g.u0, g.u1, g.v0, g.v1, g.t0, g.t1, g.through, g.problems], [300, 318, 0, 560, 10, 18, true, []])
  assert.deepEqual([g.step.edge, g.step.face, g.step.offset, g.step.width, g.step.depth], ['e3', 'max', 300, 18, 8])
  // it follows the shelf
  const moved = jointGroove(side, { ...shelf, position: { x: 10, y: 400, z: 0 } }, { id: 'j', type: 'dado' }, 1)
  assert.deepEqual([moved.u0, moved.u1], [400, 418])
  // a shelf that only touches the side says nothing about the groove's depth: not guessed
  const touching = jointGroove(side, { ...shelf, position: { x: 18, y: 300, z: 0 } }, { id: 'j', type: 'dado' }, 1)
  assert.deepEqual(touching.problems, ['noDepth'])
})

test('a back let into the sides at their back edge is a rebate', () => {
  const side = board('side', 0, 0, 0, 18, 720, 560)
  const back = board('back', 10, 0, 0, 580, 720, 6)
  const g = jointGroove(side, back, { id: 'j', type: 'rabbet' }, 1)
  assert.deepEqual([g.step.kind, g.step.edge, g.step.face, g.step.width, g.step.depth, g.through], ['rebate', 'e1', 'max', 6, 8, true])
})

test('a miter joint marks both profiles with 45° and the long point, also when one stops short of the corner', () => {
  // a frame corner: a 600 rail along x and a rail along z butted against it (both 40 wide, 20 thick)
  const a = board('a', 0, 0, 0, 600, 20, 40)
  const b = board('b', 0, 0, 40, 40, 20, 360)
  const { marks, problem } = miterMarks(a, b, 'm')
  assert.equal(problem, undefined)
  const ma = marks.find((m) => m.boardId === 'a').mark, mb = marks.find((m) => m.boardId === 'b').mark
  assert.deepEqual([ma.angle, ma.end, ma.longPoint, ma.shortPoint, ma.across, ma.outside.edge], [45, 'e3', 600, 560, 'face', 'e1'])
  // b stops at a's inner side: it is sawn to the outer corner, 40 mm longer than modelled
  assert.deepEqual([mb.end, mb.longPoint, mb.shortPoint, mb.modelLength], ['e1', 400, 360, 360])
  // a box corner: the miter runs through the thickness
  const top = board('top', 0, 702, 0, 600, 18, 300)
  const side = board('side', 0, 0, 0, 18, 702, 300)
  const box = miterMarks(top, side, 'm2').marks
  assert.deepEqual(box.map((m) => [m.boardId, m.mark.across, m.mark.longPoint, m.mark.shortPoint]), [['top', 'thickness', 600, 582], ['side', 'thickness', 720, 702]])
  // two parts in line, or turned at an angle: no corner, said
  assert.equal(miterMarks(a, board('c', 600, 0, 0, 400, 20, 40), 'x').problem, 'notCorner')
  assert.equal(miterMarks(a, { ...b, rotation: { x: 0, y: 30, z: 0 } }, 'x').problem, 'turned')
})

test('a part lists its own steps, then what its joints ask for, in words', () => {
  const side = board('side', 0, 0, 0, 18, 720, 560, { machining: [{ id: 'c', kind: 'chamfer', edge: 'e2', face: 'max', size: 2 }] })
  const shelf = board('shelf', 10, 300, 0, 572, 18, 560)
  const joints = machiningFromJoints([side, shelf], [{ id: 'j', type: 'dado', boardA: 'side', boardB: 'shelf', position: { x: 0, y: 0, z: 0 }, fasteners: [] }])
  assert.deepEqual(partMachining(side, joints).map((s) => [s.n, s.step.kind, s.source.kind]), [[1, 'chamfer', 'part'], [2, 'groove', 'joint']])
  assert.deepEqual(partMachining(shelf, joints), [], 'the let-in part gets no groove')
  const words = describeMachining(side, joints, t, (id) => `L-${id}`)
  assert.equal(words.length, 2)
  assert.match(words[1].text, /machining\.kind\.groove 18 × 8/)
  assert.match(words[1].text, /machining\.fromJoint.*L-shelf/)
})

test('machining steps load, bad ones are dropped and named; the direction of a joint loads', () => {
  const raw = {
    id: 'p', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards: [
      board('top', 0, 900, 0, 1200, 35, 600, { machining: [drip, { id: 'x', kind: 'groove', edge: 'e9', face: 'min', offset: 1, width: 4, depth: 3 }, { id: 'y', kind: 'chamfer', edge: 'e1', face: 'max' }] }),
      board('side', 0, 0, 0, 18, 900, 600)
    ], joints: [{ id: 'j', type: 'screw', boardA: 'top', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [], fastenFrom: 'a' }] }]
  }
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards[0].machining, [drip])
  assert.equal(p.assemblies[0].joints[0].fastenFrom, 'a')
  const lines = describeLoadChanges(raw, p).map((c) => formatLoadChange(c, 'de'))
  assert.equal(lines.length, 2, lines.join('\n'))
  assert.match(lines[0], /Bearbeitung 2 entfernt \(groove E9\)/)
  assert.ok(!lines.some((l) => /unbekannt/.test(l)), 'machining and fastenFrom are known fields')
})

test('a groove takes nothing from a neighbour and does not change the outer or the cut size', async () => {
  const { projectCollisions } = await import('../../src/renderer/src/utils/collision.ts')
  const { cuttingDims } = await import('../../src/renderer/src/utils/cuttingDims.ts')
  const { faceAreaSqm } = await import('../../src/renderer/src/utils/boardFace.ts')
  const plain = board('top', 0, 900, 0, 1200, 35, 600)
  const grooved = worktop(600)
  // a front strip glued under the worktop, touching its underside where the groove is
  const strip = board('strip', 0, 860, 560, 1200, 40, 40)
  const collisions = (top) => projectCollisions({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [top, strip], joints: [] }] })
  assert.deepEqual(collisions(grooved), collisions(plain))
  assert.deepEqual(cuttingDims(grooved), cuttingDims(plain))
  assert.equal(faceAreaSqm(grooved), faceAreaSqm(plain))
})
