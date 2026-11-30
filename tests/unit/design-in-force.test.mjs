// The assistant always gets the decisions in force (decision 0193): every entry that is decided or in the model and
// not superseded, in short (id, kind, status, statement, reason), whatever is selected — a decision about the whole
// piece points at no part, so no selection brings it up. Known answers, on an invented shelf unit "Musterregal":
//  - an entry in force that is linked to no selected part is in the view, and in the assistant's context;
//  - a proposed entry is not in force; a superseded one is never listed as in force, and is named as not to be used
//    where the question reaches it;
//  - a decision an AI took is listed with that said;
//  - the budget is said, and what it cuts is named: how many, and which ids; nothing is cut silently;
//  - the entries around the selection, and without one the open and not-OK ones, stay as they were;
//  - the system prompt tells the assistant that a change against a decision in force is named as such, and that it
//    does not decide, in both languages; the script's --show prints the same view.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { editDesign, showDesign } = await import('../../scripts/edit-design.mjs')
const { translator } = await import('../../scripts/lib/app.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { designView, designViewText, IN_FORCE_BUDGET } = await import('../../src/renderer/src/design/designView.ts')
const { assistantRules } = await import('../../src/renderer/src/services/chat.ts')

const de = await translator('de')
const en = await translator('en')
const NAME = 'Musterregal.abrichten.entwurf.json'
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const shelf = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 3)
  ] }]
})

/**
 * E1 a decision about the whole piece, decided, pointing at no part; E2 a proposal on the left side; E3 a shelf
 * thickness, decided and then superseded by E4, which is in the model; E5 a decision an AI took; E6 a question.
 * The person writes in the window, the AI through a script.
 */
function entries(project) {
  let design = model.emptyDesign(project.id)
  const apply = (action, args, extra = {}) => { design = model.applyDesignAction(design, action, args, { project, at: '2026-03-02', agent: 'person', via: 'window', ...extra }).design }
  apply('addEntry', [{ kind: 'decision', statement: 'Alles sichtbare Holz\nist  Multiplex Birke', reason: 'Ein Material, eine Kante.', status: 'decided' }])
  apply('addEntry', [{ kind: 'decision', statement: 'Seite links 18 mm', links: [{ kind: 'part', id: 'sl' }], relations: [{ kind: 'concerns', to: 'E1' }] }])
  apply('addEntry', [{ kind: 'decision', statement: 'Fachboden 16 mm', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }])
  apply('addEntry', [{ kind: 'requirement', statement: 'Fachboden mindestens 18 mm', reason: 'Bücher sind schwer.', status: 'inModel',
    check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'fb' }] }])
  apply('supersede', ['E4', 'E3', 'nachgerechnet'])
  apply('addEntry', [{ kind: 'decision', statement: 'Rückwand entfällt', status: 'decided', relations: [{ kind: 'concerns', to: 'E1' }] }], { agent: 'ai', via: 'script' })
  apply('addEntry', [{ kind: 'question', statement: 'Sockel oder Füße?', relations: [{ kind: 'concerns', to: 'E1' }] }])
  for (const id of ['E2', 'E4']) apply('confirm', [id])
  return design
}

test('a decision in force reaches the view whatever is selected, also one that points at no part', () => {
  const project = shelf()
  const design = entries(project)
  // the right side is selected: no entry points at it
  const view = designView(design, project, { partIds: ['sr'] }, de, 'de')
  assert.deepEqual(view.entries, [], 'nothing around the selection')
  assert.deepEqual(view.inForce.entries, [
    { id: 'E1', kind: 'Entscheidung', status: 'entschieden', statement: 'Alles sichtbare Holz ist Multiplex Birke', reason: 'Ein Material, eine Kante.' },
    { id: 'E4', kind: 'Anforderung', status: 'im Modell', statement: 'Fachboden mindestens 18 mm', reason: 'Bücher sind schwer.' },
    { id: 'E5', kind: 'Entscheidung', status: 'entschieden', statement: 'Rückwand entfällt', note: 'von einer KI entschieden, nicht von einer Person' }
  ])
  assert.deepEqual([view.inForce.budget, view.inForce.cut, view.inForce.unknownDoor], [IN_FORCE_BUDGET, [], 0])
  // E2 (a proposal) and E6 (a question) are named nowhere, and that is said; E3 is superseded
  assert.deepEqual(view.leftOut, { superseded: 1, others: 2 })

  const text = designViewText(view, de, NAME)
  assert.equal(text.split('\n').slice(1, 6).join('\n'), [
    `Geltende Entscheidungen (entschieden oder im Modell, nicht abgelöst; kurz, höchstens ${IN_FORCE_BUDGET} Zeichen) – sie gelten für das ganze Stück, was auch immer ausgewählt ist:`,
    '- E1 [Entscheidung, entschieden] Alles sichtbare Holz ist Multiplex Birke – Grund: Ein Material, eine Kante.',
    '- E4 [Anforderung, im Modell] Fachboden mindestens 18 mm – Grund: Bücher sind schwer.',
    '- E5 [Entscheidung, entschieden] Rückwand entfällt (von einer KI entschieden, nicht von einer Person)',
    'Ausgewählt: Einträge um Regal 2 Seite rechts'
  ].join('\n'))
  assert.match(text, /Ausgelassen: 1 weitere abgelöste und 2 weitere Einträge\./)
  assert.doesNotMatch(text, /Wegen der Grenze/)
})

