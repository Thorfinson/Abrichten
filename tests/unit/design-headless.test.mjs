// The design module's entries written and read without a window (spec 06 item 6, decision 0070): beside the
// project file, through the same guarded write as the project file, with the same actions and checks as the
// window. Known answers, on an invented shelf unit "Musterregal":
//  - the first request creates the entries file beside the project file (expectedSha256 null); the project
//    file stays byte-identical, also in its format: nothing of the module goes into it;
//  - a request written against another version of the entries file, a dry run, a request without an agent,
//    an action the rules refuse, an entries file with problems, a project the loader would repair: refused or
//    not written, both files byte-identical;
//  - the main process reads the file beside the held project file ('none', 'same', 'file') and writes it only
//    over the version read;
//  - --show prints the view an AI assistant gets;
//  - --texts lists what is to be translated, and the filled-in listing comes back through translateEntry (decision 0423).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'

const { editDesign, showDesign, showTexts, DESIGN_ACTIONS } = await import('../../scripts/edit-design.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject, KNOWN_FIELDS } = await import('../../src/renderer/src/utils/validateProject.ts')
const { readDesignFile, writeDesignFile, designPathFor } = await import('../../src/main/designFile.ts')
const { DESIGN_FORMAT } = await import('../../src/shared/designFile.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 3)
  ] }]
})

async function setup(t, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-design-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(project)))
  return { dir, file, entries: join(dir, 'Musterregal.abrichten.entwurf.json'), before: await readFile(file) }
}
const decision = { kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', links: [{ kind: 'part', id: 'sl' }, { kind: 'part', id: 'sr' }] }
const request = (expectedSha256, actions, extra = {}) => ({ expectedSha256, agent: 'ai', at: '2026-03-02', actions, ...extra })

test('the first request creates the entries file beside the project file; the project file is not touched', async (t) => {
  const { file, entries, before } = await setup(t)
  const r = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(r.written, true)
  assert.equal(r.entriesFile, entries)
  assert.deepEqual(r.actions, [{ action: 'addEntry', returned: 'E1' }])
  assert.deepEqual(await readFile(file), before, 'the project file is byte-identical')
  const written = JSON.parse(await readFile(entries, 'utf8'))
  assert.equal(written.format, DESIGN_FORMAT)
  assert.deepEqual(written.project, { id: 'musterregal' })
  assert.equal(written.entries[0].provenance.agent, 'ai')
  assert.equal(r.sha256After, sha(await readFile(entries)))
  assert.deepEqual(r.entries.map((e) => [e.id, e.status, e.notOk]), [['E1', 'proposed', ['unchecked']]])
  // the project file format knows nothing of the module
  assert.ok(![...KNOWN_FIELDS.project].some((f) => /entr|design|entwurf/i.test(f)), 'no field of the module in the project file')
  // no claim file is left behind
  assert.deepEqual((await readdir(join(file, '..'))).filter((n) => n.endsWith('.lock')), [])

  // the next request names that version; a status set by an AI is said as such
  const again = await editDesign(file, request(r.sha256After, [{ action: 'setStatus', args: ['E1', 'decided'] }, { action: 'confirm', args: ['E1'] }]))
  assert.equal(again.ok, true, JSON.stringify(again.error))
  assert.deepEqual(again.entries[0].reasons.map((x) => x.text), ['von einer KI entschieden, nicht von einer Person'])
})

test('refused runs leave both files byte-identical', async (t) => {
  const { file, entries, before } = await setup(t)
  const first = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision] }]))
  const entriesBefore = await readFile(entries)
  const same = async () => {
    assert.deepEqual(await readFile(file), before)
    assert.deepEqual(await readFile(entries), entriesBefore)
  }
  // written against another version (here: as if there were none)
  const stale = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision] }]))
  assert.equal(stale.error.code, 'changed')
  await same()
  // a dry run reports and writes nothing
  const dry = await editDesign(file, request(first.sha256After, [{ action: 'setStatus', args: ['E1', 'decided'] }]), { dryRun: true })
  assert.equal(dry.ok, true)
  assert.equal(dry.written, false)
  assert.notEqual(dry.sha256After, first.sha256After)
  await same()
  // who writes must be said
  const anonymous = await editDesign(file, { expectedSha256: first.sha256After, actions: [{ action: 'confirm', args: ['E1'] }] })
  assert.equal(anonymous.error.code, 'invalid-request')
  // an action the rules refuse, with the window's words
  const missing = await editDesign(file, request(first.sha256After, [{ action: 'link', args: ['E1', { kind: 'part', id: 'weg' }] }]), { lang: 'en' })
  assert.equal(missing.error.code, 'rule')
  assert.equal(missing.error.message, 'The model has no part weg; a new link points only at something that is there.')
  const unknown = await editDesign(file, request(first.sha256After, [{ action: 'deleteEntry', args: ['E1'] }]))
  assert.equal(unknown.error.code, 'unknown-action')
  await same()
})

