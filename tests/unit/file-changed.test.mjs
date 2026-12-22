// Guards the open project file (spec 02, decision 0019): the main process holds the file the window
// read or wrote (src/main/lastFile.ts), watches its folder with a timer as fallback, and reports a
// change by content hash; every answer is bound to the revision it was given for. The renderer's side:
// utils/changedFile.ts (what a file would load as, the comparison, the question as a modal).
// Before: one check at startup only, by the hash of whatever was reported last (E23), the question said
// "newer" where the app only knew "different" (E22), and the file was tied to the project by its id (E24).
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks, syncBuiltinESMExports } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
const { LastFile, contentHash } = await import('../../src/main/lastFile.ts')
const { checkChangedFile, checkFileContent, compareProjects, fileNameOf, folderOf, isRepair, windowTitle } = await import('../../src/renderer/src/utils/changedFile.ts')
const { useUIStore, topModal } = await import('../../src/renderer/src/store/useUIStore.ts')

const WIN = process.platform === 'win32'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** A data folder and a project file in a fresh temp dir; the session is stopped and the dir removed after. */
async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'abrichten-lastfile-'))
  const notices = []
  const last = new LastFile(join(root, 'userData'), () => notices.push(Date.now()), { pollMs: 150, debounceMs: 50, ...options })
  t.after(async () => { last.stop(); await rm(root, { recursive: true, force: true }) })
  const file = join(root, 'Musterregal.abrichten.json')
  return { root, file, last, notices }
}

const project = (extra = {}) => JSON.stringify({ id: 'r4k8m2p6', name: 'Musterregal', assemblies: [], ...extra }, null, 2)
/** Replace the file as scripts and sync clients do: write a temporary file, rename it over */
const replace = async (file, content) => { await writeFile(file + '.neu', content); await rename(file + '.neu', file) }
/** Wait until `fn` is true, at most `ms` */
async function until(fn, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(25) }
  return false
}
/** Open as the window does: read with a token, then accept */
async function open(last, file) {
  const seen = await last.observe(file)
  assert.equal(seen.kind, 'file')
  return { seen, held: await last.accept(seen.token) }
}

test('nothing remembered yet: nothing to restore, nothing held', async (t) => {
  const { last } = await setup(t)
  assert.equal(await last.read(), null)
  assert.deepEqual(await last.restore(), { known: null, observation: null })
  assert.equal(await last.check(), null)
})

test('open: the file is read with a token, held only once accepted, and remembered with path, target and hash', async (t) => {
  const { file, last } = await setup(t)
  await writeFile(file, project())
  const seen = await last.observe(file)
  assert.equal(seen.kind, 'file')
  assert.equal(seen.content, project())
  assert.equal(seen.revision.hash, contentHash(project()))
  assert.equal(seen.revision.path, file)
  assert.equal(last.binding, null, 'reading holds nothing')
  // the same revision gets the same token: an answer stays bound to it
  assert.equal((await last.observe(file)).token, seen.token)

  const held = await last.accept(seen.token)
  assert.deepEqual(held, seen.revision)
  assert.deepEqual(await last.read(), { path: file, hash: contentHash(project()), target: seen.revision.target })
  assert.equal(await last.check(), null, 'unchanged: nothing to report')
})

test('the file is identified by path and content, not by its project id: a copy is another file', async (t) => {
  const { root, file, last } = await setup(t)
  const copy = join(root, 'Sicherung', 'Musterregal.abrichten.json')
  await mkdir(join(root, 'Sicherung'))
  await writeFile(file, project())
  await writeFile(copy, project())
  await open(last, file)
  // the copy has the same project id and content, but the save expects nothing of it: it is not held
  assert.equal(last.expectedFor(copy), null)
  assert.ok(last.expectedFor(file).has(contentHash(project())))
  await open(last, copy)
  assert.equal(last.binding.path, copy)
  assert.equal(last.expectedFor(file), null)
})

