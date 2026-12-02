// The list of findings as a workshop document (utils/findingsDocument, scripts/export-documents.mjs kind `findings`).
// Before, the window could print the list, but the export set held no such document, and the printed page carried no
// release mark, unlike every other workshop document. Known answers on an invented shelf unit "Musterregal":
//  - the command writes "<name>_findings_Entwurf.html": every finding of every check, whatever its severity, with the
//    release mark of a draft, named in the manifest; the same bytes twice; and it is what the builder gives directly;
//  - a released project: the mark of the release, no draft word;
//  - the checks are worked out, not pending: the statics, the drilling list, the steps and the cross-checks;
//  - with an entries file beside the project, the entries not OK yet are in the list; without one that check is named
//    as not there;
//  - a material graded "unknown" is not checked in the document's statics, and the window's list reads the same
//    graded materials (it took the ungraded ones before);
//  - the page prints no state of a person's own about a finding (seen, accepted): the command's list holds none, and
//    the window's list, which comes with the project's notes laid over it, prints as the command's — a finding a
//    person accepted is on the page like any other, and the print's list is never narrowed by a note;
//  - the payload of the statics is a setting; one that does not read is refused.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { exportDocuments } = await import('../../scripts/export-documents.mjs')
const { projectFileContent } = await app('shared/projectFile.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { findingsOfProject, findingsHtml, findingsFileName, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { readDocumentSettings, DOCUMENT_KINDS } = await app('renderer/src/utils/documentSet.ts')
const de = await translator('de')

const board = (id, name, size, pos, extra = {}) => ({
  id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })
/** An invented shelf unit: two sides, a bottom screwed to them, a shelf that only lies between them, a batten */
const musterregal = (extra = {}) => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
    board('seite-r', 'Seite rechts', [18, 720, 300], [582, 0, 0], { partNo: 2 }),
    board('boden', 'Boden', [564, 18, 300], [18, 0, 0], { partNo: 3 }),
    board('fach', 'Fachboden', [564, 18, 280], [18, 360, 0], { partNo: 4 }),
    board('leiste', 'Leiste', [564, 40, 40], [18, 680, 0], { partNo: 5, materialId: 'fichte' })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')] },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'seite-r', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f2')] }
  ] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['seite-l', 'seite-r', 'boden'] }, { id: 's2', title: 'Fachboden', boardIds: ['fach', 'leiste'] }],
  ...extra
})

async function place(t, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-findings-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { dir, file, out: join(dir, 'unterlagen') }
}
const only = ['findings']

