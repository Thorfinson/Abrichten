// Guards headless editing (docs/specs/01-headless-editing.md, scripts/edit-project.mjs): a script opens a
// project file, applies the store's own actions by name and writes through the window's guarded write.
// Known answers:
//  - only actions on the fixed list run; anything else is refused;
//  - the written file equals what the window's save writes for the same edit (same store, same serialisation);
//  - a rule the window enforces is refused with the window's own message, and the file stays byte-identical;
//  - a request that changes nothing, a file other than the expected one, parts without or with doubled ids,
//    and a file the loader would repair are refused;
//  - a dry run reports the same and writes nothing; exit codes 0, 1, 2;
//  - a parameter change evaluates the formulas again; sizes that disagree with their formula are reported;
//  - part numbers that only the load gives out are reported and written.
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'

const { editProject, ACTIONS } = await import('../../scripts/edit-project.mjs')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')

const ROOT = new URL('../../', import.meta.url)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const de = JSON.parse(await readFile(new URL('src/renderer/src/i18n/de.json', ROOT), 'utf8'))
const en = JSON.parse(await readFile(new URL('src/renderer/src/i18n/en.json', ROOT), 'utf8'))

const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
/** An invented shelf unit, as the app saves it (part numbers given, nothing to repair) */
const musterregal = () => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  parameters: { H: 720 },
  assemblies: [
    { id: 'regal', name: 'Regal', visible: true, boards: [
      board('seite-l', 'Seite links', { partNo: 1, heightFormula: 'H' }),
      board('seite-r', 'Seite rechts', { partNo: 2, position: { x: 582, y: 0, z: 0 }, heightFormula: 'H' }),
      board('boden', 'Boden', { partNo: 3, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
    ], joints: [] }
  ]
})

async function setup(t, project = musterregal(), text = projectFileContent(project)) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-edit-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, text)
  return { dir, file, hash: sha(await readFile(file)) }
}
const request = (hash, actions, extra = {}) => ({ expectedSha256: hash, actions, ...extra })
const widen = { action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }

test('the fixed list holds the editing actions of the store, and nothing about the file', () => {
  const names = Object.keys(ACTIONS)
  assert.ok(names.length >= 40, `${names.length} actions`)
  for (const name of names) assert.equal(typeof useProjectStore.getState()[name], 'function', `${name} is a store action`)
  for (const name of ['loadProject', 'resetProject', 'markSaved']) assert.ok(!names.includes(name), `${name} is not an edit`)
  assert.ok(Object.isFrozen(ACTIONS))
  // and every other one: an editing action added to the store is on the list too (or said here why not)
  const store = Object.entries(useProjectStore.getState()).filter(([, v]) => typeof v === 'function').map(([k]) => k)
  // "confirm all shown" of the Texts panel is a person's in the window only (decision 0442): no door has it
  assert.deepEqual(store.filter((n) => !names.includes(n) && !['loadProject', 'resetProject', 'markSaved', 'confirmManyTexts'].includes(n)), [])
})

