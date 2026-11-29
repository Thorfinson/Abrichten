// Outside tools learn what the app holds (decision 0171). The running app writes `<userData>/app-state/<pid>.json`
// (src/main/appState.ts): the held file, the hash of the version its saved state is, unsaved yes/no, the last save, read
// only. Scripts read it (scripts/lib/appState.mjs), and scripts/edit-project.mjs refuses to edit a file the running app
// holds unsaved changes for, unless told otherwise. Known answers, on an invented shelf unit "Musterregal":
//  - the record: written at start with nothing known (unsaved null), then the held file, then what the window says;
//    removed at quit; one left by a crashed app (its process gone) is skipped by readers and cleaned at the next start;
//  - the folder: Electron's data folder of the app "abrichten" per platform, or ABRICHTEN_APP_STATE_DIR;
//  - edit-project: held with unsaved changes, or before the window said: refused, the file byte-identical; held saved:
//    edited, and the result says the app holds it; --even-if-unsaved: edited.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app } from '../../scripts/lib/app.mjs'
import { appHolding, appStateDir, readAppStates } from '../../scripts/lib/appState.mjs'

const { AppState } = await app('main/appState.ts')
const { editProject } = await import('../../scripts/edit-project.mjs')
const { projectFileContent } = await app('shared/projectFile.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const tmp = async (t, prefix) => {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const musterregal = () => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [board('boden', 'Boden', { partNo: 1, width: 564, height: 18, depth: 300 })], joints: [] }]
})

test('the record: written at start, then the held file, then what the window says; removed at quit', async (t) => {
  const userData = await tmp(t, 'abrichten-userdata-')
  let n = 0
  const s = new AppState(userData, { version: '1.0.0', pid: 4242, host: 'werkbank', now: () => new Date(Date.UTC(2026, 0, 1, 12, 0, n++)) })
  assert.equal(s.path, join(userData, 'app-state', '4242.json'))
  await s.announce()
  let r = JSON.parse(await readFile(s.path, 'utf8'))
  assert.deepEqual([r.app, r.stateFormat, r.pid, r.host, r.file, r.unsaved, r.lastSave, r.readOnly], ['abrichten', 1, 4242, 'werkbank', null, null, null, false])

  await s.setFile({ path: '/Werkstatt/Musterregal.abrichten.json', target: '/Werkstatt/Musterregal.abrichten.json', hash: 'a'.repeat(64) })
  await s.report({ unsaved: true, lastSave: null, readOnly: false })
  r = JSON.parse(await readFile(s.path, 'utf8'))
  assert.deepEqual([r.file.hash, r.unsaved], ['a'.repeat(64), true])

  await s.report({ unsaved: false, lastSave: '2026-01-01T12:30:00.000Z', readOnly: false })
  r = JSON.parse(await readFile(s.path, 'utf8'))
  assert.deepEqual([r.unsaved, r.lastSave], [false, '2026-01-01T12:30:00.000Z'])
  // a report without a time keeps the last save; an unusable "unsaved" is not known
  await s.report({ unsaved: 'ja', lastSave: 'gestern', readOnly: false })
  r = JSON.parse(await readFile(s.path, 'utf8'))
  assert.deepEqual([r.unsaved, r.lastSave], [null, '2026-01-01T12:30:00.000Z'])

  s.removeNow()
  assert.deepEqual(await readdir(join(userData, 'app-state')), [])
  await s.report({ unsaved: true, lastSave: null, readOnly: false })
  assert.deepEqual(await readdir(join(userData, 'app-state')), [], 'nothing written after quit')
})

