// Spec 05: every drilling from one list (utils/drillings.ts collectDrillings): the joints and their fasteners
// (data/fasteners.ts), the hardware and the 32 mm rows, each with its source; positions from where the parts touch
// now, from a named edge; what cannot be drilled is said. The drilling list, the diagrams and the DXF read this list.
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
const { collectDrillings, jointContact, spreadAlong, insideFace, DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { FASTENER_RULES } = await import('../../src/renderer/src/data/fasteners.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
const screw = (quantity = 3, extra = {}) => ({ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity, headType: 'countersunk', material: 'steel', ...extra })
// a shelf unit "Regal": an 18 mm side panel, a bottom screwed to it through the side, a door with two hinges
const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 564, 18, 300)
const door = board('door', 0, 0, 300, 600, 720, 19, { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }] })
const joint = { id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [screw()] }
const project = (joints = [joint], boards = [side, bottom, door]) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }] })
const rows = { ...DEFAULT_ROWS, mode: 'off' }

test('where two parts touch: the plane, the line along it, which part touches with its face', () => {
  const c = jointContact(bottom, side)
  assert.deepEqual([c.normal, c.plane, c.line, c.lineRange, c.cross, c.crossRange, c.faceA, c.faceB], ['x', 18, 'z', [0, 300], 'y', [0, 18], false, true])
  assert.equal(jointContact(bottom, board('far', 100, 400, 0, 18, 300, 300)), 'noContact')
  assert.equal(jointContact(bottom, { ...side, rotation: { x: 0, y: 20, z: 0 } }), 'turned')
  assert.deepEqual(spreadAlong(300, 3, 50), { at: [50, 150, 250], endShort: false })
  assert.deepEqual(spreadAlong(60, 2, 50), { at: [15, 45], endShort: true })
  // just as long as both end distances, or a little longer: never two pieces on one spot (decision 0458)
  assert.deepEqual(spreadAlong(100, 2, 50), { at: [25, 75], endShort: true })
  assert.deepEqual(spreadAlong(119, 2, 50).endShort, true)
  assert.deepEqual(spreadAlong(120, 2, 50), { at: [50, 70], endShort: false })
})

test('a screw joint and a hinge give their holes on every part, each with its source; deleting the joint removes them', () => {
  const plan = collectDrillings(project(), rows)
  const s = plan.byBoard.get('side'), b = plan.byBoard.get('bottom'), d = plan.byBoard.get('door')
  // through the side (it touches with its face) into the bottom's edge: clearance Ø 4 through 18 mm, countersunk Ø 8 …
  assert.deepEqual(s.map((h) => [h.kind, h.diameter, h.depth, h.through, h.countersink, h.into.face]), Array(3).fill(['clearance', 4, 18, true, 8, 'min']))
  // … 50, 150, 250 from the back edge (the side panel as drawn: back on the left, front on the right), 9 up
  assert.deepEqual(s.map((h) => [h.x, h.y]), [[50, 9], [150, 9], [250, 9]])
  assert.deepEqual(s.map((h) => h.source.kind === 'joint' && h.source.partnerId), ['bottom', 'bottom', 'bottom'])
  // pilot Ø 2.5 for the rest of the screw, 40 − 18 = 22 deep, into the bottom's left edge (E3)
  assert.deepEqual(b.map((h) => [h.kind, h.diameter, h.depth, h.into.edge, h.into.side, h.x, h.y]),
    [['pilot', 2.5, 22, 'e3', 'left', 0, 250], ['pilot', 2.5, 22, 'e3', 'left', 0, 150], ['pilot', 2.5, 22, 'e3', 'left', 0, 50]])
  // the hinge cups on the door, from the hardware, on the face toward the carcass (its back)
  assert.deepEqual(d.map((h) => [h.kind, h.diameter, h.source.kind, h.into.face, h.shown]), [['cup', 35, 'hardware', 'min', false], ['cup', 35, 'hardware', 'min', false]])
  assert.deepEqual(d.map((h) => h.n), [1, 2])
  // deleting the joint removes its drillings, and nothing else
  const without = collectDrillings(project([]), rows)
  assert.equal(without.byBoard.get('side'), undefined)
  assert.equal(without.byBoard.get('bottom'), undefined)
  assert.equal(without.byBoard.get('door').length, 2)
})

