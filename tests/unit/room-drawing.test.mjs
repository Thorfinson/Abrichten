// What the views draw of the room (spec 07, decision 0255, utils/roomDrawing): a wall or a floor whose finished
// surface is known is drawn although its length, height or thickness is open — an open extent past the model by a
// margin, an open thickness at a nominal one behind the surface — and says which values are open; another element
// whose position is known is drawn flat where its size is open; anything else open is not drawn. A wall seen from
// behind fades. The drawing is never what the checks read. A room started from its corner (decision 0257).
// Invented data: a shelf unit "Musterregal" in an invented corner.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { roomDrawing, partsExtent, seenFromBehind, ROOM_DRAW_MARGIN_MM, ROOM_DRAW_THICKNESS_MM, ROOM_DRAW_EMPTY_SPAN } =
  await import('../../src/renderer/src/utils/roomDrawing.ts')
const { validateRoom, cornerRoomElements } = await import('../../src/renderer/src/utils/roomModel.ts')
const { roomReadingChanges } = await import('../../src/renderer/src/utils/roomImport.ts')

const m = (value, status = 'measured', at) => ({ value, status, ...(at ? { at } : {}) })
const OPEN = { status: 'open' }
const board = (id, [x, y, z], [w, h, d]) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
// the shelf: x 100–700, y 0–900, z 0–320
const SHELF = [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: [
  board('side-l', [100, 0, 0], [18, 900, 320]), board('side-r', [682, 0, 0], [18, 900, 320]), board('top', [118, 882, 0], [564, 18, 320])
] }]
// a back wall whose surface (z = 0) and height (1400) are known, its length and thickness open; a left wall known
// except its thickness; a floor known only by its height; a valve on the back wall whose protrusion is open; a box
// whose position is open; a socket known as a whole
const ROOM = validateRoom({ elements: [
  { id: 'back', kind: 'wall', name: 'Wand hinten', facing: '+z', position: { x: m(0, 'assumed'), y: m(0), z: m(0, 'assumed', 'max') }, width: OPEN, height: m(1400), depth: OPEN },
  { id: 'left', kind: 'wall', name: 'Wand links', facing: '+x', position: { x: m(0, 'measured', 'max'), y: m(0), z: m(0) }, width: OPEN, height: m(1400), depth: m(2600) },
  { id: 'floor', kind: 'floor', name: 'Boden', position: { x: m(0), y: m(0, 'measured', 'max'), z: m(0) }, width: OPEN, height: OPEN, depth: OPEN },
  { id: 'valve', kind: 'valve', name: 'Eckventil', facing: '+z', position: { x: m(950, 'measured', 'middle'), y: m(450), z: m(0) }, width: m(50), height: m(50), depth: OPEN },
  { id: 'loose', kind: 'box', name: 'Kiste', position: { x: OPEN, y: m(0), z: m(1200) }, width: OPEN, height: OPEN, depth: OPEN },
  { id: 'socket', kind: 'socket', name: 'Steckdose', facing: '+z', position: { x: m(300), y: m(1100), z: m(0) }, width: m(80), height: m(80), depth: m(8) }
] })
const drawn = (parts = partsExtent(SHELF)) => new Map(roomDrawing(ROOM, parts).map((d) => [d.element.id, d]))

test('a wall whose surface is known is drawn: an open length past the model, an open thickness behind the surface', () => {
  const back = drawn().get('back')
  assert.equal(back.shape, 'surface')
  assert.deepEqual(back.open.sort(), ['depth', 'width'])
  // its surface is where it is, its body a nominal thickness behind it
  assert.equal(back.box.maxZ, 0)
  assert.equal(back.box.minZ, -ROOM_DRAW_THICKNESS_MM)
  // known: from the corner, 1400 high
  assert.equal(back.box.minX, 0)
  assert.deepEqual([back.box.minY, back.box.maxY], [0, 1400])
  // open: past the outermost of the parts (700) and the known room values along x (the valve's right side 975)
  assert.equal(back.box.maxX, 975 + ROOM_DRAW_MARGIN_MM)
})

