// Every workshop document without the window (scripts/export-documents.mjs, utils/documentSet.ts): one command writes a
// project's whole set of documents, or those named, into a folder with a manifest. Known answers on an invented shelf
// unit "Musterregal":
//  - the set holds the cut list (CSV, print), the bar plan (CSV, print), a sheet per layout sheet, the drilling list and a diagram per
//    drilled part, the shop drawings (all, and one per part), the DXF, the order list (CSV, print), the assembly
//    instruction, the plan set and the binder; each carries the release mark, its file name says "Entwurf";
//  - the manifest names every file with its document, release state, model fingerprint and SHA-256, and the settings
//    used (the panels' start values, or those given);
//  - the same file and settings give the same bytes, the manifest too (no time of the run in it); the day of the
//    documents is the day of the project's last change unless given;
//  - each document is what the window's builder gives for the same settings (the panels call the same functions);
//  - a folder of another project, or one with other files and no manifest, is refused and left as it is; a run over
//    the project's own folder replaces its set; --only narrows the set; a dry run writes nothing;
//  - settings that do not read, a file the loader would change, and unknown documents are refused;
//  - the instruction's pictures are line pictures from the geometry, said so, or none;
//  - the command line: exit codes 0, 1, 2 and one JSON object on stdout.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'

const { exportDocuments } = await import('../../scripts/export-documents.mjs')
const { translator } = await import('../../scripts/lib/app.mjs')
const { electronInstalled } = await import('../../scripts/lib/hidden-window.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { documentSet, defaultDocumentSettings, readDocumentSettings, DOCUMENT_KINDS, dayDate } = await import('../../src/renderer/src/utils/documentSet.ts')
const { cutList, cutListCsv, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await import('../../src/renderer/src/utils/cutListDocument.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { shopDrawingsHtml } = await import('../../src/renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { DEFAULT_BAR_SETTINGS } = await import('../../src/renderer/src/utils/barCutting.ts')
const { DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { assemblyLinePictureSvgs } = await import('../../src/renderer/src/utils/assemblyLinePictures.ts')
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')

const ROOT = new URL('../../', import.meta.url)
const SCRIPT = new URL('scripts/export-documents.mjs', ROOT)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const de = await translator('de')
const DRAFT = 'Entwurf – nicht freigegeben'
/** Line pictures: no hidden Electron window for the tests that are not about the pictures */
const LINES = { pictures: 'lines' }

const board = (id, name, size, pos, extra = {}) => ({
  id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })
/** An invented shelf unit: two sides, a bottom and a shelf screwed to them, a back panel, a batten, a fridge beside it */
const musterregal = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
    board('seite-r', 'Seite rechts', [18, 720, 300], [582, 0, 0], { partNo: 2 }),
    board('boden', 'Boden', [564, 18, 300], [18, 0, 0], { partNo: 3, edgeBanding: { e2: true, thickness: 1 } }),
    board('fach', 'Fachboden', [564, 18, 280], [18, 360, 0], { partNo: 4, cutouts: [{ id: 'kabel', x: 100, z: 200, width: 60, depth: 40 }] }),
    board('rueckwand', 'Rückwand', [600, 720, 8], [0, 0, -8], { partNo: 5, materialId: 'hdf' }),
    board('leiste', 'Leiste', [564, 40, 40], [18, 680, 0], { partNo: 6, materialId: 'fichte' }),
    board('kuehlschrank', 'Kühlschrank', [600, 820, 560], [700, 0, 0], { partNo: 7, role: 'appliance' })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')] },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'seite-r', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f2')] }
  ] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['seite-l', 'seite-r', 'boden'] }, { id: 's2', title: 'Fachboden', boardIds: ['fach', 'rueckwand', 'leiste'] }],
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 342, minus: 0, plus: 1, checkStepId: 's2' }]
})

async function place(t, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-docs-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { dir, file, out: join(dir, 'unterlagen') }
}
const files = async (dir) => (await readdir(dir)).sort()
const read = (dir, name) => readFile(join(dir, name))