test('a change outside the app is noticed within seconds (folder watch), and check reports it with a new token', async (t) => {
  const { file, last, notices } = await setup(t, { pollMs: 60_000 })   // no timer: the watch alone
  await writeFile(file, project())
  const { seen } = await open(last, file)
  notices.length = 0
  await replace(file, project({ name: 'Musterregal (Skript)' }))
  assert.ok(await until(() => notices.length > 0), 'the folder watch notified')
  const changed = await last.check()
  assert.equal(changed.kind, 'file')
  assert.equal(changed.revision.hash, contentHash(project({ name: 'Musterregal (Skript)' })))
  assert.notEqual(changed.token, seen.token)
  assert.equal(typeof changed.modifiedAt, 'number')
})

test('a folder that sends no events is still checked by the timer', async (t) => {
  // fs.watch refused, as on some sync and network folders
  mock.method(fs, 'watch', () => { throw Object.assign(new Error('watch refused'), { code: 'EPERM' }) })
  syncBuiltinESMExports()
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports() })
  const { file, last, notices } = await setup(t, { pollMs: 100 })
  await writeFile(file, project())
  await open(last, file)
  await sleep(250)
  notices.length = 0
  await replace(file, project({ name: 'aus der Cloud' }))
  assert.ok(await until(() => notices.length > 0, 3000), 'the timer notified')
  assert.equal((await last.check()).revision.hash, contentHash(project({ name: 'aus der Cloud' })))
})

