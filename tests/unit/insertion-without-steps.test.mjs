// "Can it be put in?" for a project without planned steps (backlog, utils/insertionSuggested). Before, the insertion
// paths asked only the parts of planned steps, so a project without steps got no word about a part that cannot be put
// in. Now the suggested order (bottom-up along what carries what) is asked instead. Known answers on an invented
// "Musterregal": a box closed on every side with a shelf screwed between its sides.
//  - no steps planned: the suggested order is the one the assembly workspace suggests, and it reads the insertion check
//    itself (decision 0214): the shelf goes in before the lid that would close its way, and nothing is said. (Before
//    the suggestion read that check, the shelf came last and was blocked; this test pinned that.)
//  - a part that is blocked along the order handed in: the list of findings says so as a warning (a hint, there is no
//    plan yet), names the parts, and points to planning;
//  - the same box without its front: the shelf goes in from the front, nothing is said;
//  - with planned steps the answer is null: the insertion paths judge the plan, and the hint is not given twice;
//  - the same model gives the same answer; the project is not changed (no steps are written);
//  - the export command's findings document holds the hint.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { insertionBySuggestedOrder } = await app('renderer/src/utils/insertionSuggested.ts')
const { insertionPaths } = await app('renderer/src/utils/insertionPaths.ts')
const { suggestSteps } = await app('renderer/src/utils/assemblySteps.ts')
const { findingSources } = await app('renderer/src/utils/findingsDocument.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { findingsOfProject, findingWords, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const t = await translator('de')

const board = (id, name, w, h, d, [x, y, z], extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const screw = (id, a, b) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })
const box = ({ front = true, steps } = {}) => validateProject({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [
    board('boden', 'Boden', 600, 18, 300, [0, 0, 0], { role: 'carcass', partNo: 1 }), board('links', 'Seite links', 18, 400, 300, [0, 18, 0], { role: 'carcass', partNo: 2 }),
    board('rechts', 'Seite rechts', 18, 400, 300, [582, 18, 0], { role: 'carcass', partNo: 3 }), board('deckel', 'Deckel', 600, 18, 300, [0, 418, 0], { role: 'carcass', partNo: 4 }),
    board('rueck', 'Rückwand', 600, 436, 8, [0, 0, -8], { role: 'back', partNo: 5 }),
    ...(front ? [board('front', 'Front', 600, 436, 18, [0, 0, 300], { role: 'carcass', partNo: 6 })] : []),
    board('fach', 'Fachboden', 564, 18, 280, [18, 200, 10], { partNo: 7 })
  ], joints: [
    screw('1', 'links', 'boden'), screw('2', 'rechts', 'boden'), screw('3', 'deckel', 'links'), screw('4', 'deckel', 'rechts'), screw('5', 'fach', 'links'), screw('6', 'fach', 'rechts'),
    screw('8', 'rueck', 'boden'), ...(front ? [screw('7', 'front', 'boden')] : [])
  ] }],
  ...(steps ? { assemblySteps: steps } : {})
})

/** The order with the shelf last: what the suggestion gave before it read the insertion check, and what a plan may say */
const SHELF_LAST = [{ id: 's1', title: 'Korpus', boardIds: ['boden', 'links', 'rechts', 'deckel', 'rueck', 'front'] }, { id: 's2', title: 'Fach', boardIds: ['fach'] }]
/** What the insertion check says of the shelf put in last: blocked, closed by the top, the sides, the back and the front */
const shelfLast = (p) => insertionPaths({ ...p, assemblySteps: SHELF_LAST }).filter((x) => x.state !== 'free')