test('an entries file with problems is not edited; its problems are named', async (t) => {
  const { file, entries } = await setup(t)
  await writeFile(entries, JSON.stringify({ format: DESIGN_FORMAT, version: 1, entries: [{ id: 'E1', kind: 'decision', statement: 'x', status: 'decidd' }] }, null, 2))
  const bytes = await readFile(entries)
  const r = await editDesign(file, request(sha(bytes), [{ action: 'confirm', args: ['E1'] }]))
  assert.equal(r.error.code, 'needs-repair')
  assert.deepEqual(r.error.details, ['E1: „status“ hat einen ungültigen Wert (decidd)'])
  assert.deepEqual(await readFile(entries), bytes)
})

test('a project file the loader would repair is refused: entries point by id', async (t) => {
  const p = musterregal()
  const { file, entries } = await setup(t)
  // the same part id twice: loading would give one of them a new id
  await writeFile(file, JSON.stringify({ ...p, assemblies: [{ ...p.assemblies[0], boards: [...p.assemblies[0].boards, { ...p.assemblies[0].boards[0], partNo: 4 }] }] }, null, 2))
  const r = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision] }]))
  assert.equal(r.error.code, 'needs-repair')
  await assert.rejects(readFile(entries), { code: 'ENOENT' })
})

test('the main process reads the entries file beside the held project file and writes it over the version read only', async (t) => {
  const { file, entries } = await setup(t)
  assert.equal(designPathFor(file), entries)
  assert.deepEqual(await readDesignFile(file), { kind: 'none', name: 'Musterregal.abrichten.entwurf.json' })
  const content = JSON.stringify({ format: DESIGN_FORMAT, version: 1, entries: [] }, null, 2)
  // there is none: only "none expected" may write it
  await assert.rejects(writeDesignFile(file, content, 'a'.repeat(64)), /abrichten:project-file-changed/)
  const w = await writeDesignFile(file, content, null)
  assert.equal(w.hash, sha(Buffer.from(content)))
  const read = await readDesignFile(file)
  assert.equal(read.kind, 'file')
  assert.equal(read.content, content)
  assert.deepEqual(await readDesignFile(file, w.hash), { kind: 'same', name: 'Musterregal.abrichten.entwurf.json', hash: w.hash })
  // written outside since: the window's write over the version it read is refused
  await writeFile(entries, content + '\n')
  await assert.rejects(writeDesignFile(file, content, w.hash), /abrichten:project-file-changed/)
  assert.equal(await readFile(entries, 'utf8'), content + '\n')
})

test('--show gives the view an AI gets; the command line says refusals with exit code 1', async (t) => {
  const { file } = await setup(t)
  const none = await showDesign(file)
  assert.deepEqual([none.ok, none.entries], [true, null], 'no entries file: nothing to show')
  const first = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision] }, { action: 'addEntry', args: [{ kind: 'question', statement: 'Fachboden fest?', links: [{ kind: 'part', id: 'fb' }] }] }]))
  assert.equal(first.ok, true, JSON.stringify(first.error))
  const run = promisify(execFile)
  const cwd = new URL('../../', import.meta.url)
  const { stdout } = await run(process.execPath, ['scripts/edit-design.mjs', '--show', '--part', 'sl', file], { cwd, windowsHide: true })
  const shown = JSON.parse(stdout)
  assert.deepEqual(shown.view.entries.map((e) => e.id), ['E1'])
  assert.match(shown.text, /E1 \[Entscheidung, vorgeschlagen\] Seiten aus 18 mm Multiplex \(weil: betrifft Regal 1 Seite links\)/)
  assert.deepEqual(shown.view.leftOut, { superseded: 0, others: 1 })
  // a request on stdin… here from a file, written against an old version: refused, exit code 1
  const req = join(file, '..', 'request.json')
  await writeFile(req, JSON.stringify(request(null, [{ action: 'confirm', args: ['E1'] }])))
  await assert.rejects(run(process.execPath, ['scripts/edit-design.mjs', file, req], { cwd, windowsHide: true }), (err) => err.code === 1 && JSON.parse(err.stdout).error.code === 'changed')
  await assert.rejects(run(process.execPath, ['scripts/edit-design.mjs', '--bogus', file, req], { cwd, windowsHide: true }), (err) => err.code === 2)
})

test('the fixed list of actions is the window\'s', async () => {
  const { DESIGN_ACTIONS: model } = await import('../../src/renderer/src/design/designModel.ts')
  assert.deepEqual(Object.keys(DESIGN_ACTIONS), Object.keys(model))
})

