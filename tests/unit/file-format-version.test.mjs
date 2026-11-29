// A format version, and files in both directions (decision 0170). The project file names its format
// (src/shared/projectFile.ts FORMAT_VERSION); a file without one is format 1, the format of every build before.
// Known answers, on an invented shelf unit "Musterregal":
//  - every file the app or a script writes names the format first; an older one in the project is replaced;
//  - a file of a format this app reads (none, 1, its own) loads as before: the field is not kept and not reported;
//  - a file of a newer or an unreadable format loads read only: the field stays on the project (also through the
//    auto-save), the load report says so first, nothing counts as changed, and it is never written, by the window's
//    serialisation or by scripts/edit-project.mjs;
//  - the load report names the version (fileFormatLine);
//  - a file for an older app leaves out, and names, every field that format does not know; a field this app does not
//    know either is kept and named; format 1 is written without a format field and loads here unchanged;
//  - raising the format means freezing the fields of the one before (FORMAT_FIELDS), or the older direction is lost.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const { editProject } = await import('../../scripts/edit-project.mjs')
const { FORMAT_VERSION, formatState, isReadOnlyFormat, projectFileContent, ReadOnlyFormatError } = await import('../../src/shared/projectFile.ts')
const { validateProject, KNOWN_FIELDS } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, fileFormatLine, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { FORMAT_FIELDS, WRITABLE_FORMATS, fileFormatOf, projectForFormat } = await import('../../src/renderer/src/utils/fileFormat.ts')
const { useProjectStore, isProjectDirty } = await import('../../src/renderer/src/store/useProjectStore.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const musterregal = (extra = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', { partNo: 1 }),
    board('boden', 'Boden', { partNo: 2, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
  ], joints: [] }]
})

test('this app reads and writes format 2; a file without the field is format 1', () => {
  assert.equal(FORMAT_VERSION, 2)
  assert.deepEqual(formatState(undefined), { kind: 'older', version: 1 })
  assert.deepEqual(formatState(1), { kind: 'older', version: 1 })
  assert.deepEqual(formatState(2), { kind: 'current', version: 2 })
  assert.deepEqual(formatState(3), { kind: 'newer', version: 3 })
  for (const v of ['2', 0, -1, 1.5, true, {}]) assert.equal(formatState(v).kind, 'unknown', JSON.stringify(v))
  assert.deepEqual([isReadOnlyFormat(undefined), isReadOnlyFormat(2), isReadOnlyFormat(3), isReadOnlyFormat('2')], [false, false, true, true])
})

test('every file written names the format first; an older one is replaced; a newer one is never written', () => {
  const text = projectFileContent(validateProject(musterregal()))
  assert.ok(text.startsWith('{\n  "formatVersion": 2,\n  "id": "mr7k2p"'), text.slice(0, 60))
  assert.equal(JSON.parse(projectFileContent({ formatVersion: 1, ...musterregal() })).formatVersion, 2)
  assert.throws(() => projectFileContent({ ...musterregal(), formatVersion: 3 }), ReadOnlyFormatError)
  assert.throws(() => projectFileContent({ ...musterregal(), formatVersion: 'drei' }), /abrichten:newer-format/)
})

test('a file of a format this app reads loads as before: the field is neither kept nor reported', () => {
  for (const extra of [{}, { formatVersion: 1 }, { formatVersion: 2 }]) {
    const raw = musterregal(extra)
    const loaded = validateProject(structuredClone(raw))
    assert.equal('formatVersion' in loaded, false)
    assert.deepEqual(describeLoadChanges(raw, loaded), [])
  }
  // saved and opened again: the same project
  const once = validateProject(musterregal())
  assert.deepEqual(validateProject(JSON.parse(projectFileContent(once))), once)
})

test('a file of a newer format loads read only: kept, said first, nothing counted as changed', () => {
  const raw = musterregal({ formatVersion: 3 })
  raw.assemblies[0].boards[0].maserbild = 'gespiegelt'   // a field of the newer format this app does not know
  const loaded = validateProject(structuredClone(raw))
  assert.equal(loaded.formatVersion, 3)
  const changes = describeLoadChanges(raw, loaded)
  assert.deepEqual(changes.map((c) => [c.kind, c.field]), [['format', 'formatVersion'], ['unknown', 'maserbild']])
  assert.ok(changes.every((c) => !isLoadChange(c)))
  assert.equal(formatLoadChange(changes[0], 'de'), 'Projekt: Dateiformat 3 ist neuer als diese App (Format 2) – nur lesen: Speichern ist gesperrt, sonst ginge verloren, was diese App nicht kennt')
  assert.match(formatLoadChange(changes[0], 'en'), /^Projekt: file format 3 is newer than this app \(format 2\) – read only/)
  // the auto-save keeps it: restored at the next start, the project is still read only
  assert.equal(validateProject(JSON.parse(JSON.stringify(loaded))).formatVersion, 3)
  assert.deepEqual(fileFormatOf(raw), { version: 3, readOnly: true, newer: true })
  // an unreadable format is read only too
  const odd = validateProject(musterregal({ formatVersion: 'zwei' }))
  assert.equal(odd.formatVersion, 'zwei')
  assert.match(formatLoadChange(describeLoadChanges(musterregal({ formatVersion: 'zwei' }), odd)[0], 'de'), /Dateiformat nicht lesbar \(„zwei“\)/)
})

