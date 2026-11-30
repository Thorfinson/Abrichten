import { ATTENTION, findingCounts, type Finding, type FindingKind, type Severity } from '../../utils/findings'
import { partNodes, worstSeverity, type FindingNode, type SeverityCounts } from '../../utils/findingGroups'

/*
 * Which findings concern the workshop (decision 0182): the kinds the manufacturing workspace's column lists and counts
 * per output, and how the column groups them (decision 0335). Pure, so a unit test can import it
 * (tests/unit/workshop-findings.test.mjs).
 */

/** The kinds of findings the workshop acts on */
export const WORKSHOP_KINDS: readonly FindingKind[] = ['collision', 'drilling', 'fastenerBody', 'machining', 'cutout', 'glue', 'keyDimension', 'installation', 'release', 'crossCheck']

/** Of the findings of every check, those the workshop acts on and has to look at, in the order the list gives them (worst first) */
export function workshopFindings(findings: readonly Finding[] | undefined): Finding[] {
  return (findings ?? []).filter((f) => WORKSHOP_KINDS.includes(f.kind) && ATTENTION.includes(f.severity))
}

/**
 * The outputs of the column that findings concern, in the column's order, each with the kinds of findings that concern
 * it: what the column counts beside an output and what it lists under it. A key dimension is on the shop drawings and
 * in the list of key dimensions, so its findings concern both. A bracket's body decides where its screws are drilled
 * (decision 0377), so what the check of the bodies finds stands with the drilling list.
 */
export const OUTPUT_KINDS = [
  { id: 'cutList', kinds: ['cutout', 'machining', 'glue'] },
  { id: 'drilling', kinds: ['drilling', 'fastenerBody'] },
  { id: 'drawings', kinds: ['keyDimension'] },
  { id: 'keyDims', kinds: ['keyDimension'] }
] as const satisfies readonly { id: string; kinds: readonly FindingKind[] }[]

export type FindingOutput = (typeof OUTPUT_KINDS)[number]['id']

/** The kinds of findings that concern an output of the column; none for an output no finding concerns */
export const outputKinds = (id: string): readonly FindingKind[] => OUTPUT_KINDS.find((o) => o.id === id)?.kinds ?? []

/** The workshop's findings that concern one output, or that concern no single output and stand under their check */
export interface WorkshopGroup {
  /** "out:cutList" or "check:collision" */
  id: string
  /** The output they concern … */
  output?: FindingOutput
  /** … or, for findings no single output shows, their check */
  kind?: FindingKind
  findings: Finding[]
  counts: SeverityCounts
  worst: Severity | null
  /** A check behind the group is not worked out yet: what it lists is what is there */
  pending: boolean
  children: FindingNode[]
}

/**
 * The workshop's findings by the output they concern, in the order of the column's outputs; then, under their check,
 * those that concern no single output: a collision, an appliance's installation, a release that no longer holds, a
 * difference between two outputs. A finding that concerns two outputs stands under both, as the counts beside the
 * outputs have it. Within a group the list's order (worst first), a part with several findings as one node.
 * `pending`: the checks not worked out yet — a group of one of them says so, also without a finding.
 */
export function workshopGroups(findings: readonly Finding[], pending: readonly FindingKind[] = []): WorkshopGroup[] {
  const group = (id: string, kinds: readonly FindingKind[], where: Pick<WorkshopGroup, 'output' | 'kind'>): WorkshopGroup | null => {
    const mine = findings.filter((f) => kinds.includes(f.kind))
    const waits = kinds.some((k) => pending.includes(k))
    if (!mine.length && !waits) return null
    const counts = findingCounts(mine)
    return { id, ...where, findings: mine, counts, worst: worstSeverity(counts), pending: waits, children: partNodes(mine) }
  }
  const inOutput = new Set<FindingKind>(OUTPUT_KINDS.flatMap((o) => o.kinds))
  return [
    ...OUTPUT_KINDS.map((o) => group(`out:${o.id}`, o.kinds, { output: o.id })),
    ...WORKSHOP_KINDS.filter((k) => !inOutput.has(k)).map((k) => group(`check:${k}`, [k], { kind: k }))
  ].filter((g): g is WorkshopGroup => g !== null)
}

/** How many findings a group may have to be unfolded as the column opens: more would push the outputs out of view */
export const GROUP_OPEN_MAX = 8

/** The group the column opens unfolded: the first of the worst ones, while it is short; -1: all stay folded */
export function openGroupAt(groups: readonly { worst: Severity | null; findings: readonly unknown[] }[]): number {
  const RANK: Record<Severity, number> = { critical: 0, warning: 1, unknown: 2, notChecked: 3, info: 4 }
  let at = -1
  groups.forEach((g, i) => { if (g.worst && (at < 0 || RANK[g.worst] < RANK[groups[at].worst!])) at = i })
  return at >= 0 && groups[at].findings.length <= GROUP_OPEN_MAX ? at : -1
}
