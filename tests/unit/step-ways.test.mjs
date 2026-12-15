// Guards the way in and the marks of the step view (utils/stepWays, decision 0350): the arrows are the print's arrows
// (utils/insertionArrows, decision 0212) and the reach marks the print's marks (utils/stepPictureMarks, decision 0217),
// drawn from results handed in — the checks' results from the background — and never from a check asked here; a way
// that may be blocked is "not known", never free; a part with no free way gets no arrow and a mark. Invented parts: a
// shelf unit "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { insertionPaths, wayIn } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { insertionArrows, arrowsOfWays } = await import('../../src/renderer/src/utils/insertionArrows.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { stepPictureMarks, marksOfReach, MARKS_MAX } = await import('../../src/renderer/src/utils/stepPictureMarks.ts')
const { partWays, stepArrows, stepMarks } = await import('../../src/renderer/src/utils/stepWays.ts')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: `Musterteil ${id}`, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const screws = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] })
const project = (steps, boards, joints = []) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
})
const SIDES = [board('links', 18, 720, 300, [0, 0, 0]), board('rechts', 18, 720, 300, [582, 0, 0])]
const shelves = (n) => Array.from({ length: n }, (_, k) => board(`f${k}`, 564, 18, 280, [18, 100 + 100 * k, 0]))

test('the arrows of the step view are the print\'s arrows, from the results handed in', () => {
  const p = project([['links', 'rechts'], shelves(5).map((s) => s.id)], [...SIDES, ...shelves(5)])
  const plan = planAssembly(p)
  const insertion = insertionPaths(p)
  for (const index of [0, 1]) {
    const ways = partWays(insertion, index)
    const drawn = stepArrows(plan, index, ways)
    // the same arrows, the same shared one for more than three parts with one way
    assert.deepEqual(drawn.map(({ known, ...a }) => a), insertionArrows(p, plan, index))
    assert.ok(drawn.every((a) => a.known), 'every way here is free')
    // and the one rule behind both
    assert.deepEqual(arrowsOfWays(plan, index, new Map(insertion.filter((x) => x.step === index).map((x) => [x.id, wayIn(x)]))), insertionArrows(p, plan, index))
  }
  assert.deepEqual(stepArrows(plan, 1, partWays(insertion, 1)).map((a) => [a.way, a.ids]), [['front', ['f0', 'f1', 'f2', 'f3']], ['top', ['f4']]])
  // a step that is none: nothing
  assert.deepEqual(stepArrows(plan, 7, partWays(insertion, 7)), [])
  // asked for single parts (the print's picture of a hand move) the rule still gives each its own arrow
  assert.deepEqual(insertionArrows(p, plan, 1, ['f2']).map((a) => a.ids), [['f2']])
})

// a shelf boxed in on every side: bottom, top, two sides, front and back go in first
const BOX = [board('u', 600, 18, 300, [0, 0, 0]), board('o', 600, 18, 300, [0, 318, 0]), board('l', 18, 300, 300, [0, 18, 0]), board('r', 18, 300, 300, [582, 18, 0]),
  board('v', 600, 336, 18, [0, 0, 300]), board('h', 600, 336, 18, [0, 0, -18])]
const INNER = board('innen', 500, 18, 250, [50, 150, 25])

test('a part with no free way gets no arrow and a mark at its middle', () => {
  const shut = project([BOX.map((b) => b.id), ['innen']], [...BOX, INNER])
  const plan = planAssembly(shut)
  const insertion = insertionPaths(shut)
  assert.equal(insertion.find((x) => x.id === 'innen').state, 'blocked')
  const ways = partWays(insertion, 1)
  assert.deepEqual(ways.get('innen'), { kind: 'blocked' })
  assert.deepEqual(stepArrows(plan, 1, ways), [])
  assert.deepEqual(stepMarks(plan, 1, ways, []), [{ id: 'insert:innen', at: [300, 159, 150], kind: 'insert', state: 'critical', partId: 'innen', count: 1 }])
  // the step before has ways and no mark
  const first = partWays(insertion, 0)
  assert.ok([...first.values()].every((w) => w.kind === 'free'))
  assert.deepEqual(stepMarks(plan, 0, first, []), [])
})

test('a way that may be blocked is not known: a dashed arrow of its own, a mark, and never a free way', () => {
  // the box without its top, and over the opening a brace turned at an angle: its box is too generous to judge
  const open = BOX.filter((b) => b.id !== 'o')
  const brace = board('strebe', 500, 18, 60, [50, 400, 120], { rotation: { x: 0, y: 0, z: 20 } })
  const p = project([[...open.map((b) => b.id), 'strebe'], ['innen']], [...open, brace, INNER])
  const insertion = insertionPaths(p)
  const inner = insertion.find((x) => x.id === 'innen')
  assert.equal(inner.state, 'unknown', 'no way is free, and the one from above may be blocked')
  assert.equal(inner.ways.top.state, 'unknown')
  const plan = planAssembly(p)
  const ways = partWays(insertion, 1)
  assert.deepEqual(ways.get('innen'), { kind: 'unknown', way: 'top' })
  const arrows = stepArrows(plan, 1, ways)
  assert.deepEqual(arrows.map((a) => [a.way, a.ids, a.known]), [['top', ['innen'], false]])
  assert.equal(arrows[0].to[1], 168, 'it ends on the part\'s top face')
  assert.ok(arrows[0].from[1] > arrows[0].to[1])
  // the print gives a part without a free way no arrow: the dashed one is the view's, and is never among the free
  assert.deepEqual(insertionArrows(p, plan, 1), [])
  assert.deepEqual(stepMarks(plan, 1, ways, []).map((m) => [m.id, m.kind, m.state]), [['insert:innen', 'insert', 'unknown']])
})

