// The frames a step closes (utils/stepFrames framesClosedAt, decision 0472). Before: a step was said to close "the
// frame" as soon as anything standing and anything lying was joined in it, and the diagonal was that of the outline of
// everything installed so far — equal diagonals of a single post on a rail, of three parts in a U, of a run of posts.
// Known answers on invented parts "Musterrahmen": the opening between four parts joined at every corner, its diagonal
// by Pythagoras, at the step that makes the last corner; nothing where there is no such rectangle. The opening is the one
// at the corners, where the tape is held: a block glued under the middle of a rail does not make it lower.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { framesClosedAt } = await app('renderer/src/utils/stepFrames.ts')

const board = (id, [x, y, z], [width, height, depth], extra = {}) => ({
  id, name: `Musterteil ${id}`, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREW : [] })
const project = (boards, joints, steps) => ({
  id: 'p', name: 'Musterrahmen', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterrahmen', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
})
/** The frames of every step */
const frames = (boards, joints, steps) => { const p = project(boards, joints, steps), plan = planAssembly(p); return plan.steps.map((_, i) => framesClosedAt(p, plan, i)) }

// two posts on a sill, a beam on top: the opening is 600 × 800, its diagonal 1000 mm
const SILL = board('schwelle', [0, 0, 0], [720, 60, 60])
const LEFT = board('links', [0, 60, 0], [60, 800, 60])
const RIGHT = board('rechts', [660, 60, 0], [60, 800, 60])
const BEAM = board('balken', [0, 860, 0], [720, 60, 60])
const CORNERS = [joint('schwelle', 'links'), joint('schwelle', 'rechts'), joint('balken', 'links'), joint('balken', 'rechts')]
const FRAME = { ids: ['schwelle', 'balken', 'links', 'rechts'], widthMm: 600, heightMm: 800, diagonalMm: 1000 }

test('four parts joined at every corner are a frame, at the step that makes the last corner and only there', () => {
  assert.deepEqual(frames([SILL, LEFT, RIGHT, BEAM], CORNERS, [['schwelle'], ['links'], ['rechts'], ['balken']]), [[], [], [], [FRAME]])
  // a later step that joins something else to it closes no frame again
  const shelf = board('ablage', [60, 400, 60], [600, 20, 200])
  assert.deepEqual(frames([SILL, LEFT, RIGHT, BEAM, shelf], [...CORNERS, joint('ablage', 'links')], [['schwelle', 'links', 'rechts', 'balken'], ['ablage']]), [[FRAME], []])
})

test('a post on a rail, three parts in a U and parts that only lie on each other have no diagonals to measure', () => {
  assert.deepEqual(frames([SILL, LEFT], CORNERS.slice(0, 1), [['schwelle', 'links']]), [[]])
  assert.deepEqual(frames([SILL, LEFT, RIGHT], CORNERS.slice(0, 2), [['schwelle', 'links', 'rechts']]), [[]])
  // the beam is only laid on the posts: nothing holds the angle that would be measured
  const loose = [...CORNERS.slice(0, 2), joint('balken', 'links', 'loose'), joint('balken', 'rechts', 'loose')]
  assert.deepEqual(frames([SILL, LEFT, RIGHT, BEAM], loose, [['schwelle', 'links', 'rechts', 'balken']]), [[]])
  // a part turned at an angle is not judged, and a gap of 40 mm between two battens is no opening
  const turned = { ...BEAM, rotation: { x: 0, y: 0, z: 8 } }
  assert.deepEqual(frames([SILL, LEFT, RIGHT, turned], CORNERS, [['schwelle', 'links', 'rechts', 'balken']]), [[]])
  const close = [SILL, LEFT, board('rechts', [100, 60, 0], [60, 800, 60]), BEAM]
  assert.deepEqual(frames(close, CORNERS, [['schwelle', 'links', 'rechts', 'balken']]), [[]])
})

test('four rails on the floor are a frame seen from above; a carcass of boards is one seen from the front', () => {
  const rails = [board('vorn', [0, 0, 500], [1000, 60, 40]), board('hinten', [0, 0, 0], [1000, 60, 40]), board('quer1', [0, 0, 40], [40, 60, 460]), board('quer2', [960, 0, 40], [40, 60, 460])]
  const joints = ['quer1', 'quer2'].flatMap((q) => [joint('vorn', q), joint('hinten', q)])
  assert.deepEqual(frames(rails, joints, [['vorn', 'hinten', 'quer1', 'quer2']])[0].map((f) => [[...f.ids].sort(), f.widthMm, f.heightMm, f.diagonalMm]),
    [[['hinten', 'quer1', 'quer2', 'vorn'], 920, 460, Math.round(Math.hypot(920, 460))]])
  const carcass = [board('seite1', [0, 0, 0], [18, 700, 300]), board('seite2', [582, 0, 0], [18, 700, 300]), board('boden', [18, 0, 0], [564, 18, 300]), board('deckel', [18, 682, 0], [564, 18, 300])]
  const corners = ['seite1', 'seite2'].flatMap((s) => [joint('boden', s), joint('deckel', s)])
  assert.deepEqual(frames(carcass, corners, [['seite1', 'seite2', 'boden', 'deckel']])[0].map((f) => [f.widthMm, f.heightMm]), [[564, 664]])
})