test('the store: a newer file loads unsaved-free and read only; the window refuses to write it', () => {
  const s = useProjectStore.getState
  const changes = s().loadProject(musterregal({ formatVersion: 7 }))
  assert.deepEqual(changes.map((c) => c.kind), ['format'])
  assert.equal(isProjectDirty(s()), false)
  assert.equal(s().project.formatVersion, 7)
  s().updateBoard('regal', 'boden', { width: 580 })
  assert.equal(s().project.formatVersion, 7, 'an edit keeps the project read only')
  assert.throws(() => projectFileContent(s().project), ReadOnlyFormatError)
})

test('the load report names the file\'s format', () => {
  assert.equal(fileFormatLine(musterregal(), 'de'), 'Dateiformat 1 (ohne Angabe) · diese App liest und schreibt Format 2')
  assert.equal(fileFormatLine(musterregal({ formatVersion: 2 }), 'en'), 'File format 2 · this app reads and writes format 2')
  assert.equal(fileFormatLine(musterregal({ formatVersion: 3 }), 'de'), 'Dateiformat 3 · diese App liest und schreibt Format 2: nur lesen, Speichern gesperrt')
  assert.match(fileFormatLine(musterregal({ formatVersion: 'x' }), 'en'), /^File format not readable \(„x“\) · this app reads and writes format 2: read only, saving refused$/)
})

test('a file for format 1 leaves out what format 1 does not know, by name, and keeps a field unknown to both', () => {
  assert.deepEqual(WRITABLE_FORMATS, [1, 2])
  const project = validateProject(musterregal())
  project.assemblies[0].boards[0].maserbild = 'gespiegelt'   // unknown to this app too: kept as it is
  // a field that came after format 1 (as one of this wave would): known here, not in format 1's list
  KNOWN_FIELDS.board.add('pruefZeichen')
  try {
    project.assemblies[0].boards[1].pruefZeichen = 'A'
    const out = projectForFormat(project, 1)
    const file = JSON.parse(out.content)
    assert.equal('formatVersion' in file, false, 'format 1 has no format field')
    assert.equal('pruefZeichen' in file.assemblies[0].boards[1], false)
    assert.deepEqual(out.leftOut.map((f) => [f.where, f.path, f.value]), [['Boden', 'assemblies[0].boards[1].pruefZeichen', 'A']])
    assert.deepEqual(out.kept.map((f) => [f.where, f.field]), [['Seite links', 'maserbild']])
    assert.equal(file.assemblies[0].boards[0].maserbild, 'gespiegelt')
    // for this app's own format nothing is left out, and the field says so
    const own = projectForFormat(project, 2)
    assert.equal(JSON.parse(own.content).formatVersion, 2)
    assert.deepEqual(own.leftOut, [])
  } finally {
    KNOWN_FIELDS.board.delete('pruefZeichen')
  }
  // a format-1 file of this app opens here unchanged
  const plain = validateProject(musterregal())
  const back = JSON.parse(projectForFormat(plain, 1).content)
  assert.deepEqual(describeLoadChanges(back, validateProject(structuredClone(back))), [])
  assert.throws(() => projectForFormat({ ...plain, formatVersion: 3 }, 1), /newer-format/)
  assert.throws(() => projectForFormat(plain, 9), /no such format/)
})

test('raising the format freezes the fields of the one before: every older format has its list', () => {
  for (let v = 1; v < FORMAT_VERSION; v++) assert.ok(FORMAT_FIELDS[v], `the fields of format ${v} (utils/fileFormat FORMAT_FIELDS)`)
  // format 1 is everything this app knew before the field; the format field came with format 2, and so did the fields
  // other changes added since (file-format-new-fields.test.mjs)
  const added = Object.entries(KNOWN_FIELDS).flatMap(([kind, fields]) => [...fields].filter((f) => !(FORMAT_FIELDS[1][kind] ?? []).includes(f)).map((f) => `${kind}.${f}`))
  assert.ok(added.includes('project.formatVersion'))
})

async function file(t, text) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-format-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'Musterregal.abrichten.json')
  await writeFile(path, text)
  return { path, hash: sha(await readFile(path)) }
}
const widen = { action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }

test('a script never edits a file of a newer format: refused, the file byte-identical', async (t) => {
  const { path, hash } = await file(t, JSON.stringify(musterregal({ formatVersion: 3 }), null, 2))
  const before = await readFile(path)
  const r = await editProject(path, { expectedSha256: hash, actions: [widen] })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'newer-format')
  assert.match(r.error.message, /Dateiformat 3/)
  assert.deepEqual(r.formatVersion, { file: 3, app: 2 })
  assert.deepEqual(await readFile(path), before)
})

test('a script edits a format-1 file as before and writes it in this app\'s format', async (t) => {
  const { path, hash } = await file(t, JSON.stringify(musterregal(), null, 2))
  const r = await editProject(path, { expectedSha256: hash, actions: [widen] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.formatVersion, { file: 1, app: 2 })
  const written = JSON.parse(await readFile(path, 'utf8'))
  assert.equal(written.formatVersion, 2)
  assert.equal(Object.keys(written)[0], 'formatVersion')
})