test('a touch without a change, and the app\'s own save, are no change', async (t) => {
  const { file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  await replace(file, project())                 // same bytes, new file
  assert.equal(await last.check(), null)
  // the app's own save: the written revision is held before any check can run
  const saved = project({ name: 'Musterregal (gespeichert)' })
  const { writeProjectFile } = await import('../../src/main/safeWrite.ts')
  const result = await last.save(async () => writeProjectFile(file, saved, last.expectedFor(last.binding.target)))
  assert.equal(result.revision.hash, contentHash(saved))
  const during = last.check()                      // queued behind nothing: runs after the save
  assert.equal(await during, null)
  await sleep(300)                                 // the watch event of the save comes and goes
  assert.equal(await last.check(), null)
  assert.equal((await last.read()).hash, contentHash(saved))
})

test('two replacements in quick succession: the answer to the first is refused, the newest is offered', async (t) => {
  const { file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  await replace(file, project({ name: 'eins' }))
  const first = await last.check()
  await replace(file, project({ name: 'zwei' }))
  await assert.rejects(last.accept(first.token), /abrichten:project-file-changed/)
  await assert.rejects(last.keep(first.token), /abrichten:project-file-changed/)
  assert.equal(last.binding.hash, contentHash(project()), 'a refused answer changes nothing')
  const second = await last.check()
  assert.equal(second.revision.hash, contentHash(project({ name: 'zwei' })))
  const held = await last.accept(second.token)
  assert.equal(held.hash, contentHash(project({ name: 'zwei' })))
  assert.equal(await last.check(), null)
})

test('"keep the app\'s state" is bound to the revision shown: the save may replace it, a newer one is reported', async (t) => {
  const { file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  await replace(file, project({ name: 'außen' }))
  const outside = await last.check()
  await last.keep(outside.token)
  assert.equal(await last.check(), null, 'kept: not reported again')
  const expected = last.expectedFor(last.binding.target)
  assert.ok(expected.has(contentHash(project({ name: 'außen' }))), 'the save may replace what the user saw')
  assert.ok(expected.has(contentHash(project())))
  // also after a restart: the memo keeps it
  assert.equal((await last.read()).acknowledged, contentHash(project({ name: 'außen' })))
  await replace(file, project({ name: 'noch mal außen' }))
  assert.equal((await last.check()).revision.hash, contentHash(project({ name: 'noch mal außen' })))
  assert.ok(!last.expectedFor(last.binding.target).has(contentHash(project({ name: 'noch mal außen' }))))
})

test('a switch to another file that the window could not finish is taken back', async (t) => {
  const { root, file, last } = await setup(t)
  const other = join(root, 'Werkbank.abrichten.json')
  await writeFile(file, project())
  await writeFile(other, project({ id: 'w2n5v8c1', name: 'Werkbank' }))
  await open(last, file)
  const seen = await last.observe(other)
  await last.accept(seen.token)
  assert.equal(last.binding.path, other)
  await last.withdraw(seen.token)
  assert.equal(last.binding.path, file, 'held as before')
  assert.equal((await last.read()).path, file, 'and remembered as before')
  // a withdraw that comes late (another accept since) changes nothing
  const again = await last.observe(other)
  await last.accept(again.token)
  await last.withdraw('not-this-one')
  assert.equal(last.binding.path, other)
})

test('detach: the project is no longer the file\'s; nothing is held or reported, the memo stays', async (t) => {
  const { file, last, notices } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  await last.detach()
  assert.equal(last.binding, null)
  notices.length = 0
  await replace(file, project({ name: 'egal' }))
  await sleep(400)
  assert.equal(notices.length, 0, 'not watched any more')
  assert.equal(await last.check(), null)
  assert.equal((await last.read()).path, file)
})

test('a file that is missing, half written, a folder or a sync placeholder: reported, nothing held changes', async (t) => {
  const { root, file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  const hash = last.binding.hash
  // half written: the file is there and the check offers it; the renderer finds it does not load
  await writeFile(file, '{ "id": "r4k8m2p6", "assemblies": [')
  const half = await last.check()
  assert.equal(half.kind, 'file')
  assert.equal(checkFileContent(half.content).kind, 'invalid')
  // missing, as when a sync client replaced it by a placeholder that is not downloaded (iCloud: ".name.icloud")
  await rm(file)
  await writeFile(join(root, '.Musterregal.abrichten.json.icloud'), 'Platzhalter')
  const gone = await last.check()
  assert.deepEqual(gone, { kind: 'unavailable', path: file, reason: 'ENOENT' })
  // a folder where the file was
  await mkdir(file)
  assert.equal((await last.check()).reason, 'not a file')
  assert.equal(last.binding.hash, hash, 'still held as read')
  await rm(file, { recursive: true })
  // back as it was: nothing to report
  await writeFile(file, project())
  assert.equal(await last.check(), null)
})

test('a file that is not UTF-8 is not read with replacement characters', async (t) => {
  const { file, last } = await setup(t)
  await writeFile(file, Buffer.from([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d]))
  assert.deepEqual(await last.observe(file), { kind: 'unavailable', path: file, reason: 'not UTF-8' })
})

test('a symbolic link: the link is held as chosen, its target is checked again on every look', { skip: WIN && 'not on Windows (symbolic links need Developer Mode)' }, async (t) => {
  const { root, file, last } = await setup(t)
  const link = join(root, 'Verknüpfung.abrichten.json')
  const other = join(root, 'anderes.abrichten.json')
  await writeFile(file, project())
  await writeFile(other, project())
  await symlink(file, link)
  const { held } = await open(last, link)
  assert.equal(held.path, link)
  assert.equal(held.target, await fs.promises.realpath(file))
  // the link is pointed at another file with the same content: another file, reported
  await rm(link)
  await symlink(other, link)
  const moved = await last.check()
  assert.equal(moved.kind, 'file')
  assert.equal(moved.revision.target, await fs.promises.realpath(other))
})

test('startup: the remembered file and what it holds now; the window holds it with its own baseline', async (t) => {
  const { root, file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  last.stop()
  await replace(file, project({ name: 'Musterregal (Skript)' }))
  // a new start
  const next = new LastFile(join(root, 'userData'), () => {}, { pollMs: 60_000 })
  t.after(() => next.stop())
  const { known, observation } = await next.restore()
  assert.deepEqual(known, { path: file, hash: contentHash(project()) })
  assert.equal(observation.revision.hash, contentHash(project({ name: 'Musterregal (Skript)' })))
  assert.equal(next.binding, null, 'nothing held until the window says which version it has')
  const held = await next.accept(observation.token, known.hash)
  assert.equal(held.hash, contentHash(project()), 'held as the version the window shows')
  assert.equal((await next.check()).token, observation.token, 'the change is reported with the same token')
})

test('startup, held with no version at all (an auto-save of no file, the project saved after it): a save is refused until the question is answered', async (t) => {
  const { root, file, last } = await setup(t)
  await writeFile(file, project())
  await open(last, file)
  last.stop()
  const next = new LastFile(join(root, 'userData'), () => {}, { pollMs: 60_000 })
  t.after(() => next.stop())
  const { observation } = await next.restore()
  await next.accept(observation.token, '')
  assert.equal((await next.check()).token, observation.token, 'the file is asked about')
  assert.equal(next.expectedFor(observation.revision.target).has(contentHash(project())), false, 'and not written over')
  await next.keep(observation.token)
  assert.equal(await next.check(), null)
  assert.equal(next.expectedFor(observation.revision.target).has(contentHash(project())), true)
})

test('a memo of an older build (path and hash only) still reads', async (t) => {
  const { root, file, last } = await setup(t)
  await mkdir(join(root, 'userData'))
  await writeFile(join(root, 'userData', 'last-project-file.json'), JSON.stringify({ path: file, hash: 'abc' }))
  assert.deepEqual(await last.read(), { path: file, hash: 'abc' })
  await writeFile(join(root, 'userData', 'last-project-file.json'), '{ kaputt')
  assert.equal(await last.read(), null)
  assert.deepEqual(await last.restore(), { known: null, observation: null })
})

test('an unknown token is refused', async (t) => {
  const { last } = await setup(t)
  await assert.rejects(last.accept('erfunden'), /abrichten:project-file-changed/)
  await assert.rejects(last.keep('erfunden'), /abrichten:project-file-changed/)
})

test('what a file would load as: the project, what loading repairs, or why it does not load', () => {
  const ok = checkFileContent(project({ name: 'Musterregal (Skript)' }))
  assert.equal(ok.kind, 'ok')
  assert.equal(ok.project.name, 'Musterregal (Skript)')
  assert.deepEqual(ok.repairs, [])
  assert.match(checkFileContent('{ "id": "r4k8m2p6", ').reason, /JSON/)
  assert.deepEqual(checkFileContent('{ "id": "r4k8m2p6" }'), { kind: 'invalid', reason: '"assemblies" missing' })
  assert.deepEqual(checkFileContent('null'), { kind: 'invalid', reason: 'root is not an object' })
  // only what changes the file is a repair; a load report that only says something (a field kept) is none
  assert.deepEqual(['removed', 'changed', 'duplicate', 'unknown', 'added'].map((kind) => isRepair({ kind, where: 'Projekt', field: 'x', before: 1 })), [true, true, true, false, false])
  // nor is the line on a file's format, or the one on what an earlier version wrote and this one keeps without
  // applying it (the notes on findings, decision 0234): a file that holds them is not one "loading would change" for
  // the scripts that refuse such a file (edit-project, edit-design, export-documents, publish-example, build-pages)
  assert.deepEqual(['format', 'retired'].map((kind) => isRepair({ kind, where: 'Projekt', field: 'x', before: 1 })), [false, false])
  // an auto-save of an older build counts as the file's only for the same project id
  assert.equal(checkChangedFile('r4k8m2p6', project()).kind, 'ask')
  assert.deepEqual(checkChangedFile('neues-projekt', project()), { kind: 'otherProject' })
})

test('compare: what loading the file changes in the app, and what keeping the app\'s state removes from the file', () => {
  const board = (id, name, width) => ({ id, name, width, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 } })
  const mine = JSON.parse(project({ updatedAt: 'a', assemblies: [{ id: 'a1', name: 'Regal', boards: [board('b1', 'Seite links', 600), board('b2', 'Boden', 562)], joints: [] }] }))
  const file = JSON.parse(project({ updatedAt: 'b', assemblies: [{ id: 'a1', name: 'Regal', boards: [board('b1', 'Seite links', 580), board('b3', 'Fachboden', 562)], joints: [] }] }))
  const de = compareProjects(mine, file, 'de')
  assert.deepEqual(de.byLoading, ['Seite links: Breite 600 → 580', 'Boden: Teil 2 entfernt („Boden“)'])
  assert.deepEqual(de.byKeeping, ['Fachboden: Teil 2 entfernt („Fachboden“)'])
  assert.deepEqual(compareProjects(mine, { ...mine, updatedAt: 'später' }, 'de'), { byLoading: [], byKeeping: [] }, 'the time of the last change is no difference')
  assert.match(compareProjects(mine, file, 'en').byLoading[0], /width 600 → 580/)
  // the two versions are not a file and its check: a part deleted and another added are not one part with
  // a new id (that pairing by place is the load report's only), and a field the app does not know, kept
  // in both, is no difference; changed, it is one
  const withField = (p, chamfer) => ({ ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => ({ ...b, chamfer })) })) })
  assert.deepEqual(compareProjects(withField(mine, 2), withField(mine, 2), 'de'), { byLoading: [], byKeeping: [] })
  assert.deepEqual(compareProjects(withField(mine, 2), withField(mine, 3), 'de').byLoading, ['Seite links: chamfer 2 → 3', 'Boden: chamfer 2 → 3'])
})

