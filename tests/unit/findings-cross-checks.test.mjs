// The cross-checks of the outputs in the one list of findings (decisions 0172, 0180, 0182). The checks are
// utils/outputCrossCheck crossCheckOutputs; components/findings/crossCheckSource is the one reading of them for the list
// of findings and the manufacturing workspace. Before, that reading looked for a module the build did not have and
// answered "not there", so a difference between two outputs never became a finding.
// Known answers, on an invented shelf unit "Musterregal":
//  - as the app makes its outputs they agree: every check is one item "ok", the list holds no cross-check finding, and
//    the check is neither pending nor absent;
//  - an output that drifts (a stood-in DXF with a part 5 mm wider and a drilling missing) is a critical finding per
//    difference, in the report's own words, with the part it names, and its detail is the cross-checks;
//  - a check that fails is "not known" with what it says, never "they agree"; not handed over it is pending.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { crossCheckOutputs, crossCheckLines } = await app('renderer/src/utils/outputCrossCheck.ts')
const { dxfDocument } = await app('renderer/src/utils/dxfDocument.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { readCrossChecks, crossCheckFindings } = await app('renderer/src/components/findings/crossCheckSource.ts')
const t = await translator('de')

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const musterregal = () => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, boards: [
    board('sl', 'Seite links', 19, 720, 400, [0, 0, 0]),
    board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0]),
    board('bo', 'Boden', 562, 19, 400, [19, 0, 0]),
    board('tu', 'Tür', 600, 720, 19, [0, 0, 400], { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }] })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] },
    { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [{ id: 'f2', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
  ] }]
})
const words = { t, lang: 'de', unit: 'mm', part: (id) => id }
/** A DXF that has the floor 5 mm wider and lost the door's first hinge cup */
const driftingDxf = (project, ctx) => {
  const lines = dxfDocument(project, ctx).replace('Regal 3  Boden  562x400x19mm', 'Regal 3  Boden  567x400x19mm').split('\n')
  const at = lines.findIndex((l, i) => l === 'CIRCLE' && lines[i + 1] === '8' && lines[i + 2].startsWith('DRILL') && lines[i + 10] === '17.500')
  assert.ok(at > 0, 'the hinge cup is in the DXF')
  lines.splice(at - 1, 12)
  return lines.join('\n')
}
const drifting = (p, tt, lang) => crossCheckOutputs(p, tt, lang, undefined, { dxfDocument: driftingDxf })

test('the outputs as the app makes them: every check agrees, and the list of findings has no cross-check finding', () => {
  const p = musterregal()
  const items = readCrossChecks(p, t, 'de')
  const report = crossCheckOutputs(p, t, 'de')
  assert.equal(report.differences, 0)
  assert.equal(items.length, report.checks.length, 'one item per check')
  assert.ok(items.length >= 8, 'the reading is not blind: the checks are there')
  assert.deepEqual([...new Set(items.map((i) => i.state))], ['ok'])
  // each in the report's own words
  assert.equal(items[0].text, crossCheckLines(report, t)[0])
  const list = collectFindings(p, words, { statics: null, drillings: null, crossChecks: items })
  assert.deepEqual(list.findings.filter((f) => f.kind === 'crossCheck'), [])
  assert.ok(!list.pending.includes('crossCheck') && !list.absent.includes('crossCheck'), 'worked out and there')
})

test('an output that drifts is a critical finding per difference, with the part and both values', () => {
  const p = musterregal()
  const items = readCrossChecks(p, t, 'de', drifting)
  const differs = items.filter((i) => i.state === 'differs')
  assert.equal(differs.length, 2)
  const list = collectFindings(p, words, { statics: null, drillings: null, crossChecks: items })
  const found = list.findings.filter((f) => f.kind === 'crossCheck')
  assert.equal(found.length, 2, 'the checks that agree are no findings')
  for (const f of found) {
    assert.equal(f.severity, 'critical')
    assert.deepEqual(f.detail, { view: 'crossChecks' })
  }
  // the floor: the cut list's size and the DXF's, and the part by its id (the report names it by label and name)
  const size = found.find((f) => f.partIds[0] === 'bo')
  assert.ok(size, found.map((f) => f.text).join('\n'))
  assert.equal(size.text, 'Regal 3 Boden: Zuschnittliste 562 × 400 × 19, DXF 567 × 400 × 19')
  // the door: a drilling of the drilling list that the DXF does not draw
  const hole = found.find((f) => f.partIds[0] === 'tu')
  assert.match(hole.text, /^Regal 4 Tür: Bohrliste \d+, DXF \d+$/)
  // worst first: a difference between two outputs stands before the draft of the release
  assert.equal(list.findings[0].severity, 'critical')
  // the same words as the report of the file checks and of scripts/check-project.mjs
  const lines = crossCheckLines(drifting(p, t, 'de'), t).map((l) => l.trim())
  for (const f of found) assert.ok(lines.includes(f.text), f.text)
  // a key that stays the same while the difference does
  assert.deepEqual(readCrossChecks(p, t, 'de', drifting).map((i) => i.key), items.map((i) => i.key))
  assert.equal(new Set(items.map((i) => i.key)).size, items.length)
})

test('a difference that names no single part (a group, a label two parts share) carries no part', () => {
  const p = musterregal()
  const report = { settings: crossCheckOutputs(p, t, 'de').settings, differences: 2, checks: [
    { id: 'sheets', a: 'nesting', b: 'orderList', compared: 1, differences: [{ what: 'count', part: 'Spanplatte 19 mm', expected: '2', found: '1' }] },
    { id: 'parts', a: 'cutList', b: 'nesting', compared: 4, differences: [{ what: 'missing', part: 'Regal 1 Seite links', expected: '720 × 400 × 19' }] }
  ] }
  const items = crossCheckFindings(report, p, t)
  assert.deepEqual(items.map((i) => [i.state, i.partIds]), [['differs', []], ['differs', ['sl']]])
  assert.match(items[0].text, /^Spanplatte 19 mm: Plattenzuschnitt 2, Bestellliste 1$/)
})

test('a check that fails is not known, never "they agree"; not handed over it is pending, not made it is absent', () => {
  const p = musterregal()
  const failed = readCrossChecks(p, t, 'de', () => { throw new Error('kaputt') })
  assert.deepEqual(failed.map((i) => i.state), ['unknown'])
  assert.match(failed[0].text, /kaputt/)
  const list = collectFindings(p, words, { statics: null, drillings: null, crossChecks: failed })
  assert.equal(list.findings.find((f) => f.kind === 'crossCheck').severity, 'unknown')
  assert.ok(collectFindings(p, words, { statics: null, drillings: null }).pending.includes('crossCheck'))
  assert.ok(collectFindings(p, words, { statics: null, drillings: null, crossChecks: null }).absent.includes('crossCheck'))
})
