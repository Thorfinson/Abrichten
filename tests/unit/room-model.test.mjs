// The room as reference geometry (spec 07): how a room is read from a file, and that a project without one
// loads, saves and behaves exactly as before. Every room value carries its status; an open value has no
// number (never 0); what loading changes is reported, unknown fields are kept and named.
// Invented data: a shelf unit "Musterregal" against a back wall with a socket.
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
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { validateRoom, elementBox, keepFreeBox, valueOf, openValues } = await import('../../src/renderer/src/utils/roomModel.ts')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { roomValueText } = await import('../../src/renderer/src/utils/roomText.ts')

const m = (value, status = 'measured') => ({ value, status })
const shelf = () => ({
  id: 'p1', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a1', name: 'Regal', visible: true, joints: [], boards: [
    { id: 'b1', name: 'Seite', width: 18, height: 700, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', partNo: 1 }
  ] }]
})
const socket = (extra = {}) => ({
  id: 'r-socket', kind: 'socket', name: 'Steckdose', position: { x: m(400), y: m(300), z: m(0) },
  width: m(80), height: m(80), depth: m(12, 'estimated'), facing: '+z', keepFree: { depth: m(60) }, ...extra
})

test('an old project without a room loads, saves and behaves as before', () => {
  const raw = shelf()
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual(describeLoadChanges(raw, loaded), [])
  assert.equal(loaded.room, undefined)
  // the file written again is the file read (no room field appears)
  assert.equal(projectFileContent(loaded), projectFileContent(validateProject(JSON.parse(projectFileContent(loaded)))))
  assert.ok(!projectFileContent(loaded).includes('"room"'))
})

test('a room with its values and statuses loads unchanged', () => {
  const raw = { ...shelf(), room: { elements: [socket({ tolerance: 2, note: 'unter Putz' }),
    { id: 'r-wall', kind: 'wall', name: 'Rückwand', position: { x: m(-100), y: m(0), z: m(-100) }, width: m(3000), height: { status: 'open' }, depth: m(100), facing: '+z' }] } }
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual(describeLoadChanges(raw, loaded), [])
  assert.deepEqual(loaded.room.elements[1].height, { status: 'open' })
  assert.equal(valueOf(loaded.room.elements[1].height), null, 'an open value has no number, not 0')
  assert.deepEqual(openValues(loaded.room.elements[1]), ['height'])
})

test('every value carries its status: an open value keeps no number, an unusable one becomes open, and it is said', () => {
  const raw = { ...shelf(), room: { elements: [socket({
    width: { value: 80 },                               // no status: not known how it is known
    height: { value: 80, status: 'open' },              // open with a number
    depth: { value: -5, status: 'measured' },           // a size below 0
    kind: 'steckdose'                                   // unknown kind: checked as a solid box
  })] } }
  const loaded = validateProject(structuredClone(raw))
  const el = loaded.room.elements[0]
  assert.deepEqual(el.width, { status: 'open' })
  assert.deepEqual(el.height, { status: 'open' })
  assert.deepEqual(el.depth, { status: 'open' })
  assert.equal(el.kind, 'box')
  const lines = describeLoadChanges(raw, loaded).map((c) => formatLoadChange(c, 'de'))
  assert.ok(lines.includes('Steckdose: Breite, Wert entfernt (80)'), lines.join('\n'))
  assert.ok(lines.includes('Steckdose: Höhe, Wert entfernt (80)'), lines.join('\n'))
  assert.ok(lines.includes('Steckdose: Tiefe, Stand „measured“ → „open“'), lines.join('\n'))
  assert.ok(lines.includes('Steckdose: Art „steckdose“ → „box“'), lines.join('\n'))
  assert.ok(describeLoadChanges(raw, loaded).some(isLoadChange), 'the project then counts as unsaved')
})

test('an open value is shown as open, never as 0', () => {
  const t = (k) => ({ 'room.status.open': 'offen', 'room.status.measured': 'gemessen' }[k] ?? k)
  assert.equal(roomValueText({ status: 'open' }, { t, unit: 'mm', lang: 'de' }), 'offen')
  assert.equal(roomValueText({ status: 'measured', value: 0 }, { t, unit: 'mm', lang: 'de' }), '0 mm (gemessen)')
})

