// Decision 0468: a fastener states where its pieces sit across the joint (Fastener.positionsAcross), one number for all
// or one per piece; missing, they sit in the middle, as before. The drilling list says the place on an edge as a
// measure from a named face, and every output reads the same place.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { acrossAt, collectDrillings, DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { drillingIntoText, drillingNoteText } = await app('renderer/src/utils/drillingText.ts')
const { holeGroups, holeGroupSpec } = await app('renderer/src/utils/drillingTree.ts')
const { validateProject, cleanAcross } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { splitPlan, applySplit } = await app('renderer/src/utils/splitPart.ts')
const { drillingMarks } = await app('renderer/src/utils/drillingDiagram.ts')
const de = await translator('de')

const rows = { ...DEFAULT_ROWS, mode: 'off' }
const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte-tanne', color: '#fff', ...extra
})
const screw = (extra = {}) => ({ id: 'f', type: 'wood_screw', diameter: 5, length: 90, quantity: 2, headType: 'countersunk', material: 'steel', ...extra })
// an invented frame corner: a batten 40 × 60 lies along x, a post stands on its end; the screws go up through the batten
const sill = board('sill', 0, 0, 0, 600, 40, 60, { grainDirection: 'width' })
const post = board('post', 0, 40, 0, 40, 700, 60, { grainDirection: 'height' })
const joint = (f, extra = {}) => ({ id: 'j', type: 'screw', boardA: 'sill', boardB: 'post', position: { x: 0, y: 40, z: 0 }, fastenFrom: 'a', fasteners: [f], ...extra })
const project = (j, boards = [sill, post]) => ({ assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards, joints: [j] }] })
const placesOf = (f, extra) => collectDrillings(project(joint(f, extra)), rows).places.map((p) => [p.point.x, p.point.z, p.placed])

test('across the joint: the middle when not stated, else one number for all or one per piece', () => {
  assert.equal(acrossAt({}, 40, 1), 20)
  assert.equal(acrossAt({ positionsAcross: [12] }, 40, 3), 12)
  assert.equal(acrossAt({ positionsAcross: [12, 28] }, 40, 1), 28)
  assert.equal(acrossAt({ positionsAcross: [41] }, 40, 0), null, 'past the contact: no place')
  // the contact runs along z (60 long) and is 40 wide along x
  assert.deepEqual(placesOf(screw({ positions: [15, 45] })), [[20, 15, true], [20, 45, true]])
  assert.deepEqual(placesOf(screw({ positions: [15, 45], positionsAcross: [12] })), [[12, 15, true], [12, 45, true]])
  assert.deepEqual(placesOf(screw({ positions: [15, 45], positionsAcross: [12, 28] })), [[12, 15, true], [28, 45, true]])
  // from the far end: each piece keeps its own place across
  assert.deepEqual(placesOf(screw({ positions: [15, 45], positionsFrom: 'max', positionsAcross: [12, 28] })), [[12, 45, true], [28, 15, true]])
})

test('a place across past the contact is not placed, and said; the others are', () => {
  const plan = collectDrillings(project(joint(screw({ positions: [15, 45], positionsAcross: [12, 55] }))), rows)
  assert.deepEqual(plan.places.map((p) => p.point.z), [15])
  const n = plan.notes.find((x) => x.reason === 'acrossOutside')
  assert.deepEqual([n.positions, n.mm], [[55], 40])
  assert.match(drillingNoteText(n, de, 'de', (id) => id), /quer angegeben bei 55 mm, neben der Berührung oder dem Schenkel \(40 mm breit\) – nicht gesetzt/)
})

