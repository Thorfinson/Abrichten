// Where the design module's door (decision 0194) meets the list of findings and the order list (decisions 0180, 0204).
// The entries not OK yet reach the list of findings through one reader (components/findings/designFindingList.ts
// designFindingsOf), for the window and for the export command; the door was added beside it, and nothing said that an
// entry a script entered is a finding there, or that it keeps an order line open.
// Known answers, on an invented shelf unit "Musterregal" with one decision about its shelf:
//  - a script entered and checked it, no person confirmed it in the window: one finding, of the kind "unsure", in the
//    door's words, at the shelf; the findings document of the export command holds that line; the order line of the
//    shelf's material is open and names the entry;
//  - a person confirmed it in the window: no finding, the document holds none, the order line is ready.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'

const { exportDocuments } = await import('../../scripts/export-documents.mjs')
const { projectFileContent } = await app('shared/projectFile.ts')
const { designFileContent } = await app('shared/designFile.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const model = await app('renderer/src/design/designModel.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { partNotesInput } = await app('renderer/src/design/designOutputs.ts')
const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')
const { orderList, DEFAULT_ORDER_SETTINGS } = await app('renderer/src/utils/orderList.ts')
const de = await translator('de')

const NAME = 'Musterregal.abrichten.entwurf.json'
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', role: 'carcass', partNo
})
const project = validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2)
  ] }]
})
const words = { t: de, lang: 'de', unit: project.displayUnit, index: modelIndex(project) }
const byScript = { project, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'script' }
const atWindow = { project, at: '2026-03-05', agent: 'person', by: 'Planerin', via: 'window' }
const apply = (design, action, args, ctx) => model.applyDesignAction(design, action, args, ctx).design
const decided = { kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Bücher sind schwer.', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }
/** A decision a script entered in a person's name and checked against the model; then confirmed by her in the window */
const scripted = apply(apply(model.emptyDesign(project.id), 'addEntry', [decided], byScript), 'confirm', ['E1'], byScript)
const confirmed = apply(scripted, 'confirmInWindow', ['E1'], atWindow)
const LINE = 'E1: Fachboden 19 mm – per Skript eingetragen, im Fenster nicht bestätigt'

/** The order lines the shelf is in, with their state, as the panel and the export read them */
function shelfLines(design) {
  const read = { status: 'loaded', name: NAME, reason: null }
  const list = orderList(project, { ...DEFAULT_ORDER_SETTINGS }, 'de', partNotesInput(read, designReport(design, project), words) ?? undefined)
  return list.lines.filter((l) => l.partIds?.includes('fb')).map((l) => l.state)
}

async function findingsPage(t, design) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-door-findings-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  await writeFile(join(dir, NAME), designFileContent(design))
  const out = join(dir, 'unterlagen')
  const r = await exportDocuments(file, out, { only: ['findings'] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  return readFile(join(out, (await readdir(out)).find((f) => /findings/.test(f))), 'utf8')
}

test('an entry a script entered, not confirmed in the window, is a finding in the door\'s words and keeps its order line open', async (t) => {
  assert.equal(model.entryDoor(scripted.entries[0]), 'script')
  // with the text its line says, the statement (what a print of it counts, E86)
  const [finding] = designFindingsOf(designReport(scripted, project), words)
  const { said, ...rest } = finding
  assert.deepEqual(rest, { entryId: 'E1', kinds: ['uncertain'], partIds: ['fb'], text: LINE })
  assert.deepEqual(said.map((s) => [s.kind, s.owner.id, s.path]), [['entry', 'E1', 'statement']])
  // the export command reads the same reader: the line is in the findings document
  assert.ok((await findingsPage(t, scripted)).includes(LINE), 'the findings document names the entry with the door\'s words')
  // and the order line of the shelf's sheet waits for it (decision 0204)
  const lines = shelfLines(scripted)
  assert.ok(lines.length > 0, 'the shelf is in an order line')
  for (const s of lines) {
    assert.equal(s.state, 'open')
    assert.deepEqual(s.why, ['entries'])
    assert.ok(s.entries.some((x) => x.includes('E1')), JSON.stringify(s.entries))
  }
})

test('confirmed by a person in the window, it is no finding and its order line is ready', async (t) => {
  assert.equal(model.entryDoor(confirmed.entries[0]), 'confirmed')
  assert.deepEqual(designFindingsOf(designReport(confirmed, project), words), [])
  const page = await findingsPage(t, confirmed)
  assert.ok(!page.includes('E1: Fachboden 19 mm'), 'the findings document holds no line of the entry')
  assert.deepEqual(shelfLines(confirmed).map((s) => s.state), shelfLines(confirmed).map(() => 'ready'))
  assert.ok(shelfLines(confirmed).length > 0)
})
