// Guards the summary level of the list of findings (utils/findingGroups.ts, decision 0334): the findings by check,
// worst check first, and within a check by part where a part has several findings of that check. Before, the list was
// flat: on a project of kitchen size 690 rows, one after the other. Known answers on invented findings:
//  - a check's row counts its findings by severity, and the checks are ordered by their worst finding, then in the
//    fixed order of the checks;
//  - a part with several findings of a check is one node with its count; a part with one finding is that finding;
//  - a check that is about no single part (a step's build state, a key dimension, an entry) is never grouped by part;
//  - a check still being worked out is a group, also without a finding: never left out, never counted as 0;
//  - nothing is lost or said twice, and the order within a group is the list's (worst first).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { groupFindings, partNodes, groupedOrder, worstSeverity, leadPart, PART_CHECKS } = await app('renderer/src/utils/findingGroups.ts')
const { FINDING_KINDS } = await app('renderer/src/utils/findings.ts')

/** An invented finding; `parts`: the ids of the parts it names */
const finding = (key, kind, severity, parts = []) => ({ key, kind, severity, certainty: 'decided', partIds: parts, text: `Befund ${key}`, detail: { view: 'card' } })
const keys = (list) => list.map((f) => f.key)

/** A list as collectFindings gives it: worst first, then by check */
const LIST = [
  finding('s1', 'statics', 'critical', ['musterseite']),
  finding('r1', 'reach', 'critical', ['musterboden', 'musterseite']),
  finding('r2', 'reach', 'critical', ['musterboden', 'musterwand']),
  finding('s2', 'statics', 'warning', ['musterboden']),
  finding('d1', 'drilling', 'warning', ['musterseite', 'musterboden']),
  finding('d2', 'drilling', 'warning', ['musterboden']),
  finding('d3', 'drilling', 'warning', ['musterseite']),
  finding('s3', 'statics', 'unknown', ['musterseite']),
  finding('b1', 'buildState', 'notChecked', ['musterseite', 'musterboden']),
  finding('b2', 'buildState', 'notChecked', ['musterseite']),
  finding('e1', 'design', 'unknown', ['musterseite']),
  finding('e2', 'design', 'unknown', ['musterseite']),
  finding('x1', 'release', 'info', [])
]

test('the list by check: counts by severity, worst check first, then in the order of the checks', () => {
  const groups = groupFindings(LIST)
  assert.deepEqual(groups.map((g) => g.kind), ['statics', 'reach', 'drilling', 'design', 'buildState', 'release'])
  const statics = groups[0]
  assert.deepEqual(statics.counts, { critical: 1, warning: 1, unknown: 1, notChecked: 0, info: 0 })
  assert.equal(statics.worst, 'critical')
  assert.equal(statics.pending, false)
  assert.deepEqual(keys(statics.findings), ['s1', 's2', 's3'])
  // reach is as bad as the statics (critical): the statics come first in the order of the checks
  assert.ok(FINDING_KINDS.indexOf('statics') < FINDING_KINDS.indexOf('reach'))
  assert.deepEqual(groups.map((g) => g.worst), ['critical', 'critical', 'warning', 'unknown', 'notChecked', 'info'])
  // nothing lost, nothing twice
  assert.deepEqual(keys(groups.flatMap((g) => g.findings)).sort(), keys(LIST).sort())
  assert.deepEqual(keys(groupedOrder(groups)).sort(), keys(LIST).sort())
  assert.deepEqual(worstSeverity({ critical: 0, warning: 0, unknown: 0, notChecked: 0, info: 0 }), null)
})

test('within a check: a part with several findings is one node with its count, a part with one is that finding', () => {
  const groups = groupFindings(LIST)
  const of = (kind) => groups.find((g) => g.kind === kind).children
  // the statics: the side has two findings (critical and not known), the bottom one
  assert.deepEqual(of('statics').map((c) => (c.type === 'part' ? [c.partId, keys(c.findings), c.worst] : c.finding.key)),
    [['musterseite', ['s1', 's3'], 'critical'], 's2'])
  assert.deepEqual(of('statics')[0].counts, { critical: 1, warning: 0, unknown: 1, notChecked: 0, info: 0 })
  // a finding is filed under the first part it names: the reach of a fastener under the part it goes through
  assert.deepEqual(of('reach').map((c) => (c.type === 'part' ? [c.partId, keys(c.findings)] : c.finding.key)), [['musterboden', ['r1', 'r2']]])
  assert.deepEqual(of('drilling').map((c) => (c.type === 'part' ? [c.partId, keys(c.findings)] : c.finding.key)), [['musterseite', ['d1', 'd3']], 'd2'])
  // the unfolded list keeps a part's findings together, the worst part first
  assert.deepEqual(keys(groupedOrder(groups)).slice(0, 3), ['s1', 's3', 's2'])
})