test('a hole into an edge says its measure across the thickness, from a face named in the room', () => {
  const into = (f, id, boards) => {
    const p = project(joint(f), boards)
    return collectDrillings(p, rows).byBoard.get(id).map((d) => drillingIntoText(p.assemblies[0].boards.find((b) => b.id === id), d, de))
  }
  // the post is drawn from the front or the side it is thin at: 40 thick along x
  assert.deepEqual(into(screw({ positions: [15, 45] }), 'post'), Array(2).fill('Kante E3 unten, mittig (20 von links)'))
  assert.deepEqual(into(screw({ positions: [15, 45], positionsAcross: [12, 28] }), 'post'), ['Kante E3 unten, 12 von links', 'Kante E3 unten, 28 von links'])
  // the sill is drilled through its face: X and Y say the whole place, no measure across
  assert.deepEqual(into(screw({ positions: [15, 45], positionsAcross: [12, 28] }), 'sill'), Array(2).fill('Fläche unten'))
  const holes = collectDrillings(project(joint(screw({ positions: [15, 45], positionsAcross: [12, 28] }))), rows).byBoard.get('sill')
  assert.deepEqual(holes.map((h) => h.x), [12, 28])
  // two measures on one edge are two groups of the list
  const plan = collectDrillings(project(joint(screw({ positions: [15, 45], positionsAcross: [12, 28] }))), rows)
  assert.equal(holeGroups(post, plan.byBoard.get('post'), de, 'de').length, 2)
  const same = collectDrillings(project(joint(screw({ positions: [15, 45] }))), rows)
  assert.deepEqual(holeGroups(post, same.byBoard.get('post'), de, 'de').map(holeGroupSpec), ['Vorbohrung Ø 3, 50 tief, Kante E3 unten, mittig (20 von links)'])
})

test('the screws of a bracket: the number is the distance from the corner along the leg, so two sit one behind the other', () => {
  // a rail meets the post with its end; an angle 30 wide with legs of 60, its screws two in each leg
  const rail = board('rail', 40, 300, 0, 500, 40, 60)
  const j = {
    id: 'w', type: 'bracket', boardA: 'post', boardB: 'rail', position: { x: 40, y: 300, z: 0 }, fasteners: [
      { id: 'b', type: 'angle_bracket', diameter: 30, length: 60, quantity: 1, headType: 'pan', material: 'steel' },
      screw({ id: 's', diameter: 4, length: 25, quantity: 4, fastenFrom: 'each', intoA: 2, positions: [30, 30, 30, 30], positionsAcross: [20, 45, 20, 45] })
    ]
  }
  const plan = collectDrillings(project(j, [post, rail]), rows)
  const s = plan.places.filter((p) => p.fastenerId === 's')
  assert.deepEqual(s.map((p) => p.point.z), [30, 30, 30, 30], 'on the middle of the narrow face')
  const corner = { post: s.filter((p) => p.firstId === 'post').map((p) => p.point.y), rail: s.filter((p) => p.firstId === 'rail').map((p) => p.point.x) }
  assert.equal(Math.abs(corner.post[0] - corner.post[1]), 25, '20 and 45 from the corner along the post')
  assert.deepEqual(corner.rail, [60, 85], '20 and 45 from the post along the rail')
  assert.equal(plan.notes.filter((n) => n.reason.startsWith('fasteners')).length, 0)
})

test('loading: a list that fits is kept, one that does not is dropped whole and reported', () => {
  assert.deepEqual(cleanAcross([12], { type: 'wood_screw', quantity: 4 }), [12])
  assert.deepEqual(cleanAcross([12, 28], { type: 'wood_screw', quantity: 2 }), [12, 28])
  for (const [list, q] of [[[12, 28], 3], [[], 1], [[-1], 1], [['12'], 1], ['12', 1]]) assert.equal(cleanAcross(list, { type: 'wood_screw', quantity: q }), undefined)
  assert.equal(cleanAcross([12], { type: 'angle_bracket', quantity: 1 }), undefined, 'a bracket has its seat')
  const load = (f) => {
    const raw = project(joint(f))
    const checked = validateProject(structuredClone(raw))
    return { f: checked.assemblies[0].joints[0].fasteners[0], said: describeLoadChanges(raw, checked).filter(isLoadChange).map((c) => formatLoadChange(c, 'de')).filter((s) => /quer/.test(s)) }
  }
  assert.deepEqual(load(screw({ positions: [15, 45], positionsAcross: [12, 28] })), { f: screw({ positions: [15, 45], positionsAcross: [12, 28] }), said: [] })
  const odd = load(screw({ positions: [15, 45], positionsAcross: [12, 20, 28] }))
  assert.equal('positionsAcross' in odd.f, false)
  assert.equal(odd.said.length, 1)
  // a place along the joint that is dropped would shift the numbers: the list goes with it
  assert.equal('positionsAcross' in load(screw({ positions: [15, -3], positionsAcross: [12] })).f, true, 'one for all stays')
  assert.equal('positionsAcross' in load(screw({ positions: [15, -3], positionsAcross: [12, 28] })).f, false)
})