test('the set holds the list of findings: every finding, the release mark, the same bytes twice and as the builder gives them', async (t) => {
  assert.ok(DOCUMENT_KINDS.includes('findings'))
  const { dir, file, out } = await place(t)
  const r = await exportDocuments(file, out, { only })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.documents, [{ file: 'Musterregal_findings_Entwurf.html', document: 'findings' }])
  const html = await readFile(join(out, 'Musterregal_findings_Entwurf.html'), 'utf8')
  assert.match(html, /<div class="release-mark" data-release="draft"/)
  assert.match(html, /<title>\[Entwurf – nicht freigegeben\] /)
  assert.match(html, /Entwurf – nicht freigegeben/)
  assert.doesNotMatch(html, /<script/i)
  // what the builder gives for the loaded project and the start settings, byte for byte
  useProjectStore.getState().loadProject(JSON.parse(await readFile(file, 'utf8')))
  const project = useProjectStore.getState().project
  const list = findingsOfProject(project, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de') }
  assert.equal(html, findingsHtml(project, list, list.findings, ctx))
  assert.equal(findingsFileName(project, ctx), 'Musterregal_findings_Entwurf.html')
  // every finding of the list is a row, also the ones for the record
  assert.ok(list.findings.length > 0)
  assert.equal((html.match(/<tr data-severity="/g) ?? []).length, list.findings.length)
  assert.ok(list.findings.some((f) => f.severity === 'info'), 'the release as a draft is for the record')
  assert.match(html, /data-severity="info"/)
  // nothing is left as "not worked out": the command runs every check
  assert.deepEqual(list.pending, [])
  assert.deepEqual(list.absent, ['design'], 'no entries file: that check is not there, and said so')
  // twice the same
  const again = join(dir, 'nochmal')
  assert.equal((await exportDocuments(file, again, { only })).ok, true)
  assert.equal(await readFile(join(again, 'Musterregal_findings_Entwurf.html'), 'utf8'), html)
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.documents.map((d) => [d.document, d.format, d.release]), [['findings', 'html', 'draft']])
  assert.deepEqual(manifest.settings.findings, { payloadKg: 20 })
})

test('a released project: the list carries the release, not the draft word', async (t) => {
  useProjectStore.getState().loadProject(musterregal())
  useProjectStore.getState().setReleased(true)
  const { file, out } = await place(t, useProjectStore.getState().project)
  const r = await exportDocuments(file, out, { only })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const name = (await readdir(out)).find((f) => /findings/.test(f))
  assert.equal(name, 'Musterregal_findings.html')
  const html = await readFile(join(out, name), 'utf8')
  assert.match(html, /<div class="release-mark" data-release="released"/)
  assert.doesNotMatch(html, /nicht freigegeben/)
})

test('the entries not OK yet are findings of the document; an unknown grade is not checked', async (t) => {
  // the bottom, screwed to both sides, is of spruce whose grade is not known
  const spruceBottom = (p) => { p.assemblies[0].boards.find((b) => b.id === 'boden').materialId = 'fichte'; return p }
  const graded = spruceBottom(musterregal({ materialGrades: { fichte: { strengthClass: 'unknown' } } }))
  const { dir, file, out } = await place(t, graded)
  await writeFile(join(dir, 'Musterregal.abrichten.entwurf.json'), JSON.stringify({
    format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 1,
    entries: [{ id: 'E1', kind: 'requirement', statement: 'Fachboden mindestens 19 mm', status: 'decided', check: { kind: 'dimension', field: 'thickness', min: 19 },
      links: [{ kind: 'part', id: 'fach' }], history: [{ status: 'decided', agent: 'person', at: '2026-03-01' }] }]
  }, null, 2))
  const r = await exportDocuments(file, out, { only })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const html = await readFile(join(out, 'Musterregal_findings_Entwurf.html'), 'utf8')
  assert.match(html, /E1: Fachboden mindestens 19 mm/)
  // ungraded spruce: its strength is not known, so the statics do not check the part
  const list = findingsOfProject(graded, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  const open = (l) => l.findings.filter((f) => f.kind === 'statics' && f.partIds.includes('boden') && (f.severity === 'notChecked' || f.severity === 'unknown'))
  assert.ok(open(list).length > 0, JSON.stringify(list.findings.filter((f) => f.kind === 'statics')))
  assert.deepEqual(open(findingsOfProject(spruceBottom(musterregal()), de, 'de', DEFAULT_FINDINGS_SETTINGS, null)), [], 'graded as the catalogue says: checked')
  // the window's list reads the graded materials too: the window's one statics run (store/useCheckRuns), whose inputs
  // grade (tests/unit/statics-graded-inputs-guard.test.mjs)
  const hook = await readFile(srcPath('../../src/renderer/src/components/findings/useFindings.ts', import.meta.url), 'utf8')
  assert.match(hook, /const statics = useStatics\(\)/)
  const runs = await readFile(srcPath('../../src/renderer/src/store/useCheckRuns.ts', import.meta.url), 'utf8')
  assert.match(runs, /const customMaterials = useProjectStore\(\(s\) => gradedMaterials\(s\.project\)\)/)
})

test('the page prints no state of a person\'s own about a finding, and the panel prints through the same builder', async () => {
  const list = findingsOfProject(musterregal(), de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  for (const f of list.findings) assert.deepEqual(Object.keys(f).filter((k) => /seen|accept|ack/i.test(k)), [])
  const html = findingsHtml(musterregal(), list, list.findings, { t: de, lang: 'de', release: releaseMarkOf(musterregal(), de, 'de') })
  assert.doesNotMatch(html, /akzeptiert|gesehen|accepted|seen/i)
  const panel = await readFile(srcPath('../../src/renderer/src/components/findings/FindingsPanel.tsx', import.meta.url), 'utf8')
  assert.match(panel, /printHtml\(findingsHtml\(/)
  assert.doesNotMatch(panel, /findingsPrintHtml/, 'the panel prints only through the document builder, which adds the release mark')
})

test('the payload of the statics is a setting; one that does not read is refused', async (t) => {
  const p = musterregal()
  assert.deepEqual(readDocumentSettings({ findings: { payloadKg: 50 } }, p).settings.findings, { payloadKg: 50 })
  assert.deepEqual(readDocumentSettings({ findings: { payloadKg: 'viel' } }, p).problems, ['"findings.payloadKg" is a number of at least 0'])
  assert.deepEqual(readDocumentSettings({ findings: { kg: 5 } }, p).problems, ['unknown setting "findings.kg"'])
  const { file, out } = await place(t)
  const r = await exportDocuments(file, out, { only, settings: { findings: { payloadKg: -1 } } })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'invalid-settings')
})

test('where a person stands with a finding is in no document: the window\'s list prints as the command\'s, the finding still on the page', async (t) => {
  const { applyStates, boardsById, findingMark } = await app('renderer/src/utils/findingStates.ts')
  const bare = musterregal()
  const asChecked = findingsOfProject(bare, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  // an entry accepts one finding that asks for attention, and the window has marked another as seen (decision 0233)
  const [first, second] = asChecked.findings.filter((f) => f.severity === 'critical' || f.severity === 'warning')
  assert.ok(first && second, 'the shelf unit has two findings that ask for attention')
  // and the file still holds two notes of an earlier version (decision 0234): they change nothing either
  const project = validateProject({ ...bare, findingNotes: [
    { key: first.key, state: 'accepted', kind: first.kind, severity: first.severity, reason: 'so gewollt, bleibt' }, { key: second.key, state: 'seen', kind: second.kind, severity: second.severity }] })
  assert.deepEqual(project.findingNotes.map((n) => n.state), ['accepted', 'seen'])
  // the window's list: where the person stands laid over what the checks find (components/findings/useFindings)
  const checked = findingsOfProject(project, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  assert.ok(checked.findings.every((f) => f.state === undefined), 'the checks give no state, with or without old notes')
  const boards = boardsById(project)
  const noted = applyStates(checked, boards, {
    acceptances: [{ key: first.key, entryId: 'E1', reason: 'so gewollt, bleibt', mark: findingMark(first, boards) }],
    seen: { [second.key]: findingMark(second, boards) }
  })
  assert.deepEqual(noted.findings.filter((f) => f.state !== 'open').map((f) => [f.key, f.state]).sort(), [[first.key, 'accepted'], [second.key, 'seen']].sort())
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de') }
  const page = findingsHtml(project, noted, noted.findings, ctx)
  assert.doesNotMatch(page, /angenommen|gesehen|so gewollt|data-state=|E1/)
  assert.equal(page, findingsHtml(project, checked, checked.findings, ctx), 'the same bytes as the list without it')
  assert.equal((page.match(/<tr data-severity="/g) ?? []).length, noted.findings.length, 'the accepted finding is on the page like any other')
  // the export command, for the file that holds the old notes: the same page
  const { file, out } = await place(t, project)
  const r = await exportDocuments(file, out, { only })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(await readFile(join(out, 'Musterregal_findings_Entwurf.html'), 'utf8'), page)
  // the window's print hands the builder what the filters of the checks show, never a list a state has narrowed
  const panel = await readFile(srcPath('../../src/renderer/src/components/findings/FindingsPanel.tsx', import.meta.url), 'utf8')
  const print = panel.slice(panel.indexOf('const print = (): void => {'), panel.indexOf('// what an acceptance says, without a value'))
  assert.ok(print.length > 100, 'the print function is found')
  assert.match(print, /const printed = filterFindings\(all, \{/)
  // the same findings said as a print says the texts (spec 13, decision 0434): picked by key from the list said for the
  // print, which has the window's keys
  assert.match(print, /const keys = new Set\(printed\.map\(\(f\) => f\.key\)\)/)
  // the page prints those findings and counts what they said, no more (decision 0446: each finding notes its texts)
  assert.match(print, /const onPage = inPrint\.findings\.filter\(\(f\) => keys\.has\(f\.key\)\)/)
  assert.match(print, /sayAgain\(onPage\.flatMap\(\(f\) => heard\.by\.get\(f\.key\) \?\? \[\]\), page\)/)
  assert.match(print, /printHtml\(findingsHtml\(project, inPrint, onPage, /)
  assert.doesNotMatch(print, /states:|needsAttention|\bshown\b/)
})
