// A project's decisions log as a page to read (decisions 0190, 0191): generated from the entries file beside the
// project file by one builder (design/decisionsLog.ts), which the entries panel and scripts/export-documents.mjs both
// call. Known answers, on an invented shelf unit "Musterregal":
//  - every entry in the order written, with its id, kind, status and statement, who decided it and when, where it
//    comes from, how it is known, the parts it points at by their labels (no value of the model), the variants
//    considered, what it supersedes, and what is not OK yet about it;
//  - a superseded entry stays in the log, struck through, with what superseded it, and never reads as valid;
//  - what counts as provenance is one rule (designModel.ts withoutProvenance): who, when, the source and the wording
//    go, wherever they stand — the entry, its provenance, its history, its "checked" mark, a bundle's release — and
//    nothing else is lost; the kind of agent stays, so an AI's decision never reads as a person's; "without
//    provenance" is the page of the entries without it, and says so;
//  - the same entries and model give the same bytes: no time of the run is in the page;
//  - the export command writes it as decisions-log.md, a document kind of its own with no release mark; without an
//    entries file, or with one that has problems, it is not written and the manifest says why.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const { exportDocuments } = await import('../../scripts/export-documents.mjs')
const { translator } = await import('../../scripts/lib/app.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { DECISIONS_LOG_FILE, designFileContent } = await import('../../src/shared/designFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { DOCUMENT_KINDS, readDocumentSettings } = await import('../../src/renderer/src/utils/documentSet.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designReport } = await import('../../src/renderer/src/design/designChecks.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')

const de = await translator('de')
const en = await translator('en')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const NAME = 'Musterregal.abrichten.entwurf.json'

const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
/** Musterregal: two sides and a shelf */
const shelf = (extra = {}) => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...extra,
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 3)
  ] }]
})
const words = (project, t = de, lang = 'de') => ({ t, lang, unit: project.displayUnit, index: modelIndex(project) })

/**
 * Five entries, written with the app's actions: a decision on both sides, decided by a named person and checked
 * against the model; a shelf thickness an AI proposed and decided, later superseded by a person's; a requirement that
 * reads the shelf's thickness; and a decision an AI took that still stands. The person writes in the window, the AI
 * through a script (decision 0194).
 */
function entries(project) {
  let design = model.emptyDesign(project.id)
  const apply = (action, args, extra = {}) => { design = model.applyDesignAction(design, action, args, { project, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'window', ...extra }).design }
  apply('addEntry', [{
    kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', wording: 'Beide Seiten aus Multiplex,\nsichtbar *geölt*.', date: '2026-03-01', known: 'decided',
    variants: [{ text: 'Seiten aus Spanplatte', rejected: true, reason: 'Kanten sichtbar' }],
    provenance: { source: 'Werkstattgespräch', sourceKind: 'site', version: 'Blatt 2' }, groups: ['carpentry'],
    links: [{ kind: 'part', id: 'sl' }, { kind: 'part', id: 'sr' }]
  }])
  apply('setStatus', ['E1', 'decided', 'so besprochen'], { at: '2026-03-03' })
  apply('confirm', ['E1'], { at: '2026-03-03' })
  apply('addEntry', [{ kind: 'decision', statement: 'Fachboden 16 mm', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }], { agent: 'ai', by: 'Assistent', via: 'script' })
  apply('addEntry', [{ kind: 'decision', statement: 'Fachboden 19 mm', links: [{ kind: 'part', id: 'fb', field: 'thickness' }] }])
  apply('supersede', ['E3', 'E2', 'nachgerechnet'], { at: '2026-03-04' })
  apply('addEntry', [{ kind: 'requirement', statement: 'Fachboden mindestens 18 mm', known: 'assumed', check: { kind: 'dimension', field: 'thickness', min: 18 },
    links: [{ kind: 'part', id: 'fb' }], relations: [{ kind: 'dependsOn', to: 'E3' }] }])
  apply('addEntry', [{ kind: 'decision', statement: 'Rückwand entfällt', status: 'decided', relations: [{ kind: 'concerns', to: 'E1' }] }], { agent: 'ai', by: 'Assistent', via: 'script' })
  return design
}