test('a proposed entry is not in force; a superseded one never appears as valid', () => {
  const project = shelf()
  const design = entries(project)
  for (const query of [{}, { partIds: ['fb'] }, { partIds: ['sl'] }, { topic: 'fachboden' }]) {
    const view = designView(design, project, query, de, 'de')
    assert.deepEqual(view.inForce.entries.map((e) => e.id), ['E1', 'E4', 'E5'], JSON.stringify(query))
    assert.ok(!view.entries.some((e) => e.id === 'E3'), 'the superseded entry is not shown as an entry')
  }
  // where the question reaches it, it is named as superseded, with what superseded it
  const around = designView(design, project, { partIds: ['fb'] }, de, 'de')
  assert.deepEqual(around.superseded, ['E3 (abgelöst durch E4)'])
  const text = designViewText(around, de, NAME)
  assert.match(text, /Abgelöst, nicht verwenden: E3 \(abgelöst durch E4\)/)
  assert.doesNotMatch(text, /Fachboden 16 mm/, 'its statement is not offered')
  // the entries around the selection stay as they were, with their detail
  assert.deepEqual(around.entries.map((e) => [e.id, e.path]), [['E4', 'betrifft Regal 3 Fachboden']])
  assert.deepEqual(around.entries[0].results, ['Regal 3 Fachboden: erfüllt (19 mm)'])
  // without a question: the open and not-OK ones, as before
  assert.deepEqual(designView(design, project, {}, de, 'de').entries.map((e) => e.id), ['E1', 'E5', 'E6'])
  // none in force is said, not left blank
  const none = designViewText(designView(model.emptyDesign(project.id), project, {}, en, 'en'), en, NAME)
  assert.match(none, /Decisions in force \(decided or in the model, not superseded; in short, at most 8000 characters\)[^\n]*\n\(no decisions in force\)\n/)
})