test('a wall known but for its thickness, and a floor known only by its height', () => {
  const d = drawn()
  const left = d.get('left')
  assert.equal(left.shape, 'surface')
  assert.deepEqual(left.open, ['width'])
  assert.deepEqual([left.box.minX, left.box.maxX], [-ROOM_DRAW_THICKNESS_MM, 0])
  assert.deepEqual([left.box.minZ, left.box.maxZ], [0, 2600], 'a known length is drawn as it is')
  const floor = d.get('floor')
  assert.equal(floor.shape, 'surface')
  assert.deepEqual([floor.box.minY, floor.box.maxY], [-ROOM_DRAW_THICKNESS_MM, 0])
  // under the footprint of the model: the parts and every known room value (the left wall reaches z = 2600, the
  // box z = 1200), with the margin
  assert.deepEqual([floor.box.minX, floor.box.maxX], [0, 975 + ROOM_DRAW_MARGIN_MM])
  assert.deepEqual([floor.box.minZ, floor.box.maxZ], [0, 2600 + ROOM_DRAW_MARGIN_MM])
})

test('an element whose position is known is drawn flat where its size is open; one whose position is open is not drawn', () => {
  const d = drawn()
  const valve = d.get('valve')
  assert.equal(valve.shape, 'marker')
  assert.deepEqual(valve.open, ['depth'])
  // its rosette on the wall: 50 × 50 round its middle, flat at the wall surface — how far it stands out is not drawn
  assert.deepEqual(valve.box, { minX: 925, maxX: 975, minY: 450, maxY: 500, minZ: 0, maxZ: 0 })
  assert.equal(d.has('loose'), false)
  const socket = d.get('socket')
  assert.equal(socket.shape, 'box')
  assert.deepEqual(socket.open, [])
  assert.deepEqual(socket.box, { minX: 300, maxX: 380, minY: 1100, maxY: 1180, minZ: 0, maxZ: 8 })
})

test('a wall whose surface is not known is not drawn; a wall that does not say which side faces the room neither', () => {
  const room = validateRoom({ elements: [
    { id: 'w1', kind: 'wall', name: 'Wand', facing: '+z', position: { x: m(0), y: m(0), z: m(-100) }, width: OPEN, height: OPEN, depth: OPEN },
    { id: 'w2', kind: 'wall', name: 'Wand ohne Seite', position: { x: m(0), y: m(0), z: m(0, 'measured', 'max') }, width: OPEN, height: OPEN, depth: OPEN }
  ] })
  // w1 gives its back side (z = −100) and an open thickness: where its surface lies is not known
  assert.deepEqual(roomDrawing(room, partsExtent(SHELF)), [])
})

test('without parts an open extent covers a default span; with parts it follows them', () => {
  const back = drawn(null).get('back')
  assert.equal(back.box.maxX, Math.max(ROOM_DRAW_EMPTY_SPAN[1], 975) + ROOM_DRAW_MARGIN_MM)
  const wide = [{ ...SHELF[0], boards: [...SHELF[0].boards, board('far', [4000, 0, 0], [600, 900, 320])] }]
  assert.equal(drawn(partsExtent(wide)).get('back').box.maxX, 4600 + ROOM_DRAW_MARGIN_MM)
  // an assembly that does not count is not the model
  const unticked = [{ ...SHELF[0] }, { id: 'b', name: 'aus', visible: false, joints: [], boards: [board('off', [9000, 0, 0], [100, 100, 100])] }]
  assert.equal(drawn(partsExtent(unticked)).get('back').box.maxX, 975 + ROOM_DRAW_MARGIN_MM)
})