// the texts in the other language (spec 13, decision 0423): listed for a translator, written back through the actions,
// marked as a script's until a person confirms them in the window — which a script cannot
test('--texts lists what is to be translated; the filled-in listing comes back through translateEntry and reads as a script\'s', async (t) => {
  const { file, entries } = await setup(t, { ...musterregal(), textLanguage: 'de' })
  const first = await editDesign(file, request(null, [{ action: 'addEntry', args: [{ ...decision, reason: 'Kanten bleiben sichtbar' }] }, { action: 'addEntry', args: [{ kind: 'question', statement: 'Fachboden fest?', links: [{ kind: 'part', id: 'fb' }] }] }]))
  assert.equal(first.ok, true, JSON.stringify(first.error))
  const listed = await showTexts(file, { textsLang: 'en', state: 'missing' })
  assert.equal(listed.ok, true, JSON.stringify(listed.error))
  assert.deepEqual([listed.lang, listed.state, listed.textLanguage, listed.unstated], ['en', 'missing', 'de', 0])
  assert.deepEqual(listed.texts.map((x) => [x.id, x.path, x.lang, x.text, x.state]), [
    ['E1', 'statement', 'de', 'Seiten aus 18 mm Multiplex', 'untranslated'], ['E1', 'reason', 'de', 'Kanten bleiben sichtbar', 'untranslated'], ['E2', 'statement', 'de', 'Fachboden fest?', 'untranslated']
  ])
  // nothing is to be had in German: it is German
  assert.deepEqual((await showTexts(file, { textsLang: 'de' })).texts, [])
  // the statement changes after the listing was made; the translator's work comes back with the hashes it was made against
  const [statement, reason] = listed.texts
  const changed = await editDesign(file, request(first.sha256After, [{ action: 'updateEntry', args: ['E1', { statement: 'Seiten aus 18 mm Multiplex, geölt' }] }]))
  const back = await editDesign(file, request(changed.sha256After, [{ action: 'translateEntry', args: ['E1', 'en', { statement: 'Sides of 18 mm multiplex', reason: 'Edges stay visible' }, { of: { statement: statement.of, reason: reason.of } }] }]))
  assert.equal(back.ok, true, JSON.stringify(back.error))
  const written = JSON.parse(await readFile(entries, 'utf8')).entries[0]
  assert.deepEqual(written.translations.en.reason, { text: 'Edges stay visible', of: reason.of, unread: 'script' })
  // a translation moves no door: the result says each entry as before
  assert.deepEqual(back.entries.map((e) => [e.id, e.door]), changed.entries.map((e) => [e.id, e.door]))
  const now = await showTexts(file, { textsLang: 'en' })
  assert.deepEqual(now.texts.filter((x) => x.id === 'E1').map((x) => [x.path, x.state, x.translation?.unread]), [['statement', 'translationOlder', 'script'], ['reason', 'inStep', 'script']])
  assert.deepEqual((await showTexts(file, { textsLang: 'en', state: 'older' })).texts.map((x) => x.path), ['statement'])
  assert.deepEqual((await showTexts(file, { textsLang: 'en', state: 'unread' })).texts.map((x) => x.path), ['statement', 'reason'])
  // a script cannot confirm a translation, whoever it says it is
  const confirm = await editDesign(file, request(back.sha256After, [{ action: 'confirmTranslation', args: ['E1', 'en'] }], { agent: 'person', by: 'Planerin' }), { lang: 'en' })
  assert.equal(confirm.error.code, 'rule')
  assert.equal(confirm.error.message, 'Only a person in the window confirms a translation; a script or the assistant cannot (E1).')
  // a table written outside the file comes in, and the result says what each row did
  const table = await editDesign(file, request(back.sha256After, [{ action: 'takeTextTable', args: ['en', [{ old: 'Shelf fixed?', new: 'Fachboden fest?' }]] }]))
  assert.equal(table.ok, true, JSON.stringify(table.error))
  assert.deepEqual(table.actions, [{ action: 'takeTextTable', returned: [{ row: 1, texts: [{ kind: 'entry', id: 'E2', path: 'statement', did: 'taken' }] }] }])
  // entries a request adds in English say so in a German project
  const english = await editDesign(file, request(table.sha256After, [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Shelf pins?' }] }], { writtenIn: 'en' }))
  assert.equal(english.ok, true, JSON.stringify(english.error))
  assert.deepEqual(JSON.parse(await readFile(entries, 'utf8')).entries[2].translations, { base: 'en' })
  assert.equal((await editDesign(file, request(english.sha256After, [{ action: 'confirm', args: ['E1'] }], { writtenIn: 'fr' }))).error.code, 'invalid-request')
  // the command line: --texts with --state; a --state alone is wrong use
  const run = promisify(execFile)
  const cwd = new URL('../../', import.meta.url)
  const { stdout } = await run(process.execPath, ['scripts/edit-design.mjs', '--texts', 'de', '--state', 'missing', file], { cwd, windowsHide: true })
  assert.deepEqual(JSON.parse(stdout).texts.map((x) => [x.id, x.path, x.text]), [['E3', 'statement', 'Shelf pins?']])
  await assert.rejects(run(process.execPath, ['scripts/edit-design.mjs', '--state', 'missing', file], { cwd, windowsHide: true }), (err) => err.code === 2)
})