test('a new assembly with its parts in one action, as the AI import makes it', async (t) => {
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [{ action: 'addAssemblyWithBoards', args: ['Aufsatz', [{ name: 'Deckel', width: 600, height: 18, depth: 300, position: { x: 0, y: 720, z: 0 }, materialId: 'spanplatte' }]] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const written = JSON.parse(await readFile(file, 'utf8'))
  const added = written.assemblies.find((a) => a.id === r.actions[0].returned)
  assert.deepEqual([added.name, added.boards.map((b) => [b.name, b.partNo])], ['Aufsatz', [['Deckel', 1]]])
})

test('an action not on the list is refused, and the file is byte-identical', async (t) => {
  const { file, hash } = await setup(t)
  const before = await readFile(file)
  for (const action of ['loadProject', 'resetProject', 'markSaved', 'constructor', '__proto__', 'eval']) {
    const r = await editProject(file, request(hash, [{ action, args: [] }]))
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'unknown-action', action)
  }
  assert.deepEqual(await readFile(file), before)
})

test('the written file equals what the window saves for the same edit', async (t) => {
  // the same clock for both, so the time of the last change is the same
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-02T10:00:00.000Z') })
  t.after(() => mock.timers.reset())
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [widen]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(r.written, true)
  // the window: open loads through the store, the field calls the same action, save serialises the project
  const store = useProjectStore.getState
  store().loadProject(musterregal())
  store().updateBoard('regal', 'boden', { width: 580 })
  const uiSave = projectFileContent(store().project)
  assert.equal(await readFile(file, 'utf8'), uiSave)
  assert.equal(r.sha256After, sha(Buffer.from(uiSave)))
  assert.deepEqual(r.changes.map((c) => c.text), ['Boden: Breite 564 → 580'])
  assert.deepEqual(await readdir(join(file, '..')), ['Musterregal.abrichten.json'], 'no temporary file, no claim left')
})

test('what a run changed is said by id: a part removed and another added; a field kept as it is is no change', async (t) => {
  const p = musterregal()
  p.assemblies[0].boards[0].kante = 'gefast'   // a field this version does not know: kept, listed on loading, unchanged here
  const { file, hash } = await setup(t, p)
  const r = await editProject(file, request(hash, [
    { action: 'removeBoard', args: ['regal', 'boden'] },
    { action: 'addBoard', args: ['regal', { name: 'Fachboden', width: 564, height: 18, depth: 280, position: { x: 18, y: 360, z: 0 }, materialId: 'spanplatte' }] }
  ]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  // not "Boden: Kennung „boden“ → …", "Boden: Name „Boden“ → „Fachboden“" (the same count of parts is no proof of the same parts);
  // the new part takes number 4, not the deleted part's 3, and the assembly records it (Assembly.lastPartNo)
  // the part added is a change too, said after what changed and went (before, `changes` left additions to `added` alone,
  // and a run that only added something reported no change)
  assert.deepEqual(r.changes.map((c) => c.text), ['Boden: Teil 3 entfernt („Boden“)', 'Regal: zuletzt vergebene Teilenummer 3 → 4', 'Fachboden: Teil 3 ergänzt („Fachboden“)'])
  assert.deepEqual(r.added.map((a) => a.where), ['Fachboden'])
  assert.equal(JSON.parse(await readFile(file, 'utf8')).assemblies[0].boards[0].kante, 'gefast')
})

test('guard: the window saves through the same serialisation as scripts', async () => {
  const src = await readFile(new URL('src/renderer/src/services/projectFile.ts', ROOT), 'utf8')
  assert.match(src, /projectFileContent\(project\)/)
  assert.doesNotMatch(src, /JSON\.stringify\(project/, 'one serialisation: src/shared/projectFile.ts projectFileContent')
  // the script's content is the door's (src/renderer/src/store/projectActions.ts editOutcome: the rules of a run are the
  // app's since spec 11, for the script and for the assistant's proposals), which serialises the edited project
  const script = await readFile(new URL('scripts/edit-project.mjs', ROOT), 'utf8')
  const door = await readFile(new URL('src/renderer/src/store/projectActions.ts', ROOT), 'utf8')
  assert.match(door, /const content = projectFileContent\(edited\)/)
  assert.match(script, /const \{ content, changes, added \} = editOutcome\(loaded, store\(\)\.project, t, lang\)/)
  assert.doesNotMatch(script, /JSON\.stringify\((?:edited|store\(\)\.project)/, 'one serialisation')
  assert.match(script, /writeProjectFile\(path, content, new Set\(\[request\.expectedSha256\]\)\)/, 'the window\'s guarded write, over the expected version only')
})

test('a rule the window enforces is refused with the window\'s message; the file is byte-identical', async (t) => {
  const { file, hash } = await setup(t)
  const before = await readFile(file)
  const refuse = async (actions, extra, lang = 'de') => {
    const r = await editProject(file, request(hash, actions, extra), { lang })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'rule')
    assert.deepEqual(await readFile(file), before)
    return r.error.message
  }
  assert.equal(await refuse([{ action: 'setParameter', args: ['Höhe', 700] }]), de.store.paramInvalidName)
  assert.equal(await refuse([{ action: 'setParameter', args: ['Höhe', 700] }], {}, 'en'), en.store.paramInvalidName)
  await editProject(file, request(hash, [{ action: 'setParameter', args: ['B', 600] }]), { dryRun: true })
  assert.equal(await refuse([{ action: 'setParameter', args: ['B', 600] }, { action: 'renameParameter', args: ['B', 'H'] }]),
    de.store.paramExists.replace('{{name}}', 'H'))
  // the assembly workspace: the design is locked, as in the window
  const locked = await refuse([widen], { workspace: 'assembly' })
  assert.equal(locked, de.designLock.change.replace('{{key}}', process.platform === 'darwin' ? '⌘1' : 'Ctrl+1'))
  // a size or position a file may not hold: the store refuses it and says why, and the script says the
  // window's sentence (store/designLock.ts lockedNoticeText, as App.tsx shows it), in either language
  assert.equal(await refuse([{ action: 'updateBoard', args: ['regal', 'boden', { width: -5 }] }]), de.designLock.outOfRange)
  assert.equal(await refuse([{ action: 'updateBoard', args: ['regal', 'boden', { width: 100_001 }] }], {}, 'en'), en.designLock.outOfRange)
  assert.equal(await refuse([widen, { action: 'nudgeBoards', args: ['regal', ['boden'], { x: 100_000, y: 0, z: 0 }] }]), de.designLock.outOfRange)
  assert.match(de.designLock.outOfRange, /größer als 0/, 'the sentence names the lower bound too: a script reaches it, the size field never sends it')
  const app = await readFile(new URL('src/renderer/src/App.tsx', ROOT), 'utf8')
  const script = await readFile(new URL('scripts/edit-project.mjs', ROOT), 'utf8')
  assert.match(app, /setDesignLockedNotice\(\(kind\) =>[^;]{0,120}?lockedNoticeText\(/, 'one sentence for window and script')
  // the script's run is the app's door (store/projectActions.ts runActions, spec 11): it takes what the store refuses
  // in the place of the window's toast and says it in the same sentence; the script has none of its own
  const door = await readFile(new URL('src/renderer/src/store/projectActions.ts', ROOT), 'utf8')
  assert.match(door, /withLockedNotices\(\(kind\) => \{ notices\.push\(kind\) \}/)
  assert.match(door, /notices\.length \? lockedNoticeText\(/, 'one sentence for window and script')
  assert.match(script, /runActions\(useProjectStore, request\.actions, \{/)
  assert.doesNotMatch(script, /designLock\.(?:change|outOfRange)|lockedNoticeText/, 'no sentence of its own')
  // what the store takes but the file check would change: the result would not open as written
  const opened = await refuse([{ action: 'addJoint', args: ['regal', { type: 'butt', boardA: 'boden', boardB: 'fehlt', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }])
  assert.equal(opened, 'Das Ergebnis würde beim Öffnen geändert:')
})

test('a later action refused: nothing of the earlier ones is written', async (t) => {
  const { file, hash } = await setup(t)
  const before = await readFile(file)
  const r = await editProject(file, request(hash, [widen, { action: 'renameParameter', args: ['H', '1x'] }]))
  assert.equal(r.error.code, 'rule')
  assert.deepEqual(await readFile(file), before)
})

test('a request that changes nothing is refused', async (t) => {
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [{ action: 'updateBoard', args: ['regal', 'boden', { width: 564 }] }]))
  assert.equal(r.error.code, 'no-op')
  assert.match(r.error.message, /ändert nichts/)
})

test('another file than the one the request was written against is refused, never edited', async (t) => {
  const { file } = await setup(t)
  const before = await readFile(file)
  const r = await editProject(file, request('0'.repeat(64), [widen]))
  assert.equal(r.error.code, 'changed')
  assert.equal(r.error.message, de.fileChanged.conflict_changed.replace('{{name}}', 'Musterregal.abrichten.json'))
  assert.deepEqual(await readFile(file), before)
  assert.equal((await editProject(file, { actions: [widen] })).error.code, 'invalid-request', 'the hash is required')
})

test('unknown ids and wrong arguments are refused before the store is asked', async (t) => {
  const { file, hash } = await setup(t)
  assert.match((await editProject(file, request(hash, [{ action: 'updateBoard', args: ['regal', 'gibts-nicht', { width: 1 }] }]))).error.message, /argument 2: a board of the assembly/)
  assert.match((await editProject(file, request(hash, [{ action: 'removeAssembly', args: ['keine'] }]))).error.message, /an assembly of the project/)
  assert.match((await editProject(file, request(hash, [{ action: 'setParameter', args: ['H', 'hoch'] }]))).error.message, /a finite number/)
  assert.equal((await editProject(file, request(hash, [{ action: 'renumberParts', args: [1] }]))).error.code, 'invalid-request')
})

test('ids first: parts without an id or with the same id twice are refused (E16, E17)', async (t) => {
  const twice = musterregal()
  twice.assemblies.push({ id: 'anbau', name: 'Anbau', boards: [board('boden', 'Boden Anbau', { partNo: 1 })], joints: [] })
  const a = await setup(t, twice)
  const r1 = await editProject(a.file, request(a.hash, [widen]))
  assert.equal(r1.error.code, 'ids')
  assert.match(r1.error.details[0], /haben dieselbe Kennung „boden“/)
  const none = musterregal()
  delete none.assemblies[0].boards[2].id
  const b = await setup(t, none)
  const r2 = await editProject(b.file, request(b.hash, [{ action: 'renumberParts' }]))
  assert.equal(r2.error.code, 'ids')
  assert.deepEqual(r2.error.details, ['Boden: Teil ohne Kennung'])
})

test('a file the loader would repair is not edited; the repairs are listed in the load report\'s words', async (t) => {
  const broken = musterregal()
  broken.assemblies[0].joints.push({ id: 'j1', type: 'butt', boardA: 'boden', boardB: 'fehlt', position: { x: 0, y: 0, z: 0 }, fasteners: [] })
  const { file, hash } = await setup(t, broken)
  const r = await editProject(file, request(hash, [widen]))
  assert.equal(r.error.code, 'needs-repair')
  assert.ok(r.error.details.length >= 1)
  assert.match(r.error.details.join('\n'), /entfernt/)
})

test('dry run: the same report and exit code as a real run, and the target untouched', async (t) => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-02T10:00:00.000Z') })
  t.after(() => mock.timers.reset())
  const { dir, file, hash } = await setup(t)
  const before = await readFile(file)
  const dry = await editProject(file, request(hash, [widen]), { dryRun: true })
  assert.equal(dry.ok, true)
  assert.equal(dry.written, false)
  assert.deepEqual(await readFile(file), before)
  assert.deepEqual(await readdir(dir), ['Musterregal.abrichten.json'])
  const real = await editProject(file, request(hash, [widen]))
  assert.equal(real.sha256After, dry.sha256After)
  assert.deepEqual(real.changes, dry.changes)
})

test('the command line: exit 0 written or would be, 1 refused, 2 wrong use', async (t) => {
  const { dir, file, hash } = await setup(t)
  const req = join(dir, 'auftrag.json')
  await writeFile(req, JSON.stringify(request(hash, [widen])))
  const run = (args) => promisify(execFile)(process.execPath, ['scripts/edit-project.mjs', ...args], { cwd: ROOT, windowsHide: true })
    .then(({ stdout }) => ({ code: 0, out: stdout }), (err) => ({ code: err.code, out: err.stdout, err: err.stderr }))
  const dry = await run(['--dry-run', file, req])
  assert.equal(dry.code, 0)
  assert.equal(JSON.parse(dry.out).written, false)
  assert.equal(sha(await readFile(file)), hash)
  const real = await run([file, req])
  assert.equal(real.code, 0, real.err)
  assert.equal(JSON.parse(real.out).written, true)
  // the same request again: the file is no longer the one it was written against
  const again = await run(['--lang', 'en', file, req])
  assert.equal(again.code, 1)
  assert.equal(JSON.parse(again.out).error.message, en.fileChanged.conflict_changed.replace('{{name}}', 'Musterregal.abrichten.json'))
  assert.equal((await run([file])).code, 2)
  assert.equal((await run(['--gibts-nicht', file, req])).code, 2)
})

test('formulas: a parameter change sizes the boards again; a file whose sizes disagree with their formula is said and not edited (E19)', async (t) => {
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [{ action: 'setParameter', args: ['H', 800] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const written = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(written.assemblies[0].boards.slice(0, 2).map((b) => b.height), [800, 800])
  assert.deepEqual(r.formulaMismatch, [])
  // a script that wrote the parameter into the file directly left the sizes as they were. Loading gives
  // them what the formula gives (decision 0015), which the script would write unasked: the file is
  // refused like any the loader would change, and each size is named with its formula
  const stale = musterregal()
  stale.parameters.H = 750
  const s = await setup(t, stale)
  const before = await readFile(s.file)
  for (const dryRun of [true, false]) {
    const r2 = await editProject(s.file, request(s.hash, [widen]), { dryRun })
    assert.equal(r2.ok, false)
    assert.equal(r2.error.code, 'needs-repair')
    assert.deepEqual(r2.error.details, ['Seite links: Höhe 720 → 750 (Formel „H“)', 'Seite rechts: Höhe 720 → 750 (Formel „H“)'])
    assert.deepEqual(r2.formulaMismatch.map((m) => [m.boardId, m.field, m.formula, m.value, m.evaluated]),
      [['seite-l', 'height', 'H', 720, 750], ['seite-r', 'height', 'H', 720, 750]])
  }
  assert.deepEqual(await readFile(s.file), before)
  // the loader's evaluation, not a copy of it (one rule: utils/boardFormulas)
  const script = await readFile(new URL('scripts/edit-project.mjs', ROOT), 'utf8')
  assert.doesNotMatch(script, /\b(evalFormula|formulaSize|evaluateFormulas)\(/)
})

test('part numbers that only the load gives out are reported, and written', async (t) => {
  const bare = musterregal()
  for (const b of bare.assemblies[0].boards) delete b.partNo
  const { file, hash } = await setup(t, bare)
  const r = await editProject(file, request(hash, [widen]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.partNumbersAssigned.map((p) => [p.boardId, p.partNo, p.label]), [['seite-l', 1, 'Regal 1'], ['seite-r', 2, 'Regal 2'], ['boden', 3, 'Regal 3']])
  const written = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(written.assemblies[0].boards.map((b) => b.partNo), [1, 2, 3])
})

test('ids an action gives out are returned, and later actions can use them', async (t) => {
  const { file, hash } = await setup(t)
  const r = await editProject(file, request(hash, [
    { action: 'addAssembly', args: ['Aufsatz'] },
    { action: 'setLaborDetails', args: [2, 45, 10] }
  ]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.match(r.actions[0].returned, /^[a-z0-9]+$/)
  const written = JSON.parse(await readFile(file, 'utf8'))
  assert.ok(written.assemblies.some((a) => a.id === r.actions[0].returned && a.name === 'Aufsatz'))
  assert.equal(r.version, JSON.parse(await readFile(new URL('package.json', ROOT), 'utf8')).version)
})
