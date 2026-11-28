// The parts checked against the room (spec 07, utils/roomChecks): a part reaching into a room element or into
// the zone that must stay free in front of one is reported with both names; the gap of a part to the wall it
// stands in front of; a check that needs an open value answers "unknown", never "ok"; a tolerance is a third
// answer; a cutout that names the element it frees is checked for what lies behind it.
// Invented room: a back wall and a left wall meeting in an inside corner, a floor, a socket. Invented parts:
// a shelf unit "Musterregal".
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
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { roomReport, wallGaps, roomCounts, roomReportOf } = await import('../../src/renderer/src/utils/roomChecks.ts')
const { roomFindingText, cutoutCheckText, wallGapText } = await import('../../src/renderer/src/utils/roomText.ts')
const { partLabels, partTitle } = await import('../../src/renderer/src/utils/partLabel.ts')

const m = (value, status = 'measured') => ({ value, status })
const OPEN = { status: 'open' }
const box = (x, y, z, w, h, d) => ({ position: { x: m(x), y: m(y), z: m(z) }, width: m(w), height: m(h), depth: m(d) })
/** Back wall: finished surface at z = 0; left wall: at x = 0; floor: at y = 0 (decision 0040) */
const WALLS = [
  { id: 'wall-back', kind: 'wall', name: 'Rückwand Raum', ...box(-100, 0, -100, 3200, 2500, 100), facing: '+z' },
  { id: 'wall-left', kind: 'wall', name: 'Wand links', ...box(-100, 0, -100, 100, 2500, 2100), facing: '+x' },
  { id: 'floor', kind: 'floor', name: 'Boden', ...box(-100, -100, -100, 3200, 100, 2100) }
]
/** A socket on the back wall, standing out 12 mm, with 60 mm to keep free in front of it */
const SOCKET = { id: 'socket', kind: 'socket', name: 'Steckdose', ...box(400, 300, 0, 80, 80, 12), facing: '+z', keepFree: { depth: m(60) } }

