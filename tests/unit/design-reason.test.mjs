// An entry's reason (decision 0192): why it is so, in words about the piece — a field of its own beside the statement
// (what), the wording (the person's own words) and the provenance's source (where it comes from or is recorded).
// Known answers, on an invented shelf unit "Musterregal":
//  - a file with a reason reads; a reason that is no text is a problem; a file without one stays valid, and the format
//    version is still 1 (an older build keeps the field as one it does not know);
//  - the actions write it, change it and remove it, in the window's rules and through scripts/edit-design.mjs;
//  - the views show it: the view an AI gets (a topic finds it too) and the decisions log, also without provenance.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { editDesign, showDesign } = await import('../../scripts/edit-design.mjs')
const { translator } = await import('../../scripts/lib/app.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { DESIGN_FORMAT, DESIGN_VERSION } = await import('../../src/shared/designFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designView, designViewText } = await import('../../src/renderer/src/design/designView.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')

const de = await translator('de')
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const shelf = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2)
  ] }]
})
const ctx = (project) => ({ project, at: '2026-03-02', agent: 'person' })
const apply = (design, project, action, args) => model.applyDesignAction(design, action, args, ctx(project)).design
const decision = {
  kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Bei 16 mm biegt er sich unter Büchern sichtbar durch.',
  wording: 'Lieber einen Millimeter mehr.', provenance: { source: 'Notizblatt Werkstatt' }, links: [{ kind: 'part', id: 'fb' }]
}

test('a reason is a field of its own: it reads, a wrong one is a problem, and a file without one stays valid at version 1', () => {
  const project = shelf()
  const design = apply(model.emptyDesign(project.id), project, 'addEntry', [decision])
  const e = design.entries[0]
  assert.equal(e.reason, 'Bei 16 mm biegt er sich unter Büchern sichtbar durch.')
  assert.equal(e.statement, 'Fachboden 19 mm', 'the statement says what, without the why')
  assert.equal(e.wording, 'Lieber einen Millimeter mehr.')
  assert.deepEqual(e.provenance, { at: '2026-03-02', agent: 'person', source: 'Notizblatt Werkstatt' }, 'where the wording is recorded is the source')
  // the file with the reason reads, with no field named as unknown, and is still format version 1
  const read = model.readDesign(JSON.parse(JSON.stringify(design)))
  assert.deepEqual([read.problems, read.unknown, read.newer], [[], [], false])
  assert.deepEqual([design.version, DESIGN_VERSION], [1, 1], 'a new optional field does not make a new format version')
  // a reason that is no text is a problem, never a guess
  const bad = model.readDesign({ ...design, entries: [{ ...e, reason: 7 }] })
  assert.deepEqual(bad.problems, [{ code: 'value', where: 'E1', field: 'reason', value: '7' }])
  assert.throws(() => apply(design, project, 'addEntry', [{ kind: 'decision', statement: 'x', reason: ['weil'] }]), (err) => err.code === 'invalid')
  // an old file, written before the field: valid as it is, and it reads with no reason
  const old = { format: DESIGN_FORMAT, version: 1, entries: [{ id: 'E1', kind: 'decision', statement: 'Fachboden 19 mm, weil 16 mm sich durchbiegt', status: 'decided', wording: 'siehe Notizblatt' }] }
  const oldRead = model.readDesign(old)
  assert.deepEqual([oldRead.problems, oldRead.unknown], [[], []])
  assert.equal(oldRead.design.entries[0].reason, undefined)
})

test('the actions change and remove a reason; nothing else of the entry moves', () => {
  const project = shelf()
  const design = apply(model.emptyDesign(project.id), project, 'addEntry', [decision])
  const changed = apply(design, project, 'updateEntry', ['E1', { reason: 'Nachgerechnet: 19 mm reicht.' }])
  assert.equal(changed.entries[0].reason, 'Nachgerechnet: 19 mm reicht.')
  assert.deepEqual({ ...changed.entries[0], reason: undefined }, { ...design.entries[0], reason: undefined })
  assert.throws(() => apply(changed, project, 'updateEntry', ['E1', { reason: 'Nachgerechnet: 19 mm reicht.' }]), (err) => err.code === 'noChange')
  const removed = apply(changed, project, 'updateEntry', ['E1', { reason: null }])
  assert.ok(!('reason' in removed.entries[0]))
  assert.equal(removed.entries[0].statement, 'Fachboden 19 mm')
})