test('a part cut in two: one number for all stays with both pieces, a list per piece only with the pieces it is for', () => {
  const run = (f) => {
    const p = { assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards: [board('top', 0, 100, 0, 1000, 20, 300), board('rail', 0, 60, 0, 1000, 40, 40)],
      joints: [{ id: 'j', type: 'screw', boardA: 'top', boardB: 'rail', position: { x: 0, y: 100, z: 0 }, fastenFrom: 'a', fasteners: [f] }] }] }
    const o = { axis: 'x', at: 500 }
    const plan = splitPlan(p, 'top', o)
    let n = 0
    return applySplit(p, plan, o, () => `n${++n}`, 'top-2').assemblies[0].joints.filter((j) => j.boardB === 'rail' || j.boardA === 'rail').map((j) => j.fasteners[0].positionsAcross)
  }
  assert.deepEqual(run(screw({ quantity: 4, positionsAcross: [15] })), [[15], [15]])
  assert.deepEqual(run(screw({ quantity: 2, positions: [100, 900], positionsAcross: [15, 25] })), [[15, 25], undefined])
})

// an angle 30 wide with legs of 60 between the post's face at x 40 and a block or rail that starts at `from`
const angled = (other, f) => ({
  id: 'w', type: 'bracket', boardA: 'post', boardB: other, position: { x: 40, y: 300, z: 0 }, fasteners: [
    { id: 'b', type: 'angle_bracket', diameter: 30, length: 60, quantity: 1, headType: 'pan', material: 'steel' },
    screw({ id: 's', diameter: 4, length: 25, quantity: 2, fastenFrom: 'each', intoA: 1, positions: [30, 30], ...f })
  ]
})
const inOther = (plan, id) => plan.places.filter((p) => p.fastenerId === 's' && p.firstId === id)

test('a leg longer than the part reaches: the screw beside the part is not placed and not drilled, and said', () => {
  const block = board('block', 40, 300, 0, 30, 40, 60)
  const at = (across) => collectDrillings(project(angled('block', { positionsAcross: [across] }), [post, block]), rows)
  const past = at(45)
  assert.deepEqual(inOther(past, 'block').map((p) => p.placed), [false], '45 from the corner, the block ends at 30')
  assert.equal((past.byBoard.get('block') ?? []).length, 0)
  const n = past.notes.find((x) => x.reason === 'legPastPart')
  assert.deepEqual([n.boardId, n.partnerId, n.positions, n.mm], ['block', 'post', [45], 30])
  assert.match(drillingNoteText(n, de, 'de', (id) => id), /auf dem Schenkel bei 45 mm, aber das Teil reicht dort nur 30 mm weit – nicht gesetzt/)
  assert.deepEqual(inOther(at(29), 'block').map((p) => p.placed), [false], 'half over the edge')
  assert.deepEqual(inOther(at(15), 'block').map((p) => [p.placed, p.point.x]), [[true, 55]])
})

test('over a gap a stated place counts from the start of the leg, the middle from the middle of the gap as before', () => {
  const rail = board('rail', 70, 300, 0, 500, 40, 60)
  const at = (f) => inOther(collectDrillings(project(angled('rail', f), [post, rail]), rows), 'rail').map((p) => [p.placed, p.point.x])
  assert.deepEqual(at({ positionsAcross: [45] }), [[true, 85]], '45 from the post at x 40')
  assert.deepEqual(at({ positionsAcross: [20] }), [[false, 60]], 'in the gap of 30')
  assert.deepEqual(at({}), [[true, 85]], 'not stated: half a leg from the middle of the gap')
})