const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const project = (boards, elements = [...WALLS, SOCKET], extra = {}) => validateProject({
  id: 'p', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards }],
  ...(elements ? { room: { elements } } : {}), ...extra
})
const words = (p) => {
  const labels = partLabels(p.assemblies)
  const byId = new Map(p.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const t = (key, v = {}) => `${key}${Object.keys(v).length ? ' ' + JSON.stringify(v) : ''}`
  return { t, unit: 'mm', lang: 'de', room: p.room, part: (id) => partTitle(labels.get(id), byId.get(id)?.name ?? id) }
}

const SIDE = board('side', 'Seite links', [10, 0, 0], [18, 700, 300])

test('walls, a socket with a keep-free zone, and a part entering it: reported with both names', () => {
  const back = board('back', 'Rückwand', [28, 0, 20], [564, 700, 8])         // 8 mm, 20 mm off the wall: in the zone
  const p = project([SIDE, back])
  const r = roomReport(p)
  const zone = r.findings.filter((f) => f.kind === 'keepFree')
  assert.equal(zone.length, 1)
  assert.equal(zone[0].boardId, 'back')
  assert.equal(zone[0].elementId, 'socket')
  assert.equal(zone[0].state, 'conflict')
  assert.equal(zone[0].depth, 8)
  const text = roomFindingText(zone[0], words(p))
  assert.match(text, /room\.finding\.keepFree/)
  assert.match(text, /"part":"Regal 2 Rückwand"/, 'the part with its label and name')
  assert.match(text, /"element":"Steckdose"/, 'the element by its name')
  // nothing else: the side panel touches the walls and the floor, it does not reach into them
  assert.deepEqual(r.findings.map((f) => f.kind), ['keepFree'])
  assert.deepEqual(roomCounts(r), { problems: 1, unknown: 0 })
})

test('a part reaching into a room element is reported, with how far', () => {
  const shelf = board('shelf', 'Boden', [28, 290, 0], [564, 18, 300])        // y 290–308 against the socket at 300–380
  const r = roomReport(project([SIDE, shelf]))
  const hit = r.findings.find((f) => f.kind === 'intersects')
  assert.equal(hit.boardId, 'shelf')
  assert.equal(hit.elementId, 'socket')
  assert.equal(hit.state, 'conflict')
  assert.equal(hit.depth, 8)
})

test('a part 10 mm from a wall: the gap is shown on that side', () => {
  const p = project([SIDE])
  const gaps = wallGaps(p, SIDE)
  const left = gaps.find((g) => g.elementId === 'wall-left')
  assert.equal(left.side, 'left')
  assert.equal(left.gap, 10)
  assert.equal(left.state, 'clear')
  assert.deepEqual(left.from, { x: 10, y: 350, z: 150 })
  assert.deepEqual(left.to, { x: 0, y: 350, z: 150 })
  // nearest first: back wall and floor at 0, then the left wall
  assert.deepEqual(gaps.map((g) => [g.elementId, g.side, g.gap]), [['wall-back', 'back', 0], ['floor', 'bottom', 0], ['wall-left', 'left', 10]])
  assert.match(wallGapText(left, words(p)), /room\.gap\.value .*"gap":"10 mm"/)
})

test('a wall the part does not stand in front of gives no gap', () => {
  const far = board('far', 'Seite rechts', [3200, 0, 0], [18, 700, 300])     // beyond the end of the back wall
  assert.equal(wallGaps(project([far]), far).find((g) => g.elementId === 'wall-back'), undefined)
})

test('an old project without a room: nothing to check, nothing changes', () => {
  const p = project([SIDE], null)
  assert.equal(p.room, undefined)
  assert.deepEqual(roomReport(p), { findings: [], purposes: [] })
  assert.deepEqual(wallGaps(p, SIDE), [])
})

test('one room value left open: the check that needs it says unknown, never ok', () => {
  const back = board('back', 'Rückwand', [28, 0, 20], [564, 700, 8])
  const far = board('far', 'Seite rechts', [1500, 0, 0], [18, 700, 300])     // far to the right of the socket
  const p = project([back, far], [...WALLS, { ...SOCKET, depth: OPEN }])     // how far the socket stands out: open
  const r = roomReport(p)
  const onBack = r.findings.filter((f) => f.boardId === 'back')
  assert.deepEqual(onBack.map((f) => [f.kind, f.state]), [['intersects', 'unknown'], ['keepFree', 'unknown']])
  assert.deepEqual(onBack[0].open, ['depth'])
  assert.match(roomFindingText(onBack[0], words(p)), /room\.finding\.intersectsUnknown .*"open":"room\.field\.depth"/)
  // what the known values decide, they decide: the far part is clear of the socket whatever its depth
  assert.equal(r.findings.filter((f) => f.boardId === 'far').length, 0)
  assert.deepEqual(roomCounts(r), { problems: 0, unknown: 2 })
  // a wall's open position: its gap is unknown, not 0
  const p2 = project([SIDE], [{ ...WALLS[1], width: OPEN }])
  const g = wallGaps(p2, SIDE)[0]
  assert.equal(g.gap, null)
  assert.equal(g.state, 'unknown')
  assert.deepEqual(g.open, ['width'])
})

test('a tolerance is a third answer: within it is not clear', () => {
  const back = board('back', 'Rückwand', [28, 0, 15], [564, 700, 8])         // 3 mm in front of the socket
  const r = roomReport(project([back], [{ ...SOCKET, keepFree: undefined, tolerance: 5 }]))
  assert.deepEqual(r.findings.map((f) => [f.kind, f.state, f.gap]), [['intersects', 'tolerance', 3]])
  const gaps = wallGaps(project([SIDE], [{ ...WALLS[1], tolerance: 15 }]), SIDE)
  assert.equal(gaps[0].state, 'tolerance', '10 mm from a wall that may lie 15 mm off')
})

test('a part\'s own cutout frees what lies in it; an opening frees the wall', () => {
  // the back panel 5 mm off the wall: the socket stands 7 mm into it
  const back = (cutouts) => board('back', 'Rückwand', [10, 0, 5], [600, 700, 8], cutouts ? { cutouts } : {})
  const noKeep = { ...SOCKET, keepFree: undefined }
  assert.equal(roomReport(project([back()], [noKeep])).findings[0].depth, 7)
  // a hole round the socket (face: x along the width, y along the height)
  const hole = [{ id: 'c1', x: 380, z: 290, width: 100, depth: 100 }]
  assert.deepEqual(roomReport(project([back(hole)], [noKeep])).findings, [])
  // a part standing in a window reveal reaches into the wall's box there, but the opening frees it
  const sill = board('sill', 'Fensterbank', [1000, 900, -100], [800, 20, 120])
  const window = { id: 'window', kind: 'opening', name: 'Fenster', ...box(950, 900, -100, 900, 1200, 100) }
  assert.deepEqual(roomReport(project([sill], [WALLS[0], window])).findings, [])
  assert.equal(roomReport(project([sill], [WALLS[0]])).findings[0].state, 'conflict')
})

test('only parts that count are checked (the tick); the room is never one of them', () => {
  const shelf = board('shelf', 'Boden', [28, 290, 0], [564, 18, 300])
  const p = validateProject({ assemblies: [{ id: 'a', name: 'Variante', visible: false, joints: [], boards: [shelf] }], room: { elements: [SOCKET] } })
  assert.deepEqual(roomReport(p).findings, [])
})

test('a cutout whose purpose is blocked by a part behind it is reported; one whose element moved away too', () => {
  // the back panel stands 40 mm in front of the wall; a hole for the socket; a post in between
  const hole = [{ id: 'c1', x: 380, z: 290, width: 100, depth: 100, purpose: 'Steckdose', roomElementId: 'socket' }]
  const back = board('back', 'Rückwand', [10, 0, 40], [600, 700, 8], { cutouts: hole })
  const post = board('post', 'Pfosten', [420, 0, 12], [40, 700, 28])
  const socket = { ...SOCKET, keepFree: undefined }
  const p = project([back, post], [socket])
  const [c] = roomReport(p).purposes
  assert.equal(c.state, 'blocked')
  assert.equal(c.elementId, 'socket')
  assert.deepEqual(c.behind.map((b) => b.boardId), ['post'])
  assert.match(cutoutCheckText(c, words(p)), /room\.cutout\.blocked .*"element":"Steckdose".*Regal 2 Pfosten/)
  assert.deepEqual(roomCounts(roomReport(p)), { problems: 1, unknown: 0 })
  // without the post: it frees the socket, and nothing lies behind
  const clear = roomReport(project([back], [socket])).purposes[0]
  assert.equal(clear.state, 'clear')
  assert.deepEqual(clear.behind, [])
  // the socket moved along the wall: the cutout no longer frees it
  assert.equal(roomReport(project([back], [{ ...socket, ...box(1200, 300, 0, 80, 80, 12) }])).purposes[0].state, 'lost')
  // an element the room does not have
  assert.equal(roomReport(project([back], [WALLS[0]])).purposes[0].state, 'missing')
  // the socket's depth open: unknown, not clear
  const unknown = roomReport(project([back, post], [{ ...socket, depth: OPEN }])).purposes[0]
  assert.equal(unknown.state, 'unknown')
  assert.deepEqual(unknown.open, ['depth'])
})

test('a cutout with a purpose but no room element: not checked, the nearest parts behind it listed', () => {
  const vent = [{ id: 'v1', x: 100, z: 20, width: 200, depth: 40, purpose: 'Lüftung' }]
  const plinth = board('plinth', 'Sockel', [0, 0, 300], [600, 80, 18], { cutouts: vent })
  const block = board('block', 'Klotz', [150, 0, 100], [50, 80, 50])
  const p = project([plinth, block], [])
  const [c] = roomReport(p).purposes
  assert.equal(c.state, 'noElement')
  assert.deepEqual(c.behind, [{ boardId: 'block', distance: 150 }])
  assert.deepEqual(roomCounts(roomReport(p)), { problems: 0, unknown: 1 })
  assert.deepEqual(roomReportOf(roomReport(p), 'plinth').purposes.length, 1)
})

test('the report is computed once per change of the parts or the room', () => {
  const p = project([SIDE, board('shelf', 'Boden', [28, 290, 0], [564, 18, 300])])
  assert.equal(roomReport(p), roomReport({ ...p }))
  const other = roomReport({ ...p, room: { elements: [{ ...SOCKET, keepFree: undefined }] } })
  assert.notEqual(roomReport(p), other)
  assert.equal(other.findings.length, 1)
})
