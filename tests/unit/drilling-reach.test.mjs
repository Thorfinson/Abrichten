// Spec 05, item 6 (first version): a screw is driven at the step in which the second of its parts goes in; it needs
// a free tool path along its axis (utils/drillingReach.ts). A part installed in an earlier step that lies in the
// path is reported; putting that part in a later step clears the report.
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
const { reachProblems, REACH_LIMITS, TOOL_REACH_MM } = await import('../../src/renderer/src/utils/drillingReach.ts')

const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
// a shelf unit "Regal": the bottom is screwed through the left side from outside; a neighbouring side stands 100 mm to the left
const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 564, 18, 300)
const neighbour = board('neighbour', -118, 0, 0, 18, 720, 300)
const joint = { id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
const project = (steps) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [side, bottom, neighbour], joints: [joint] }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
})

test('a screw behind a part placed in an earlier step is reported; reordering the steps clears it', () => {
  const blocked = reachProblems(project([['neighbour'], ['side', 'bottom']]))
  assert.deepEqual(blocked.map((r) => [r.step, r.jointId, r.throughId, r.blockerId, r.blockerStep, r.sameStep, r.count]),
    [[1, 'j', 'side', 'neighbour', 0, false, 3]])
  assert.deepEqual(reachProblems(project([['side', 'bottom'], ['neighbour']])), [])
})

test('in the same step the order within the step decides: reported as such', () => {
  const r = reachProblems(project([['neighbour', 'side', 'bottom']]))
  assert.deepEqual(r.map((x) => [x.blockerId, x.sameStep]), [['neighbour', true]])
})

test('a part beyond the tool reach, or a part not yet planned, blocks nothing', () => {
  const far = { ...neighbour, position: { x: -18 - TOOL_REACH_MM - 10, y: 0, z: 0 } }
  const p = project([['neighbour'], ['side', 'bottom']])
  p.assemblies[0].boards = [side, bottom, far]
  assert.deepEqual(reachProblems(p), [])
  assert.deepEqual(reachProblems(project([['side', 'bottom']])), [], 'the neighbour is in no step')
})

test('a long bit passes a low edge beside the screw; a wall along the whole path and a hammer do not (decision 0459)', () => {
  // beside the screws (their axis 9 mm above the floor of the shelf), outside: a ledge, its top 3 mm under the axis
  const reach = (beside, type = 'wood_screw') => {
    const p = project([['beside'], ['side', 'bottom']])
    p.assemblies[0].boards = [side, bottom, { ...beside, id: 'beside' }]
    p.assemblies[0].joints = [{ ...joint, fasteners: [{ ...joint.fasteners[0], type }] }]
    return reachProblems(p).map((r) => r.blockerId)
  }
  const low = (depth) => board('ledge', -depth, -60, 0, depth, 63, 300)
  assert.deepEqual(reach(low(REACH_LIMITS.bitReach - 10)), [], 'the bit reaches past it')
  assert.deepEqual(reach(low(REACH_LIMITS.bitReach + 60)), ['beside'], 'the machine behind the bit meets it')
  assert.deepEqual(reach(low(REACH_LIMITS.bitReach - 10), 'nail'), ['beside'], 'a hammer has no slim part')
  assert.deepEqual(reach(board('ledge', -40, -60, 0, 40, 80, 300)), ['beside'], 'an edge in front of the screw itself stops the bit')
})

test('dowels are pushed in, not driven: not checked', () => {
  const p = project([['neighbour'], ['side', 'bottom']])
  p.assemblies[0].joints = [{ ...joint, type: 'dowel', fasteners: [{ ...joint.fasteners[0], type: 'dowel_pin', diameter: 8, length: 35 }] }]
  assert.deepEqual(reachProblems(p), [])
})