test('the whole set: every document, each with the release mark, and a manifest that names them', async (t) => {
  const { file, out } = await place(t)
  const r = await exportDocuments(file, out, { settings: LINES })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  const kinds = new Set(manifest.documents.map((d) => d.document))
  // every kind but the decisions log: that page is made from the entries file beside the project, and here is none
  assert.deepEqual([...kinds].sort(), DOCUMENT_KINDS.filter((k) => k !== 'decisionsLog').sort(), 'every kind of workshop document')
  assert.ok(manifest.notes.includes('decisionsLog: not written (no entries file beside the project)'), 'the manifest says why there is no decisions log')
  const by = (kind) => manifest.documents.filter((d) => d.document === kind)
  assert.equal(by('partDrawings').length, 6, 'a shop drawing per sawn part (not the fridge)')
  assert.deepEqual(by('partDrawings').map((d) => d.part), ['Regal 1', 'Regal 2', 'Regal 3', 'Regal 4', 'Regal 5', 'Regal 6'])
  assert.ok(by('nesting').length >= 2, 'a sheet per material and thickness')
  assert.ok(by('drillingDiagrams').length >= 3, 'a diagram per drilled part')
  assert.deepEqual(by('cutList').map((d) => d.format), ['csv', 'html'])
  // every file named, with its hash, and nothing else in the folder
  assert.deepEqual(await files(out), [...manifest.documents.map((d) => d.file), 'manifest.json'].sort())
  for (const d of manifest.documents) {
    const bytes = await read(out, d.file)
    assert.equal(d.sha256, sha(bytes), d.file)
    assert.equal(d.bytes, bytes.length)
    assert.equal(d.release, 'draft')
    assert.equal(d.modelFingerprint, manifest.modelFingerprint)
    assert.match(d.file, /_Entwurf\.(csv|html|svg|dxf)$/, `${d.file} says it is a draft`)
    // the release mark in the document itself
    const text = bytes.toString('utf8')
    if (d.format === 'csv') assert.match(text, new RegExp(`\\n"${DRAFT}"$`), d.file)
    if (d.format === 'html') assert.match(text, /<div class="release-mark" data-release="draft"/, d.file)
    if (d.format === 'svg') assert.match(text, /data-release="draft"/, d.file)
    if (d.format === 'dxf') assert.match(text, new RegExp(`^999\\n${DRAFT}`), d.file)
    assert.doesNotMatch(text, /<script/i, d.file)
  }
  assert.equal(manifest.project.id, 'musterregal')
  assert.equal(manifest.project.file, 'Musterregal.abrichten.json')
  assert.equal(manifest.project.sha256, sha(await readFile(file)))
  assert.equal(manifest.release.state, 'draft')
  assert.match(manifest.modelFingerprint, /^[0-9a-f]{8}$/)
  // the settings used: the panels' start values, the day of the last change
  assert.deepEqual(manifest.settings.sheet, { widthMm: 2800, heightMm: 2070, kerfMm: 3, allowRotation: false, grain: 'width' })
  assert.deepEqual(manifest.settings.bars, DEFAULT_BAR_SETTINGS)
  assert.deepEqual(manifest.settings.rows, DEFAULT_ROWS)
  assert.equal(manifest.settings.date, '2026-02-03')
  assert.equal(manifest.settings.pictures, 'lines')
  assert.equal(defaultDocumentSettings({ updatedAt: '' }).pictures, 'auto', 'by default the 3D pictures, else line pictures')
  assert.doesNotMatch(JSON.stringify(manifest), /[A-Z]:\\\\|\/tmp\/|Users/, 'no paths of the machine')
})

test('the same file and settings give the same bytes, manifest included', async (t) => {
  const a = await place(t)
  const b = await place(t)
  assert.equal((await exportDocuments(a.file, a.out, { settings: LINES })).ok, true)
  assert.equal((await exportDocuments(b.file, b.out, { settings: LINES })).ok, true)
  assert.deepEqual(await files(a.out), await files(b.out))
  for (const name of await files(a.out)) assert.ok((await read(a.out, name)).equals(await read(b.out, name)), name)
  // and again over its own folder: the same
  const before = await Promise.all((await files(a.out)).map((n) => read(a.out, n)))
  assert.equal((await exportDocuments(a.file, a.out, { settings: LINES })).ok, true)
  const after = await Promise.all((await files(a.out)).map((n) => read(a.out, n)))
  assert.deepEqual(after.map(sha), before.map(sha))
})

