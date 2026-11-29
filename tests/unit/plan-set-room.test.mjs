// The plan set showed no room and no dimension from a room corner (decision 0201). A sheet now draws the walls and the
// floor beside the piece, the sockets and connections as outlines over the parts, and dimensions running from the room
// corner to the piece and to each element, each with how its value is known; an element with an open value is said,
// never drawn at a guessed place; a project without a room is drawn exactly as before. The room is reference geometry.
// Known answers on an invented shelf unit "Musterregal" 600 × 720 × 300 that stands 400 mm from the left wall, 20 mm
// off the back wall, on the floor; a socket behind it and a valve with an open height.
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
const { planSheetSvg, planSetHtml, planSetSpecs, roomSheetWords, VIEW_FRAME } = await import('../../src/renderer/src/utils/planSet.ts')
const { roomOnSheet, roomChain, faceOnSheet, roomPrint } = await import('../../src/renderer/src/utils/planSetRoom.ts')
const { modelFingerprint, changesBetween, modelPrints, withPrintedSet, changesSinceLastSet, changeText, validatePlanSets } = await import('../../src/renderer/src/utils/planSetLog.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const m = (value, status = 'measured', extra = {}) => ({ value, status, ...extra })
const open = { status: 'open' }
const board = (id, x, y, z, width, height, depth, partNo) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', partNo
})
// the unit from x = 400 to 1000, y = 0 to 720, z = 20 to 320
const boards = () => [board('left', 400, 0, 20, 18, 720, 300, 1), board('right', 982, 0, 20, 18, 720, 300, 2), board('bottom', 418, 0, 20, 564, 18, 300, 3), board('top', 418, 702, 20, 564, 18, 300, 4)]
const el = (id, kind, name, pos, size, extra = {}) => ({ id, kind, name, position: { x: pos[0], y: pos[1], z: pos[2] }, width: size[0], height: size[1], depth: size[2], ...extra })
const room = () => ({ elements: [
  el('wl', 'wall', 'Wand links', [m(-100), m(0), m(-100)], [m(100), m(2500), m(3000)], { facing: '+x' }),
  el('wb', 'wall', 'Rückwand', [m(-100), m(0), m(-100, 'estimated')], [m(4000), m(2500), m(100)], { facing: '+z' }),
  el('fl', 'floor', 'Boden', [m(-100), m(-100), m(-100)], [m(4000), m(100), m(3000)]),
  // a socket on the back wall, its middle 700 from the left wall and 300 above the floor, read from a photo
  el('so', 'socket', 'Steckdose', [m(700, 'photo', { at: 'middle' }), m(300, 'measured', { at: 'middle' }), m(0)], [m(80), m(80), m(10)], { facing: '+z' }),
  // a valve whose height nobody measured yet
  el('va', 'valve', 'Eckventil', [m(900), open, m(0)], [m(40), m(40), m(60)], { facing: '+z' }),
  // a window far to the right
  el('wi', 'opening', 'Fenster', [m(3000), m(900), m(-100)], [m(900), m(1200), m(100)], { facing: '+z' })
] })
const project = (extra = {}) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: boards(), joints: [] }], room: room(), ...extra })
const t = translateFrom(deWords)
const words = (lang = 'de') => {
  const tr = translateFrom(lang === 'de' ? deWords : enWords)
  return { title: 'Ansicht', revision: 'Rev. 1', release: { state: 'draft', title: 'Entwurf', changes: [], line: 'Entwurf' }, projectName: 'Musterregal',
    scale: (n) => `M 1:${n}`, chainNames: { overall: 'Gesamt', bays: 'Fächer', parts: 'Teile' }, empty: 'leer', lang, room: roomSheetWords(tr) }
}
const texts = (svg, attr) => [...svg.matchAll(new RegExp(`<g data-chain="room" data-axis="${attr}">(.*?)</g></g>|<g data-chain="room" data-axis="${attr}">(.*?)</g>\\n`, 'gs'))].map((x) => x[0])
const labels = (chunk) => [...chunk.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1])

