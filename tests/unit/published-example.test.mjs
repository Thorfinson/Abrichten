// The example project published on purpose (decision 0241): produced from a private project folder by
// scripts/publish-example.mjs, and the one folder under projects/ that git takes and the privacy scan leaves out
// (how it gets into the web page's folder: build-pages.test.mjs). Known answers, on the invented shelf unit of
// tests/example-shelf.mjs (a private folder with entries that carry provenance, notes about the way of working, and
// files that are nobody's to publish):
//  - four files and nothing else: the project file byte for byte, the entries through the design module's one rule
//    (withoutProvenance), the decisions log through the export's document kind with the setting, a README with the
//    hashes; the same input gives the same bytes; the source is only read;
//  - no who, when, source or wording in anything published;
//  - an entry that accepts a finding of the checks (decision 0233) is carried through whole: its pointer at the
//    finding, a key that names parts by id and the finding's mark, is no provenance, is not flagged, and published it
//    still accepts the finding as the published project gives it;
//  - the report names what still looks like provenance or process in what is published, and changes none of it;
//  - a file loading would change, entries with problems, a folder with someone else's files: refused, nothing written;
//  - .gitignore lets in exactly the example's four files, and the privacy scan leaves out exactly that folder.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const { LOOKS, lookOver, publishExample, reportText } = await import('../../scripts/publish-example.mjs')
const { exportDocuments } = await import('../../scripts/export-documents.mjs')
const { EXAMPLE, EXAMPLE_FOLDER, exampleFiles, inPublishedExample, isExampleName, statedHashes } = await import('../../scripts/lib/example.mjs')
const { scanRepository } = await import('../../scripts/privacy-scan.mjs')
const { ACCEPTED_FINDING, ACCEPTED_REASON, NAMED_IN_PART, PERSON, SOURCE, SOURCE_FILE, WORDING, entries, shelf, writeExampleSource } = await import('../example-shelf.mjs')
const { DECISIONS_LOG_FILE, designFileContent, designFileName } = await import('../../src/shared/designFile.ts')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { readDesignText, withoutProvenance, entryDoor, acceptedFindings } = await import('../../src/renderer/src/design/designModel.ts')
// an acceptance as the window and the scripts read it: the entries against the findings of the checks as they are
const { designReport } = await import('../../src/renderer/src/design/designChecks.ts')
const { findingAcceptancesOf } = await import('../../src/renderer/src/components/findings/designFindingList.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await import('../../src/renderer/src/utils/findingsDocument.ts')
const { applyStates, boardsById, findingsNow } = await import('../../src/renderer/src/utils/findingStates.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { translator } = await import('../../scripts/lib/app.mjs')
const { EXAMPLE_NAME } = await import('../../src/renderer/src/services/webPage.ts')

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const NAMES = exampleFiles(EXAMPLE)

/** A temporary folder with the invented private project in it, removed after the test */
async function place(t) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-example-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const source = join(dir, 'privat', 'Musterregal')
  await writeExampleSource(source)
  return { dir, source, projects: join(dir, 'projects'), target: join(dir, 'projects', EXAMPLE) }
}
const folderBytes = async (dir) => Object.fromEntries(await Promise.all((await readdir(dir)).sort().map(async (f) => [f, sha(await readFile(join(dir, f)))])))

test('the names: one example, four files, named by the app\'s own rules', () => {
  assert.equal(EXAMPLE, 'example-kitchen')
  assert.equal(EXAMPLE_FOLDER, 'projects/example-kitchen/')
  assert.deepEqual(NAMES, { project: 'example-kitchen.abrichten.json', entries: designFileName('example-kitchen.abrichten.json'), log: DECISIONS_LOG_FILE, readme: 'README.md' })
  // the script's rule for a name is the page's rule (services/webPage.ts)
  for (const name of ['example-kitchen', 'a', 'x1-y', '../x', 'A', 'a b', '', '-a', 'a'.repeat(65)]) assert.equal(isExampleName(name), EXAMPLE_NAME.test(name), name)
})

test('four files and nothing else: the project byte for byte, the entries and the log without provenance, a README with the hashes', async (t) => {
  const { source, projects, target } = await place(t)
  const before = await folderBytes(source)
  const r = await publishExample(source, { projectsDir: projects })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(r.written, true)
  assert.deepEqual((await readdir(target)).sort(), Object.values(NAMES).sort(), 'nothing else of the folder is copied')
  assert.equal(r.notCopied, 2)
  assert.deepEqual(await folderBytes(source), before, 'the source is only read')

  // the project file: the bytes of the private one, under the example's name
  const project = await readFile(join(target, NAMES.project))
  assert.ok(project.equals(await readFile(join(source, SOURCE_FILE))))
  assert.equal(project.toString('utf8'), projectFileContent(shelf()))

  // the entries: the design module's one rule, written with the one serialisation
  const privateEntries = readDesignText(await readFile(join(source, designFileName(SOURCE_FILE)), 'utf8')).design
  const published = await readFile(join(target, NAMES.entries), 'utf8')
  assert.equal(published, designFileContent(withoutProvenance(privateEntries)))
  const back = readDesignText(published)
  assert.deepEqual(back.problems, [], 'what is published reads as a valid entries file')
  assert.deepEqual(back.design.entries.map((e) => [e.id, e.kind, e.status, e.statement]), entries(shelf()).entries.map((e) => [e.id, e.kind, e.status, e.statement]), 'every entry, with what it says')
  assert.deepEqual(back.design.entries.map(entryDoor), privateEntries.entries.map(entryDoor), 'each entry reads through the same door as before')
  assert.deepEqual(r.leftOut, { by: 19, at: 19, date: 2, source: 1, sourceKind: 1, version: 1, wording: 1 })

  // the entry that accepts a finding: its pointer is carried through unchanged, key and mark
  const accepting = (design) => design.entries.find((e) => (e.links ?? []).some((l) => l.kind === 'finding'))
  const [link] = accepting(privateEntries).links
  assert.equal(link.id, ACCEPTED_FINDING)
  assert.match(link.seen.self, /^[0-9a-f]{14}$/)
  assert.deepEqual(accepting(back.design).links, [{ kind: 'finding', id: ACCEPTED_FINDING, seen: { self: link.seen.self } }])
  assert.deepEqual(acceptedFindings(accepting(back.design)), accepting(back.design).links, 'published, it is still a decision in force with its reason: it accepts')
  // read as the window reads it, against the findings of the published project: the finding is accepted by that entry
  const publishedProject = validateProject(JSON.parse(project.toString('utf8')))
  const list = findingsOfProject(publishedProject, await translator('de'), 'de', { payloadKg: DEFAULT_FINDINGS_SETTINGS.payloadKg }, null)
  const report = designReport(back.design, publishedProject, findingsNow(list, publishedProject))
  const finding = applyStates(list, boardsById(publishedProject), { acceptances: findingAcceptancesOf(report) }).findings.find((f) => f.key === ACCEPTED_FINDING)
  assert.deepEqual([finding.state, finding.acceptance], ['accepted', { key: ACCEPTED_FINDING, entryId: accepting(back.design).id, reason: ACCEPTED_REASON, mark: link.seen.self }])
  assert.deepEqual(report.entries.find((e) => e.entry.id === accepting(back.design).id).notOk, [], 'and the entry has nothing to check')

  // the decisions log: the export's document kind with the setting, from the published pair
  const log = await readFile(join(target, NAMES.log), 'utf8')
  const again = join(target, '..', '..', 'nochmal')
  const exported = await exportDocuments(join(target, NAMES.project), again, { only: ['decisionsLog'], settings: { decisionsLog: { provenance: false } } })
  assert.equal(exported.ok, true, JSON.stringify(exported.error))
  assert.equal(log, await readFile(join(again, DECISIONS_LOG_FILE), 'utf8'))
  assert.match(log, /Ohne Herkunft/)
  assert.match(log, /\(example-kitchen\.abrichten\.entwurf\.json\)/, 'the page names the published entries file, not the private one')
  assert.ok(log.includes(ACCEPTED_REASON) && log.includes(ACCEPTED_FINDING), 'the log holds the acceptance: its reason, and the finding by its key')

  // nothing published says who, when, from where or in which words
  for (const [file, text] of [[NAMES.entries, published], [NAMES.log, log], [NAMES.readme, await readFile(join(target, NAMES.readme), 'utf8')]]) {
    for (const gone of [PERSON, 'Assistent', SOURCE, WORDING, 'Stand 7', '2026-03', 'Musterregal.abrichten', tmpdir()]) assert.ok(!text.includes(gone), `${file} holds "${gone}"`)
  }
  assert.doesNotMatch(published, /"(by|at|date|source|sourceKind|wording)":/)
  assert.match(published, /"agent": "ai"/, 'that an AI entered it stays')
  assert.match(published, /"via": "script"/, 'and through which door')

  // the README: what the folder is, which script wrote it, and the hashes of the files and of what they were made from
  const readme = await readFile(join(target, NAMES.readme), 'utf8')
  assert.match(readme, /^# Example project: example-kitchen\n/)
  assert.match(readme, /node scripts\/publish-example\.mjs/)
  assert.deepEqual(statedHashes(readme), { [NAMES.project]: sha(project), [NAMES.entries]: sha(published), [NAMES.log]: sha(log) })
  assert.ok(readme.includes(before[designFileName(SOURCE_FILE)]), 'the hash of the private entries file it was made from')
  assert.deepEqual(r.files.map((f) => [f.file, f.holds]), [[NAMES.project, 'project'], [NAMES.entries, 'entries'], [NAMES.log, 'log'], [NAMES.readme, 'readme']])
})

test('deterministic: the same input gives the same bytes, also over an earlier run, and in another place', async (t) => {
  const { dir, source, projects, target } = await place(t)
  assert.equal((await publishExample(source, { projectsDir: projects })).ok, true)
  const first = await folderBytes(target)
  assert.equal((await publishExample(source, { projectsDir: projects })).ok, true, 'over its own files')
  assert.deepEqual(await folderBytes(target), first)
  // the private folder moved, the example written elsewhere: no path and no time is in the bytes
  const moved = join(dir, 'woanders', 'Regal')
  await cp(source, moved, { recursive: true })
  const r = await publishExample(join(moved, SOURCE_FILE), { projectsDir: join(dir, 'p2') })
  assert.equal(r.ok, true, 'the project file may be named instead of its folder')
  assert.deepEqual(await folderBytes(join(dir, 'p2', EXAMPLE)), first)
  // a dry run writes nothing and says the same
  const dry = await publishExample(source, { projectsDir: join(dir, 'p3'), dryRun: true })
  assert.equal(dry.ok, true)
  assert.equal(dry.written, false)
  assert.deepEqual(dry.files.map((f) => f.sha256).sort(), Object.values(first).sort())
  await assert.rejects(readdir(join(dir, 'p3')))
})

test('the report names what still looks like provenance or process, and changes none of it', async (t) => {
  const { source, projects, target } = await place(t)
  const r = await publishExample(source, { projectsDir: projects, names: [NAMED_IN_PART] })
  const look = r.look.project
  // the notes of the invented project: a chat, an issue number, how it was agreed; a part named after a person
  assert.deepEqual(look.flags.map((f) => [f.path, f.why]), [
    ['assemblies[0].boards[3].name', ['a name given with --names (Vogel)']],
    ['assemblySteps[0].note', ['a chat, a session or an assistant', 'an issue or ticket number', 'how something was agreed']]
  ])
  // the times the format itself keeps are named, not flagged one by one
  assert.deepEqual(look.stamps.map((s) => [s.path, s.kind, s.count]), [['createdAt', 'when', 1], ['updatedAt', 'when', 1]])
  // every name and every free text, for a person to read
  assert.deepEqual(look.names.map((n) => n.value), ['Musterregal', 'Regal', 'Seite links', 'Seite rechts', 'Fachboden', 'Boden (Idee von R. Vogel)'])
  assert.deepEqual(look.texts.map((x) => [x.key, x.value]), [['title', 'Seiten und Boden'], ['note', 'Reihenfolge wie im Chat besprochen, siehe #12.'], ['title', 'Fachboden einlegen'], ['note', 'Erst nach dem Ölen.']])
  // the entries as published: nothing flagged, their statements and reasons to read
  assert.deepEqual(r.look.entries.flags, [])
  assert.deepEqual(r.look.entries.stamps, [])
  assert.ok(r.look.entries.texts.some((x) => x.key === 'statement' && x.value === 'Seiten aus 18 mm Multiplex'))
  // the acceptance of a finding: its reason is a text to read; its pointer — the finding's key and mark — is neither
  // flagged nor listed as a text or a name
  assert.ok(r.look.entries.texts.some((x) => x.key === 'reason' && x.value === ACCEPTED_REASON))
  assert.ok(![...r.look.entries.texts, ...r.look.entries.names].some((x) => x.value.includes(ACCEPTED_FINDING) || x.value === 'finding'))
  // reported, never changed: the note is published as it is
  assert.ok((await readFile(join(target, NAMES.project), 'utf8')).includes('Reihenfolge wie im Chat besprochen, siehe #12.'))
  const text = reportText(r)
  assert.match(text, /^publish-example: wrote 4 files into /)
  assert.match(text, /5 entries; provenance left out: by 19, at 19, date 2, source 1, sourceKind 1, version 1, wording 1/)
  assert.ok(!text.includes(ACCEPTED_FINDING), 'the report does not name the finding an entry points at: a pointer is not a text')
  assert.match(text, /2 other file\(s\) of the project folder were not copied\./)
  assert.match(text, /Nothing was changed: change the project in the app, then run this again\./)
  assert.match(text, /project file: 2 place\(s\) that look like provenance or the way of working/)
  assert.match(text, /assemblySteps\[0\]\.note: "Reihenfolge wie im Chat besprochen, siehe #12\."  <- a chat, a session or an assistant; an issue or ticket number; how something was agreed/)
  assert.match(text, /createdAt \(when, 1x\)/)
  assert.match(text, /this folder is neither/, 'another folder than projects/example-kitchen/ of the repository is not what is published')
  // what loading says without changing the file (a field the app does not know) is passed on
  assert.deepEqual(r.loadSays, ['Projekt: werkstattNotiz – unbekanntes Feld, bleibt unverändert erhalten („Keller“)'])
  assert.match(text, /loading says: Projekt: werkstattNotiz/)
})

test('what the look-over finds: each kind of trace, and what is no text someone wrote', () => {
  const found = (text) => lookOver({ note: text }).flags.flatMap((f) => f.why)
  assert.deepEqual(found('wie in der Sitzung mit Claude geklärt'), ['a chat, a session or an assistant'])
  assert.deepEqual(found('die KI schlug 19 mm vor'), ['a chat, a session or an assistant'])
  assert.deepEqual(found('behoben in issue 31'), ['an issue or ticket number'])
  assert.deepEqual(found('nach dem Merge neu gerechnet'), ['version control or work on the app'])
  assert.deepEqual(found('am 12.03.2026 gemessen'), ['a date or a time'])
  assert.deepEqual(found('Angebot von holz@example.com'), ['an address: e-mail, link, @name or a path on a machine'])
  assert.deepEqual(found('laut Frau Beispiel'), ['a form of address before a name'])
  assert.deepEqual(found('Eiche, geölt, 2 Schichten'), [])
  assert.ok(LOOKS.every((l) => l.kind && l.what && l.re instanceof RegExp))
  // ids, fingerprints and colours are no text; a time under a key that says when is a stamp; who is a stamp
  const look = lookOver({ id: 'chat-12', materialId: 'ki', color: '#123456', seen: { size: 'abcdef12345678' }, at: 'middle', releasedAt: '2026-03-01T10:00:00.000Z', by: 'Planerin', parts: [{ name: 'Boden' }, { name: 'Boden' }] })
  assert.deepEqual(look.flags, [])
  assert.deepEqual(look.stamps, [{ path: 'releasedAt', kind: 'when', example: '2026-03-01T10:00:00.000Z', count: 1 }, { path: 'by', kind: 'who', example: 'Planerin', count: 1 }])
  assert.deepEqual(look.names, [{ value: 'Boden', first: 'parts[0].name', count: 2 }])
  // a pointer at a finding of the checks (decision 0233): the key names parts, joints and steps by id, whatever those
  // ids read like, and the mark is a fingerprint — neither is a text someone wrote, so neither is flagged or listed
  const pointer = lookOver({ entries: [{ id: 'E1', kind: 'decision', links: [{ kind: 'finding', id: 'collision:chat-12:ki', seen: { self: '0a1b2c3d4e5f60' } }, { kind: 'finding', id: 'build:todo#12:notChecked' }] }] })
  assert.deepEqual(pointer, { flags: [], stamps: [], names: [], texts: [] })
  // the same words in a text someone wrote are flagged, as before
  assert.deepEqual(lookOver({ reason: 'collision:chat-12:ki' }).flags.map((f) => f.why), [['a chat, a session or an assistant']])
})

test('refused, with nothing written: a file loading would change, entries with problems, someone else\'s folder', async (t) => {
  const { dir, source, projects, target } = await place(t)
  const refused = async (src, code, options = {}) => {
    const r = await publishExample(src, { projectsDir: projects, ...options })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, code, r.error.message)
    assert.match(reportText(r), /Nothing was written\./)
    return r
  }
  // a project file the loader would repair: open and save it in the app first
  const broken = join(dir, 'kaputt')
  await mkdir(broken)
  const raw = JSON.parse(projectFileContent(shelf()))
  raw.assemblies[0].joints = [{ id: 'j1', type: 'butt', boardAId: 'sl', boardBId: 'weg' }]
  await writeFile(join(broken, 'Regal.abrichten.json'), JSON.stringify(raw, null, 2))
  assert.ok((await refused(broken, 'needs-repair')).error.details.length > 0)
  // entries that do not read
  const bad = join(dir, 'eintraege')
  await cp(source, bad, { recursive: true })
  await writeFile(join(bad, designFileName(SOURCE_FILE)), '{ "format": "abrichten-entwurf", "version": 1, "entries": [{ "id": "E1" }] }')
  assert.ok((await refused(bad, 'invalid-entries')).error.details.length > 0)
  // no project file, several project files, nothing there
  await refused(join(dir, 'privat'), 'no-project')
  await writeFile(join(bad, 'Zweites.abrichten.json'), '{}')
  assert.deepEqual((await refused(bad, 'several-projects')).error.details, ['Musterregal.abrichten.json', 'Zweites.abrichten.json'])
  await refused(join(dir, 'nichts'), 'no-source')
  await refused(source, 'invalid-request', { name: '../raus' })
  await assert.rejects(readdir(projects), 'nothing was written by any refused run')

  // the example's folder holds a file this script did not write: not touched
  await mkdir(target, { recursive: true })
  await writeFile(join(target, 'Angebot.pdf'), 'fremd')
  assert.deepEqual((await refused(source, 'other-folder')).error.details, ['Angebot.pdf'])
  assert.deepEqual(await readdir(target), ['Angebot.pdf'])
  // the published folder is never the source of itself
  await rm(join(target, 'Angebot.pdf'))
  assert.equal((await publishExample(source, { projectsDir: projects })).ok, true)
  await refused(target, 'same-folder')
})

test('notes on findings of an earlier version go out with the project file as they are, and the report says so', async (t) => {
  // decision 0234: a project file that holds such notes keeps them, and loading says in one line that they no longer
  // apply. That line changes nothing, so it is no repair and the example is not refused; but the notes — a reason
  // someone wrote, a time — are published with the file, byte for byte. The report passes on what loading says and
  // lists them among what a person should read before it is committed
  const { source, projects, target } = await place(t)
  const raw = JSON.parse(projectFileContent(shelf()))
  const REASON = 'Der Fachboden bekommt noch Bodenträger.'
  raw.findingNotes = [{ key: 'statics:fb', state: 'accepted', kind: 'statics', severity: 'critical', reason: REASON, text: 'Regal 3 Fachboden: ohne Auflager', at: '2026-02-01T09:00:00.000Z' }]
  const content = projectFileContent(validateProject(raw))   // as the app saves it
  assert.match(content, /"findingNotes": \[/, 'the notes are kept on loading and on saving')
  await writeFile(join(source, SOURCE_FILE), content)
  const r = await publishExample(source, { projectsDir: projects })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(await readFile(join(target, NAMES.project), 'utf8'), content)
  assert.deepEqual(r.loadSays.map((s) => s.slice(0, 60)), [
    'Projekt: werkstattNotiz – unbekanntes Feld, bleibt unverändert',
    'Projekt: 1 × „angenommen“ und 0 × „gesehen“ als Vermerke zu B'
  ].map((s) => s.slice(0, 60)))
  assert.match(r.loadSays[1], /bleiben unverändert in der Datei und gelten nicht mehr/)
  assert.match(reportText(r), /loading says: Projekt: 1 × „angenommen“ und 0 × „gesehen“ als Vermerke zu Befunden aus einer früheren Version/)
  const look = r.look.project
  assert.ok(look.texts.some((x) => x.key === 'reason' && x.value === REASON), 'the note\'s reason is a text to read')
  assert.deepEqual(look.stamps.find((s) => s.path === 'findingNotes[].at'), { path: 'findingNotes[].at', kind: 'when', example: '2026-02-01T09:00:00.000Z', count: 1 })
  // the entry that accepts a finding is untouched by them: the two are different things, and only the entry applies
  const published = readDesignText(await readFile(join(target, NAMES.entries), 'utf8')).design
  assert.deepEqual(published.entries.flatMap(acceptedFindings).map((l) => l.id), [ACCEPTED_FINDING])
})

test('a project without entries is published as the project file and its README', async (t) => {
  const { source, projects, target } = await place(t)
  await rm(join(source, designFileName(SOURCE_FILE)))
  // an earlier run with entries left its files: they go with the entries
  await mkdir(target, { recursive: true })
  await writeFile(join(target, NAMES.entries), '{}')
  await writeFile(join(target, NAMES.log), '# alt\n')
  const r = await publishExample(source, { projectsDir: projects })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual((await readdir(target)).sort(), [NAMES.readme, NAMES.project].sort())
  assert.equal(r.entries, null)
  assert.match(await readFile(join(target, NAMES.readme), 'utf8'), /no entries file: the project had none/)
  assert.match(reportText(r), /no entries and no decisions log are published/)
})

test('the command line: exit codes, the report, and one JSON object with --json', async (t) => {
  const { source, projects, target } = await place(t)
  const run = (...args) => promisify(execFile)(process.execPath, ['scripts/publish-example.mjs', ...args], { cwd: ROOT, windowsHide: true }).then(
    (r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }))
  let r = await run(source, '--projects', projects, '--names', 'Vogel, Beispiel')
  assert.equal(r.code, 0, r.stderr)
  assert.match(r.stdout, /^publish-example: wrote 4 files into /)
  assert.match(r.stdout, /a name given with --names \(Vogel\)/)
  assert.deepEqual((await readdir(target)).sort(), Object.values(NAMES).sort())
  r = await run(source, '--projects', projects, '--name', 'example-shelf', '--lang', 'en', '--dry-run', '--json')
  assert.equal(r.code, 0, r.stderr)
  const result = JSON.parse(r.stdout)
  assert.deepEqual([result.ok, result.written, result.name, result.lang, result.published], [true, false, 'example-shelf', 'en', false])
  r = await run(join(source, '..'), '--projects', projects)
  assert.equal(r.code, 1)
  assert.match(r.stdout, /refused \(no-project\)/)
  for (const wrong of [[], [source, source], [source, '--name'], [source, '--unknown']]) {
    r = await run(...wrong)
    assert.equal(r.code, 2, wrong.join(' '))
    assert.match(r.stderr, /Usage: node scripts\/publish-example\.mjs/)
  }
})

// ── What git takes, and what the privacy scan leaves out ─────────────────────

test('.gitignore lets in exactly the example\'s four files, and the two scripts', () => {
  const inGit = [
    ...Object.values(NAMES).map((f) => `projects/example-kitchen/${f}`),
    'projects/README.md', 'scripts/publish-example.mjs', 'scripts/build-pages.mjs', 'scripts/lib/example.mjs', '.github/workflows/pages.yml'
  ]
  const ignored = [
    'projects/example-kitchen/Angebot.pdf', 'projects/example-kitchen/other.abrichten.json', 'projects/example-kitchen/other.abrichten.entwurf.json',
    'projects/example-kitchen/sub/README.md', 'projects/example-kitchen-2/README.md', 'projects/kueche/kueche.abrichten.json',
    'projects/kueche/kueche.abrichten.entwurf.json', 'projects/kueche/decisions-log.md', 'x.abrichten.json', 'tests/x.entwurf.json', 'out/pages/index.html'
  ]
  // git prints the paths it ignores, of those asked; exit code 1 when it ignores none of them
  const said = execFileSync('git', ['check-ignore', '--no-index', ...inGit, ...ignored], { cwd: ROOT, windowsHide: true, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
  assert.deepEqual(said.sort(), [...ignored].sort())
})

test('the privacy scan leaves out exactly the example\'s folder, and says which files', async (t) => {
  assert.equal(inPublishedExample('projects/example-kitchen/example-kitchen.abrichten.json'), true)
  for (const other of ['projects/example-kitchen-2/x.md', 'projects/README.md', 'docs/projects/example-kitchen/x.md', 'projects/example-kitchen']) assert.equal(inPublishedExample(other), false, other)
  // a repository of its own, with an address in the example and the same address beside it
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-scan-example-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q'], { cwd: dir, windowsHide: true })
  const address = ['k.meier', 'mail-beispiel.de'].join('@')
  for (const file of ['projects/example-kitchen/decisions-log.md', 'projects/example-kitchen-2/decisions-log.md', 'docs/seite.md']) {
    await mkdir(join(dir, file, '..'), { recursive: true })
    await writeFile(join(dir, file), `Angebot von ${address}\n`)
  }
  const notScanned = []
  const findings = await scanRepository(dir, [], notScanned)
  assert.deepEqual(findings.map((f) => f.file).sort(), ['docs/seite.md', 'projects/example-kitchen-2/decisions-log.md'])
  assert.deepEqual(notScanned, ['projects/example-kitchen/decisions-log.md'])
  // the command says so in every outcome
  const script = await readFile(join(ROOT, 'scripts', 'privacy-scan.mjs'), 'utf8')
  assert.equal(script.split('${leftOut}').length, 3, 'said with findings and without')
  const out = execFileSync(process.execPath, ['scripts/privacy-scan.mjs'], { cwd: ROOT, windowsHide: true, encoding: 'utf8' })
  assert.match(out, /projects\/example-kitchen\/ is the example published on purpose and is not scanned \(\d+ files?\)/)
})