test('each document is what the window\'s builder gives for the same settings', async () => {
  const project = musterregal()
  useProjectStore.getState().loadProject(project)
  const p = useProjectStore.getState().project
  const settings = defaultDocumentSettings(p)
  const set = documentSet(p, settings, { t: de, lang: 'de' })
  const release = releaseMarkOf(p, de, 'de')
  // the cut list as the panel exports it: its start view, the bar plan's start values, the settings' delimiter
  const csv = cutListCsv(p, cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de'), { t: de, lang: 'de', release, csvDelimiter: ';' })
  assert.equal(set.files.find((f) => f.document === 'cutList' && f.format === 'csv').content, csv)
  // the shop drawings as the panel prints them, dated by the day given
  const drawings = shopDrawingsHtml(p, { lang: 'de', t: de, workshop: workshopOutput(p, de, 'de', settings.rows), release, date: dayDate(settings.date) })
  assert.equal(set.files.find((f) => f.document === 'shopDrawings').content, drawings)
  assert.match(drawings, />3\.2\.2026</, 'the day given, in the title blocks')
  assert.doesNotMatch(drawings, new RegExp(new Date().toLocaleDateString('de-DE').replace(/\./g, '\\.')), 'not today')
  // the cut list's CSV header and rows
  assert.match(csv, /^"Nr\.";"Baugruppe";/)
  assert.match(csv, /"Regal 3";"Regal";"Boden";/)
})

test('a released project: its files say so, without the draft word', async (t) => {
  useProjectStore.getState().loadProject(musterregal())
  useProjectStore.getState().setReleased(true)
  const { file, out } = await place(t, useProjectStore.getState().project)
  const r = await exportDocuments(file, out, { only: ['cutList', 'dxf', 'binder'], settings: LINES })
  assert.equal(r.ok, true)
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.equal(manifest.release.state, 'released')
  for (const d of manifest.documents) {
    assert.doesNotMatch(d.file, /Entwurf/)
    assert.equal(d.release, 'released')
    assert.doesNotMatch((await read(out, d.file)).toString('utf8'), new RegExp(DRAFT))
  }
  assert.match((await read(out, 'Musterregal_binder.html')).toString('utf8'), /data-release="released"/)
})

test('another project\'s folder, or one with other files, is refused and left as it is', async (t) => {
  const { dir, file, out } = await place(t)
  // a folder with a file of its own and no manifest
  await mkdir(out)
  await writeFile(join(out, 'notizen.txt'), 'meine Notizen')
  let r = await exportDocuments(file, out, { settings: LINES })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'other-folder')
  assert.deepEqual(await files(out), ['notizen.txt'])
  // another project's set
  const other = musterregal()
  other.id = 'anderes-regal'
  other.name = 'Anderes Regal'
  const otherFile = join(dir, 'Anderes.abrichten.json')
  await writeFile(otherFile, projectFileContent(other))
  const otherOut = join(dir, 'andere')
  assert.equal((await exportDocuments(otherFile, otherOut, { only: ['cutList'] })).ok, true)
  const before = await files(otherOut)
  r = await exportDocuments(file, otherOut, { settings: LINES })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'other-project')
  assert.match(r.error.message, /Anderes Regal/)
  assert.deepEqual(await files(otherOut), before)
  // a file is no folder
  r = await exportDocuments(file, file)
  assert.equal(r.error.code, 'not-a-folder')
})

test('a run over its own folder replaces its set; --only narrows it; a dry run writes nothing', async (t) => {
  const { file, out } = await place(t)
  assert.equal((await exportDocuments(file, out, { settings: LINES })).ok, true)
  const all = await files(out)
  // a file of the user's in the folder is kept; the set's files are replaced
  await writeFile(join(out, 'notizen.txt'), 'meine Notizen')
  const dry = await exportDocuments(file, out, { only: ['cutList'], dryRun: true })
  assert.equal(dry.ok, true)
  assert.equal(dry.written, false)
  assert.ok(dry.removed.length > 0)
  assert.deepEqual(await files(out), [...all, 'notizen.txt'].sort(), 'the dry run wrote and removed nothing')
  assert.equal(dry.manifest.documents.length, 2)
  const r = await exportDocuments(file, out, { only: ['cutList'] })
  assert.equal(r.ok, true)
  assert.deepEqual(await files(out), ['Musterregal_zuschnittliste_Entwurf.csv', 'Musterregal_zuschnittliste_Entwurf.html', 'manifest.json', 'notizen.txt'])
  assert.deepEqual(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')).only, ['cutList'])
})

test('settings: those given are used and written down; those that do not read are refused', async (t) => {
  const { file, out } = await place(t)
  const settings = { date: '2026-11-29', csvDelimiter: ',', sheet: { widthMm: 2440, heightMm: 1220 }, bars: { stockMm: 3000 }, rows: { mode: 'off' }, planSections: [{ view: 'front', section: 150 }], pictures: 'none' }
  const r = await exportDocuments(file, out, { settings })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.settings.sheet, { widthMm: 2440, heightMm: 1220, kerfMm: 3, allowRotation: false, grain: 'width' })
  assert.deepEqual(manifest.settings.bars, { ...DEFAULT_BAR_SETTINGS, stockMm: 3000 })
  assert.equal(manifest.settings.date, '2026-11-29')
  const order = (await read(out, 'Musterregal_order_Entwurf.csv')).toString('utf8')
  assert.match(order, /2440/, 'the sheet size given, in the order list')
  assert.match((await read(out, 'Musterregal_zuschnittliste_Entwurf.csv')).toString('utf8'), /^"Nr\.","Baugruppe",/, 'the delimiter given')
  assert.doesNotMatch((await read(out, 'Musterregal_boring_Entwurf.csv')).toString('utf8'), /32-mm|Lochreihe/, 'no rows')
  assert.match((await read(out, 'Musterregal_shop_drawings_Entwurf.html')).toString('utf8'), />29\.11\.2026</)
  assert.doesNotMatch((await read(out, 'Musterregal_assembly_Entwurf.html')).toString('utf8'), /<img/, 'no pictures')
  // refused, each said
  const { problems } = readDocumentSettings({ sheet: { widthMm: 0, depth: 3 }, date: '29.11.2026', pictures: 'webgl', farbe: 'rot', rows: { mode: 'alle' } }, { updatedAt: '' })
  assert.deepEqual(problems.sort(), [
    '"date" is a day, YYYY-MM-DD', '"pictures" is "auto", "render", "lines" or "none"', '"rows.mode" is "pins", "all" or "off"',
    '"sheet.widthMm" is a number above 0', 'unknown setting "farbe"', 'unknown setting "sheet.depth"'
  ].sort())
  const bad = await exportDocuments(file, join(out, '..', 'nichts'), { settings: { sheet: { kerfMm: -1 } } })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'invalid-settings')
  assert.deepEqual(bad.error.details, ['"sheet.kerfMm" is a number of at least 0'])
})

