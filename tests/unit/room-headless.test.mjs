// The room written and updated without a window (spec 07 item 8): through the headless path of spec 01
// (scripts/edit-project.mjs, its fixed list of actions), from a JSON description — so an outside planning tool
// can stay the single source of the room data. Known answers:
//  - setRoom writes the whole room, setRoomElement adds or replaces one element by its id, removeRoomElement
//    takes one out; the written file loads unchanged;
//  - a description that reading would change (a value without a known status, an unusable number) is refused
//    with each change in the load report's words, and the file is byte-identical;
//  - a request that changes nothing is refused; in the assembly workspace the design lock refuses it.
// Invented data: a shelf unit "Musterregal" against a back wall with a socket.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'

const { editProject, ACTIONS } = await import('../../scripts/edit-project.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const m = (value, status = 'measured', source) => ({ value, status, ...(source ? { source } : {}) })
const musterregal = (extra = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    { id: 'rueckwand', name: 'Rückwand', width: 600, height: 700, depth: 8, position: { x: 10, y: 0, z: 40 }, materialId: 'spanplatte', partNo: 1,
      cutouts: [{ id: 'c1', x: 380, z: 290, width: 100, depth: 100, purpose: 'Steckdose', roomElementId: 'socket' }] }
  ] }],
  ...extra
})
const ROOM = {
  elements: [
    { id: 'wall', kind: 'wall', name: 'Rückwand Raum', position: { x: m(-100), y: m(0), z: m(-100) }, width: m(3200), height: m(2500), depth: m(100), facing: '+z', tolerance: 3 },
    { id: 'socket', kind: 'socket', name: 'Steckdose', position: { x: m(400, 'photo', 'Foto 2'), y: m(300), z: m(0) }, width: m(80), height: m(80), depth: { status: 'open' },
      facing: '+z', keepFree: { depth: m(20, 'estimated') } }
  ]
}

async function setup(t, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-room-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(project)))
  return { file, hash: sha(await readFile(file)) }
}
const request = (hash, actions, extra = {}) => ({ expectedSha256: hash, actions, ...extra })
const read = async (file) => JSON.parse(await readFile(file, 'utf8'))

test('the room actions are on the fixed list', () => {
  for (const name of ['setRoom', 'setRoomElement', 'removeRoomElement']) assert.ok(Object.hasOwn(ACTIONS, name), name)
})

test('a room is written from a JSON description, and the file loads unchanged', async (t) => {
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [{ action: 'setRoom', args: [ROOM] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const written = await read(file)
  assert.deepEqual(written.room, ROOM)
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))), [])
  // what the run changed, in the load report's words
  assert.ok(r.added.some((a) => a.field === 'room'), JSON.stringify(r.added))
})

test('one element is updated by its id: a measurement replaces a reading from a photo', async (t) => {
  const { file, hash } = await setup(t, musterregal({ room: ROOM }))
  const socket = { ...ROOM.elements[1], position: { ...ROOM.elements[1].position, x: { ...m(404, 'measured', 'Aufmaß 2'), reason: 'nachgemessen' } }, depth: m(12) }
  const r = await editProject(file, request(hash, [{ action: 'setRoomElement', args: [socket] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(r.actions[0].returned, 'socket')
  const written = await read(file)
  // the new measurement supersedes the photo reading, which stays in its history
  assert.deepEqual(written.room.elements[1].position.x, { value: 404, status: 'measured', source: 'Aufmaß 2', reason: 'nachgemessen',
    history: [{ value: 400, status: 'photo', source: 'Foto 2' }] })
  // an open value said nothing: no history
  assert.deepEqual(written.room.elements[1].depth, { value: 12, status: 'measured' })
  assert.equal(written.room.elements.length, 2)
  assert.ok(r.changes.some((c) => c.where === 'Steckdose'), JSON.stringify(r.changes))
  // and one taken out; the cutout that names it keeps the id (the check then says the element is missing)
  const again = await editProject(file, request(r.sha256After, [{ action: 'removeRoomElement', args: ['socket'] }]))
  assert.equal(again.ok, true, JSON.stringify(again.error))
  const after = await read(file)
  assert.deepEqual(after.room.elements.map((e) => e.id), ['wall'])
  assert.equal(after.assemblies[0].boards[0].cutouts[0].roomElementId, 'socket')
})

test('a description reading would change is refused with what would change, the file byte-identical', async (t) => {
  const { file, hash } = await setup(t)
  const before = await readFile(file)
  const bad = { elements: [{ ...ROOM.elements[1], width: { value: 80 }, kind: 'dose' }] }
  const r = await editProject(file, request(hash, [{ action: 'setRoom', args: [bad] }]))
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'rule')
  assert.match(r.error.message, /der Raum würde beim Lesen geändert/)
  assert.deepEqual(r.error.details, ['Steckdose: Art „dose“ → „box“', 'Steckdose: Breite, Wert entfernt (80)'])
  assert.deepEqual(await readFile(file), before)
})

test('a run that changes nothing is refused; in the assembly workspace the design lock refuses it', async (t) => {
  const { file, hash } = await setup(t, musterregal({ room: ROOM }))
  const before = await readFile(file)
  const same = await editProject(file, request(hash, [{ action: 'setRoom', args: [ROOM] }]))
  assert.equal(same.error.code, 'no-op')
  const locked = await editProject(file, request(hash, [{ action: 'removeRoomElement', args: ['socket'] }], { workspace: 'assembly' }))
  assert.equal(locked.error.code, 'rule')
  assert.match(locked.error.message, /Entwurf/)
  assert.deepEqual(await readFile(file), before)
})

test('the command line writes a room from a request file', async (t) => {
  const { file, hash } = await setup(t)
  const req = join(file, '..', 'room-request.json')
  await writeFile(req, JSON.stringify(request(hash, [{ action: 'setRoom', args: [ROOM] }])))
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/edit-project.mjs', '--lang', 'en', file, req], { cwd: new URL('../../', import.meta.url), windowsHide: true })
  assert.equal(JSON.parse(stdout).ok, true)
  assert.deepEqual((await read(file)).room, ROOM)
})
