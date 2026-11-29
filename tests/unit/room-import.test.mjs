// A room read from a JSON description in the window (spec 07 item 8), by the same rule as a file and the headless
// path (utils/roomImport): an element that reading would change is refused and said with what would change, the
// others are taken; unknown fields stay and are said; an element without an id gets one, an id used twice is
// refused. Then the room is replaced, or the elements are merged into it, and every replaced value keeps the one
// before it in its history (the store's setRoom). Invented data: a back wall and a socket for a "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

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
const { readRoomDescription, importedRoom, takenElements, roomReadingChanges } = await import('../../src/renderer/src/utils/roomImport.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))

const m = (value, status = 'measured', source) => ({ value, status, ...(source ? { source } : {}) })
const WALL = { id: 'wall', kind: 'wall', name: 'Wand hinten', position: { x: m(-100), y: m(0), z: m(-100) }, width: m(3200), height: m(2500), depth: m(100), facing: '+z' }
const SOCKET = { id: 'socket', kind: 'socket', name: 'Steckdose', position: { x: m(400, 'photo', 'Foto 1'), y: m(300), z: m(0) }, width: m(80), height: m(80), depth: m(12, 'estimated'), facing: '+z' }
const read = (desc, current) => readRoomDescription(JSON.stringify(desc), current, de, 'de', () => 'neu-1')

test('a room, a list of elements and a project file are read; an element reading would change is refused with what would change', () => {
  for (const desc of [{ elements: [WALL, SOCKET] }, [WALL, SOCKET], { id: 'p', assemblies: [], room: { elements: [WALL, SOCKET] } }]) {
    const r = read(desc)
    assert.equal(r.ok, true)
    assert.deepEqual(takenElements(r.entries).map((e) => e.id), ['wall', 'socket'])
  }
  const bad = { ...SOCKET, width: { value: 80 }, kind: 'dose' }
  const r = read({ elements: [WALL, bad] })
  assert.equal(r.ok, true)
  assert.deepEqual(r.entries.map((e) => e.refused.length > 0), [false, true])
  assert.deepEqual(r.entries[1].refused, ['Steckdose: Art „dose“ → „box“', 'Steckdose: Breite, Wert entfernt (80)'])
  assert.equal(r.entries[1].element, null)
  // the same rule as the headless path: the lines a script is refused with
  assert.deepEqual(roomReadingChanges({ elements: [bad] }, 'de'), r.entries[1].refused)
})

test('no object, an id twice, no id, an unknown field: refused, refused, given, kept and said', () => {
  const r = read({ elements: [7, WALL, { ...WALL, name: 'Doppelt' }, { ...SOCKET, id: undefined }, { ...SOCKET, id: 'socket2', mounting: 'unter Putz' }] })
  assert.equal(r.ok, true)
  const [n, w, dup, noId, extra] = r.entries
  assert.deepEqual(n.refused, ['kein Objekt'])
  assert.deepEqual(w.refused, [])
  assert.deepEqual(dup.refused, ['Kennung „wall“ steht zweimal in der Beschreibung'])
  assert.deepEqual(noId.refused, [])
  assert.equal(noId.element.id, 'neu-1')
  assert.deepEqual(noId.notes, ['Kennung ergänzt: neu-1'])
  assert.deepEqual(extra.refused, [])
  assert.equal(extra.element.mounting, 'unter Putz')
  assert.match(extra.notes[0], /mounting – unbekanntes Feld, bleibt unverändert erhalten/)
})

test('not JSON, or no room in it: said, nothing read', () => {
  const a = readRoomDescription('{ elements: ', undefined, de, 'de')
  assert.equal(a.ok, false)
  assert.match(a.error, /^Kein JSON: /)
  const b = read({ walls: [] })
  assert.equal(b.ok, false)
  assert.match(b.error, /^Kein Raum darin/)
})

test('merge replaces by id and keeps the history; replace takes the description alone; one undo step', () => {
  const store = () => useProjectStore.getState()
  store().loadProject({ id: 'mr', name: 'Musterregal', assemblies: [], room: { elements: [WALL, SOCKET] } })
  // a new measurement of the socket, and a pipe
  const measured = { ...SOCKET, position: { ...SOCKET.position, x: { ...m(404), reason: 'nachgemessen' } } }
  const pipe = { id: 'pipe', kind: 'pipe', name: 'Rohr', position: { x: m(900), y: m(100), z: m(0) }, width: m(20), height: m(400), depth: m(20) }
  const r = read({ elements: [measured, pipe] }, store().project.room)
  assert.deepEqual(r.entries.map((e) => e.replaces), [true, false])
  const steps = useProjectStore.temporal.getState().pastStates.length
  store().setRoom(importedRoom(store().project.room, r, 'merge'))
  assert.equal(useProjectStore.temporal.getState().pastStates.length, steps + 1)
  const room = store().project.room
  assert.deepEqual(room.elements.map((e) => e.id), ['wall', 'socket', 'pipe'])
  assert.deepEqual(room.elements[1].position.x, { value: 404, status: 'measured', reason: 'nachgemessen', history: [{ value: 400, status: 'photo', source: 'Foto 1' }] })
  // replace: only the pipe is left
  const only = read({ elements: [pipe] }, room)
  store().setRoom(importedRoom(room, only, 'replace'))
  assert.deepEqual(store().project.room.elements.map((e) => e.id), ['pipe'])
})