test('the budget is said, and what it cuts is named by id; nothing is cut silently', () => {
  const project = shelf()
  let design = model.emptyDesign(project.id)
  for (let i = 1; i <= 12; i++) {
    design = model.applyDesignAction(design, 'addEntry', [{ kind: 'decision', status: 'decided', statement: `Regel ${i}: ${'x'.repeat(i === 3 ? 400 : 40)}` }], { project, at: '2026-03-02', agent: 'person', via: 'window' }).design
  }
  const line = (i) => `- E${i} [Entscheidung, entschieden] Regel ${i}: ${'x'.repeat(40)}`.length + 1
  // room for five short lines: E3 is too long and is passed over, the ones after it that still fit are taken
  const budget = line(1) + line(2) + line(4) + line(5) + line(6)
  const view = designView(design, project, { partIds: ['sl'], inForceBudget: budget }, de, 'de')
  assert.deepEqual(view.inForce.entries.map((e) => e.id), ['E1', 'E2', 'E4', 'E5', 'E6'])
  assert.deepEqual(view.inForce.cut, ['E3', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12'])
  assert.equal(view.inForce.budget, budget)
  const text = designViewText(view, de, NAME)
  assert.match(text, new RegExp(`höchstens ${budget} Zeichen`))
  assert.match(text, /\nWegen der Grenze fehlen hier 7 geltende Einträge: E3, E7, E8, E9, E10, E11, E12\.\n/)
  const listed = text.split('\n').filter((l) => /^- E\d+ \[Entscheidung, entschieden\]/.test(l))
  assert.ok(listed.join('\n').length + 1 <= budget, 'the lines listed fit the budget')
  // every entry is either listed or named as cut, and the ones named nowhere are counted
  assert.equal(view.inForce.entries.length + view.inForce.cut.length, 12)
  assert.deepEqual(view.leftOut, { superseded: 0, others: 7 })
  // the usual budget takes them all
  assert.deepEqual(designView(design, project, { partIds: ['sl'] }, de, 'de').inForce.cut, [])
})

test('the assistant\'s context holds a decision in force that no selected part is linked to', async () => {
  const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
  const { designAiContext } = await import('../../src/renderer/src/design/designAi.ts')
  const project = shelf()
  useDesignStore.setState({ ...OFF, status: 'loaded', name: NAME, design: entries(project) })
  for (const selection of [[], ['sr'], ['sl', 'fb']]) {
    const context = designAiContext(project, selection, 'en')
    assert.match(context, /Decisions in force \(decided or in the model, not superseded; in short, at most 8000 characters\) – they hold for the whole piece, whatever is selected:\n- E1 \[Decision, decided\] Alles sichtbare Holz ist Multiplex Birke – Reason: Ein Material, eine Kante\.\n/, selection.join(','))
    assert.match(context, /- E5 \[Decision, decided\] Rückwand entfällt \(decided by an AI, not by a person\)\n/)
    assert.doesNotMatch(context, /Fachboden 16 mm/, 'the superseded statement is never offered')
  }
  // without an entries file the context is as without the module
  useDesignStore.setState({ ...OFF })
  assert.equal(designAiContext(project, ['sr'], 'en'), '')
})

test('the system prompt says that a change against a decision in force is named, and that the assistant does not decide', () => {
  // the rules are written once, in English, for the model (spec 11 part 2, decision 0359): the same for a German and
  // an English project but for the language the person is answered in
  const project = shelf()
  for (const lang of ['de', 'en']) {
    const rules = assistantRules(project, lang)
    assert.match(rules, /1\. \*\*You decide nothing\.\*\* The person decides, confirms, accepts and releases/)
    assert.match(rules, /6\. \*\*Decisions in force\*\* \(listed below when the project has entries\) hold for the whole piece, also for parts that are not selected\./)
    assert.match(rules, /If a suggestion of yours goes against one of them, say so first and name its id \(for example "this goes against E7"\), before you propose anything\./)
    assert.match(rules, /Only the person changes a decision, by superseding it with a new one\./)
  }
  assert.match(assistantRules(project, 'de'), /Answer in German, unless the person writes in another language\.$/)
  assert.match(assistantRules(project, 'en'), /Answer in English, unless the person writes in another language\.$/)
  // the view names its heading in the window's language; the rule says "decisions in force", which is what both mean
  assert.ok(de('design.ai.inForceHead', { budget: 1 }).startsWith('Geltende Entscheidungen'))
  assert.ok(en('design.ai.inForceHead', { budget: 1 }).startsWith('Decisions in force'))
  // an empty project gets the rule too
  assert.match(assistantRules(validateProject({ id: 'leer', name: 'Leer', assemblies: [] }), 'en'), /You decide nothing/)
})

test('the script\'s --show prints the decisions in force too', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-in-force-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(shelf()))
  const r = await editDesign(file, { expectedSha256: null, agent: 'person', by: 'Planerin', at: '2026-03-02', actions: [
    { action: 'addEntry', args: [{ kind: 'decision', statement: 'Alles sichtbare Holz ist Multiplex Birke', reason: 'Ein Material, eine Kante.', status: 'decided' }] },
    { action: 'addEntry', args: [{ kind: 'decision', statement: 'Seite links 18 mm', links: [{ kind: 'part', id: 'sl' }] }] }
  ] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const shown = await showDesign(file, { partIds: ['sl'] })
  assert.deepEqual(shown.view.inForce.entries.map((e) => e.id), ['E1'])
  assert.deepEqual(shown.view.entries.map((e) => e.id), ['E2'])
  // written through the script in a person's name: listed, and said so (decision 0194)
  assert.match(shown.text, /\n- E1 \[Entscheidung, entschieden\] Alles sichtbare Holz ist Multiplex Birke – Grund: Ein Material, eine Kante\. \(per Skript eingetragen, im Fenster nicht bestätigt\)\n/)
})