test('the reach marks are the print\'s marks, from the reports handed in; what fails comes before what is not known', () => {
  // the right unit's bottom is screwed through its side from outside; the left unit's side stands 100 mm beside it
  const boards = [board('nachbar', 18, 720, 300, [-118, 0, 0]), board('seite', 18, 720, 300, [0, 0, 0]), board('boden', 564, 18, 300, [18, 0, 0])]
  const closed = project([['nachbar'], ['seite', 'boden']], boards, [screws('boden', 'seite')])
  const plan = planAssembly(closed)
  const reach = reachProblems(closed)
  assert.equal(reach.length, 1)
  assert.deepEqual(marksOfReach(reach, 1), stepPictureMarks(closed, plan, 1))
  assert.deepEqual(marksOfReach(reach, 0), [])
  const ways = partWays(insertionPaths(closed), 1)
  const marks = stepMarks(plan, 1, ways, reach)
  assert.deepEqual(marks.map((m) => [m.kind, m.state, m.count]), [['reach', 'critical', 1]])
  assert.deepEqual(marks[0].at, reach[0].at)
  // all three in one step: the order within the step decides — a warning
  const one = project([['nachbar', 'seite', 'boden']], boards, [screws('boden', 'seite')])
  assert.deepEqual(stepMarks(planAssembly(one), 0, partWays(insertionPaths(one), 0), reachProblems(one)).map((m) => [m.kind, m.state]), [['reach', 'warning']])
  // many parts without a way: the marks are capped, the worst first
  const many = Array.from({ length: 12 }, (_, i) => `x${i}`)
  const fake = new Map(many.map((id, i) => [id, i % 2 ? { kind: 'unknown', way: 'top' } : { kind: 'blocked' }]))
  const row = project([many], many.map((id, i) => board(id, 50, 50, 50, [i * 100, 0, 0])))
  const capped = stepMarks(planAssembly(row), 0, fake, [])
  assert.equal(capped.length, MARKS_MAX)
  assert.deepEqual(capped.map((m) => m.state), ['critical', 'critical', 'critical', 'critical', 'critical', 'critical', 'unknown', 'unknown'])
})

test('the step view asks no check: it draws what the background run gives, and nothing while that is not there', async () => {
  const read = async (rel) => (await readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  // the view's rule file and its components call no check and no project-wide function that would run one
  for (const rel of ['utils/stepWays.ts', 'components/views3d/StepPicture3D.tsx', 'components/views3d/StepArrows3D.tsx', 'components/views3d/StepLabels3D.tsx']) {
    const src = await read(rel)
    assert.doesNotMatch(src, /\b(insertionPaths|reachProblems|insertionArrows|stepPictureMarks|buildStates?|insertionOf|simulateStatics)\(/, `${rel} asks a check`)
  }
  const picture = await read('components/views3d/StepPicture3D.tsx')
  // from the run of the ways alone, not the long one of every step (decision 0465), and only when it is of the model as it is
  assert.match(picture, /const checks = useWays\(\)/)
  assert.doesNotMatch(picture, /useSteps\(/)
  assert.match(await read('store/useCheckRuns.ts'), /return run\.done && sameStepsInput\(run\.done\.input, input\) \? run\.done\.result : null/)
  assert.match(picture, /checks \? partWays\(checks\.insertion, index\) : null/)
  // no result, no arrow and no mark
  assert.match(picture, /ways \? stepArrows\(plan, index, ways\) : NO_ARROWS/)
  assert.match(picture, /const arrows = waysOn \? allArrows : NO_ARROWS/)
  assert.match(picture, /if \(!waysOn \|\| !labelsHere \|\| !ways \|\| !checks\) return NO_LABELS/)
  // an arrow is a sign over the picture: never picked, and built from two shapes made once
  const arrows = await read('components/views3d/StepArrows3D.tsx')
  assert.equal((arrows.match(/new THREE\.(Cylinder|Cone)Geometry\(/g) ?? []).length, 2)
  assert.doesNotMatch(arrows.slice(arrows.indexOf('function Arrow')), /Geometry\(/, 'no geometry is made per arrow')
  assert.equal((arrows.match(/raycast=\{NO_RAY\}/g) ?? []).length, 4)
  assert.match(arrows, /const ink = arrow\.known \? INK : NOT_KNOWN/)
  assert.match(arrows, /const dashes = arrow\.known \? 1 : DASHES/)
})
