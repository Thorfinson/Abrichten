// The design module in the outputs and at the assembly steps (specs 06 item 5 and 09 parts 3 and 4, decision 0142):
//  - per part a check list from the requirements with a criterion that name it (met, not met, unknown) and what is not
//    OK yet about its entries, handed to the cut list and the shop drawings as their own type (utils/partNotes);
//    without the module the drawings are byte for byte as before;
//  - an entry that names an assembly step is checked as built after it: a part not installed then does not meet it,
//    a joint counts once both parts are in, "stands" reads the step's build state;
//  - the file format takes the step link and the criterion "stands", and nothing else new.
// Invented data: a shelf unit "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const model = await import('../../src/renderer/src/design/designModel.ts')
const { designReport } = await import('../../src/renderer/src/design/designChecks.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { partNotes, stepNoteLines } = await import('../../src/renderer/src/design/designOutputs.ts')
const { lineText } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { partNoteLines } = await import('../../src/renderer/src/utils/partNotes.ts')
const { shopDrawingsHtml } = await import('../../src/renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await import('../../src/renderer/src/utils/releaseText.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')

const de = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const board = (id, name, [x, y, z], [w, h, d], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', role: 'carcass', ...extra
})
const SCREWS = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
/** Musterregal: two sides, a bottom and a top screwed between them, a shelf 16 mm thick; built side + bottom, then the rest */
const shelf = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 1800, 300], { partNo: 1, grainDirection: 'height' }),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 1800, 300], { partNo: 2, grainDirection: 'height' }),
    board('bo', 'Boden', [18, 100, 0], [564, 18, 300], { partNo: 3, grainDirection: 'width' }),
    board('de', 'Deckel', [18, 1782, 0], [564, 18, 300], { partNo: 4, grainDirection: 'width' }),
    board('fb', 'Fachboden', [18, 900, 0], [564, 16, 280], { partNo: 5, grainDirection: 'width' })
  ], joints: [screw('bo', 'sl'), screw('bo', 'sr'), screw('de', 'sl'), screw('de', 'sr'), screw('fb', 'sl'), screw('fb', 'sr')] }],
  assemblySteps: [{ id: 's1', title: 'Seite und Boden', boardIds: ['sl', 'bo'] }, { id: 's2', title: 'Rest', boardIds: ['sr', 'de', 'fb'] }]
})
const words = (project) => ({ t: de, lang: 'de', unit: project.displayUnit, index: modelIndex(project) })
const add = (design, project, entry) => model.applyDesignAction(design, 'addEntry', [entry], { project, at: '2026-03-02', agent: 'person' }).design

test('a file takes the step link and the criterion "stands", nothing else new', () => {
  const ok = model.readDesign({ format: 'abrichten-entwurf', version: 1, entries: [{ id: 'E1', kind: 'requirement', statement: 'steht', status: 'decided',
    check: { kind: 'stands' }, links: [{ kind: 'step', id: 's2' }, { kind: 'part', id: 'bo' }] }] })
  assert.deepEqual(ok.problems, [])
  const bad = model.readDesign({ format: 'abrichten-entwurf', version: 1, entries: [{ id: 'E1', kind: 'requirement', statement: 'steht', status: 'decided',
    check: { kind: 'stands', min: 3 }, links: [{ kind: 'step', id: 's2', field: 'width' }] }] })
  assert.deepEqual(bad.problems.map((p) => p.field), ['field'])
  assert.deepEqual(bad.unknown, ['E1.check.min'])
})

test('per part a check list from the requirements, and what is not OK yet; in the shop drawings only when handed in', () => {
  const p = shelf()
  let d = model.emptyDesign(p.id)
  d = add(d, p, { kind: 'requirement', statement: 'Fachboden mindestens 18 mm', status: 'decided', check: { kind: 'dimension', field: 'thickness', min: 18 }, links: [{ kind: 'part', id: 'fb' }] })
  d = add(d, p, { kind: 'decision', statement: 'Fachboden fest verschraubt', links: [{ kind: 'part', id: 'fb' }] })
  const notes = partNotes(designReport(d, p), words(p))
  const fb = notes.get('fb')
  assert.deepEqual(fb.checks.map((c) => [c.entry, c.result, c.resultText]), [['E1', 'notMet', 'nicht erfüllt (16 mm)']])
  assert.deepEqual(fb.notOk.map((n) => n.text), ['ungeprüft: E1, E2'])
  assert.equal(notes.has('sl'), false, 'a part no entry names has no note')
  assert.deepEqual(partNoteLines(fb, { model: 'Modell', notOk: 'Nicht OK' }), [
    '☐ E1 Fachboden mindestens 18 mm – Modell: ✕ nicht erfüllt (16 mm)',
    'Nicht OK – ungeprüft: E1, E2'
  ])

  const ctx = { lang: 'de', t: de, workshop: workshopOutput(p, de, 'de'), release: releaseMarkOf(p, de, 'de') }
  const plain = shopDrawingsHtml(p, ctx)
  assert.doesNotMatch(plain, /data-design-note|Prüfliste/)
  const marked = shopDrawingsHtml(p, { ...ctx, notes: { notes } })
  assert.match(marked, /<div style="color:#b45309;text-align:left" data-design-note>☐ E1 Fachboden mindestens 18 mm – Modell: ✕ nicht erfüllt \(16 mm\)<\/div>/)
  assert.match(marked, /<th>Prüfliste \(Entwurf\)<\/th>/)
  // without notes, nothing but the date and the drawing differs: the same document as before
  const strip = (html) => html.replace(/\d{1,2}\.\d{1,2}\.\d{4}/g, '')
  assert.equal(strip(shopDrawingsHtml(p, { ...ctx, notes: undefined })), strip(plain))
  // the file has problems: said on top, no notes
  assert.match(shopDrawingsHtml(p, { ...ctx, notes: { notes: new Map(), problem: 'Die Eintragsdatei hat Fehler.' } }), /data-design-problem>Die Eintragsdatei hat Fehler\.<\/p>/)
})

