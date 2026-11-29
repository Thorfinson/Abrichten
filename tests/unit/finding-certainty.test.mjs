// Guards that a finding says how sure it is apart from how bad it is (utils/findings Certainty, decision 0216), and the
// number it is about in words (findingValueText). Before, the two were one scale: a part the statics rates as
// overloaded while doubting its own numbers was "critical" like any other, and only a result without a rating showed
// the doubt, as the severity "unknown". Now the severity is the result's and the doubt stands beside it: decided,
// unsure (the check doubts its numbers, or judges by a guide value) or open (it could not decide).
// Invented data: a shelf unit "Regal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const { collectFindings, filterFindings, findingCounts, findingValueText, findingsPrintHtml, CERTAINTIES } = await import('../../src/renderer/src/utils/findings.ts')
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const joint = (a, b, type, fasteners = []) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const project = (boards, joints = [], extra = {}) => validateProject({ id: 'p', name: 'Regal', displayUnit: 'mm', language: 'de',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }], ...extra })
const words = (lang = 'de') => ({ t: translateFrom(lang === 'de' ? deWords : enWords), lang, unit: 'mm', part: (id) => id })
const statics = (p) => { const { boards, options } = staticInputs(p); return simulateStatics(boards, { ...options, payloadKg: 0 }) }
const NONE = { statics: null, drillings: null, crossChecks: null }

// two sides and a thin top that lies on them in an elastic bed: what rests on a bed, the statics rates and doubts
const onBed = (loadKg) => project(
  [board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]), board('platte', 600, 12, 300, [0, 700, 0], { loadKg })],
  [joint('platte', 'sl', 'bed'), joint('platte', 'sr', 'bed')])

test('a result the statics doubts keeps its severity and says the doubt beside it', () => {
  const heavy = onBed(400)
  const list = collectFindings(heavy, words(), { ...NONE, statics: statics(heavy) })
  const top = list.findings.find((f) => f.key === 'statics:platte')
  assert.equal(top.severity, 'critical', 'overloaded is critical, however sure')
  assert.equal(top.certainty, 'unsure')
  assert.ok(top.value > 100)
  // lightly loaded, the same doubt has no rating to stand beside: unknown as before, and unsure, not open
  const light = onBed(5)
  const calm = collectFindings(light, words(), { ...NONE, statics: statics(light) }).findings.find((f) => f.key === 'statics:platte')
  assert.deepEqual([calm.severity, calm.certainty], ['unknown', 'unsure'])
  // what the check does not make is open; what it decides from the model is decided
  const racking = list.findings.find((f) => f.key.startsWith('racking:'))
  assert.deepEqual([racking.severity, racking.certainty], ['notChecked', 'open'])
  assert.ok(list.findings.every((f) => CERTAINTIES.includes(f.certainty)), 'every finding says how sure it is')
})

test('a collision is decided, a way that may be blocked is open, a fastener out of reach of the assumed tool is unsure', () => {
  // a shelf 8 mm into the left side: a collision
  const hit = project([board('sl', 18, 700, 300, [0, 0, 0]), board('fb', 564, 18, 300, [10, 300, 0])])
  const collision = collectFindings(hit, words(), NONE).findings.find((f) => f.kind === 'collision')
  assert.deepEqual([collision.severity, collision.certainty], ['critical', 'decided'])
  // a screw whose tool path a part of an earlier step crosses: critical for the tool the check assumes, a guide value
  const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
  const units = project(
    [board('neighbour', 18, 720, 300, [-118, 0, 0]), board('side', 18, 720, 300, [0, 0, 0]), board('bottom', 564, 18, 300, [18, 0, 0])],
    [joint('bottom', 'side', 'screw', screws)],
    { assemblySteps: [{ id: 's0', title: 'Nachbar', boardIds: ['neighbour'] }, { id: 's1', title: 'Regal', boardIds: ['side', 'bottom'] }] })
  const steps = { states: [], insertion: insertionPaths(units), reach: reachProblems(units) }
  const reach = collectFindings(units, words(), { ...NONE, steps }).findings.find((f) => f.kind === 'reach')
  assert.deepEqual([reach.severity, reach.certainty, reach.value], ['critical', 'unsure', 3])
  // a part turned at an angle in the way: whether the part behind it can be put in is not known — open
  const turned = project(
    [board('schraeg', 600, 18, 300, [0, 400, 0], { rotation: { x: 0, y: 0, z: 20 } }), board('unten', 300, 18, 300, [150, 100, 0])],
    [], { assemblySteps: [{ id: 's0', title: 'Schräg', boardIds: ['schraeg'] }, { id: 's1', title: 'Unten', boardIds: ['unten'] }] })
  const open = collectFindings(turned, words(), { ...NONE, steps: { states: [], insertion: insertionPaths(turned), reach: [] } }).findings.filter((f) => f.kind === 'insertion')
  for (const f of open) assert.deepEqual([f.severity, f.certainty], ['unknown', 'open'])
})

