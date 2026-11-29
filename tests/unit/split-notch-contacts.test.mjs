// Split a part, notch around a part, joints from contacts (decision 0151, utils/splitPart, notchAround,
// jointsFromContacts). Before: each was done by a script that wrote the file. Known answers on an invented shelf
// "Musterregal" (a shelf 564 wide between two sides, a post through it):
//  - the shelf split across x at 300 with a 4 mm gap: two pieces 280 and 280, ends where they were; the first keeps the
//    id, the second comes right after it, in the same step; the cut edges lose their band;
//  - its joints go to the piece that touches the partner (left side → first, right side → second), a joint to a
//    partner both touch is shared, its fasteners by the length each touches; a rectangle cutout across the cut is
//    split in two, one wholly on a piece goes with it (measured from the edge its piece kept), a round hole across the
//    cut stays with its centre and is said; a key dimension's face goes with the piece that has it;
//  - the notch around the post: through the shelf, 2 mm air round the post, open to the back edge, measured from it;
//    a closed hole where the post lies inside; refused when it would cut the shelf in two;
//  - contacts: the touching pairs without a joint are proposed, nothing is added until confirmed; addJoints adds the
//    confirmed ones in one undo step, each in the assembly of its part A; pairs that overlap are no contact.
import { test, beforeEach } from 'node:test'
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { splitPlan } = await import('../../src/renderer/src/utils/splitPart.ts')
const { notchAroundPlan } = await import('../../src/renderer/src/utils/notchAround.ts')
const { contactProposals, proposedJoint } = await import('../../src/renderer/src/utils/jointsFromContacts.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { boardBox } = await import('../../src/renderer/src/utils/snap.ts')
const { faceCutout, cutoutWarnings } = await import('../../src/renderer/src/utils/geometry.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const store = () => useProjectStore.getState()
const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', ...extra })
const screws = (id, quantity, extra = {}) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity, headType: 'countersunk', material: 'steel', ...extra })

function musterregal() {
  return {
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
      part('links', 18, 720, 300, 0, 0, 0),
      part('rechts', 18, 720, 300, 582, 0, 0),
      // the shelf lies on a rail along its whole width at the back
      part('fach', 564, 18, 300, 18, 300, 0, {
        edgeBanding: { e2: true, e3: true, e4: true },
        cutouts: [{ id: 'quer', x: 250, z: 100, width: 100, depth: 50 }, { id: 'rund', x: 262, z: 200, width: 30, depth: 30, shape: 'circle' },
          { id: 'rechtsaus', x: 20, z: 30, width: 40, depth: 40, uFrom: 'max' }]
      }),
      part('leiste', 564, 40, 20, 18, 260, 0),
      // a post through the shelf, 40 × 40, 60 from the back
      part('pfosten', 40, 720, 40, 100, 0, 60)
    ], joints: [
      { id: 'jl', type: 'screw', boardA: 'fach', boardB: 'links', position: { x: 0, y: 0, z: 0 }, fasteners: [screws('fl', 2)] },
      { id: 'jr', type: 'screw', boardA: 'fach', boardB: 'rechts', position: { x: 0, y: 0, z: 0 }, fasteners: [screws('fr', 2)] },
      { id: 'jb', type: 'screw', boardA: 'fach', boardB: 'leiste', position: { x: 0, y: 0, z: 0 }, fasteners: [screws('fb', 6)] }
    ] }],
    assemblySteps: [{ id: 's1', title: 'Fach', boardIds: ['fach'] }],
    keyDimensions: [{ id: 'k', name: 'Fach rechts', a: { boardId: 'fach', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 0, minus: 0, plus: 1 }]
  }
}

beforeEach(() => {
  useUIStore.getState().setWorkspace('design')
  store().loadProject(musterregal())
})