test('what a sheet shows of the room: faces across it, shapes over the parts, an open value named', () => {
  const front = roomOnSheet(room(), VIEW_FRAME.front)
  // from the front: the left wall is a face at x = 0 with its body to the left, the floor one at y = 0 with its body below
  assert.deepEqual(front.faces.map((f) => [f.id, f.axis, f.at, f.body]), [['wl', 0, 0, -1], ['fl', 1, 0, -1]])
  assert.deepEqual(front.shapes.map((s) => [s.id, s.box]), [['so', [660, 260, 740, 340]], ['wi', [3000, 900, 3900, 2100]]])
  assert.deepEqual(front.open, [{ id: 'va', name: 'Eckventil', values: ['position.y'] }])
  // from above the back wall is a face (its finished face at z = 0, the wall side at the top), the floor is the paper
  const top = roomOnSheet(room(), VIEW_FRAME.top)
  assert.deepEqual(top.faces.map((f) => [f.id, f.axis, f.at, f.body]), [['wl', 0, 0, -1], ['wb', 1, 0, 1]])
  // a section from the front at z = 5 leaves out nothing behind it, one at z = -200 everything in front of it
  assert.equal(roomOnSheet(room(), VIEW_FRAME.front, -200).shapes.length, 0)
})

test('dimensions run from the room corner to the piece and to each element, each as well known as its weakest value', () => {
  const on = roomOnSheet(room(), VIEW_FRAME.front)
  const across = roomChain(on, 0, 400, 1000, [0, 0, 1000, 720])
  assert.equal(across.from.id, 'wl')
  // from the left wall: the piece begins at 400 and ends at 1000; the socket's middle at 700, read from a photo
  assert.deepEqual(across.ticks.map((k) => [k.distance, k.what, k.basis.known]), [[400, 'parts', 'measured'], [700, 'element', 'photo'], [1000, 'parts', 'measured']])
  const up = roomChain(on, 1, 0, 720, [0, 0, 1000, 720])
  assert.equal(up.from.id, 'fl')
  assert.deepEqual(up.ticks.map((k) => [k.distance, k.what, k.name ?? null]), [[300, 'element', 'Steckdose'], [720, 'parts', null]], 'the piece stands on the floor: no tick at 0')
  // from above, the depth is measured from the back wall, whose place is estimated: so is every dimension from it
  const top = roomOnSheet(room(), VIEW_FRAME.top)
  const deep = roomChain(top, 1, -320, -20, [0, -320, 1000, 0])
  assert.equal(deep.from.id, 'wb')
  assert.deepEqual(deep.ticks.filter((k) => k.what === 'parts').map((k) => [k.distance, k.basis.known]), [[320, 'estimated'], [20, 'estimated']])
  // no wall on that side, no dimension from the room: nothing is made up
  assert.equal(roomChain({ faces: [], shapes: on.shapes, open: [] }, 0, 400, 1000), null)
  // a wall further away than the piece is wide (and more than a metre) is not on the sheet
  assert.equal(faceOnSheet({ at: 0 }, 400, 1000), true)
  assert.equal(faceOnSheet({ at: -2000 }, 400, 1000), false)
})