test('the drillings follow when a part moves', () => {
  const lifted = collectDrillings(project([joint], [side, { ...bottom, position: { x: 18, y: 300, z: 0 } }, door]), rows)
  assert.deepEqual(lifted.byBoard.get('side').map((h) => h.y), [309, 309, 309])
})

test('what cannot be drilled is said, never skipped', () => {
  const reasons = (joints, boards) => collectDrillings(project(joints, boards), rows).notes.filter((n) => n.source === 'joint').map((n) => n.reason)
  assert.deepEqual(reasons([{ ...joint, fasteners: [] }]), ['jointNoFastener'])
  assert.deepEqual(reasons([{ ...joint, fasteners: [screw(3, { type: 'mystery' })] }]), ['noDrillingData'])
  assert.deepEqual(reasons([{ ...joint, fasteners: [screw(3, { length: 16 })] }]), ['tooShort'])
  assert.deepEqual(reasons([{ ...joint, fasteners: [screw(3, { diameter: 0 })] }]), ['noSize'])
  // face to face (a batten on a panel): which part the screw goes through first is not known unless the joint says
  const panel = board('panel', 0, 0, 0, 600, 720, 18)
  const batten = board('batten', 0, 600, 18, 600, 40, 20)
  const face = { ...joint, boardA: 'batten', boardB: 'panel', fasteners: [screw(4, { length: 35 })] }
  assert.deepEqual(reasons([face], [panel, batten]), ['directionMissing'])
  const named = collectDrillings(project([{ ...face, fastenFrom: 'a' }], [panel, batten]), rows)
  assert.deepEqual(named.byBoard.get('batten').map((h) => h.kind), Array(4).fill('clearance'))
  assert.deepEqual(named.byBoard.get('panel').map((h) => [h.kind, h.depth]), Array(4).fill(['pilot', 15]))
  // a 40 mm screw through the 20 mm batten would come out of the 18 mm panel: said, not placed
  assert.deepEqual(reasons([{ ...face, fastenFrom: 'a', fasteners: [screw(4)] }], [panel, batten]), ['comesThrough'])
  // the joint names the edge part as the one the screw goes through, and it is shorter than that part: not drilled
  assert.deepEqual(reasons([{ ...joint, fastenFrom: 'a' }]), ['driveThroughEdge'])
  // nails and brackets need no drilling: said for the record
  assert.deepEqual(reasons([{ ...joint, fasteners: [screw(3, { type: 'nail' })] }]), ['noDrilling'])
  // a fastener over a cutout goes into air: not placed
  const holed = { ...side, cutouts: [{ id: 'c', x: 0, z: 120, width: 60, depth: 60 }] }
  const r = collectDrillings(project([joint], [holed, bottom]), rows)
  assert.deepEqual(r.notes.map((n) => n.reason), ['overCutout'])
  assert.equal(r.byBoard.get('side').length, 2)
})

test('through a batten\'s narrow side, where the joint says so and the screw is long enough (decision 0458)', () => {
  // a block 55 wide and 35 thick beside a post: its narrow side on the post's face, screwed on from the block
  const post = board('post', 55, 0, 0, 35, 700, 55), block = board('block', 0, 100, 0, 55, 200, 35)
  const on = (length) => collectDrillings(project([{ ...joint, boardA: 'block', boardB: 'post', fastenFrom: 'a', fasteners: [screw(2, { diameter: 5, length })] }], [post, block]), rows)
  const plan = on(80)
  assert.deepEqual(plan.notes, [])
  // clearance from the far edge through all 55 mm, the pilot for the rest into the post's face
  assert.deepEqual(plan.byBoard.get('block').map((h) => [h.kind, h.depth, h.through, h.into.edge]), Array(2).fill(['clearance', 55, true, 'e3']))
  assert.deepEqual(plan.byBoard.get('post').map((h) => [h.kind, h.depth]), Array(2).fill(['pilot', 25]))
  // too short to come out of the block: said, as before
  assert.deepEqual(on(50).notes.map((n) => n.reason), ['driveThroughEdge'])
  // too long for the post: it would come out
  assert.deepEqual(on(100).notes.map((n) => n.reason), ['comesThrough'])
})

