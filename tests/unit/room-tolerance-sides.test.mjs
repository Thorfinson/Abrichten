// Room tolerance per side and keep-free zones of more than one box (decision 0133): a box on the wall may be ±10 mm
// along the wall but exact in how far it stands out, so a panel 3 mm in front of it is judged on that side; a socket
// keeps room for the plug in front and a strip for the cable below. Invented room of a shelf unit "Regal".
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
const { roomReport, wallGaps } = await import('../../src/renderer/src/utils/roomChecks.ts')
const { validateRoom, toleranceOf, keepFreeBoxes, knownBox, openValues } = await import('../../src/renderer/src/utils/roomModel.ts')
const { roomFindingText } = await import('../../src/renderer/src/utils/roomText.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

const m = (value) => ({ value, status: 'measured' })
const at = (x, y, z) => ({ x: m(x), y: m(y), z: m(z) })
const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
const project = (boards, elements) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }], room: { elements } })
// a junction box on the back wall, standing 40 mm out of it; a back panel 3 mm in front of it
const box = (extra = {}) => ({ id: 'dose', kind: 'box', name: 'Abzweigdose', position: at(1000, 500, 0), width: m(100), height: m(100), depth: m(40), facing: '+z', tolerance: 10, ...extra })
const panel = board('rueckwand', 900, 400, 43, 300, 300, 18)

test('one tolerance on every side: a panel 3 mm in front of the box is "within the tolerance"', () => {
  const f = roomReport(project([panel], [box()])).findings
  assert.deepEqual(f.map((x) => [x.kind, x.state, x.gap, x.tol]), [['intersects', 'tolerance', 3, 10]])
})

test('a tolerance per side: exact how far it stands out, ±10 along the wall — the panel in front is clear', () => {
  const exact = box({ toleranceSides: { '+z': 1 } })
  assert.deepEqual(toleranceOf(exact), { '+x': 10, '-x': 10, '+y': 10, '-y': 10, '+z': 1, '-z': 10 })
  assert.deepEqual(roomReport(project([panel], [exact])).findings, [])
  // a part beside the box along the wall is still judged with its ±10
  const beside = board('seite', 1105, 450, 0, 18, 200, 300)
  const f = roomReport(project([beside], [exact])).findings
  assert.deepEqual(f.map((x) => [x.state, x.gap, x.tol]), [['tolerance', 5, 10]])
})

test('the gap to a wall takes the tolerance of its surface toward the room', () => {
  const wall = { id: 'w', kind: 'wall', name: 'Wand', position: at(0, 0, -100), width: m(3000), height: m(2500), depth: m(100), facing: '+z', tolerance: 10, toleranceSides: { '+z': 2 } }
  const g = wallGaps(project([panel], [wall]), board('r', 900, 400, 5, 300, 300, 18))
  assert.deepEqual(g.map((x) => [x.gap, x.tolerance, x.state]), [[5, 2, 'clear']])
})

test('a socket keeps room for the plug and a strip for the cable: each zone checked, named in the finding', () => {
  const socket = {
    id: 'sd', kind: 'socket', name: 'Steckdose', position: at(500, 300, 0), width: m(80), height: m(80), depth: m(20), facing: '+z',
    keepFree: { depth: m(50) },
    keepFreeZones: [{ name: 'Kabel', depth: m(20), sides: { '-y': m(300), '-x': m(-30), '+x': m(-30) } }]
  }
  const zones = keepFreeBoxes(socket).map((z) => [z.zone ?? null, z.name ?? null, knownBox(z.box)])
  assert.deepEqual(zones, [
    [null, null, { minX: 500, maxX: 580, minY: 300, maxY: 380, minZ: 20, maxZ: 70 }],
    [0, 'Kabel', { minX: 530, maxX: 550, minY: 0, maxY: 380, minZ: 20, maxZ: 40 }]
  ])
  // a plinth panel 5 mm off the wall below the socket: clear of the plug's room, 3 mm into the cable strip
  const plinth = board('sockel', 400, 0, 5, 300, 100, 18)
  const f = roomReport(project([plinth], [socket])).findings
  assert.deepEqual(f.map((x) => [x.kind, x.state, x.zone, x.zoneName, x.depth]), [['keepFree', 'conflict', 0, 'Kabel', 3]])
  const text = roomFindingText(f[0], { t: (k, v) => `${k} ${JSON.stringify(v)}`, unit: 'mm', lang: 'de', part: (id) => id, room: { elements: [socket] } })
  assert.match(text, /Steckdose · Kabel/)
  // an open reach is unknown, named by its path
  const open = { ...socket, keepFreeZones: [{ name: 'Kabel', depth: m(20), sides: { '-y': { status: 'open' } } }] }
  assert.deepEqual(openValues(open), ['keepFreeZones[0].sides.-y'])
  assert.deepEqual(roomReport(project([plinth], [open])).findings.map((x) => [x.state, x.open]), [['unknown', ['keepFreeZones[0].sides.-y']]])
})

test('loading keeps usable sides and zones and reports the rest', () => {
  const el = box({ toleranceSides: { '+z': 1, up: 3, '-x': -2 }, keepFreeZones: [{ name: 'Kabel', depth: m(20), sides: { '-y': m(300), below: m(5) } }, 'none'] })
  const room = validateRoom({ elements: [el] })
  assert.deepEqual(room.elements[0].toleranceSides, { '+z': 1 })
  assert.deepEqual(Object.keys(room.elements[0].keepFreeZones[0].sides), ['-y'])
  assert.equal(room.elements[0].keepFreeZones.length, 1)
  const raw = { id: 'p', name: 'Musterregal', createdAt: 'x', updatedAt: 'x', assemblies: [], room: { elements: [el] } }
  // each named by the element (or the zone) it is in
  const lines = describeLoadChanges(raw, validateProject(structuredClone(raw))).map((c) => [c.where, c.field])
  assert.deepEqual(lines, [['Abzweigdose', 'toleranceSides.up'], ['Abzweigdose', 'toleranceSides.-x'], ['Kabel', 'sides.below'], ['Abzweigdose', 'keepFreeZones[1]']])
})