test('battens glued along their length, and the plates of one bought piece, are one side of the frame, named once', () => {
  // the beam is two battens glued on top of each other, the lower one shorter; it is named by the larger
  const lower = board('leiste2', [60, 830, 0], [600, 30, 60])
  const glued = [SILL, LEFT, RIGHT, BEAM, lower]
  const [step] = frames(glued, [...CORNERS, joint('balken', 'leiste2', 'glued')], [['schwelle', 'links', 'rechts', 'balken', 'leiste2']])
  assert.deepEqual(step, [{ ...FRAME, heightMm: 770, diagonalMm: Math.round(Math.hypot(600, 770)) }], 'the opening is measured to the batten below')
  // a post of two plates of one profile
  const plate = board('schenkel', [60, 60, 0], [4, 800, 60], { pieceOf: 'links' })
  const [own] = frames([SILL, LEFT, RIGHT, BEAM, plate], CORNERS, [['schwelle', 'links', 'rechts', 'balken', 'schenkel']])
  assert.deepEqual(own.map((f) => f.ids), [FRAME.ids])
  assert.equal(own[0].widthMm, 596)
})

test('the opening is measured at its corners: what is glued to the middle of a side changes nothing', () => {
  // outside 1000 × 810, sections 55: the opening is 890 × 700, its diagonal 1132 mm
  const outer = [board('unten', [0, 0, 0], [1000, 55, 45]), board('links', [0, 55, 0], [55, 700, 45]), board('rechts', [945, 55, 0], [55, 700, 45]), board('oben', [0, 755, 0], [1000, 55, 45])]
  const joints = [joint('unten', 'links'), joint('unten', 'rechts'), joint('oben', 'links'), joint('oben', 'rechts')]
  const ids = ['unten', 'oben', 'links', 'rechts']
  const want = { ids, widthMm: 890, heightMm: 700, diagonalMm: 1132 }
  const with_ = (parts, to = 'oben') => frames([...outer, ...parts], [...joints, ...parts.map((b) => joint(to, b.id, 'glued'))], [[...outer, ...parts].map((b) => b.id)])[0]
  assert.deepEqual(with_([]), [want])
  assert.deepEqual(with_([board('klotz', [400, 700, 0], [200, 55, 45])]), [want], 'a block under the middle of the upper rail')
  assert.deepEqual(with_([board('klotz', [55, 300, 0], [40, 100, 45])], 'links'), [want], 'a block on the inside of a post')
  // a batten that reaches from post to post is the edge: the tape is held at it; with a block below it, still at the batten
  const batten = board('latte', [55, 715, 0], [890, 40, 45])
  const lower = { ids, widthMm: 890, heightMm: 660, diagonalMm: Math.round(Math.hypot(890, 660)) }
  assert.deepEqual(with_([batten]), [lower])
  assert.deepEqual(with_([batten, board('klotz', [400, 660, 0], [200, 55, 45])]), [lower])
  // a block in one corner only: two diagonals that are not equal in a square frame are not asked for
  assert.deepEqual(with_([board('klotz', [55, 700, 0], [100, 55, 45])]), [])
  // a batten glued to the back of the rail, behind the plane of the posts, is not in the way
  assert.deepEqual(with_([board('leiste', [0, 600, 45], [1000, 200, 20])]), [want])
})

test('of frames that share two sides the largest is measured; frames of their own are each named', () => {
  // a middle post makes three rectangles of one: around both bays, and each bay
  const middle = board('mitte', [330, 60, 0], [60, 800, 60])
  const all = [SILL, LEFT, RIGHT, middle, BEAM]
  const joints = [...CORNERS, joint('schwelle', 'mitte'), joint('balken', 'mitte')]
  assert.deepEqual(frames(all, joints, [all.map((b) => b.id)])[0], [FRAME])
  // two frames that stand apart
  const second = [SILL, LEFT, RIGHT, BEAM].map((b) => ({ ...b, id: `${b.id}2`, position: { ...b.position, x: b.position.x + 2000 } }))
  const twice = frames([SILL, LEFT, RIGHT, BEAM, ...second], [...CORNERS, ...CORNERS.map((j) => joint(`${j.boardA}2`, `${j.boardB}2`))], [[...FRAME.ids, ...FRAME.ids.map((id) => `${id}2`)]])[0]
  assert.equal(twice.length, 2)
  assert.deepEqual(twice.map((f) => f.diagonalMm), [1000, 1000])
})
