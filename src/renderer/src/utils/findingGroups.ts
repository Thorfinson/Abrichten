import { FINDING_KINDS, SEVERITIES, findingCounts, type Finding, type FindingKind, type Severity } from './findings'

/**
 * The list of findings with a summary level (decision 0334): the findings of utils/findings grouped by their check, and
 * within a check by the part where a part has several findings of that check. The list, its print and the manufacturing
 * workspace's column show the groups with their counts and unfold them; nothing here changes a finding, its order
 * within its group (worst first, as the list gives it) or what the checks say. Pure, so a unit test can import it
 * (tests/unit/finding-groups.test.mjs).
 *
 * A check that is still being worked out is a group too, also with no finding yet: it says so in its row and is never
 * a 0 (decision 0260).
 *
 * utils/findings reads this file for its print, and this file reads utils/findings: nothing here uses a value of that
 * file while it loads, so either may be loaded first.
 */

/** How many findings of each severity */
export type SeverityCounts = Record<Severity, number>

/** What stands under a group: a finding, or a part with several findings of the group */
export type FindingNode =
  | { type: 'finding'; finding: Finding }
  | { type: 'part'; partId: string; findings: Finding[]; counts: SeverityCounts; worst: Severity }

/** The findings of one check */
export interface CheckGroup {
  kind: FindingKind
  /** Its findings, in the list's order (worst first) */
  findings: Finding[]
  counts: SeverityCounts
  /** The severity of the worst of them; null for a check without a finding (it is only pending) */
  worst: Severity | null
  /** The check is not worked out yet for the model as it is: what it lists is what is there, never "nothing found" */
  pending: boolean
  children: FindingNode[]
}

/** The worst severity among counts; null when there is none */
export function worstSeverity(counts: SeverityCounts): Severity | null {
  return SEVERITIES.find((s) => counts[s] > 0) ?? null
}

/**
 * The checks whose findings are about a part: its statics, a collision, the room, a drilling, a bracket at it, a machining step, a
 * cut-out, glue, putting it in, the reach of a fastener through it, an appliance's installation. Their findings are
 * grouped by that part. The other checks are about something else — a piece of several parts, a step, a key dimension,
 * a group of parts of one role, an entry, the release, two outputs — and each of their findings stands for itself.
 */
export const PART_CHECKS: ReadonlySet<FindingKind> = new Set<FindingKind>(['statics', 'collision', 'room', 'drilling', 'fastenerBody', 'machining', 'cutout', 'glue', 'insertion', 'reach', 'installation'])

/** The part a finding is filed under: the first part it names (the one a click on it selects), for a check about parts */
export function leadPart(f: Pick<Finding, 'kind' | 'partIds'>): string | undefined {
  return PART_CHECKS.has(f.kind) ? f.partIds[0] : undefined
}

/**
 * Findings as what stands under a group: a part with several of them is one node (at the place of its first, so the
 * worst part comes first), a part with one finding is that finding, and a finding that is about no single part stands
 * for itself. The order of the findings is kept.
 */
export function partNodes(findings: readonly Finding[]): FindingNode[] {
  const byPart = new Map<string, Finding[]>()
  for (const f of findings) {
    const part = leadPart(f)
    if (part === undefined) continue
    const mine = byPart.get(part)
    if (mine) mine.push(f); else byPart.set(part, [f])
  }
  const out: FindingNode[] = []
  const placed = new Set<string>()
  for (const f of findings) {
    const part = leadPart(f)
    const mine = part !== undefined ? byPart.get(part)! : null
    if (part === undefined || !mine || mine.length < 2) { out.push({ type: 'finding', finding: f }); continue }
    if (placed.has(part)) continue
    placed.add(part)
    const counts = findingCounts(mine)
    out.push({ type: 'part', partId: part, findings: mine, counts, worst: worstSeverity(counts)! })
  }
  return out
}

/**
 * The findings by check, worst check first: by the severity of a check's worst finding, then in the order of the checks
 * (utils/findings FINDING_KINDS), so a row keeps its place while its counts change. `pending`: the checks not worked
 * out yet — each is a group, with what is there of it; one without a finding comes last, since how bad it is is not
 * known.
 */
export function groupFindings(findings: readonly Finding[], pending: readonly FindingKind[] = []): CheckGroup[] {
  const byKind = new Map<FindingKind, Finding[]>()
  for (const f of findings) { const mine = byKind.get(f.kind); if (mine) mine.push(f); else byKind.set(f.kind, [f]) }
  const waiting = new Set(pending)
  const kinds = FINDING_KINDS.filter((k) => byKind.has(k) || waiting.has(k))
  const groups = kinds.map((kind): CheckGroup => {
    const mine = byKind.get(kind) ?? []
    const counts = findingCounts(mine)
    return { kind, findings: mine, counts, worst: worstSeverity(counts), pending: waiting.has(kind), children: partNodes(mine) }
  })
  const rank = (g: CheckGroup): number => (g.worst === null ? SEVERITIES.length : SEVERITIES.indexOf(g.worst))
  // `kinds` is in the order of the checks, and the sort keeps it among checks that are equally bad
  return groups.sort((a, b) => rank(a) - rank(b))
}

/** Every finding of the groups in the order the unfolded list shows them: check by check, a part's findings together */
export function groupedOrder(groups: readonly Pick<CheckGroup, 'children'>[]): Finding[] {
  return groups.flatMap((g) => g.children.flatMap((c) => (c.type === 'part' ? c.findings : [c.finding])))
}