test('the log holds every entry in the order written, with who decided, what it points at and what it supersedes', () => {
  const project = shelf()
  const log = decisionsLogMarkdown(entries(project), words(project), { provenance: true, name: NAME })
  assert.equal(log, [
    '# Entscheidungsprotokoll: Musterregal',
    '',
    `Erzeugt aus den Entwurfseinträgen (${NAME}), in der Reihenfolge, in der sie geschrieben wurden. Diese Seite wird nicht von Hand geändert: geändert wird ein Eintrag, und eine Entscheidung wird abgelöst, nie gelöscht. Teile sind mit ihrer Teilenummer aus dem Modell genannt. Einträge: 5, davon abgelöst: 1.`,
    '',
    '## E1 · Entscheidung · entschieden',
    '',
    '**Seiten aus 18 mm Multiplex**',
    '',
    '- Entschieden: von Planerin (Person) am 2026-03-03, im Fenster',
    '- Eingetragen: von Planerin (Person) am 2026-03-02, im Fenster; vor Ort, Quelle: Werkstattgespräch, Blatt 2',
    '- Im Fenster eingetragen',
    '- Datum: 2026-03-01',
    '- Woher bekannt: festgelegt',
    '- Zeigt im Modell auf: Regal 1 Seite links; Regal 2 Seite rechts',
    '- Erwogen: Seiten aus Spanplatte (verworfen; Grund: Kanten sichtbar)',
    '- Sicht von: Tischlerei, Material, Montage',
    '',
    'Wortlaut:',
    '',
    '> Beide Seiten aus Multiplex,',
    '> sichtbar \\*geölt\\*.',
    '',
    '## E2 · Entscheidung · abgelöst – gilt nicht mehr',
    '',
    '~~Fachboden 16 mm~~',
    '',
    '- Abgelöst durch E3 (Grund: nachgerechnet) – gilt nicht mehr',
    '- Abgelöst: von Planerin (Person) am 2026-03-04, im Fenster',
    '- Entschieden: von Assistent (KI) am 2026-03-02, per Skript',
    '- Eingetragen: von Assistent (KI) am 2026-03-02, per Skript',
    '- Zeigt im Modell auf: Regal 3 Fachboden',
    '',
    '## E3 · Entscheidung · vorgeschlagen',
    '',
    '**Fachboden 19 mm**',
    '',
    '- Eingetragen: von Planerin (Person) am 2026-03-02, im Fenster',
    '- Im Fenster eingetragen',
    '- Zeigt im Modell auf: Regal 3 Fachboden (Dicke)',
    '- Löst ab: E2',
    '- Noch nicht OK: ungeprüft: noch nie gegen das Modell geprüft',
    '',
    '## E4 · Anforderung · vorgeschlagen',
    '',
    '**Fachboden mindestens 18 mm**',
    '',
    '- Eingetragen: von Planerin (Person) am 2026-03-02, im Fenster',
    '- Im Fenster eingetragen',
    '- Woher bekannt: angenommen',
    '- Zeigt im Modell auf: Regal 3 Fachboden',
    '- Bezüge zu Einträgen: hängt ab von E3',
    '- Prüfkriterium: Dicke mindestens 18 mm',
    '- Noch nicht OK: ungeprüft: noch nie gegen das Modell geprüft; unsicher: angenommen, nicht belegt',
    '',
    '## E5 · Entscheidung · entschieden',
    '',
    '**Rückwand entfällt**',
    '',
    '- Entschieden: von Assistent (KI) am 2026-03-02, per Skript',
    '- Eingetragen: von Assistent (KI) am 2026-03-02, per Skript',
    '- Per Skript eingetragen, im Fenster nicht bestätigt',
    '- Bezüge zu Einträgen: betrifft E1',
    '- Noch nicht OK: unsicher: von einer KI entschieden, nicht von einer Person',
    ''
  ].join('\n'))
  // no value of the model is in the page: the parts are named, their sizes are not
  for (const value of ['700', '300', '582', '564']) assert.ok(!log.includes(value), `the log holds ${value}`)
  // the same entries and model give the same bytes
  assert.equal(decisionsLogMarkdown(entries(project), words(project), { provenance: true, name: NAME }), log)
})