test('the views show the reason: what an AI gets, a topic, the decisions log, also without provenance', () => {
  const project = shelf()
  let design = apply(model.emptyDesign(project.id), project, 'addEntry', [decision])
  design = apply(design, project, 'addEntry', [{ kind: 'decision', statement: 'Seite 18 mm', links: [{ kind: 'part', id: 'sl' }] }])
  const view = designView(design, project, { partIds: ['fb'] }, de, 'de')
  assert.equal(view.entries[0].reason, 'Bei 16 mm biegt er sich unter Büchern sichtbar durch.')
  assert.match(designViewText(view, de, 'Musterregal.abrichten.entwurf.json'), /- E1 \[Entscheidung, vorgeschlagen\] Fachboden 19 mm \(weil: betrifft Regal 2 Fachboden\)\n {2}Grund: Bei 16 mm biegt er sich unter Büchern sichtbar durch\.\n/)
  // a word of the reason finds the entry; one without a reason shows none
  assert.deepEqual(designView(design, project, { topic: 'büchern' }, de, 'de').entries.map((x) => x.id), ['E1'])
  assert.ok(!('reason' in designView(design, project, { partIds: ['sl'] }, de, 'de').entries[0]))

  const words = { t: de, lang: 'de', unit: project.displayUnit, index: modelIndex(project) }
  const log = decisionsLogMarkdown(design, words, { provenance: true, name: 'Musterregal.abrichten.entwurf.json' })
  assert.match(log, /\*\*Fachboden 19 mm\*\*\n\n- Grund: Bei 16 mm biegt er sich unter Büchern sichtbar durch\.\n- Eingetragen: Person am 2026-03-02; Quelle: Notizblatt Werkstatt\n/)
  assert.match(log, /Wortlaut:\n\n> Lieber einen Millimeter mehr\.\n/)
  // without provenance the reason stays (it is about the piece); the wording and the source go
  const bare = model.withoutProvenance(design)
  assert.equal(bare.entries[0].reason, decision.reason)
  const plain = decisionsLogMarkdown(design, words, { provenance: false, name: 'Musterregal.abrichten.entwurf.json' })
  assert.match(plain, /- Grund: Bei 16 mm biegt er sich unter Büchern sichtbar durch\.\n/)
  assert.doesNotMatch(plain, /Lieber einen Millimeter|Notizblatt/)
})

test('the script writes a reason and where the wording is recorded, and shows them', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-reason-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(shelf()))
  const r = await editDesign(file, { expectedSha256: null, agent: 'ai', at: '2026-03-02', actions: [{ action: 'addEntry', args: [decision] }] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const written = JSON.parse(await readFile(join(dir, 'Musterregal.abrichten.entwurf.json'), 'utf8'))
  assert.equal(written.version, 1)
  assert.equal(written.entries[0].reason, decision.reason)
  assert.equal(written.entries[0].provenance.source, 'Notizblatt Werkstatt')
  const again = await editDesign(file, { expectedSha256: r.sha256After, agent: 'ai', at: '2026-03-03', actions: [{ action: 'updateEntry', args: ['E1', { reason: null }] }] })
  assert.equal(again.ok, true, JSON.stringify(again.error))
  assert.ok(!('reason' in JSON.parse(await readFile(join(dir, 'Musterregal.abrichten.entwurf.json'), 'utf8')).entries[0]))
  // a misspelt field is still refused, by its name
  const typo = await editDesign(file, { expectedSha256: again.sha256After, agent: 'ai', actions: [{ action: 'updateEntry', args: ['E1', { reasons: 'weil' }] }] })
  assert.equal(typo.error.code, 'rule')
  const shown = await showDesign(file, { topic: 'Fachboden' })
  assert.equal(shown.ok, true)
  assert.ok(!shown.text.includes('Grund:'), 'removed: the view shows none')
})