test('a sheet with a room: walls, the socket, running dimensions with their marks, what is open and what lies outside', () => {
  const svg = planSheetSvg(project(), { view: 'front' }, words())
  assert.equal((svg.match(/data-room-face="/g) ?? []).length, 2, 'the left wall and the floor')
  assert.match(svg, /data-room-face="wl".*?>Wand links</s)
  assert.match(svg, /data-room-shape="so".*?>Steckdose</s)
  assert.doesNotMatch(svg, /data-room-shape="va"/, 'a valve with an open height is not drawn')
  assert.match(svg, /data-room-open>Raum nicht gezeichnet, Wert offen: Eckventil \(position\.y\)</)
  assert.match(svg, /data-room-outside>Raum außerhalb des Blatts: Fenster</)
  // the running dimensions from the left wall and from the floor
  const [h] = texts(svg, 'h'), [v] = texts(svg, 'v')
  assert.deepEqual(labels(h), ['400', '700 F', '1000'])
  assert.deepEqual(labels(v), ['300', '720'])
  assert.equal((svg.match(/data-room-origin\/>/g) ?? []).length, 2, 'both origins are on the sheet')
  assert.match(svg, /data-room-legend>Maße ab Raumecke: Wand links, Boden · F aus Foto</)
  // the scale takes the wall in: 1000 mm across no longer fits at 1:5
  assert.match(svg, />M 1:10</)
  // in English
  assert.match(planSheetSvg(project(), { view: 'front' }, words('en')), /data-room-legend>Dimensions from the room corner: Wand links, Boden · p from a photo</)
  // from above: measured from the estimated back wall, and said
  const top = planSheetSvg(project(), { view: 'top' }, words())
  assert.match(top, /g geschätzt/)
  assert.deepEqual(labels(texts(top, 'v')[0]).sort(), ['20 g', '320 g'])
})

test('a project without a room, and a sheet without the room\'s words, are drawn as before', () => {
  const w = words()
  const { room: _r, ...plain } = w
  const without = planSheetSvg(project({ room: undefined }), { view: 'front' }, w)
  assert.doesNotMatch(without, /data-room|id="wall"|data-chain="room"/)
  assert.equal(planSheetSvg(project({ room: undefined }), { view: 'front' }, plain), without, 'the same bytes with and without the words')
  assert.equal(planSheetSvg(project(), { view: 'front' }, plain), without, 'without the words the room is not drawn')
  // the document passes the words only for a project with a room
  const spec = planSetSpecs([])
  const ctx = { t, lang: 'de', release: { state: 'draft', title: 'Entwurf', changes: [], line: 'Entwurf' }, revision: 'Rev. 1' }
  assert.match(planSetHtml(project(), spec, ctx), /data-room-face=/)
  assert.doesNotMatch(planSetHtml(project({ room: undefined }), spec, ctx), /data-room/)
  assert.doesNotMatch(planSetHtml(project({ room: { elements: [] } }), spec, ctx), /data-room/)
})

test('the plan set log says when the room changed; the model fingerprint never reads the room', () => {
  const p = project()
  assert.equal(modelFingerprint(p), modelFingerprint(project({ room: undefined })), 'the room never counts')
  const printed = { ...p, planSets: withPrintedSet(p, '2026-01-02T00:00:00.000Z') }
  assert.match(printed.planSets.roomHash, /^[0-9a-f]{8}$/)
  assert.deepEqual(changesSinceLastSet(printed), [])
  // the socket was measured again, 20 mm further right
  const moved = { ...printed, room: { elements: room().elements.map((e) => (e.id === 'so' ? { ...e, position: { ...e.position, x: m(720, 'measured', { at: 'middle' }) } } : e)) } }
  const changes = changesSinceLastSet(moved)
  assert.deepEqual(changes, [{ kind: 'room', label: '' }])
  assert.equal(changeText(changes[0], t), 'Raum geändert')
  assert.equal(changeText(changes[0], translateFrom(enWords)), 'room changed')
  // a set printed by an older build does not know the room it saw: nothing is said until the next set
  const { roomHash: _h, ...old } = printed.planSets
  assert.deepEqual(changesSinceLastSet({ ...moved, planSets: old }), [])
  assert.notEqual(roomPrint(room()), '')
  assert.equal(modelPrints(project({ room: undefined })).roomHash, '')
  assert.deepEqual(changesBetween({ parts: {}, jointsHash: 'x', roomHash: '' }, { parts: {}, jointsHash: 'x', roomHash: 'abc' }), [{ kind: 'room', label: '' }])
  // loading keeps the hash and the change, and reports a hash that is none
  const loaded = validateProject(structuredClone({ ...moved, planSets: withPrintedSet(moved, '2026-01-03T00:00:00.000Z') }))
  assert.deepEqual(loaded.planSets.revisions[1].changes, [{ kind: 'room', label: '' }])
  assert.equal(validatePlanSets({ revisions: [], parts: {}, jointsHash: '', roomHash: 7 }).roomHash, undefined)
  const raw = { ...printed, planSets: { ...printed.planSets, roomHash: 7 } }
  assert.deepEqual(describeLoadChanges(raw, validateProject(structuredClone(raw))).filter((c) => /planSets/.test(c.field)).map((c) => [c.kind, c.field]), [['removed', 'planSets.roomHash']])
})