test('an entry that names a step is checked as built after it', () => {
  const p = shelf()
  let d = model.emptyDesign(p.id)
  // after step 1 the bottom is in, the right side not yet: it tips with the left side (an L)
  d = add(d, p, { kind: 'requirement', statement: 'Boden steht nach Schritt 1', status: 'decided', check: { kind: 'stands' }, links: [{ kind: 'step', id: 's1' }, { kind: 'part', id: 'bo' }, { kind: 'part', id: 'sr' }] })
  d = add(d, p, { kind: 'requirement', statement: 'Boden steht nach Schritt 2', status: 'decided', check: { kind: 'stands' }, links: [{ kind: 'step', id: 's2' }, { kind: 'part', id: 'bo' }] })
  d = add(d, p, { kind: 'requirement', statement: 'Fachboden verschraubt nach Schritt 1', status: 'decided', check: { kind: 'jointType', type: 'screw' }, links: [{ kind: 'step', id: 's1' }, { kind: 'part', id: 'fb' }] })
  d = add(d, p, { kind: 'requirement', statement: 'Deckel verschraubt', status: 'decided', check: { kind: 'jointType', type: 'screw' }, links: [{ kind: 'part', id: 'de' }] })
  // a link is written only to a step that is there
  assert.throws(() => add(d, p, { kind: 'finding', statement: 'x', links: [{ kind: 'step', id: 'weg' }] }), /linkMissing/)
  const report = designReport(d, p)
  const r = (id) => report.byId.get(id).results.map((x) => [x.partId, x.step, x.result, x.why])
  assert.deepEqual(r('E1'), [['bo', 's1', 'notMet', 'needsSupport'], ['sr', 's1', 'notMet', 'notInstalled']])
  assert.deepEqual(r('E2'), [['bo', 's2', 'met', undefined]])
  assert.deepEqual(r('E3'), [['fb', 's1', 'notMet', 'notInstalled']])
  assert.deepEqual(r('E4'), [['de', undefined, 'met', undefined]], 'without a step: the finished piece')
  assert.deepEqual([...report.byStep.keys()].sort(), ['s1', 's2'])
  // in words, at the step: the entry, what it asks, the result on each part as built then
  // each a line with its state (utils/assemblyInstructions StepLine): not met is critical, the entry asks for attention
  const lines = stepNoteLines(report, 's1', words(p)).map((l) => [l.state, lineText(l, (id) => id)])
  assert.deepEqual(lines.slice(0, 3), [
    ['warning', 'E1 Boden steht nach Schritt 1 (Anforderung, entschieden)'],
    ['critical', 'steht ohne Hilfsstütze: Regal 3 Boden – nicht erfüllt (braucht eine Hilfsstütze oder ist nicht getragen)'],
    ['critical', 'steht ohne Hilfsstütze: Regal 2 Seite rechts – nicht erfüllt (dann noch nicht eingebaut)']
  ])
  // a step that is gone: the link is reported, the result unknown
  const gone = { ...p, assemblySteps: [p.assemblySteps[1]] }
  assert.deepEqual(designReport(d, gone).byId.get('E1').results.map((x) => [x.result, x.why]), [['unknown', 'stepMissing'], ['unknown', 'stepMissing']])
  assert.ok(designReport(d, gone).byId.get('E1').missing)
  // the step's parts change: the entry is to check, since what is built after it changed
  const moved = { ...p, assemblySteps: [{ ...p.assemblySteps[0], boardIds: ['sl', 'bo', 'sr'] }, { ...p.assemblySteps[1], boardIds: ['de', 'fb'] }] }
  const confirmed = model.applyDesignAction(d, 'confirm', ['E1'], { project: p, at: '2026-03-03', agent: 'person' }).design
  assert.deepEqual(designReport(confirmed, p).byId.get('E1').reasons.filter((x) => x.kind === 'outdated'), [])
  assert.deepEqual(designReport(confirmed, moved).byId.get('E1').reasons.filter((x) => x.kind === 'outdated').map((x) => [x.code, x.aspects]), [['changed', ['self']]])
})