test('unknown room fields are kept and named, not dropped', () => {
  const raw = { ...shelf(), room: { survey: 'Aufmaß 3', elements: [socket({ circuit: 'F3', position: { x: m(400), y: { ...m(300), heightOf: 'bottom' }, z: m(0) } })] } }
  const loaded = validateProject(structuredClone(raw))
  assert.equal(loaded.room.survey, 'Aufmaß 3')
  assert.equal(loaded.room.elements[0].circuit, 'F3')
  assert.equal(loaded.room.elements[0].position.y.heightOf, 'bottom')
  const ch = describeLoadChanges(raw, loaded)
  assert.deepEqual(ch.map((c) => [c.kind, c.where, c.field]).sort(), [
    ['unknown', 'Projekt', 'room.survey'],
    ['unknown', 'Steckdose', 'circuit'],
    ['unknown', 'Steckdose', 'position.y.heightOf']
  ])
  assert.ok(!ch.some(isLoadChange), 'kept as they are: nothing changed')
})

test('a room element without an id gets one, said; an id used twice gets a new one, the first keeps it', () => {
  const { id: _id, ...noId } = socket()
  const raw = { ...shelf(), room: { elements: [socket(), { ...socket(), name: 'Zweite' }, noId] } }
  const loaded = validateProject(structuredClone(raw))
  const ids = loaded.room.elements.map((e) => e.id)
  assert.equal(ids[0], 'r-socket')
  assert.notEqual(ids[1], 'r-socket')
  assert.ok(typeof ids[2] === 'string' && ids[2].length > 0)
  const ch = describeLoadChanges(raw, loaded)
  assert.ok(ch.some((c) => c.kind === 'duplicate' && c.before === 'r-socket'))
  assert.ok(ch.some((c) => c.kind === 'added' && c.field === 'id' && c.after === ids[2]))
})

test('a room that is not an object is dropped and reported; elements that are not objects too', () => {
  const raw = { ...shelf(), room: 'Küche' }
  const loaded = validateProject(structuredClone(raw))
  assert.equal(loaded.room, undefined)
  assert.ok(describeLoadChanges(raw, loaded).some((c) => c.kind === 'removed' && c.field === 'room'))
  assert.deepEqual(validateRoom({ elements: [7, null, socket()] }).elements.map((e) => e.id), ['r-socket'])
})

test('a cutout keeps its purpose and the element it frees; unusable ones are dropped and said', () => {
  const raw = shelf()
  raw.assemblies[0].boards[0].cutouts = [
    { id: 'c1', x: 100, z: 20, width: 80, depth: 80, purpose: 'Steckdose', roomElementId: 'r-socket' },
    { id: 'c2', x: 300, z: 20, width: 80, depth: 80, purpose: 'Kabel\nKanal', roomElementId: 7 }
  ]
  const loaded = validateProject(structuredClone(raw))
  const [c1, c2] = loaded.assemblies[0].boards[0].cutouts
  assert.equal(c1.purpose, 'Steckdose')
  assert.equal(c1.roomElementId, 'r-socket')
  assert.equal(c2.purpose, 'Kabel Kanal', 'one line')
  assert.equal(c2.roomElementId, undefined)
  assert.ok(describeLoadChanges(raw, loaded).some((c) => c.kind === 'removed' && c.field === 'cutouts[1].roomElementId'))
})

test('the box of an element and its keep-free zone, as far as the values are known', () => {
  const loaded = validateRoom({ elements: [socket({ keepFree: { depth: m(60), margin: m(10) } }), socket({ id: 'r2', depth: { status: 'open' } })] })
  const [known, open] = loaded.elements
  assert.deepEqual(elementBox(known).z, { lo: 0, hi: 12, open: [] })
  const zone = keepFreeBox(known)
  assert.deepEqual([zone.z.lo, zone.z.hi], [12, 72], 'in front of the socket, out to its depth')
  assert.deepEqual([zone.x.lo, zone.x.hi], [390, 490], 'with the margin round it')
  // the depth (how far it stands out) is open: its front is not known, nor where the zone starts
  assert.deepEqual(elementBox(open).z, { lo: 0, hi: null, open: ['depth'] })
  assert.equal(keepFreeBox(open).z.lo, null)
})