test('the plan of a split: two pieces with their ends where they were, the gap between them, bands on the kept edges', () => {
  const plan = splitPlan(store().project, 'fach', { axis: 'x', at: 300, gap: 4 })
  assert.ok(!('problem' in plan))
  const A = boardBox(plan.first), B = boardBox({ ...plan.second, id: '' })
  assert.deepEqual([A.min.x, A.max.x, B.min.x, B.max.x], [18, 298, 302, 582])
  assert.deepEqual([plan.first.width, plan.second.width], [280, 280])
  // the face of a lying shelf: u = width (x), v = depth (z); E3 at u = 0 (left), E4 at u = U (right): the cut edges get none
  assert.deepEqual([plan.first.edgeBanding.e3, plan.first.edgeBanding.e4, plan.second.edgeBanding.e3, plan.second.edgeBanding.e4], [true, undefined, undefined, true])
  assert.equal(plan.first.edgeBanding.e2, true, 'an edge along the cut stays banded on both')
})

test('cutouts go where they lie: across the cut split, a round hole with its centre (said), from the edge each piece kept', () => {
  const plan = splitPlan(store().project, 'fach', { axis: 'x', at: 300, gap: 4 })
  assert.deepEqual(plan.cutouts.map((c) => [c.n, c.to, c.warn ?? null]), [[1, 'both', null], [2, 'first', 'circleCrosses'], [3, 'second', null]])
  const first = plan.first.cutouts.map((c) => faceCutout(plan.first, c))
  const second = plan.second.cutouts.map((c) => faceCutout({ ...plan.second, id: '' }, c))
  // on the face (u from the shelf's left end at x 18) the cut lies at 280–284: "quer" 250–350 is 250–280 on the first and
  // 284–350, so 0–66, on the second; the round hole 262–292 has its centre (277) on the first
  assert.deepEqual(first.filter((c) => c.id === 'quer').map((c) => [c.x, c.width]), [[250, 30]])
  assert.deepEqual(second.filter((c) => c.id === 'quer-2').map((c) => [c.x, c.width]), [[0, 66]])
  // the one measured from the right edge stays measured from it on the second piece, at the same distance
  const kept = plan.second.cutouts.find((c) => c.id === 'rechtsaus')
  assert.deepEqual([kept.uFrom, kept.x], ['max', 20])
})

test('joints go to the piece that touches the partner; one both touch is shared, its fasteners by length', () => {
  const plan = splitPlan(store().project, 'fach', { axis: 'x', at: 300, gap: 4 })
  assert.deepEqual(plan.joints.map((j) => [j.jointId, j.to]), [['jl', 'first'], ['jr', 'second'], ['jb', 'both']])
  assert.deepEqual(plan.keyDims, ['k'], 'the right face of the shelf now lies on the second piece')
  const id = store().splitBoard('regal', 'fach', { axis: 'x', at: 300, gap: 4 })
  assert.ok(id)
  const p = store().project
  const regal = p.assemblies[0]
  assert.deepEqual(regal.boards.map((b) => b.id), ['links', 'rechts', 'fach', id, 'leiste', 'pfosten'])
  assert.deepEqual(regal.boards.find((b) => b.id === id).partNo, 6, 'the second piece takes the next number')
  const j = Object.fromEntries(regal.joints.map((x) => [x.id, x]))
  assert.equal(j.jr.boardA, id, 'the right joint moves to the second piece')
  const copy = regal.joints.find((x) => x.id.startsWith(`${id}-j`))
  assert.deepEqual([copy.boardA, copy.boardB, copy.fasteners[0].quantity, j.jb.fasteners[0].quantity], [id, 'leiste', 3, 3], '6 screws shared 3 and 3 by the length each piece lies on the rail')
  assert.deepEqual(p.assemblySteps[0].boardIds, ['fach', id], 'the second piece goes in the same step')
  assert.equal(p.keyDimensions[0].a.boardId, id)
  // what the store wrote opens unchanged
  const written = JSON.parse(JSON.stringify(p))
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))).filter(isLoadChange), [])
})

test('a split is refused across the thickness, outside the part, on a part bought ready; a joint between the pieces on request', () => {
  assert.deepEqual(splitPlan(store().project, 'fach', { axis: 'y', at: 309 }), { problem: 'thickness' })
  assert.deepEqual(splitPlan(store().project, 'fach', { axis: 'x', at: 18.5 }), { problem: 'outside' })
  store().setBoardsRole('regal', ['pfosten'], 'bought')
  assert.deepEqual(splitPlan(store().project, 'pfosten', { axis: 'y', at: 300 }), { problem: 'ready' })
  assert.equal(store().splitBoard('regal', 'fach', { axis: 'y', at: 309 }), '')
  const id = store().splitBoard('regal', 'fach', { axis: 'x', at: 300, joinWith: 'glued' })
  const glued = store().project.assemblies[0].joints.find((x) => x.type === 'glued')
  assert.deepEqual([glued.boardA, glued.boardB], ['fach', id])
})