test('a wall or floor seen from behind fades (back walls only); other elements never', () => {
  const d = drawn()
  assert.equal(seenFromBehind(d.get('back'), { x: 500, y: 800, z: 3000 }), false, 'from the room')
  assert.equal(seenFromBehind(d.get('back'), { x: 500, y: 800, z: -3000 }), true, 'from behind the back wall')
  assert.equal(seenFromBehind(d.get('left'), { x: -2000, y: 800, z: 500 }), true)
  assert.equal(seenFromBehind(d.get('left'), { x: 2000, y: 800, z: 500 }), false)
  assert.equal(seenFromBehind(d.get('floor'), { x: 500, y: -500, z: 500 }), true, 'from below the floor')
  assert.equal(seenFromBehind(d.get('floor'), { x: 500, y: 2000, z: 500 }), false)
  assert.equal(seenFromBehind(d.get('socket'), { x: 500, y: 800, z: -3000 }), false)
  // a 2D view looks along its axis from far away: by the way it looks, wherever its camera was panned to
  const far = { x: -9000, y: 9000, z: 9000 }
  assert.equal(seenFromBehind(d.get('back'), far, { x: 0, y: 0, z: -1 }), false, 'the front view looks at the back wall')
  assert.equal(seenFromBehind(d.get('left'), far, { x: 0, y: 0, z: -1 }), false, 'the front view sees the left wall edge-on')
  assert.equal(seenFromBehind(d.get('floor'), far, { x: 0, y: -1, z: 0 }), false, 'the top view looks down on the floor')
  assert.equal(seenFromBehind(d.get('back'), far, { x: 0, y: 0, z: 1 }), true, 'a view from behind the back wall')
})

test('the checks never read the drawing', async () => {
  for (const file of ['utils/roomChecks.ts', 'utils/roomModel.ts', 'utils/planSetRoom.ts']) {
    const text = (await readFile(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8'))
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    assert.ok(!/roomDrawing/.test(text), `${file} reads what the views draw`)
  }
})

test('a room started from its corner reads as it is written, and its walls and floor are drawn meeting at the origin', () => {
  const corner = cornerRoomElements({ back: 'Wand hinten', left: 'Wand links', floor: 'Boden' }, 'Raumecke im Ursprung')
  assert.deepEqual(roomReadingChanges({ elements: corner }, 'de'), [])
  const room = validateRoom({ elements: corner })
  for (const e of room.elements) {
    // the corner's coordinates are assumed, with their source; every size open, never 0
    for (const a of ['x', 'y', 'z']) assert.deepEqual([e.position[a].value, e.position[a].status, e.position[a].source], [0, 'assumed', 'Raumecke im Ursprung'])
    for (const s of ['width', 'height', 'depth']) assert.deepEqual(e[s], { status: 'open' })
  }
  const d = new Map(roomDrawing(room, partsExtent(SHELF)).map((x) => [x.element.id, x]))
  assert.deepEqual([...d.values()].map((x) => x.shape), ['surface', 'surface', 'surface'])
  assert.equal(d.get('wall-back').box.maxZ, 0)
  assert.equal(d.get('wall-back').box.minX, 0)
  assert.equal(d.get('wall-left').box.maxX, 0)
  assert.equal(d.get('wall-left').box.minZ, 0)
  assert.equal(d.get('floor').box.maxY, 0)
  // the back wall runs past the shelf (x to 700) and stands higher than it (900)
  assert.equal(d.get('wall-back').box.maxX, 700 + ROOM_DRAW_MARGIN_MM)
  assert.equal(d.get('wall-back').box.maxY, 900 + ROOM_DRAW_MARGIN_MM)
  // an id the room has already is not taken twice
  const again = cornerRoomElements({ back: 'a', left: 'b', floor: 'c' }, 's', new Set(['wall-back', 'floor']))
  assert.notEqual(again[0].id, 'wall-back')
  assert.equal(again[1].id, 'wall-left')
  assert.notEqual(again[2].id, 'floor')
})