test('a state file a crash left behind: readers skip it, the next start removes it', async (t) => {
  const userData = await tmp(t, 'abrichten-userdata-')
  const dir = join(userData, 'app-state')
  await mkdir(dir, { recursive: true })
  const record = (pid, file) => JSON.stringify({ app: 'abrichten', stateFormat: 1, version: '1', pid, host: hostname(), file, unsaved: true, lastSave: null, readOnly: false })
  const file = { path: '/W/Musterregal.abrichten.json', target: '/W/Musterregal.abrichten.json', hash: 'b'.repeat(64) }
  await writeFile(join(dir, '111.json'), record(111, file))
  await writeFile(join(dir, `${process.pid}.json`), record(process.pid, null))
  await writeFile(join(dir, 'notes.txt'), 'x')
  const alive = (pid) => pid === process.pid
  const { running, stale } = await readAppStates(dir, { isAlive: alive })
  assert.deepEqual(running.map((r) => r.pid), [process.pid])
  assert.deepEqual(stale.map((s) => s.why), ['process gone'])

  const s = new AppState(userData, { version: '1', pid: 999 })
  assert.equal(await s.removeStale(alive), 1)
  assert.deepEqual((await readdir(dir)).sort(), [`${process.pid}.json`, 'notes.txt'])
})

test('the folder: the app\'s data folder per platform, or ABRICHTEN_APP_STATE_DIR', () => {
  assert.equal(appStateDir({ env: { APPDATA: 'C:\\Daten\\Roaming' }, platform: 'win32', home: 'C:\\Home' }), join('C:\\Daten\\Roaming', 'abrichten', 'app-state'))
  assert.equal(appStateDir({ env: {}, platform: 'darwin', home: '/Home' }), join('/Home', 'Library', 'Application Support', 'abrichten', 'app-state'))
  assert.equal(appStateDir({ env: { XDG_CONFIG_HOME: '/cfg' }, platform: 'linux', home: '/Home' }), join('/cfg', 'abrichten', 'app-state'))
  assert.match(appStateDir({ env: { ABRICHTEN_APP_STATE_DIR: 'state' }, platform: 'linux', home: '/Home' }), /state$/)
})

/** A project file, and a state folder in which a running app (this test's own process) holds it as told */
async function heldFile(t, unsaved) {
  const dir = await tmp(t, 'abrichten-held-')
  const path = join(dir, 'Musterregal.abrichten.json')
  await writeFile(path, projectFileContent(musterregal()))
  const hash = sha(await readFile(path))
  const states = join(dir, 'state')
  await mkdir(states)
  if (unsaved !== undefined) {
    // spelled as the file system has it, in another case: the same file on Windows and macOS
    const spelled = process.platform === 'linux' ? path : path.toUpperCase()
    await writeFile(join(states, `${process.pid}.json`), JSON.stringify({
      app: 'abrichten', stateFormat: 1, version: '1', pid: process.pid, host: hostname(), file: { path: spelled, target: spelled, hash },
      unsaved, lastSave: '2026-01-01T12:00:00.000Z', readOnly: false
    }))
  }
  return { path, hash, states }
}
const widen = (hash) => ({ expectedSha256: hash, actions: [{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }] })

test('edit-project refuses a file the running app holds unsaved changes for; the file byte-identical', async (t) => {
  for (const unsaved of [true, null]) {
    const { path, hash, states } = await heldFile(t, unsaved)
    assert.equal((await appHolding(path, states))?.pid, process.pid)
    const before = await readFile(path)
    const r = await editProject(path, widen(hash), { appStateDir: states })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'app-unsaved')
    assert.match(r.error.message, unsaved ? /mit ungespeicherten Änderungen/ : /noch nicht gesagt/)
    assert.match(r.error.message, /--even-if-unsaved/)
    assert.equal(r.appState.pid, process.pid)
    assert.deepEqual(await readFile(path), before)
    // a dry run says the same
    assert.equal((await editProject(path, widen(hash), { appStateDir: states, dryRun: true })).error.code, 'app-unsaved')
  }
})

test('held without unsaved changes, or told otherwise: edited, and the result says the app holds it', async (t) => {
  const saved = await heldFile(t, false)
  let r = await editProject(saved.path, widen(saved.hash), { appStateDir: saved.states })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual([r.appState.pid, r.appState.unsaved], [process.pid, false])

  const unsaved = await heldFile(t, true)
  r = await editProject(unsaved.path, widen(unsaved.hash), { appStateDir: unsaved.states, ignoreAppState: true })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(r.appState.unsaved, true)

  // no app holds it: no word about one
  const free = await heldFile(t, undefined)
  r = await editProject(free.path, widen(free.hash), { appStateDir: free.states })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal('appState' in r, false)
})
