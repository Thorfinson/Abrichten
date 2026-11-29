// A direction per fastener (Fastener.fastenFrom): an angle bracket's own screws go from the bracket's side into each
// part, a through-screw from one part into the other. One direction for the whole joint drilled the bracket's screws
// as through-screws and called them "too short". The drillings, the DXF, the bracket's body and the reach check read
// the one place (utils/drillings jointDrillings); an old file without the field drills as before.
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
const { collectDrillings, jointDrillings, DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { fastenerBodies } = await import('../../src/renderer/src/utils/drillingBodies.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
const fastener = (id, type, diameter, length, quantity, extra = {}) => ({ id, type, diameter, length, quantity, headType: 'countersunk', material: 'steel', ...extra })
// a shelf unit "Regal": a short bottom held to the left side by two 40 mm angle brackets with 4 × 16 screws, 8 in all
const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 72, 18, 300)
const brackets = fastener('w', 'angle_bracket', 40, 40, 2)
const screws = (extra = {}) => fastener('s', 'wood_screw', 4, 16, 8, extra)
const joint = (fasteners) => ({ id: 'j', type: 'butt', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners })
const project = (fasteners, boards = [side, bottom], steps) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [joint(fasteners)] }],
  ...(steps ? { assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids })) } : {})
})
const rows = { ...DEFAULT_ROWS, mode: 'off' }
const reasons = (plan) => plan.notes.filter((n) => n.source === 'joint').map((n) => n.reason)

test('an old file: the bracket screws are drilled as through-screws, too short, and the list says how to enter them', () => {
  const plan = collectDrillings(project([brackets, screws()]), rows)
  assert.deepEqual(reasons(plan), ['noDrilling', 'tooShort', 'bracketScrews'])
  assert.equal(plan.byBoard.get('bottom'), undefined)
})

test('into each part: half of the screws into each part from the bracket side, never too short', () => {
  const plan = collectDrillings(project([brackets, screws({ fastenFrom: 'each' })]), rows)
  assert.deepEqual(reasons(plan), ['noDrilling'], 'only the bracket itself, for the record')
  const s = plan.byBoard.get('side'), b = plan.byBoard.get('bottom')
  // into the side's face toward the bottom, on the bracket's leg: 18 + 40 / 2 = 38 up; spread along the depth
  assert.deepEqual(s.map((h) => [h.kind, h.diameter, h.depth, h.through, h.into.face, h.y]), Array(4).fill(['pilot', 2.5, 16, false, 'max', 38]))
  assert.deepEqual(s.map((h) => h.x), [50, 116.7, 183.3, 250])
  // into the bottom's top face, 20 mm in from the side
  assert.deepEqual(b.map((h) => [h.kind, h.depth, h.into.face, h.x]), Array(4).fill(['pilot', 16, 'max', 20]))
  // the DXF reads the same list: the pilot holes are circles on the bottom
  const dxf = exportDxf([side, bottom], undefined, undefined, { workshop: { drillings: plan.byBoard } })
  // (the bottom's top face is the face its drawing shows; the side is drawn from the left, its holes seen through it)
  assert.equal((dxf.match(/\nCIRCLE\n8\nDRILL_FACE\n/g) ?? []).length, 4)
  assert.equal((dxf.match(/\nCIRCLE\n8\nDRILL_REVERSE\n/g) ?? []).length, 4)
})

test('into each part: a screw as long as the part is thick comes out of its other face, said per part', () => {
  const plan = collectDrillings(project([brackets, screws({ length: 20, fastenFrom: 'each' })]), rows)
  assert.deepEqual(plan.notes.filter((n) => n.reason === 'eachComesThrough').map((n) => [n.boardId, n.mm]), [['bottom', 18], ['side', 18]])
  assert.equal(plan.byBoard.get('side'), undefined)
})

test('a direction per fastener: a through-screw beside the bracket screws keeps its own way', () => {
  const through = fastener('t', 'wood_screw', 4, 40, 2)
  const plan = collectDrillings(project([brackets, screws({ fastenFrom: 'each' }), through]), rows)
  const side_ = plan.byBoard.get('side')
  assert.equal(side_.filter((h) => h.kind === 'clearance').length, 2, 'the 40 mm screws go through the side')
  assert.equal(side_.filter((h) => h.kind === 'pilot').length, 4)
  // face to face the fastener may name its own part, before the joint's
  const panel = board('panel', 0, 0, 0, 600, 720, 18)
  const batten = board('batten', 0, 600, 18, 600, 40, 20)
  const named = jointDrillings({ id: 'f', type: 'screw', boardA: 'batten', boardB: 'panel', position: { x: 0, y: 0, z: 0 }, fastenFrom: 'b',
    fasteners: [fastener('n', 'wood_screw', 4, 30, 2, { fastenFrom: 'a' })] }, batten, panel)
  assert.deepEqual(named.drillings.filter((h) => h.boardId === 'batten').map((h) => h.kind), ['clearance', 'clearance'])
})

test('the bracket body and its screws share the corner; the screws are reached from inside it', () => {
  const bodies = fastenerBodies(joint([brackets]), bottom, side)
  // each bracket an L above the bottom, beside the side: x from 18, y from 18
  for (const box of bodies) {
    assert.ok(box.centre[0] - box.size[0] / 2 >= 18 - 1e-6 && box.centre[1] - box.size[1] / 2 >= 18 - 1e-6)
  }
  // a panel standing in the corner in an earlier step blocks the screws into the side (the tool comes from +x), not a
  // through-screw from the side's outer face
  const inCorner = board('inner', 100, 0, 0, 18, 720, 300)
  const steps = [['inner'], ['side', 'bottom']]
  const each = reachProblems(project([brackets, screws({ fastenFrom: 'each' })], [side, bottom, inCorner], steps))
  assert.deepEqual(each.map((r) => [r.throughId, r.blockerId, r.count]), [['side', 'inner', 4]])
  const old = reachProblems(project([brackets, fastener('t', 'wood_screw', 4, 40, 3)], [side, bottom, inCorner], steps))
  assert.deepEqual(old, [], 'a through-screw goes in from the outer face, away from the corner')
})

test('loading keeps a usable direction and reports an unusable one', () => {
  const raw = project([brackets, screws({ fastenFrom: 'each' }), fastener('x', 'nail', 1.2, 25, 4, { fastenFrom: 'sideways' })])
  const loaded = validateProject(raw)
  const fs = loaded.assemblies[0].joints[0].fasteners
  assert.deepEqual(fs.map((f) => f.fastenFrom), [undefined, 'each', undefined])
  const lines = describeLoadChanges(raw, loaded).filter((c) => /fasteners/.test(c.field))
  assert.deepEqual(lines.map((c) => [c.kind, c.field]), [['removed', 'joints[0].fasteners[2].fastenFrom']])
})