test('a superseded entry stays in the log, marked, and never reads as valid', () => {
  const project = shelf()
  const log = decisionsLogMarkdown(entries(project), words(project, en, 'en'), { provenance: true, name: NAME })
  const block = log.slice(log.indexOf('## E2'), log.indexOf('## E3'))
  assert.match(block, /^## E2 · Decision · superseded – no longer valid\n\n~~Fachboden 16 mm~~\n\n- Superseded by E3 \(Reason: nachgerechnet\) – no longer valid\n- Superseded: by Planerin \(person\) on 2026-03-04, in the window\n/)
  assert.doesNotMatch(block, /\*\*Fachboden 16 mm\*\*/, 'its statement is never set as a valid one')
  assert.doesNotMatch(block, /Not OK yet/, 'nothing of it is evaluated')
  assert.match(log, /Entries: 5, superseded: 1\./)
  // one that names no successor says so
  const lone = { ...entries(project) }
  lone.entries = lone.entries.map((e) => (e.id === 'E3' ? { ...e, relations: undefined } : e))
  assert.match(decisionsLogMarkdown(lone, words(project), { provenance: true, name: NAME }), /- Abgelöst \(wodurch, ist nicht gesagt\) \(Grund: nachgerechnet\) – gilt nicht mehr\n/)
})

// what counts as provenance is one rule (designModel.ts withoutProvenance): the log's switch and a script that writes
// an entries file to publish both call it
test('the entries without provenance: who, when, source and wording go, wherever they stand; nothing else is lost', () => {
  const project = shelf()
  const design = { ...entries(project), colour: 'blau', bundles: [{ id: 'B1', title: 'Seiten', entries: ['E1'], released: { at: '2026-03-05', by: 'Planerin', agent: 'person' } }, { id: 'B2', title: 'Böden', entries: ['E3'] }] }
  design.entries = design.entries.map((e) => (e.id === 'E1' ? { ...e, toCheck: 'Kanten ansehen', mood: 'gut' } : e))
  const before = JSON.stringify(design)
  const bare = model.withoutProvenance(design)
  assert.equal(JSON.stringify(design), before, 'the file given is not touched')
  assert.deepEqual(model.readDesign(JSON.parse(JSON.stringify(bare))).problems, [], 'the result reads as a valid entries file')

  // E1 had every field of provenance set: none of them comes back
  const e1 = design.entries[0]
  assert.deepEqual([e1.wording, e1.date, e1.provenance, e1.history, e1.checked], [
    'Beide Seiten aus Multiplex,\nsichtbar *geölt*.', '2026-03-01',
    { at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'window', source: 'Werkstattgespräch', sourceKind: 'site', version: 'Blatt 2' },
    [{ status: 'proposed', at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'window' }, { status: 'decided', at: '2026-03-03', by: 'Planerin', agent: 'person', via: 'window', reason: 'so besprochen' }],
    { at: '2026-03-03', by: 'Planerin', agent: 'person', via: 'window' }
  ], 'the entry the test starts from has them all')
  assert.deepEqual({ ...e1.entered, seen: undefined }, { at: '2026-03-03', by: 'Planerin', agent: 'person', via: 'window', seen: undefined }, 'and the door it came through, with who and when')
  const text = JSON.stringify(bare)
  for (const left of ['Planerin', 'Assistent', '2026-03', 'Werkstattgespräch', 'Blatt 2', '"site"', 'geölt', '"wording"', '"date"', '"at"', '"by"', '"source"', '"sourceKind"']) {
    assert.ok(!text.includes(left), `without provenance the entries still hold ${left}`)
  }
  // … and nothing else is lost: every other field as it was, in its place; the kind of agent stays, a mark stays a mark
  const b1 = bare.entries[0]
  assert.deepEqual(b1, {
    id: 'E1', kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', known: 'decided',
    variants: [{ text: 'Seiten aus Spanplatte', rejected: true, reason: 'Kanten sichtbar' }],
    provenance: { agent: 'person', via: 'window' }, groups: ['carpentry'], links: e1.links, status: 'decided',
    history: [{ status: 'proposed', agent: 'person', via: 'window' }, { status: 'decided', agent: 'person', via: 'window', reason: 'so besprochen' }],
    checked: { agent: 'person', via: 'window' }, entered: { agent: 'person', via: 'window', seen: model.entryStanding(b1) }, toCheck: 'Kanten ansehen', mood: 'gut'
  })
  // the door stays said: every entry reads through the same door as before
  assert.deepEqual(bare.entries.map((e) => model.entryDoor(e)), design.entries.map((e) => model.entryDoor(e)))
  assert.deepEqual(bare.entries.map((e) => model.entryDoor(e)), ['window', 'script', 'window', 'window', 'script'])
  assert.deepEqual(Object.keys(b1), Object.keys(e1).filter((k) => k !== 'wording' && k !== 'date'), 'what stays keeps its place')
  assert.deepEqual(b1.links.map((l) => Object.keys(l.seen)), e1.links.map((l) => Object.keys(l.seen)), 'the fingerprints stay')
  assert.deepEqual(bare.entries.map((e) => [e.id, e.kind, e.status, e.statement, e.relations, e.check]), design.entries.map((e) => [e.id, e.kind, e.status, e.statement, e.relations, e.check]))
  assert.equal(bare.entries[1].history.at(-1).reason, 'nachgerechnet', 'why it was superseded stays')
  assert.deepEqual([bare.format, bare.version, bare.project, bare.lastEntryNo, bare.colour], [design.format, design.version, design.project, design.lastEntryNo, 'blau'])
  assert.deepEqual(bare.bundles, [{ id: 'B1', title: 'Seiten', entries: ['E1'], released: { agent: 'person' } }, { id: 'B2', title: 'Böden', entries: ['E3'] }])
  // a stamp that held only who and when stays as an empty mark; a provenance with nothing left is removed
  const anonymous = model.withoutProvenance({ ...design, entries: [{ ...e1, provenance: { by: 'Planerin', at: '2026-03-02' }, checked: { at: '2026-03-03' } }] }).entries[0]
  assert.deepEqual([anonymous.provenance, anonymous.checked], [undefined, {}])
  // done twice it is the same
  assert.deepEqual(model.withoutProvenance(bare), bare)

  // the marks do not change: what was checked stays checked, and an AI's decision still reads as an AI's
  const reasons = (d) => designReport(d, project).entries.map((r) => [r.entry.id, r.reasons.map((x) => x.code)])
  assert.deepEqual(reasons(bare), reasons(design))
  assert.deepEqual(reasons(bare).find(([id]) => id === 'E5')[1], ['decidedBy'])
  assert.deepEqual(reasons(bare).find(([id]) => id === 'E1')[1], ['marked'], 'checked against the model: not "never checked"')
})

test('the log without provenance is the log of the entries without it, and says so', () => {
  const project = shelf()
  const design = entries(project)
  const log = decisionsLogMarkdown(design, words(project), { provenance: false, name: NAME })
  assert.match(log, /Ohne Herkunft: Namen, Zeitpunkte, Quellen und Wortlaut sind ausgelassen; ob eine Person, eine KI oder ein Werkzeug entschieden hat, steht da\./)
  for (const left of ['Planerin', 'Assistent', '2026-03', 'Werkstattgespräch', 'Blatt 2', 'vor Ort', 'Wortlaut:', 'geölt', '- Datum:']) {
    assert.ok(!log.includes(left), `without provenance the log still holds "${left}"`)
  }
  // one rule: the page of the entries without provenance, but for the line that says so
  const said = ' Ohne Herkunft: Namen, Zeitpunkte, Quellen und Wortlaut sind ausgelassen; ob eine Person, eine KI oder ein Werkzeug entschieden hat, steht da.'
  assert.equal(log.replace(said, ''), decisionsLogMarkdown(model.withoutProvenance(design), words(project), { provenance: true, name: NAME }))
  // what the decision is stays: statement, status, how known, parts, variants, what it supersedes, and why it was superseded
  assert.match(log, /## E1 · Entscheidung · entschieden\n\n\*\*Seiten aus 18 mm Multiplex\*\*\n\n- Entschieden: Person, im Fenster\n- Eingetragen: Person, im Fenster\n- Im Fenster eingetragen\n- Woher bekannt: festgelegt\n- Zeigt im Modell auf: Regal 1 Seite links; Regal 2 Seite rechts\n- Erwogen: Seiten aus Spanplatte \(verworfen; Grund: Kanten sichtbar\)/)
  assert.match(log, /- Abgelöst durch E3 \(Grund: nachgerechnet\) – gilt nicht mehr\n- Abgelöst: Person, im Fenster\n/)
  assert.match(log, /- Löst ab: E2/)
  // whether a person or an AI decided stays, and so does the mark that goes with it
  assert.match(log, /\*\*Rückwand entfällt\*\*\n\n- Entschieden: KI, per Skript\n- Eingetragen: KI, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n- Bezüge zu Einträgen: betrifft E1\n- Noch nicht OK: unsicher: von einer KI entschieden, nicht von einer Person\n/)
})

// a finding is named from its key alone (the page is built without the checks' findings): the kind of check in the words
// of the list of findings, the parts by their labels, the key at the end in code form
test('a finding an entry points at is named by its kind of check and its parts, the key at the end; a key that cannot be read stays as it was', () => {
  const project = shelf()
  const pointing = (...ids) => ({ ...model.emptyDesign(project.id), entries: [{ id: 'E1', kind: 'decision', statement: 'Befund angenommen', status: 'inModel', reason: 'so gewollt',
    links: ids.map((id) => ({ kind: 'finding', id })), history: [{ status: 'inModel', agent: 'person' }] }] })
  const line = (design, w = words(project)) => decisionsLogMarkdown(design, w, { provenance: true, name: NAME }).split('\n').find((l) => /^- (Zeigt|Points)/.test(l))
  assert.equal(line(pointing('sameMaterial:size:carcass:fb,sl')), '- Zeigt im Modell auf: Befund „Gleiches Material“ zu Regal 3 Fachboden, Regal 1 Seite links (`sameMaterial:size:carcass:fb,sl`)')
  assert.equal(line(pointing('collision:fb:sl#2'), words(project, en, 'en')), '- Points in the model at: finding “Collisions” on Regal 3 Fachboden, Regal 1 Seite links (`collision:fb:sl#2`)')
  // no value of the model, and no word of the finding's own text: the page stays a function of the two files
  assert.doesNotMatch(line(pointing('sameMaterial:size:carcass:fb,sl')), /\d{3}|mm/)

  // what cannot be read back into a kind with words and its parts is named by its key, as before
  assert.equal(line(pointing('contact:fb:sl')), '- Zeigt im Modell auf: Befund contact:fb:sl', 'a key no check of the list makes (an old key)')
  assert.equal(line(pointing('statics:balance')), '- Zeigt im Modell auf: Befund statics:balance', 'a key that names no part')
  assert.equal(line(pointing('statics:weg')), '- Zeigt im Modell auf: Befund statics:weg', 'a part that is no longer in the model')
  const wordless = { ...words(project), t: (key, o) => (key.startsWith('findings.kind.') ? key : de(key, o)) }
  assert.equal(line(pointing('collision:fb:sl'), wordless), '- Zeigt im Modell auf: Befund collision:fb:sl', 'a kind without words')
})

// who decided is read from the record that set the entry to decided, else from who wrote it; never from who put it into
// the model, which is a line of its own (decision 0245). The same reading marks the entry uncertain and tells the
// assistant, so the log, the "not OK yet" marks and the AI's view say the same
test('who decided is never who put an entry into the model; that is a line of its own', async () => {
  const { designView } = await import('../../src/renderer/src/design/designView.ts')
  const project = shelf()
  const ctx = (agent, via, at, by) => ({ project, at, agent, via, ...(by ? { by } : {}) })
  const person = (via, at = '2026-03-02') => ctx('person', via, at, 'Planerin')
  let design = model.emptyDesign(project.id)
  const apply = (action, args, c) => { design = model.applyDesignAction(design, action, args, c).design }
  // E1: a person's decision, written through a script, that an AI then puts into the model by a script
  apply('addEntry', [{ kind: 'decision', statement: 'Sockel 100 mm hoch', links: [{ kind: 'part', id: 'sl' }] }], person('script'))
  apply('setStatus', ['E1', 'inModel'], ctx('ai', 'script', '2026-03-03', 'Assistent'))
  // E2: an AI decides, by a script; a tool later puts it into the model
  apply('addEntry', [{ kind: 'decision', statement: 'Rückwand 8 mm', status: 'decided', links: [{ kind: 'part', id: 'sr' }] }], ctx('ai', 'script', '2026-03-02', 'Assistent'))
  apply('setStatus', ['E2', 'inModel'], ctx('tool', 'script', '2026-03-04'))
  // E3: decided by a person in the window, later put into the model by a tool
  apply('addEntry', [{ kind: 'decision', statement: 'Fachboden geölt', links: [{ kind: 'part', id: 'fb' }] }], person('window'))
  apply('setStatus', ['E3', 'decided'], person('window', '2026-03-03'))
  apply('setStatus', ['E3', 'inModel'], ctx('tool', 'script', '2026-03-04'))

  const log = decisionsLogMarkdown(design, words(project), { provenance: true, name: NAME })
  const block = (id) => { const end = log.indexOf(`## E${Number(id.slice(1)) + 1} `); return log.slice(log.indexOf(`## ${id} `), end < 0 ? undefined : end) }
  assert.match(block('E1'), /- Entschieden: von Planerin \(Person\)\n- Ins Modell übernommen: von Assistent \(KI\) am 2026-03-03, per Skript\n- Eingetragen: von Planerin \(Person\) am 2026-03-02, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n/)
  assert.match(block('E2'), /- Entschieden: von Assistent \(KI\) am 2026-03-02, per Skript\n- Ins Modell übernommen: Werkzeug am 2026-03-04, per Skript\n/)
  assert.match(block('E3'), /- Entschieden: von Planerin \(Person\) am 2026-03-03, im Fenster\n- Ins Modell übernommen: Werkzeug am 2026-03-04, per Skript\n/)
  for (const id of ['E1', 'E3']) assert.doesNotMatch(block(id), /Entschieden: [^\n]*(KI|Werkzeug)/, `${id}: the actor of "in the model" never reads as the one who decided`)
  // without provenance: only the kind of actor, the same lines
  const plain = decisionsLogMarkdown(design, words(project), { provenance: false, name: NAME })
  assert.match(plain, /\*\*Sockel 100 mm hoch\*\*\n\n- Entschieden: Person\n- Ins Modell übernommen: KI, per Skript\n- Eingetragen: Person, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n/)
  assert.match(plain, /\*\*Rückwand 8 mm\*\*\n\n- Entschieden: KI, per Skript\n- Ins Modell übernommen: Werkzeug, per Skript\n/)
  assert.match(plain, /\*\*Fachboden geölt\*\*\n\n- Entschieden: Person, im Fenster\n- Ins Modell übernommen: Werkzeug, per Skript\n/)

  // the marks read the same: E1 and E3 are a person's, unsure only because a script changed them and no person has
  // confirmed that in the window (decision 0194); E2 is an AI's decision
  const reasons = designReport(design, project).entries.map((r) => [r.entry.id, r.reasons.filter((x) => x.kind === 'uncertain').map((x) => x.code)])
  assert.deepEqual(reasons, [['E1', ['viaScript']], ['E2', ['decidedBy']], ['E3', ['viaScript']]])
  const view = designView(design, project, { partIds: [] }, de, 'de')
  assert.deepEqual(view.inForce.entries.map((e) => [e.id, e.note]), [
    ['E1', 'per Skript eingetragen, im Fenster nicht bestätigt'], ['E2', 'von einer KI entschieden, nicht von einer Person'], ['E3', 'per Skript eingetragen, im Fenster nicht bestätigt']
  ])
  // once a person confirms E1 in the window, it is a person's decision with nothing against it
  apply('confirmInWindow', ['E1'], person('window', '2026-03-05'))
  assert.deepEqual(designReport(design, project).byId.get('E1').reasons.filter((x) => x.kind === 'uncertain'), [])
})

test('an entry\'s text cannot break the page: markup characters are escaped, a statement stays on one line', () => {
  const project = shelf()
  const design = model.applyDesignAction(model.emptyDesign(project.id), 'addEntry', [{ kind: 'finding', statement: 'Kante # 1 <b>fett</b>\n[x] _unten_' }], { project, at: '2026-03-02', agent: 'person' }).design
  const log = decisionsLogMarkdown(design, words(project), { provenance: true, name: NAME })
  assert.match(log, /\*\*Kante \\# 1 \\<b\\>fett\\<\/b\\> \\\[x\\\] \\_unten\\_\*\*/)
  assert.equal(decisionsLogMarkdown(model.emptyDesign(project.id), words(project), { provenance: true, name: NAME }).split('\n').at(-2), 'Die Eintragsdatei hat keine Einträge.')
})

// ── the export command (scripts/export-documents.mjs) ───────────────────────────

async function place(t) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-log-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const project = shelf()
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { dir, file, project, out: join(dir, 'unterlagen') }
}

test('the export command writes the log as decisions-log.md, by the builder the window calls, and names it in the manifest', async (t) => {
  const { dir, file, project, out } = await place(t)
  assert.equal(DECISIONS_LOG_FILE, 'decisions-log.md', 'the name AGENTS.md and projects/README.md promise')
  assert.ok(DOCUMENT_KINDS.includes('decisionsLog'))
  const design = entries(project)
  await writeFile(join(dir, NAME), designFileContent(design))
  const r = await exportDocuments(file, out, { only: ['decisionsLog'] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual((await readdir(out)).sort(), ['decisions-log.md', 'manifest.json'])
  const written = await readFile(join(out, 'decisions-log.md'), 'utf8')
  assert.equal(written, decisionsLogMarkdown(design, words(project), { provenance: true, name: NAME }), 'the builder\'s bytes')
  const manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.documents.map((d) => [d.file, d.document, d.format, d.release]), [['decisions-log.md', 'decisionsLog', 'md', null]], 'no workshop document: no release state')
  assert.equal(manifest.documents[0].sha256, sha(await readFile(join(out, 'decisions-log.md'))))
  assert.deepEqual(manifest.settings.decisionsLog, { provenance: true })
  assert.equal(manifest.design.state, 'loaded')
  // the entries file is read, never written
  assert.equal(await readFile(join(dir, NAME), 'utf8'), designFileContent(design))

  // without provenance, and in English, by the settings and the language given
  const plain = await exportDocuments(file, out, { only: ['decisionsLog'], lang: 'en', settings: { decisionsLog: { provenance: false } } })
  assert.equal(plain.ok, true, JSON.stringify(plain.error))
  assert.equal(await readFile(join(out, 'decisions-log.md'), 'utf8'), decisionsLogMarkdown(design, words(project, en, 'en'), { provenance: false, name: NAME }))
  assert.deepEqual(readDocumentSettings({ decisionsLog: { provenance: 'no', who: true } }, { updatedAt: '' }).problems.sort(),
    ['"decisionsLog.provenance" is true or false', 'unknown setting "decisionsLog.who"'])
})

test('without an entries file, or with one that has problems, the log is not written and the manifest says why', async (t) => {
  const { dir, file, project, out } = await place(t)
  const none = await exportDocuments(file, out, { only: ['decisionsLog', 'cutList'] })
  assert.equal(none.ok, true, JSON.stringify(none.error))
  let manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.ok(!manifest.documents.some((d) => d.document === 'decisionsLog'))
  assert.ok(manifest.notes.includes('decisionsLog: not written (no entries file beside the project)'), manifest.notes.join('; '))
  assert.ok(!(await readdir(out)).includes('decisions-log.md'))

  // a log written before goes when the entries file has a mistake: an old page would read as the current one
  await writeFile(join(dir, NAME), designFileContent(entries(project)))
  assert.equal((await exportDocuments(file, out, { only: ['decisionsLog', 'cutList'] })).ok, true)
  assert.ok((await readdir(out)).includes('decisions-log.md'))
  const bad = entries(project)
  bad.entries[0] = { ...bad.entries[0], status: 'decidd' }
  await writeFile(join(dir, NAME), designFileContent(bad))
  const again = await exportDocuments(file, out, { only: ['decisionsLog', 'cutList'] })
  assert.equal(again.ok, true, JSON.stringify(again.error))
  manifest = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))
  assert.ok(manifest.notes.includes(`decisionsLog: not written (${NAME} beside the project cannot be used (invalid))`), manifest.notes.join('; '))
  assert.ok(!(await readdir(out)).includes('decisions-log.md'))
  assert.deepEqual(again.removed, ['decisions-log.md'])
})

// ── in two languages (spec 13, decision 0423) ───────────────────────────────────

/** The five entries in a project whose texts are German, with E1's texts and the reason E2 was superseded translated into
 *  English by a script; E1's wording and source are quotes: their translations stand beside them */
function translated(project) {
  const script = { project, at: '2026-03-06', agent: 'ai', via: 'script' }
  let design = model.applyDesignAction(entries(project), 'translateEntry', ['E1', 'en', {
    statement: 'Sides of 18 mm multiplex', 'variants[0].text': 'Sides of chipboard', 'variants[0].reason': 'Edges visible',
    wording: 'Both sides of multiplex,\nvisibly *oiled*.', 'provenance.source': 'Workshop talk'
  }], script).design
  design = model.applyDesignAction(design, 'translateEntry', ['E2', 'en', { 'history[1].reason': 'recalculated' }], script).design
  return design
}

test('the log is built in the language chosen: every text in it, tagged where it has none, "†" where no person read it, the wording as said with its translation', () => {
  const project = shelf({ textLanguage: 'de' })
  const design = translated(project)
  const log = decisionsLogMarkdown(design, words(project, en, 'en'), { provenance: true, name: NAME })
  // the page says in which language its texts are, and what it prints otherwise
  assert.match(log, /The texts are in English\. Only in the other language, and so with its tag \(\[DE\], \[EN\]\): 5 texts\. Translated by a script or the assistant and not read by a person \(†\): 6 texts\./)
  const block = (id) => { const end = log.indexOf(`## E${Number(id.slice(1)) + 1} `); return log.slice(log.indexOf(`## ${id} `), end < 0 ? undefined : end) }
  assert.match(block('E1'), /^## E1 · Decision · decided\n\n\*\*Sides of 18 mm multiplex†\*\*\n/)
  // the door line says what was translated and not read; the door itself has not moved
  assert.match(block('E1'), /\n- Entered in the window; translated by a script, not read by a person\n/)
  assert.match(block('E1'), /- Considered: Sides of chipboard† \(rejected; Reason: Edges visible†\)/)
  // a quote stays as said, its translation beside it
  assert.match(block('E1'), /Source: Werkstattgespräch \(translation: Workshop talk†\)/)
  assert.match(block('E1'), /Wording:\n\n> Beide Seiten aus Multiplex,\n> sichtbar \\\*geölt\\\*\.\n\nTranslation of the wording:\n\n> Both sides of multiplex,\n> visibly \\\*oiled\\\*\.†\n/)
  // the reason of a status, translated; a text with none in English stands in German with its tag
  assert.match(block('E2'), /~~Fachboden 16 mm \\\[DE\\\]~~\n\n- Superseded by E3 \(Reason: recalculated†\)/)
  assert.match(block('E3'), /\*\*Fachboden 19 mm \\\[DE\\\]\*\*/)

  // in German the German texts, nothing marked, and the wording without a translation: it was said in German
  const de1 = decisionsLogMarkdown(design, words(project), { provenance: true, name: NAME })
  assert.match(de1, /Die Texte stehen auf Deutsch\.\n\n## E1 /)
  assert.match(de1, /\*\*Seiten aus 18 mm Multiplex\*\*\n\n/)
  assert.doesNotMatch(de1, /Workshop talk|Both sides|Übersetzung des Wortlauts|\[EN\]/)
  assert.match(de1, /\n- Im Fenster eingetragen\n/)

  // a person confirms E1's translations in the window: no "†", and the door line says no more than the door
  const read = model.applyDesignAction(design, 'confirmTranslation', ['E1', 'en'], { project, at: '2026-03-07', agent: 'person', by: 'Planerin', via: 'window' }).design
  const readLog = decisionsLogMarkdown(read, words(project, en, 'en'), { provenance: true, name: NAME })
  assert.match(readLog, /\*\*Sides of 18 mm multiplex\*\*\n\n/)
  assert.match(readLog, /\n- Entered in the window\n/)
  assert.match(readLog, /Translated by a script or the assistant and not read by a person \(†\): 1 texts\./, 'E2\'s reason is still a script\'s')

  // a project that states no language for its texts: the page as before, every text as written, no line about languages
  const bare = shelf()
  assert.equal(decisionsLogMarkdown(entries(bare), words(bare, en, 'en'), { provenance: true, name: NAME }).includes('The texts are in'), false)
})

test('without provenance the translations stay, with their marks, but those of the texts left out go with them', () => {
  const project = shelf({ textLanguage: 'de' })
  const design = translated(project)
  const bare = model.withoutProvenance(design)
  assert.deepEqual(Object.keys(bare.entries[0].translations.en).sort(), ['statement', 'variants[0].reason', 'variants[0].text'])
  assert.equal(bare.entries[0].translations.en.statement.unread, 'script', 'still not read by a person')
  assert.deepEqual(bare.entries[1].translations, design.entries[1].translations, 'the reason of a status is no provenance')
  // nothing of the left-out texts is published, in either language; the file reads as valid
  const text = JSON.stringify(bare)
  for (const left of ['Workshop talk', 'Both sides', 'Werkstattgespräch', 'geölt', 'oiled']) assert.ok(!text.includes(left), `without provenance the entries still hold ${left}`)
  assert.deepEqual(model.readDesign(JSON.parse(text)).problems, [])
  // a language left with nothing goes; one this build does not know stays as it is
  const quotesOnly = { ...design, entries: [{ ...design.entries[0], translations: { en: { wording: design.entries[0].translations.en.wording }, fr: { statement: { text: 'x', of: '' } } } }] }
  assert.deepEqual(model.withoutProvenance(quotesOnly).entries[0].translations, { fr: { statement: { text: 'x', of: '' } } })
  // done twice it is the same, and what an entry says and its door are as before
  assert.deepEqual(model.withoutProvenance(bare), bare)
  assert.deepEqual(bare.entries.map((e) => model.entryDoor(e)), design.entries.map((e) => model.entryDoor(e)))
  // the English page without provenance: the translations of what is kept, nothing of what is left out
  const log = decisionsLogMarkdown(design, words(project, en, 'en'), { provenance: false, name: NAME })
  assert.match(log, /\*\*Sides of 18 mm multiplex†\*\*/)
  assert.doesNotMatch(log, /Workshop talk|Both sides|Translation of the wording/)
})