test('the list filters by how sure, the print says it beside the severity, and the counts by severity stay', () => {
  const heavy = onBed(400)
  const list = collectFindings(heavy, words(), { ...NONE, statics: statics(heavy) })
  const unsure = filterFindings(list.findings, { certainties: ['unsure'] })
  assert.deepEqual(unsure.map((f) => f.key), ['statics:platte'])
  assert.equal(filterFindings(list.findings, { certainties: [] }).length, list.findings.length, 'no choice lets all through')
  // the severity counts are those of the checks' results: the doubt moves nothing between them
  assert.equal(findingCounts(list.findings).critical, list.findings.filter((f) => f.severity === 'critical').length)
  const html = findingsPrintHtml('Regal', list, list.findings, words())
  assert.match(html, /<tr data-severity="critical"><td [^>]*>kritisch <span data-certainty="unsure"[^>]*>\(unsicher\)<\/span><\/td>/)
  assert.equal((html.match(/data-certainty="unsure"/g) ?? []).length, 1, 'only where the check says so')
})

test('the number a finding is about, in words: utilisation, depth of an overlap, pieces out of reach', () => {
  for (const lang of ['de', 'en']) {
    const w = words(lang)
    assert.match(findingValueText({ kind: 'statics', value: 181 }, w), /181 %/)
    assert.match(findingValueText({ kind: 'collision', value: 8 }, w), /8 mm/)
    assert.match(findingValueText({ kind: 'reach', value: 3 }, w), /^3 /)
    assert.equal(findingValueText({ kind: 'reach', value: 1 }, w), lang === 'de' ? '1 × nicht erreichbar' : '1 × out of reach')
    assert.equal(findingValueText({ kind: 'room' }, w), undefined, 'a finding without a number says none')
    assert.equal(findingValueText({ kind: 'room', value: 4 }, w), undefined, 'nor one whose number has no words')
  }
})

test('the findings the model, the output and the design module added say how sure they are', () => {
  // the model: plates marked as one piece that are of two materials, and a film-faced board with open cut edges — decided from the model
  const p = project([
    board('winkel', 40, 4, 400, [0, 0, 0]), board('schenkel', 4, 40, 400, [0, 4, 0], { pieceOf: 'winkel', materialId: 'spanplatte' }),
    board('seite', 18, 700, 300, [200, 0, 0], { finish: { kind: 'filmFaced' } })
  ])
  const model = collectFindings(p, words(), NONE).findings
  const piece = model.find((f) => f.key.startsWith('piece:'))
  assert.deepEqual([piece.severity, piece.certainty], ['warning', 'decided'])
  const edges = model.find((f) => f.key === 'openEdges:seite')
  assert.deepEqual([edges.severity, edges.certainty], ['warning', 'decided'])
  // the output: a part blocked along the suggested order is a hint (unsure); one whose way is not known is open
  const way = (state) => ({ state, by: [] })
  const ways = Object.fromEntries(['front', 'top', 'left', 'right', 'back'].map((k) => [k, way('blocked')]))
  const hint = (state) => collectFindings(p, words(), { ...NONE, suggested: [{ id: 'seite', step: 1, state, ways, closedBy: ['winkel'] }] }).findings.find((f) => f.key === 'insertion:suggested:seite')
  assert.deepEqual([hint('blocked').severity, hint('blocked').certainty], ['warning', 'unsure'])
  assert.deepEqual([hint('unknown').severity, hint('unknown').certainty], ['unknown', 'open'])
  // the design module: an entry of the kind "uncertain" (as one a script entered and nobody confirmed) is unsure
  const entry = (kinds) => collectFindings(p, words(), { ...NONE, design: [{ entryId: 'E1', kinds, partIds: ['seite'], text: 'E1: Seite 18 mm' }] }).findings.find((f) => f.key === 'design:E1')
  assert.equal(entry(['uncertain']).certainty, 'unsure')
  assert.equal(entry(['unchecked']).certainty === 'unsure', false)
  // and every finding of the list has one of the three
  assert.ok(model.every((f) => CERTAINTIES.includes(f.certainty)))
})