test('a height says which height it is: the middle or the top of the element, each with its own status', () => {
  const read = (y, height = m(80)) => elementBox(validateRoom({ elements: [socket({ position: { x: m(400), y, z: m(0) }, height })] }).elements[0]).y
  assert.deepEqual([read(m(300)).lo, read(m(300)).hi], [300, 380], 'at start the bottom')
  assert.deepEqual([read({ ...m(340, 'photo'), at: 'middle' }).lo, read({ ...m(340, 'photo'), at: 'middle' }).hi], [300, 380])
  assert.deepEqual([read({ ...m(380), at: 'max' }).lo, read({ ...m(380), at: 'max' }).hi], [300, 380])
  // the top is known without the height; the middle is not
  assert.deepEqual([read({ ...m(380), at: 'max' }, { status: 'open' }).lo, read({ ...m(380), at: 'max' }, { status: 'open' }).hi], [null, 380])
  assert.deepEqual([read({ ...m(340), at: 'middle' }, { status: 'open' }).lo, read({ ...m(340), at: 'middle' }, { status: 'open' }).hi], [null, null])
  // a side only on a position: on a size it is dropped, and said
  const raw = { ...shelf(), room: { elements: [socket({ height: { ...m(80), at: 'middle' } })] } }
  const loaded = validateProject(structuredClone(raw))
  assert.equal(loaded.room.elements[0].height.at, undefined)
  assert.ok(describeLoadChanges(raw, loaded).some((c) => c.kind === 'removed' && c.field === 'height.at'))
})

test('a superseded value is kept, never used; one to check is used and says so', () => {
  const el = validateRoom({ elements: [socket({ depth: { ...m(12), life: 'superseded' }, width: { ...m(80), life: 'toCheck' } })] }).elements[0]
  assert.equal(valueOf(el.depth), null)
  assert.equal(el.depth.value, 12, 'kept in the file')
  assert.deepEqual(openValues(el), ['depth'])
  assert.equal(valueOf(el.width), 80)
  const t = (k) => ({ 'room.status.measured': 'gemessen', 'room.life.toCheck': 'zu prüfen', 'room.at.middle': 'Mitte' }[k] ?? k)
  assert.equal(roomValueText(el.width, { t, unit: 'mm', lang: 'de' }), '80 mm (gemessen), zu prüfen')
  assert.equal(roomValueText({ ...m(340), at: 'middle' }, { t, unit: 'mm', lang: 'de' }, 'position.y'), '340 mm, Mitte (gemessen)')
})

test('a new measurement supersedes the old one, and the old one stays with its reason (withHistory)', async () => {
  const { withHistory } = await import('../../src/renderer/src/utils/roomModel.ts')
  const [before] = validateRoom({ elements: [socket({ position: { x: { ...m(400, 'photo'), source: 'Foto 1' }, y: m(300), z: m(0) } })] }).elements
  const [next] = validateRoom({ elements: [socket({ position: { x: { ...m(404), source: 'Aufmaß', reason: 'nachgemessen' }, y: m(300), z: m(0) } })] }).elements
  const merged = withHistory(before, next)
  assert.deepEqual(merged.position.x, { value: 404, status: 'measured', source: 'Aufmaß', reason: 'nachgemessen', history: [{ value: 400, status: 'photo', source: 'Foto 1' }] })
  assert.deepEqual(merged.position.y, next.position.y, 'unchanged: no history')
  // measured once more: the history grows, oldest first
  const again = withHistory(merged, { ...merged, position: { ...merged.position, x: m(405) } })
  assert.deepEqual(again.position.x.history.map((h) => h.value), [400, 404])
  // a history given with the value is taken as it is (the outside tool is the source)
  const given = withHistory(merged, { ...merged, position: { ...merged.position, x: { ...m(406), history: [] } } })
  assert.deepEqual(given.position.x.history, [])
  // read back from a file by the same rules
  const loaded = validateRoom({ elements: [again] })
  assert.deepEqual(loaded.elements[0].position.x.history, again.position.x.history)
})