test('no steps planned: the suggested order is asked, and it puts the shelf in before the lid closes the box', () => {
  const p = box()
  const before = JSON.stringify(p)
  const r = insertionBySuggestedOrder(p)
  // one suggestion for the hint and the assembly workspace: the order asked is what "suggest" gives, with its defaults
  assert.deepEqual(r.steps.map((s) => s.boardIds), suggestSteps(p, () => '').map((s) => s.boardIds))
  const at = (id) => r.steps.findIndex((s) => s.boardIds.includes(id))
  assert.ok(at('fach') > Math.max(at('links'), at('rechts')), 'the shelf is carried by the sides: after them')
  // the way that would close last is kept open: the shelf comes in from the back, before the back panel (decision 0214).
  // The bottom stands on the floor and needs neither the back panel nor the front before it (decision 0336), so the
  // back panel can wait
  assert.ok(at('fach') < at('rueck'), 'and before the back panel, which would close its last way')
  assert.deepEqual(r.problems, [], 'so nothing is said')
  // put in last it is blocked, closed on every side it could come from: what a plan would be told
  assert.deepEqual(shelfLast(p).map((x) => [x.id, x.state]), [['fach', 'blocked']])
  assert.deepEqual([...shelfLast(p)[0].closedBy].sort(), ['deckel', 'front', 'links', 'rechts', 'rueck'])
  assert.deepEqual(insertionBySuggestedOrder(p), r, 'the same model, the same answer')
  assert.equal(JSON.stringify(p), before, 'nothing is planned by asking')
  assert.equal(p.assemblySteps, undefined)
})

test('the list of findings says it as a warning and points to planning the steps', () => {
  const p = box()
  const words = findingWords(p, t, 'de')
  // a part blocked along the order that was asked (here: the shelf last)
  const said = collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, steps: null, suggested: shelfLast(p) })
    .findings.filter((f) => f.kind === 'insertion')
  assert.deepEqual(said.map((f) => [f.key, f.severity, f.partIds, f.step, f.detail]), [['insertion:suggested:fach', 'warning', ['fach'], undefined, { view: 'card' }]])
  // judged along an order the app assumed: unsure, said beside the severity (decision 0216)
  assert.equal(said[0].certainty, 'unsure')
  assert.equal(said[0].text, 'Regal 7 Fachboden hat in der vorgeschlagenen Reihenfolge keinen geraden Weg hinein: Regal 2 Seite links, Regal 3 Seite rechts, Regal 4 Deckel, Regal 5 Rückwand, Regal 6 Front schließen jeden. '
    + 'Kippen ist nicht geprüft. Es sind noch keine Schritte geplant; im Arbeitsbereich Montage planen, um zu sehen, wo das Teil früher hineinmuss.')
  // not asked: no finding, and the check is named as not worked out — never read as "every part goes in"
  const notAsked = collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, steps: null })
  assert.deepEqual(notAsked.findings.filter((f) => f.kind === 'insertion'), [])
  assert.deepEqual(notAsked.pending, ['insertion'])
  // asked, with or without a finding: nothing is pending
  assert.deepEqual(collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, steps: null, suggested: insertionBySuggestedOrder(p).problems }).pending, [])
  assert.deepEqual(collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, steps: null, suggested: null }).pending, [])
  // the document of the export set asks: it hands on what the suggested order says (here nothing), so the check is
  // neither pending nor a finding
  assert.deepEqual(findingSources(p, t, 'de', DEFAULT_FINDINGS_SETTINGS, null).suggested, insertionBySuggestedOrder(p).problems)
  const list = findingsOfProject(p, t, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  assert.ok(!list.pending.includes('insertion'))
  assert.equal(list.findings.some((f) => f.kind === 'insertion'), false)
})

test('an open box: the shelf goes in from the front, and nothing is said', () => {
  const p = box({ front: false })
  assert.deepEqual(insertionBySuggestedOrder(p).problems, [])
  assert.equal(findingsOfProject(p, t, 'de', DEFAULT_FINDINGS_SETTINGS, null).findings.some((f) => f.kind === 'insertion'), false)
})

test('with planned steps the plan is judged, and the hint is not given', () => {
  const steps = [{ id: 's1', title: 'Korpus', boardIds: ['boden', 'links', 'rechts', 'deckel', 'rueck', 'front'] }, { id: 's2', title: 'Fach', boardIds: ['fach'] }]
  const p = box({ steps })
  assert.equal(insertionBySuggestedOrder(p), null)
  const insertion = findingsOfProject(p, t, 'de', DEFAULT_FINDINGS_SETTINGS, null).findings.filter((f) => f.kind === 'insertion')
  assert.deepEqual(insertion.map((f) => [f.key, f.severity, f.step]), [['insertion:fach', 'critical', 1]], 'the plan\'s own finding, once')
  // a hint handed in although steps are planned is not shown beside the plan's finding
  const words = findingWords(p, t, 'de')
  const both = collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, steps: null, suggested: shelfLast(box()) })
  assert.equal(both.findings.some((f) => f.key.startsWith('insertion:suggested')), false)
})