test('a part cut in two along the joint: a stated place goes with the piece it lies in, from that piece\'s start', () => {
  const run = (f) => {
    const p = { assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards: [board('top', 0, 100, 0, 1000, 20, 300), board('base', 0, 60, 0, 1000, 40, 300)],
      joints: [{ id: 'j', type: 'screw', boardA: 'top', boardB: 'base', position: { x: 0, y: 100, z: 0 }, fastenFrom: 'a', fasteners: [f] }] }] }
    const o = { axis: 'z', at: 150 }
    const plan = splitPlan(p, 'top', o)
    assert.equal(plan.joints[0].stated, true)
    const after = applySplit(p, plan, o, () => 'j2', 'top2')
    return collectDrillings(after, rows)
  }
  const one = run(screw({ quantity: 4, length: 50, positionsAcross: [200] }))
  assert.deepEqual(one.places.map((p) => [p.firstId, p.point.z]), Array(4).fill(['top2', 200]), 'where they were, all in the second piece')
  const each = run(screw({ quantity: 4, length: 50, positions: [100, 300, 500, 700], positionsAcross: [40, 200, 60, 260] }))
  assert.deepEqual(each.places.map((p) => [p.firstId, p.point.x, p.point.z]), [['top', 100, 40], ['top', 500, 60], ['top2', 300, 200], ['top2', 700, 260]])
  assert.equal([...one.notes, ...each.notes].filter((n) => n.reason === 'acrossOutside').length, 0)
})

test('a hole through a part\'s width lies on the edge it is drilled from, and its stroke runs into the wood', () => {
  // an invented rail 20 thick stands on edge, 60 high, on a base; the screws go down through its 60
  const rail = board('rail', 0, 40, 0, 600, 60, 20), base = board('base', 0, 0, 0, 600, 40, 60)
  const j = { id: 'j', type: 'screw', boardA: 'rail', boardB: 'base', position: { x: 0, y: 40, z: 0 }, fastenFrom: 'a', fasteners: [screw({ positions: [100, 500] })] }
  const plan = collectDrillings(project(j, [rail, base]), rows)
  const holes = plan.byBoard.get('rail')
  assert.deepEqual(holes.map((d) => [d.x, d.y, d.into.side, d.through, d.depth]), [[100, 60, 'top', true, 60], [500, 60, 'top', true, 60]], 'from the top edge, not where they come out')
  const [m] = drillingMarks(rail, holes, 1)
  assert.deepEqual([m.cy, m.stroke.y2], [0, 60], 'from the outline to the outline')
})

test('holes at one place of the drawing carry their numbers together', () => {
  // two screws one above the other through the thickness of the post's end: one place on its face
  const plan = collectDrillings(project(joint(screw({ positions: [30, 30], positionsAcross: [12, 28] }))), rows)
  const onSill = drillingMarks(sill, plan.byBoard.get('sill'), 1).map((m) => [m.d.n, m.label])
  const same = plan.byBoard.get('sill').every((d, _, all) => d.x === all[0].x && d.y === all[0].y)
  assert.deepEqual(onSill, same ? [[1, '1, 2'], [2, '']] : [[1, '1'], [2, '2']])
  const twice = drillingMarks(post, [{ ...plan.byBoard.get('post')[0], n: 9 }, { ...plan.byBoard.get('post')[0], n: 10 }], 1)
  assert.deepEqual(twice.map((m) => m.label), ['9, 10', ''])
})

test('a place past the contact is said once however many pieces it is for, and a joint with no piece placed says no "0 pieces"', () => {
  const past = collectDrillings(project(joint(screw({ quantity: 4, positionsAcross: [50] }))), rows)
  assert.deepEqual(past.notes.filter((n) => n.reason === 'acrossOutside').map((n) => n.positions), [[50]])
  const nails = collectDrillings(project(joint(screw({ type: 'nail', diameter: 3, positionsAcross: [50] }))), rows)
  assert.equal(nails.notes.filter((n) => n.reason === 'noDrilling').length, 0)
})