test('a check that is about no single part is never grouped by part', () => {
  assert.equal(leadPart(finding('b', 'buildState', 'notChecked', ['musterseite'])), undefined)
  assert.equal(leadPart(finding('s', 'statics', 'critical', ['musterseite', 'musterboden'])), 'musterseite')
  assert.equal(leadPart(finding('s', 'statics', 'unknown', [])), undefined, 'a finding of the whole model')
  for (const kind of ['stability', 'buildState', 'keyDimension', 'compensation', 'sameMaterial', 'design', 'release', 'crossCheck']) assert.equal(PART_CHECKS.has(kind), false, kind)
  const groups = groupFindings(LIST)
  // both lines of the build state name the side first, both entries concern it: each stands for itself
  for (const kind of ['buildState', 'design']) assert.deepEqual(groups.find((g) => g.kind === kind).children.map((c) => c.type), ['finding', 'finding'], kind)
  // a finding about the whole model among findings about parts
  const mixed = partNodes([finding('a', 'statics', 'unknown', []), finding('b', 'statics', 'unknown', ['musterseite']), finding('c', 'statics', 'unknown', [])])
  assert.deepEqual(mixed.map((c) => c.type), ['finding', 'finding', 'finding'])
})

test('a check still being worked out is a group, with what is there of it or with nothing: never left out', () => {
  const groups = groupFindings(LIST, ['statics', 'stability', 'insertion'])
  assert.deepEqual(groups.map((g) => [g.kind, g.pending]), [
    ['statics', true], ['reach', false], ['drilling', false], ['design', false], ['buildState', false], ['release', false],
    // not known how bad: after the checks that say something, in the order of the checks
    ['stability', true], ['insertion', true]
  ])
  const stability = groups.find((g) => g.kind === 'stability')
  assert.deepEqual([stability.findings.length, stability.worst, stability.children.length], [0, null, 0])
  // no list at all yet: every pending check still has its row
  assert.deepEqual(groupFindings([], ['drilling', 'crossCheck']).map((g) => [g.kind, g.pending, g.worst]), [['drilling', true, null], ['crossCheck', true, null]])
  assert.deepEqual(groupFindings([]), [])
})

test('the order of the findings is kept within a group, and the grouping does not touch them', () => {
  const before = JSON.stringify(LIST)
  const groups = groupFindings(LIST)
  assert.equal(JSON.stringify(LIST), before, 'the list handed in is not changed')
  for (const g of groups) {
    const at = g.findings.map((f) => LIST.indexOf(f))
    assert.deepEqual(at, [...at].sort((a, b) => a - b), g.kind)
    for (const f of g.findings) assert.ok(LIST.includes(f), 'the same finding object, not a copy')
  }
})

test('every kind of finding the app can make belongs to exactly one check\'s group, and that group has a name', async () => {
  const { translator } = await import('../../scripts/lib/app.mjs')
  // one finding of every kind, in an order that is not the checks'
  const one = [...FINDING_KINDS].reverse().map((kind, i) => finding(`f${i}`, kind, i % 2 ? 'warning' : 'unknown', ['musterseite']))
  const groups = groupFindings(one)
  assert.deepEqual(groups.map((g) => g.kind).sort(), [...FINDING_KINDS].sort(), 'a group per kind, none twice')
  for (const f of one) {
    const holding = groups.filter((g) => g.findings.includes(f))
    assert.deepEqual(holding.map((g) => g.kind), [f.kind], `${f.kind}: in its check's group and in no other`)
    // under its group it is a row of its own, or one of a part's findings: never left out
    assert.equal(holding[0].children.flatMap((c) => (c.type === 'part' ? c.findings : [c.finding])).filter((x) => x === f).length, 1, f.kind)
  }
  // a finding of the statics that names no part (a value that is estimated, a load that does not reach the floor) and
  // one that names several stand under the statics like any other
  const statics = groupFindings([finding('a', 'statics', 'warning', []), finding('b', 'statics', 'warning', ['musterseite', 'musterboden'])])
  assert.deepEqual(statics.map((g) => [g.kind, keys(g.findings)]), [['statics', ['a', 'b']]])
  // the row of a group is named by its check, in both languages: no kind without its word
  for (const lang of ['de', 'en']) {
    const t = await translator(lang)
    for (const kind of FINDING_KINDS) {
      const name = t(`findings.kind.${kind}`)
      assert.ok(name && name !== `findings.kind.${kind}`, `${lang}: the check ${kind} has no name`)
    }
  }
  // every kind is either about a part (grouped by part) or stands for itself: the table names kinds that exist
  for (const kind of PART_CHECKS) assert.ok(FINDING_KINDS.includes(kind), `${kind} is a kind of finding`)
})