test('the notch around the post: 2 mm air round it, open to the back, through the shelf, measured from the back edge', () => {
  const p = store().project
  const shelf = p.assemblies[0].boards.find((b) => b.id === 'fach'), post = p.assemblies[0].boards.find((b) => b.id === 'pfosten')
  const plan = notchAroundPlan({ ...shelf, cutouts: [] }, post, { clearance: 2, openTo: 'e1' })
  // the post: x 100–140, z 60–100; the shelf from x 18: u 80–124 with the air, v from the back edge (0) to 102
  assert.deepEqual(plan.face, { x: 80, z: 0, width: 44, depth: 102 })
  assert.equal(plan.edge, 'e1')
  assert.equal(plan.cutout.vFrom, 'min')
  // nearest edge: the back too (60 mm away against 200 in front)
  assert.equal(notchAroundPlan({ ...shelf, cutouts: [] }, post, { clearance: 2 }).edge, 'e1')
  // closed: a hole inside
  const hole = notchAroundPlan({ ...shelf, cutouts: [] }, post, { clearance: 2, openTo: 'closed' })
  assert.deepEqual([hole.edge, hole.face], [undefined, { x: 80, z: 58, width: 44, depth: 44 }])
  // a part that does not pass through, and a notch across the whole shelf
  assert.deepEqual(notchAroundPlan(shelf, p.assemblies[0].boards[0], { clearance: 0 }), { problem: 'noOverlap' }, 'the side only touches the shelf')
  const wide = part('balken', 600, 40, 40, 0, 290, 100)
  assert.deepEqual(notchAroundPlan({ ...shelf, cutouts: [] }, wide, { clearance: 0, openTo: 'e1' }), { problem: 'splits' })
  // the store adds it; the collision light then sees the post in the notch, not through the shelf
  store().updateBoard('regal', 'fach', { cutouts: undefined })
  const id = store().notchAround('regal', 'fach', 'pfosten', { clearance: 2, openTo: 'e1', purpose: 'Pfosten' })
  const cut = store().project.assemblies[0].boards.find((b) => b.id === 'fach').cutouts.find((c) => c.id === id)
  assert.deepEqual([cut.purpose, cutoutWarnings(store().project.assemblies[0].boards.find((b) => b.id === 'fach')).length], ['Pfosten', 0])
})

test('contacts: the touching pairs without a joint are proposed; nothing is added until confirmed', () => {
  const { proposals, turned } = contactProposals(store().project)
  const pairs = proposals.map((p) => `${p.a}|${p.b}`).sort()
  // joined already: fach–links, fach–rechts, fach–leiste; the post passes through the shelf (an overlap, no contact)
  assert.deepEqual(pairs, ['links|leiste', 'rechts|leiste'])
  assert.equal(turned, 0)
  assert.equal(store().project.assemblies[0].joints.length, 3, 'proposing adds nothing')
  const boards = new Map(store().project.assemblies[0].boards.map((b) => [b.id, b]))
  const rule = { type: 'wood_screw', diameter: 4, length: 50, spacingMm: 150, min: 2 }
  const joints = proposals.map((p) => proposedJoint(p, boards, 'screw', rule))
  assert.deepEqual(joints.map((j) => j.fasteners[0].quantity), [2, 2], 'a 40 mm contact gets the minimum of 2')
  const before = store().project
  const ids = store().addJoints(joints)
  assert.equal(ids.length, 2)
  assert.equal(store().project.assemblies[0].joints.length, 5)
  assert.deepEqual(contactProposals(store().project).proposals, [], 'joined now: none left to propose')
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before, 'one undo step')
  assert.deepEqual(store().addJoints([{ ...joints[0], boardB: 'gibtsnicht' }]), [], 'a joint to a part that is not there is left out')
})