test('file name and folder (macOS and Windows paths); the title names the folder, so a copy can be told apart', () => {
  const mac = '/Users/beispiel/Library/CloudStorage/Cloud/Projekte/Musterregal.abrichten.json'
  assert.equal(fileNameOf(mac), 'Musterregal.abrichten.json')
  assert.equal(folderOf(mac), '/Users/beispiel/Library/CloudStorage/Cloud/Projekte')
  assert.equal(fileNameOf('C:\\Werkstatt\\Musterregal.abrichten.json'), 'Musterregal.abrichten.json')
  assert.equal(folderOf('C:\\Werkstatt\\Musterregal.abrichten.json'), 'C:\\Werkstatt')
  assert.equal(folderOf('Musterregal.abrichten.json'), '')
  assert.equal(windowTitle('Musterregal.abrichten.json', true, 'C:\\Werkstatt\\Sicherung'), 'Musterregal.abrichten.json • — C:\\Werkstatt\\Sicherung — Abrichten')
  assert.equal(windowTitle('Musterregal', false), 'Musterregal — Abrichten')
})

test('the question is a modal; Esc closes it undecided', () => {
  const ui = () => useUIStore.getState()
  ui().setChangedFile({ path: '/k/Musterregal.abrichten.json', token: 't1', hash: 'h', modifiedAt: 0, project: JSON.parse(project()) })
  useUIStore.setState({ showCuttingList: true })
  assert.equal(topModal(ui()), 'changedFile')
  ui().closeTopModal()
  assert.equal(ui().changedFile, null)
  assert.equal(topModal(ui()), 'showCuttingList')
  ui().closeTopModal()
})

test('the question has German and English texts, and says "changed", not "newer"', async () => {
  const keys = ['title', 'question', 'changedAt', 'unsavedWarning', 'keep', 'load', 'invalid', 'later', 'compare',
    'compareByLoading', 'compareByKeeping', 'compareSame', 'otherProject', 'unavailable', 'reloaded', 'kept', 'again', 'stale',
    'conflict_changed', 'conflict_busy', 'conflict_readback', 'newerTitle', 'newerQuestion', 'newerAt']
  for (const lang of ['de', 'en']) {
    const { fileChanged } = JSON.parse(await readFile(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    for (const k of keys) assert.ok(fileChanged?.[k], `${lang}: fileChanged.${k}`)
    // the app knows only that the file differs, not which version is newer (E22); where it does know, because it wrote or
    // read this version itself after the auto-save, the question has words of its own (newer…, decision 0470)
    assert.doesNotMatch(fileChanged.question, /neuer|newer/i, `${lang}: fileChanged.question`)
  }
})
