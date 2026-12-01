// The manufacturing workspace's "Findings for the workshop" is a component of its own
// (components/manufacturing/WorkshopFindings.tsx), with the rule of which findings concern the workshop beside it
// (workshopKinds.ts), so how the findings are listed can be reworked without touching the workspace's layout
// (ManufacturingWorkspace.tsx: the band, the release card, the index of the outputs, the cross-checks).
//
// The section showed the first eight findings, each as its whole sentence, and "and N more" (decision 0182). Now the
// findings stand under the output they concern, in the order of the column's outputs, each group with its counts and
// folded but for the worst while it is short; a finding is the one-line row of the list of findings; nothing is left
// out (decision 0335). One table says which kinds concern which output: the counts beside the outputs and the groups
// read it. Invented findings; how it behaves in the window: tests/e2e/275-findings-column-and-card.spec.ts and
// 136-manufacturing.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { WORKSHOP_KINDS, OUTPUT_KINDS, GROUP_OPEN_MAX, outputKinds, workshopFindings, workshopGroups, openGroupAt } = await app('renderer/src/components/manufacturing/workshopKinds.ts')
const { WORKSHOP_OUTPUTS } = await app('renderer/src/components/manufacturing/workshopOutputs.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const finding = (key, kind, severity, partIds = []) => ({ key, kind, severity, text: key, partIds, detail: { view: 'card' } })
const keys = (list) => list.map((f) => f.key)

test('the workshop\'s findings: its kinds, what needs attention, in the list\'s order', () => {
  assert.deepEqual([...WORKSHOP_KINDS], ['collision', 'drilling', 'fastenerBody', 'machining', 'cutout', 'glue', 'keyDimension', 'installation', 'release', 'crossCheck'])
  const all = [
    finding('a', 'statics', 'critical'), finding('b', 'collision', 'critical'), finding('c', 'drilling', 'warning'), finding('d', 'keyDimension', 'unknown'),
    finding('e', 'release', 'info'), finding('f', 'room', 'warning'), finding('g', 'crossCheck', 'critical'), finding('h', 'machining', 'notChecked')
  ]
  // not the statics' or the room's; not what is only for the record (a draft is "info"); the order kept (worst first)
  assert.deepEqual(workshopFindings(all).map((f) => f.key), ['b', 'c', 'd', 'g', 'h'])
  assert.deepEqual(workshopFindings(undefined), [], 'no list yet: none to count — the section says it is pending')
})

test('one table says which kinds of findings concern which output, and every kind of the workshop has its place', () => {
  assert.deepEqual(OUTPUT_KINDS.map((o) => [o.id, [...o.kinds]]), [
    ['cutList', ['cutout', 'machining', 'glue']], ['drilling', ['drilling', 'fastenerBody']], ['drawings', ['keyDimension']], ['keyDims', ['keyDimension']]
  ])
  assert.deepEqual([...outputKinds('cutList')], ['cutout', 'machining', 'glue'])
  assert.deepEqual([...outputKinds('nesting')], [], 'an output no finding concerns')
  for (const o of OUTPUT_KINDS) for (const k of o.kinds) assert.ok(WORKSHOP_KINDS.includes(k), `${k} of ${o.id} is a kind the workshop acts on`)
})

test('the findings stand under the output they concern, in the outputs\' order; what concerns no single output under its check', () => {
  const list = [
    finding('k1', 'keyDimension', 'critical'), finding('x1', 'collision', 'critical', ['musterseite', 'musterboden']), finding('q1', 'crossCheck', 'critical'),
    finding('d1', 'drilling', 'warning', ['musterseite', 'musterboden']), finding('d2', 'drilling', 'warning', ['musterseite']), finding('d3', 'drilling', 'warning', ['musterboden']),
    finding('m1', 'machining', 'warning', ['musterboden']), finding('c1', 'cutout', 'warning', ['musterboden']), finding('i1', 'installation', 'warning', ['mustergerät']),
    finding('g1', 'glue', 'warning', ['musterseite'])
  ]
  const groups = workshopGroups(list)
  assert.deepEqual(groups.map((g) => [g.id, keys(g.findings), g.worst]), [
    ['out:cutList', ['m1', 'c1', 'g1'], 'warning'],
    ['out:drilling', ['d1', 'd2', 'd3'], 'warning'],
    // a key dimension is on the shop drawings and in the list of key dimensions: its finding stands under both
    ['out:drawings', ['k1'], 'critical'],
    ['out:keyDims', ['k1'], 'critical'],
    ['check:collision', ['x1'], 'critical'],
    ['check:installation', ['i1'], 'warning'],
    ['check:crossCheck', ['q1'], 'critical']
  ])
  assert.deepEqual(groups.map((g) => g.output ?? g.kind), ['cutList', 'drilling', 'drawings', 'keyDims', 'collision', 'installation', 'crossCheck'])
  // every finding has a group; a group counts by severity, and what its output's row in the index counts
  assert.deepEqual([...new Set(groups.flatMap((g) => keys(g.findings)))].sort(), keys(list).sort())
  assert.deepEqual(groups[1].counts, { critical: 0, warning: 3, unknown: 0, notChecked: 0, info: 0 })
  for (const o of OUTPUT_KINDS) assert.equal(groups.find((g) => g.output === o.id).findings.length, list.filter((f) => outputKinds(o.id).includes(f.kind)).length, o.id)
  // within a group: a part with several findings is one node, as in the list of findings
  assert.deepEqual(groups[1].children.map((c) => (c.type === 'part' ? [c.partId, keys(c.findings)] : c.finding.key)), [['musterseite', ['d1', 'd2']], 'd3'])
  assert.deepEqual(workshopGroups([]), [], 'nothing found: no group (the section says so)')
})

test('a check not worked out yet says so in its group, also without a finding', () => {
  const groups = workshopGroups([finding('c1', 'cutout', 'warning')], ['drilling', 'crossCheck', 'statics'])
  assert.deepEqual(groups.map((g) => [g.id, g.findings.length, g.pending, g.worst]), [
    ['out:cutList', 1, false, 'warning'], ['out:drilling', 0, true, null], ['check:crossCheck', 0, true, null]
  ])
})

test('folded but for the worst group, and that one only while it is short', () => {
  assert.equal(GROUP_OPEN_MAX, 8)
  const group = (worst, n) => ({ worst, findings: Array.from({ length: n }, (_, i) => finding(`f${i}`, 'drilling', worst ?? 'warning')) })
  assert.equal(openGroupAt([group('warning', 3), group('critical', 1), group('critical', 2)]), 1, 'the first of the worst')
  assert.equal(openGroupAt([group('warning', 3), group('unknown', 1)]), 0)
  assert.equal(openGroupAt([group('warning', 9), group('unknown', 1)]), -1, 'the worst group is long: every group stays folded')
  assert.equal(openGroupAt([group('warning', 8)]), 0)
  assert.equal(openGroupAt([group(null, 0), group('notChecked', 2)]), 1, 'a group that is only pending is not the worst')
  assert.equal(openGroupAt([]), -1)
})

test('the section is its own component; the column only places it, and counts per output from the one table', async () => {
  const column = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(column, /<WorkshopFindings findings=\{workshop\} pending=\{!findings\} pendingKinds=\{findings\?\.pending\} \/>/)
  assert.match(column, /workshopFindings\(findings\?\.findings\)/, 'the same findings are listed and counted per output')
  // the column's outputs are the one list's (decision 0388), and each counts what the table says
  assert.match(column, /const outputs = WORKSHOP_OUTPUTS\.map\(/)
  assert.match(column, /kinds: outputKinds\(o\.id\)/, 'every output counts what the table says')
  assert.doesNotMatch(column, /kinds: \[/, 'no output keeps a list of kinds of its own')
  // the groups follow the column's outputs: the same order, and no output the list does not have
  const order = WORKSHOP_OUTPUTS.map((o) => o.id)
  for (const o of OUTPUT_KINDS) assert.ok(order.includes(o.id), `${o.id} is an output of the list`)
  assert.deepEqual(order.filter((id) => OUTPUT_KINDS.some((o) => o.id === id)), OUTPUT_KINDS.map((o) => o.id))
  for (const own of ['data-testid="manufacturing-finding"', 'openFindingDetail', 'showFindingPart', 'manufacturing.findingsNone', 'manufacturing.allFindings', 'manufacturing.more'])
    assert.equal(column.includes(own), false, `the column no longer holds ${own}`)
  const section = await read('components/manufacturing/WorkshopFindings.tsx')
  assert.match(section, /export function WorkshopFindings\(\{ findings, pending, pendingKinds \}/)
  assert.match(section, /workshopGroups\(findings, pendingKinds\)/)
  assert.match(section, /<FindingTree\b[^>]*lines=\{1\}/, 'one line per finding')
  assert.match(section, /findingTestId="manufacturing-finding"/)
  assert.match(section, /pending \? <p[^>]*>\{t\('findings\.hudPending'\)\}/, 'a list not worked out yet is said, never "none"')
  assert.match(section, /t\('manufacturing\.allFindings'\)/, '"All findings …" stays')
  assert.match(section, /data-testid="manufacturing-findings-total">\{findings\.length\}</, 'and the total')
  // "and N more" is gone: the groups say how many, and none is cut off
  assert.doesNotMatch(section, /manufacturing\.more|\.slice\(0,|const SHOWN/)
  for (const lang of ['de', 'en']) assert.equal(JSON.parse(await read(`i18n/${lang}.json`)).manufacturing.more, undefined, `${lang}: the words "and N more" are gone with it`)
})

test('every kind of finding the workshop acts on has a group; only a key dimension stands under two', () => {
  const one = WORKSHOP_KINDS.map((kind, i) => finding(`w${i}`, kind, 'warning'))
  const groups = workshopGroups(one)
  for (const f of one) {
    const holding = groups.filter((g) => g.findings.includes(f)).map((g) => g.id)
    assert.ok(holding.length >= 1, `${f.kind} falls out of every group`)
    assert.equal(holding.length, f.kind === 'keyDimension' ? 2 : 1, `${f.kind}: ${holding.join(', ')}`)
  }
  // a group is named by an output of the column or by a check: both have their words
  for (const g of groups) assert.ok((g.output && OUTPUT_KINDS.some((o) => o.id === g.output)) || WORKSHOP_KINDS.includes(g.kind), g.id)
})