test('an angle\'s screws through a thin wall into the post behind it (decision 0458)', () => {
  const wall = board('wall', 0, 0, 0, 300, 700, 6), post = board('post', 0, 0, -50, 40, 700, 50), rail = board('rail', 0, 300, 6, 40, 40, 400)
  const angle = { id: 'w', type: 'angle_bracket', diameter: 35, length: 50, quantity: 1, headType: 'pan', material: 'steel', seat: '-y' }
  const own = (extra) => screw(2, { id: 's', diameter: 4, length: 40, fastenFrom: 'each', intoA: 2, headType: 'pan', ...extra })
  const of = (boards, f = own()) => collectDrillings(project([{ ...joint, type: 'butt', boardA: 'wall', boardB: 'rail', fasteners: [angle, f] }], boards), rows)
  const plan = of([wall, post, rail])
  assert.deepEqual(plan.byBoard.get('wall').map((h) => [h.kind, h.depth, h.through]), Array(2).fill(['pilot', 6, true]))
  assert.deepEqual(plan.byBoard.get('post').map((h) => [h.kind, h.depth, h.through]), Array(2).fill(['pilot', 34, false]))
  // nothing behind, or not enough of it: it would come out, said as before
  assert.ok(of([wall, rail]).notes.some((n) => n.reason === 'eachComesThrough'))
  assert.ok(of([wall, post, rail], own({ length: 60 })).notes.some((n) => n.reason === 'eachComesThrough'))
})

test('dowels go into both parts: at most 2/3 into the face, the rest into the edge', () => {
  const dowel = { id: 'd', type: 'dowel_pin', diameter: 8, length: 35, quantity: 2, headType: 'countersunk', material: 'steel' }
  const plan = collectDrillings(project([{ ...joint, type: 'dowel', fasteners: [dowel] }]), rows)
  assert.deepEqual(plan.byBoard.get('side').map((h) => [h.kind, h.diameter, h.depth, h.into.face]), [['dowel', 8, 12, 'max'], ['dowel', 8, 12, 'max']])
  assert.deepEqual(plan.byBoard.get('bottom').map((h) => [h.kind, h.depth, h.into.edge]), [['dowel', 24, 'e3'], ['dowel', 24, 'e3']])
})

test('a cam connector: bolt in the face part, edge bore and housing in the edge part', () => {
  const cam = { id: 'c', type: 'cam_lock', diameter: 15, length: 24, quantity: 1, headType: 'countersunk', material: 'steel' }
  const plan = collectDrillings(project([{ ...joint, fasteners: [cam] }]), rows)
  assert.deepEqual(plan.byBoard.get('side').map((h) => [h.kind, h.diameter, h.depth]), [['camBolt', 5, 11.5]])
  const b = plan.byBoard.get('bottom')
  assert.deepEqual(b.map((h) => [h.kind, h.diameter, h.depth]), [['camEdge', 8, 34], ['camHousing', 15, 13.5]])
  // the housing 24 mm in from the left edge, on the bottom's top face (toward the side panel's middle)
  assert.deepEqual([b[1].x, b[1].into.face], [24, 'max'])
})

test('every fastener kind has a drilling rule with its source', () => {
  for (const [type, rule] of Object.entries(FASTENER_RULES)) {
    assert.equal(rule.source, 'guide', type)
    assert.ok(rule.drilling !== 'drilled' || typeof rule.holes === 'function', type)
  }
})

test('the face fittings sit on: toward the parts behind it, not known on a middle panel', () => {
  const carcass = [side, bottom, board('right', 582, 0, 0, 18, 720, 300)]
  assert.equal(insideFace(door, [...carcass, door]), 'min')
  assert.equal(insideFace(side, carcass), 'max')
  const middle = board('mid', 291, 18, 0, 18, 700, 300)
  assert.equal(insideFace(middle, [board('l', 18, 100, 0, 273, 18, 300), board('r', 309, 100, 0, 273, 18, 300), middle]), null)
})
