import type { FindingKind, FindingList } from './findings'
import { needsAttention } from './findingStates'
import { worstState, type UiState } from './stateColors'

/**
 * What the checks report now, as the release gate shows it (decision 0273): for the statics, the room, the collisions
 * and the whole list of findings, how many open findings of each state. It informs and never blocks: releasing checks
 * nothing and waits for nothing (decision 0080), but the one decision before material is cut is taken with the open
 * counts in view. Read from the one list of findings (utils/findings, decision 0180), so the gate counts what the list
 * and its light count: a finding an entry accepts is not counted, a seen one is.
 */

/** The groups the gate shows, in this order: each counts the findings of its kinds; `all` counts every check */
export const GATE_GROUPS = ['statics', 'room', 'collision', 'all'] as const
export type GateGroup = (typeof GATE_GROUPS)[number]

const KINDS: Record<Exclude<GateGroup, 'all'>, readonly FindingKind[]> = {
  statics: ['statics', 'stability'],
  room: ['room'],
  collision: ['collision']
}

/** The states a gate row counts, the worst first */
export const GATE_STATES = ['critical', 'warning', 'unknown', 'notChecked'] as const
export type GateState = (typeof GATE_STATES)[number]

export interface GateRow {
  group: GateGroup
  /**
   * counted: the counts are what the check reports now;
   * partial (only `all`): some checks are still being worked out, the counts are those of the others;
   * pending: its check is still being worked out — no count, never 0;
   * absent: there is nothing to check (no room in the project)
   */
  status: 'counted' | 'partial' | 'pending' | 'absent'
  counts: Record<GateState, number>
  /** The worst state it counts; ok when it counts nothing open */
  state: UiState
  /** The kinds still being worked out (for `partial`) */
  pending: FindingKind[]
}

const zero = (): Record<GateState, number> => ({ critical: 0, warning: 0, unknown: 0, notChecked: 0 })

/**
 * The rows of the gate. `list` is the list of findings as the window has it (components/findings/useFindings), null
 * before its first run: then every row is pending. The release's own finding (the outputs are a draft) is not counted.
 */
export function releaseGateRows(list: Pick<FindingList, 'findings' | 'pending'> | null, hasRoom: boolean): GateRow[] {
  return GATE_GROUPS.map((group): GateRow => {
    if (group === 'room' && !hasRoom) return { group, status: 'absent', counts: zero(), state: 'ok', pending: [] }
    if (!list) return { group, status: 'pending', counts: zero(), state: 'ok', pending: [] }
    const kinds = group === 'all' ? null : new Set<FindingKind>(KINDS[group])
    const pending = list.pending.filter((k) => !kinds || kinds.has(k))
    if (kinds && pending.length) return { group, status: 'pending', counts: zero(), state: 'ok', pending }
    const counts = zero()
    for (const f of list.findings) {
      if (f.kind === 'release' || (kinds && !kinds.has(f.kind)) || !needsAttention(f)) continue
      counts[f.severity as GateState]++
    }
    return { group, status: pending.length ? 'partial' : 'counted', counts, state: worstState(counts), pending }
  })
}