test('a file the loader would change, and unknown documents, are refused', async (t) => {
  const { dir, out } = await place(t)
  const broken = join(dir, 'kaputt.abrichten.json')
  const p = musterregal()
  p.assemblies[0].boards[1].id = 'seite-l'   // the same id twice
  await writeFile(broken, JSON.stringify(p))
  const r = await exportDocuments(broken, out)
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'needs-repair')
  assert.ok(r.error.details.length > 0)
  const u = await exportDocuments(broken, out, { only: ['schnittliste'] })
  assert.equal(u.error.code, 'invalid-request')
  await assert.rejects(readdir(out), 'nothing written')
})

test('the instruction\'s pictures: line pictures from the geometry, said so, the same every time', async (t) => {
  const p = musterregal()
  const plan = planAssembly(p)
  const a = assemblyLinePictureSvgs(p, plan, 'Linienbild')
  const b = assemblyLinePictureSvgs(p, plan, 'Linienbild')
  assert.equal(a.steps.length, 2)
  assert.deepEqual(a, b)
  assert.match(a.overview, /data-picture="lines">Linienbild</)
  // the first step shows the carcass only, the second the carcass grey and its own parts in colour
  const polys = (svg) => (svg.match(/<polygon/g) ?? []).length
  assert.ok(polys(a.steps[0]) < polys(a.steps[1]))
  assert.match(a.steps[1], /fill="#[0-9a-f]{6}" stroke="#a3a9b3"/, 'earlier parts grey')
  const { file, out } = await place(t, p)
  assert.equal((await exportDocuments(file, out, { only: ['instruction'], settings: LINES })).ok, true)
  const html = (await read(out, 'Musterregal_assembly_Entwurf.html')).toString('utf8')
  assert.equal((html.match(/<img src="data:image\/svg\+xml;base64,[^"]+" alt="[^"]*" data-picture="lines">/g) ?? []).length, 3)
  assert.equal((html.match(/data-picture-note>Vereinfachtes Linienbild aus der Modellgeometrie/g) ?? []).length, 3)
})

test('the command line: exit codes and one JSON object', async (t) => {
  const { file, out } = await place(t)
  const run = (args) => promisify(execFile)(process.execPath, [SCRIPT.pathname.replace(/^\/([A-Za-z]:)/, '$1'), ...args], { windowsHide: true }).then(
    (r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }))
  let r = await run([file, out, '--only', 'cutList,dxf', '--lang', 'en'])
  assert.equal(r.code, 0, r.stderr)
  const result = JSON.parse(r.stdout)
  assert.equal(result.ok, true)
  assert.deepEqual(result.documents.map((d) => d.document), ['cutList', 'cutList', 'dxf'])
  assert.match(result.documents[0].file, /^Musterregal_cutting_list_draft\.csv$/, 'English words')
  r = await run([file, join(out, 'x'), '--only', 'nichts'])
  assert.equal(r.code, 2)
  r = await run([file])
  assert.equal(r.code, 2)
  r = await run([file, file])
  assert.equal(r.code, 1)
  assert.equal(JSON.parse(r.stdout).error.code, 'not-a-folder')
  const settingsFile = join(out, '..', 'einstellungen.json')
  await writeFile(settingsFile, JSON.stringify({ sheet: { widthMm: 1220, heightMm: 610 } }))
  r = await run([file, join(out, '..', 'klein'), '--settings', settingsFile, '--only', 'nesting', '--dry-run'])
  assert.equal(r.code, 0, r.stderr)
  assert.equal(JSON.parse(r.stdout).manifest.settings.sheet.widthMm, 1220)
  await assert.rejects(readdir(join(out, '..', 'klein')))
})

// An install without Electron's binary (npm ci --ignore-scripts, as the Pages workflow installs) cannot print: the
// case is skipped there and says why. It runs wherever the binary is, as on every developer's machine.
const NO_ELECTRON = !electronInstalled() && 'the binary of Electron is not installed'

test('--pdf: the binder also as PDF, printed by Electron in a window that is never shown', { skip: NO_ELECTRON }, async (t) => {
  const { file, out } = await place(t)
  const r = await exportDocuments(file, out, { only: ['binder'], pdf: true, settings: { pictures: 'none' } })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.documents.map((d) => [d.file, d.format]), [['Musterregal_binder_Entwurf.html', 'html'], ['Musterregal_binder_Entwurf.pdf', 'pdf']])
  const pdf = await read(out, 'Musterregal_binder_Entwurf.pdf')
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-')
  assert.equal(manifest.documents[1].sha256, sha(pdf))
  assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length > 3, 'a page per section and more')
  assert.ok(manifest.notes.some((n) => /PDF/.test(n)), 'the manifest says the PDF differs between runs')
  // the PDF is the binder's: without the binder it is refused, and a dry run prints none
  assert.equal((await exportDocuments(file, out, { only: ['cutList'], pdf: true })).error.code, 'invalid-request')
  const dry = await exportDocuments(file, join(out, '..', 'probe'), { only: ['binder'], pdf: true, dryRun: true })
  assert.equal(dry.ok, true)
  assert.equal(dry.manifest.documents[1].sha256, null)
})

test('the 3D pictures by default, drawn in a window that is never shown; line pictures where that fails, said so', async (t) => {
  const { file, out } = await place(t)
  const r = await exportDocuments(file, out, { only: ['instruction'] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.equal(manifest.settings.pictures, 'auto')
  const html = (await read(out, 'Musterregal_assembly_Entwurf.html')).toString('utf8')
  if (manifest.notes.some((n) => /3D pictures, drawn with WebGL/.test(n))) {
    // the window's pictures: the model and one per step, as PNG
    assert.equal((html.match(/<img src="data:image\/png;base64,/g) ?? []).length, 3)
    assert.doesNotMatch(html, /data-picture="lines"/)
    // drawn again: the same bytes on this machine
    const again = join(out, '..', 'nochmal')
    assert.equal((await exportDocuments(file, again, { only: ['instruction'] })).ok, true)
    assert.ok((await read(again, 'Musterregal_assembly_Entwurf.html')).equals(await read(out, 'Musterregal_assembly_Entwurf.html')))
  } else {
    assert.ok(manifest.notes.some((n) => /could not be drawn .*line pictures instead/.test(n)), manifest.notes.join('; '))
    assert.equal((html.match(/data-picture="lines"/g) ?? []).length, 3)
  }
})

// the design module's check lines per part (utils/partNotes PartNotesInput, the type the shop drawings read too):
// without them the list is as before; with them a column, apart groups, a scope note
test('the cut list takes check lines per part: a column only when a part has some, in table, print and CSV', () => {
  useProjectStore.getState().loadProject(musterregal())
  const p = useProjectStore.getState().project
  const release = releaseMarkOf(p, de, 'de')
  const ctx = { t: de, lang: 'de', release, csvDelimiter: ';' }
  const plain = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.equal(plain.designColumn, undefined)
  // no notes on any part: no column, the same list
  const none = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de', { notes: new Map() })
  assert.equal(cutListCsv(p, none, ctx), cutListCsv(p, plain, ctx))
  const check = { entry: 'E1', text: 'E1 Höhe am Bau prüfen', result: 'unknown', resultText: 'unbekannt' }
  const notes = { notes: new Map([['seite-l', { checks: [check], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1' }] }]]), problem: 'Einträge nicht gelesen' }
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de', notes)
  assert.equal(list.designColumn, 'Prüfliste (Entwurf)')
  assert.equal(list.columnCount, plain.columnCount + 1)
  assert.deepEqual(list.rawRows.find((r) => r.labels[0] === 'Regal 1').designLines, ['☐ E1 Höhe am Bau prüfen – Modell: ? unbekannt', 'Nicht OK – ungeprüft: E1'])
  assert.equal(list.rawRows.find((r) => r.labels[0] === 'Regal 1').designWarn, true)
  const csv = cutListCsv(p, list, ctx)
  assert.match(csv.split('\n')[0], /;"Prüfliste \(Entwurf\)"/)
  assert.match(csv, /"☐ E1 Höhe am Bau prüfen – Modell: \? unbekannt; Nicht OK – ungeprüft: E1"/)
  assert.match(csv, /"Einträge nicht gelesen"/, 'the problem with the scope notes')
  const html = cutListPrintHtml(p, list, ctx)
  assert.match(html, /<th>Prüfliste \(Entwurf\)<\/th>/)
  // in print a line each, marked when one asks for attention
  assert.match(html, /<td class="d w" data-design-notes>☐ E1 Höhe am Bau prüfen – Modell: \? unbekannt\nNicht OK – ungeprüft: E1<\/td>/)
  // the two sides are alike but for the check line: grouped apart
  const grouped = cutList(p, { ...DEFAULT_CUT_LIST_VIEW, groupIdentical: true }, de, 'de', notes)
  assert.ok(grouped.shown.some((r) => r.labels.join() === 'Regal 1') && grouped.shown.some((r) => r.labels.join() === 'Regal 2'))
  assert.ok(cutList(p, { ...DEFAULT_CUT_LIST_VIEW, groupIdentical: true }, de, 'de').shown.some((r) => r.labels.length === 2), 'without lines they group')
})

// the model's fields (decisions 0131, 0134–0136) reach the set as they reach the panels: the materials' own stock forms,
// where a part comes from, its surface finish, the assembly's front, and the order list grouped by origin
test('the set reads how a material is bought, where a part comes from, its finish and its front', async (t) => {
  const raw = musterregal()
  const plainSet = documentSet(raw, { ...defaultDocumentSettings(raw), pictures: 'lines' }, { t: de, lang: 'de' }, ['cutList', 'nesting', 'orderList', 'shopDrawings'])
  const p = validateProject({
    ...structuredClone(raw),
    materialStock: { spanplatte: [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] },
    assemblies: raw.assemblies.map((a) => ({ ...a, front: '+x', boards: a.boards.map((b) =>
      b.id === 'boden' ? { ...b, finish: { kind: 'oiled' } } : b.id === 'fach' ? { ...b, origin: 'stock' } : b) }))
  })
  const { file, out } = await place(t, p)
  const r = await exportDocuments(file, out, { settings: { ...LINES, order: { groupBy: 'origin' } }, only: ['cutList', 'nesting', 'orderList', 'shopDrawings'] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.settings.order, { groupBy: 'origin' })
  const text = async (re) => (await read(out, manifest.documents.find((d) => re.test(d.file)).file)).toString('utf8')
  // the chipboard on its own sheet size, the shelf from stock on hand on sheets of its own, named apart
  const sheets = manifest.documents.filter((d) => d.document === 'nesting').map((d) => d.file)
  assert.ok(sheets.some((f) => /_Spanplatte_18mm_sheet1_/.test(f)) && sheets.some((f) => /_Spanplatte_18mm_stock_sheet1_/.test(f)), sheets.join(', '))
  assert.ok(sheets.every((f) => !/\(2\)/.test(f)), 'no file named twice')
  // the order list: the sheet of its own size, the shelf from stock, under where they come from
  const order = await text(/_order_.*\.csv$/)
  assert.match(order, /Platte 2500 × 1250 × 18 mm/)
  assert.match(order, /aus Lager/)
  assert.match(order, /"aus gekaufter Ware"/, 'the group column says the origin')
  // the cut list: the bottom's finish before its machining; the front +x names the banded edge as seen from it
  const cut = await text(/zuschnitt.*\.csv$|cut.*\.csv$/i)
  assert.match(cut, /Oberfläche: geölt/)
  const plainCut = plainSet.files.find((f) => f.document === 'cutList' && f.format === 'csv').content
  assert.notEqual(cut.split('\n').find((l) => l.includes('Boden')), plainCut.split('\n').find((l) => l.includes('Boden')))
  // the shop drawings print the finish too
  assert.match(await text(/shop|werkstatt/i), /data-finish/)
})

// the design module's entries file beside the project (decisions 0070, 0142): the command reads it as the window does
// (design/designOutputs partNotesInput, designStepLines), so the cut list, the shop drawings and the instruction carry
// the same check lists; a file with problems is said there; without one the documents are as before
const entriesFile = (extra = []) => JSON.stringify({
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 2,
  entries: [
    { id: 'E1', kind: 'requirement', statement: 'Fachboden mindestens 19 mm', status: 'decided', check: { kind: 'dimension', field: 'thickness', min: 19 },
      links: [{ kind: 'part', id: 'fach' }], history: [{ status: 'decided', agent: 'person', at: '2026-03-01' }] },
    { id: 'E2', kind: 'requirement', statement: 'Fachboden nach dem Korpus', status: 'decided', check: { kind: 'jointType', type: 'butt' },
      links: [{ kind: 'step', id: 's2' }, { kind: 'part', id: 'fach' }], history: [{ status: 'decided', agent: 'person' }] },
    ...extra
  ]
}, null, 2)

test('with the design entries beside the project, the lists, drawings and steps carry them as in the window', async (t) => {
  const { dir, file, out } = await place(t)
  const only = ['cutList', 'shopDrawings', 'instruction']
  const plain = await exportDocuments(file, join(dir, 'ohne'), { settings: LINES, only })
  assert.equal(plain.ok, true, JSON.stringify(plain.error))
  const plainManifest = JSON.parse(await readFile(join(dir, 'ohne', 'manifest.json'), 'utf8'))
  assert.equal(plainManifest.design, null, 'no entries file: none named')
  const name = 'Musterregal.abrichten.entwurf.json'
  await writeFile(join(dir, name), entriesFile())
  const r = await exportDocuments(file, out, { settings: LINES, only })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual({ ...manifest.design, sha256: undefined }, { file: name, state: 'loaded', sha256: undefined })
  assert.equal(manifest.design.sha256, sha(await readFile(join(dir, name))))
  const text = async (dirOf, re) => (await read(dirOf, (await files(dirOf)).find((f) => re.test(f)))).toString('utf8')
  const csv = await text(out, /_zuschnittliste_.*\.csv$/)
  assert.match(csv.split('\n')[0], /"Prüfliste \(Entwurf\)"/)
  assert.match(csv, /☐ E1 Fachboden mindestens 19 mm – Modell: ✕ nicht erfüllt \(18 mm\)/)
  assert.doesNotMatch(await text(join(dir, 'ohne'), /_zuschnittliste_.*\.csv$/), /Prüfliste/)
  assert.match(await text(out, /_shop_drawings_.*\.html$|_werkstatt.*\.html$/i), /data-design-note>☐ E1 Fachboden mindestens 19 mm/)
  // the entry that names the step "s2", on that step's page
  const instruction = await text(out, /_assembly_.*\.html$/)
  assert.match(instruction, /<h3>Entwurf an diesem Schritt<\/h3>/)
  assert.match(instruction, /E2 Fachboden nach dem Korpus/)
  assert.doesNotMatch(await text(join(dir, 'ohne'), /_assembly_.*\.html$/), /Entwurf an diesem Schritt/)
  // the entries file is read, never written
  assert.equal(await readFile(join(dir, name), 'utf8'), entriesFile())

  // a file with a mistake: no check list, and the lists say why
  const bad = JSON.parse(entriesFile())
  bad.entries[0].status = 'decidd'
  await writeFile(join(dir, name), JSON.stringify(bad, null, 2))
  const again = await exportDocuments(file, out, { settings: LINES, only })
  assert.equal(again.ok, true, JSON.stringify(again.error))
  assert.equal(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')).design.state, 'invalid')
  const badCsv = await text(out, /_zuschnittliste_.*\.csv$/)
  assert.match(badCsv, /Die Eintragsdatei Musterregal\.abrichten\.entwurf\.json hat Fehler: die Prüfliste aus dem Entwurf fehlt hier\./)
  assert.doesNotMatch(badCsv.split('\n')[0], /Prüfliste/)
  assert.match(await text(out, /_shop_drawings_.*\.html$|_werkstatt.*\.html$/i), /data-design-problem>Die Eintragsdatei/)
})

// ── One language for the set (spec 13, part P3c2; decision 0433) ────────────────────────────────────────────────────

const { writeText } = await import('../../src/renderer/src/utils/texts.ts')
const { releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')

/**
 * "Musterregal" with its texts stated as German and English beside each, by the app's own rule (utils/texts writeText):
 * a person's English everywhere but the back panel's name, which has none, and the bottom's, which a script wrote and no
 * person read
 */
function inTwoLanguages(base = musterregal()) {
  const en = (kind, owner, path, text, by = 'person') => writeText(kind, owner, path, 'en', text, by === 'person' ? { by } : { by: 'script' }, 'de')
  let p = en('project', { ...base, textLanguage: 'de' }, 'name', 'Sample shelf')
  const names = { 'seite-l': 'Side left', 'seite-r': 'Side right', boden: 'Bottom', fach: 'Shelf board', leiste: 'Batten', kuehlschrank: 'Fridge' }
  const a = p.assemblies[0]
  const boards = a.boards.map((b) => (names[b.id] ? en('board', b, 'name', names[b.id], b.id === 'boden' ? 'script' : 'person') : b))
  p = { ...p, assemblies: [{ ...en('assembly', a, 'name', 'Shelf'), boards }] }
  p.assemblySteps = p.assemblySteps.map((s) => en('step', s, 'title', s.id === 's1' ? 'Carcass' : 'Shelf board'))
  return validateProject(p)
}

test('--lang: the set in either language, each file says its language and what it printed in the other or unread', async (t) => {
  const { dir, file } = await place(t, inTwoLanguages())
  const manifests = {}
  for (const lang of ['de', 'en']) {
    const r = await exportDocuments(file, join(dir, lang), { lang, settings: LINES })
    assert.equal(r.ok, true, JSON.stringify(r.error))
    manifests[lang] = JSON.parse(await readFile(join(dir, lang, 'manifest.json'), 'utf8'))
  }
  const { de: mDe, en: mEn } = manifests
  for (const [lang, m] of Object.entries(manifests)) {
    assert.equal(m.lang, lang)
    assert.deepEqual(m.texts, { language: 'de' }, 'the language the texts are written in')
    for (const d of m.documents) {
      assert.equal(d.lang, lang, `${d.file}: its language`)
      assert.ok(d.texts === null || (Number.isInteger(d.texts.tagged) && Number.isInteger(d.texts.unread)), `${d.file}: counted, or said not to be`)
    }
  }
  // what the drawings, the DXF, the plan set and the binder printed: in English the back panel in German with its tag,
  // the bottom with "†"; the drawings and the binder also name the key dimension under a part's drawing, which has no
  // English: said in German with its tag and counted (the joins, decision 0446 — it stood as written, uncounted); in
  // German nothing marked
  const texts = (m, document) => m.documents.find((d) => d.document === document).texts
  const keyDimension = { shopDrawings: 1, dxf: 0, binder: 1 }
  for (const document of ['shopDrawings', 'dxf', 'binder']) {
    assert.deepEqual(texts(mEn, document), { tagged: 1 + keyDimension[document], unread: 1 }, `${document} in English`)
    assert.deepEqual(texts(mDe, document), { tagged: 0, unread: 0 }, `${document} in German`)
  }
  assert.deepEqual(texts(mEn, 'planSet'), { tagged: 0, unread: 0 }, 'the plan set names no part: its labels carry no tag')
  const back = mEn.documents.find((d) => d.document === 'partDrawings' && d.part === 'Shelf 5')
  assert.deepEqual(back.texts, { tagged: 1, unread: 0 }, 'the back panel\'s own sheet')
  assert.match(back.file, /^Musterregal_shop_drawing_Shelf 5_draft\.html$/, 'the project\'s name as written, the part by its label in the language')
  assert.ok(mDe.documents.some((d) => d.document === 'partDrawings' && d.part === 'Regal 5'))
  // the documents themselves
  const shop = (await read(join(dir, 'en'), mEn.documents.find((d) => d.document === 'shopDrawings').file)).toString('utf8')
  assert.match(shop, /<h1>Sample shelf<\/h1>/)
  assert.match(shop, />Bottom†<\/text>/)
  assert.match(shop, /data-texts>Texts in English · 2 in the other language \[DE\] · 1 not read by a person \(†\)</)
  assert.match(shop, /K1 Lichte Höhe \[DE\]/, 'the key dimension under a drawing, in German with its tag')
  const shopDe = (await read(join(dir, 'de'), mDe.documents.find((d) => d.document === 'shopDrawings').file)).toString('utf8')
  assert.match(shopDe, />Boden<\/text>/)
  assert.match(shopDe, /data-texts>Texte auf Deutsch</)
  // the fingerprints and the release state do not depend on the language, nor on the translations
  assert.equal(mEn.modelFingerprint, mDe.modelFingerprint)
  assert.equal(mEn.releaseFingerprint, mDe.releaseFingerprint)
  assert.equal(mEn.release.state, mDe.release.state)
  const plain = documentSet(musterregal(), { ...defaultDocumentSettings(musterregal()), pictures: 'lines' }, { t: de, lang: 'de' }, ['planSet'])
  assert.equal(mDe.modelFingerprint, plain.modelFingerprint)
  assert.equal(mDe.releaseFingerprint, plain.releaseFingerprint)
})

test('a translation after a release voids it in no language; the set says released in both', async (t) => {
  const p = musterregal()
  const released = { ...p, release: { at: '2026-02-03T11:00:00.000Z', ...releaseSnapshot(p) } }
  const { dir, file } = await place(t, inTwoLanguages(released))
  for (const lang of ['de', 'en']) {
    const r = await exportDocuments(file, join(dir, lang), { lang, only: ['shopDrawings', 'binder'], settings: LINES })
    assert.equal(r.ok, true, JSON.stringify(r.error))
    const m = JSON.parse(await readFile(join(dir, lang, 'manifest.json'), 'utf8'))
    assert.equal(m.release.state, 'released', lang)
    for (const d of m.documents) assert.doesNotMatch(d.file, /draft|Entwurf/, d.file)
  }
})

test('a project that states no language: every file counted at nothing, the documents as before', async (t) => {
  const { dir, file } = await place(t)
  const r = await exportDocuments(file, join(dir, 'en'), { lang: 'en', only: ['shopDrawings', 'dxf', 'planSet', 'binder'], settings: LINES })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const m = JSON.parse(await readFile(join(dir, 'en', 'manifest.json'), 'utf8'))
  assert.deepEqual(m.texts, { language: null })
  for (const d of m.documents) {
    assert.deepEqual(d.texts, { tagged: 0, unread: 0 }, d.file)
    assert.doesNotMatch((await read(join(dir, 'en'), d.file)).toString('utf8'), /data-texts|\[DE\]|†/, d.file)
  }
})
