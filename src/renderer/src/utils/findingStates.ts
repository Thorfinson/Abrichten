import type { Board, Project } from '../types/furniture'
import { ATTENTION, findingKindOfKey, type Finding, type FindingAcceptance, type FindingKind, type FindingList, type FindingState, type Severity } from './findings'
import { canonical, hashText } from './release'
import { withoutTranslations } from './texts'

/**
 * Where the person stands with a finding of the checks (decision 0233). The four states are four kinds of thing:
 *  - open      the default; nothing is kept anywhere;
 *  - seen      looked at, still to do: a mark of the window (components/findings/seenFindings), kept in no file;
 *  - accepted  left as it is, with a reason: an entry of the design module, a decision in force that points at the
 *              finding by its key. The entries file is its one place; this list is handed the acceptances as its own
 *              type (utils/findings FindingAcceptance) and never reads the module;
 *  - resolved  derived, never kept: the checks no longer give the finding.
 * The checks stay as they are: none of this changes a result, a severity or an output.
 *
 * In two languages (spec 13): an acceptance's reason comes in already said in the reader's language (the entries' rule,
 * components/findings/designFindingList findingAcceptancesOf with the window's words) and is carried as it comes; a mark
 * reads no text, so a finding seen or accepted stays so across a translation (decisions 0419, 0428).
 *
 * A mark and an acceptance hold only while the finding is the one they were given for: the same severity and the same
 * basis (its parts as they are, its number, its step). A finding that changed since is open again and says which entry
 * had accepted it. This file also says what the findings are now for whoever points at one by its key (FindingsNow):
 * the design module asks it before it writes a link, and to tell a finding that is gone from one whose check was not
 * worked out.
 */

/** Where the person stands with a finding: open (nothing said, or changed since), seen, accepted by an entry */
export const FINDING_STATES: readonly FindingState[] = ['open', 'seen', 'accepted']

/** A part as a finding's basis reads it: everything that shapes it, not its name, colour or number, nor what is written on
 *  the piece (decision 0467), nor its texts in the other language (decision 0419) */
// text-ok: a fingerprint that leaves the name out; it is named only to be left out
const partBasis =(b: Board): unknown => { const { name: _n, color: _c, partNo: _p, writtenMark: _w, ...rest } = withoutTranslations(b); return rest }

/**
 * What tells a finding from another one of the same key: the parts it is about as they are now, its number (the
 * utilisation, the depth of an overlap, the pieces out of reach) and its step. Independent of the language and of the
 * parts' names. A finding with the same basis is the same finding.
 */
export function findingBasis(f: Pick<Finding, 'partIds' | 'value' | 'step'>, boards: ReadonlyMap<string, Board>): string {
  const parts = [...f.partIds].sort().map((id) => { const b = boards.get(id); return [id, b ? canonical(partBasis(b)) : null] })
  return hashText(canonical({ parts, value: f.value ?? null, step: f.step ?? null }), true)
}

/** The parts of the project by id, for findingBasis */
export const boardsById = (project: Pick<Project, 'assemblies'>): Map<string, Board> => new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b])))

/**
 * A finding's mark: its severity and its basis as one fingerprint (14 hex digits). It tells that the finding changed
 * and holds no value. What a seen mark and an entry's link to a finding keep, and compare with the finding as it is.
 */
export function findingMark(f: Pick<Finding, 'severity' | 'partIds' | 'value' | 'step'>, boards: ReadonlyMap<string, Board>): string {
  return hashText(canonical([f.severity, findingBasis(f, boards)]))
}

/** A finding of the list, or one the list does not hold: gone (its check ran and no longer gives it), or not known
 *  (its check was not worked out, is not there, or the key belongs to no check) */
export type FindingPresence = 'present' | 'gone' | 'unknown'

/**
 * The findings of the checks as they are now, for whoever points at one by its key. Worked out by the caller from a
 * list (findingsNow) and handed on: the design module runs no check and reads no list.
 */
export interface FindingsNow {
  /** The model the list was worked out for; for another version of it this says nothing */
  project: Project
  /** The finding with this key as it is now: its check, its words and its mark; undefined when the list does not hold it */
  get: (key: string) => { kind: FindingKind; text: string; mark: string } | undefined
  /** Whether the list holds the key, and if not, whether its finding is gone or not known */
  presence: (key: string) => FindingPresence
  /**
   * Why no entry can point at this finding, or null: 'entry' — it is an entry's own state (not OK yet), dealt with at
   * that entry; 'byPlace' — the list tells it from another finding of the same key only by its place, so the key could
   * come to mean the other one.
   */
  unlinkable: (key: string) => 'entry' | 'byPlace' | null
}

/**
 * What a list says about its findings by key. The list is the one worked out without the design module's entries
 * (FindingSources.design null): an entry points at a finding of the other checks, never at an entry's own state.
 * A check the list names as pending or absent is not known; so is every key of the design module.
 */
export function findingsNow(list: FindingList, project: Project): FindingsNow {
  const boards = boardsById(project)
  const byKey = new Map(list.findings.filter((f) => f.kind !== 'design').map((f) => [f.key, f]))
  const marks = new Map<string, string>()
  const notRun = new Set<FindingKind>([...list.pending, ...list.absent, 'design'])
  return {
    project,
    get(key) {
      const f = byKey.get(key)
      if (!f) return undefined
      if (!marks.has(key)) marks.set(key, findingMark(f, boards))
      return { kind: f.kind, text: f.text, mark: marks.get(key)! }
    },
    presence(key) {
      if (byKey.has(key)) return 'present'
      const kind = findingKindOfKey(key)
      return kind && !notRun.has(kind) ? 'gone' : 'unknown'
    },
    unlinkable(key) {
      if (findingKindOfKey(key) === 'design') return 'entry'
      return byKey.get(key)?.byPlace ? 'byPlace' : null
    }
  }
}

export interface StatedList extends FindingList {
  /** Acceptances whose finding the list does not hold because its check was not worked out or is not there: whether
   *  the finding is still given is not known */
  waiting: FindingAcceptance[]
  /** Acceptances whose finding the checks no longer give: resolved. Nothing is kept for it; the entry is no longer
   *  needed, and the design module reports that at the entry */
  unneeded: FindingAcceptance[]
}

/**
 * The list with where the person stands with each finding (Finding.state): accepted while an acceptance was given for
 * the finding as it is now (its mark), seen while the window's mark is the finding's, else open. A finding an entry
 * accepted before it changed is open again and carries that acceptance as `changed`. An acceptance is never carried
 * over to a different fact, and accepted comes before seen.
 */
export function applyStates(list: FindingList, boards: ReadonlyMap<string, Board>, by: { acceptances?: readonly FindingAcceptance[] | null; seen?: Readonly<Record<string, string>> | null }): StatedList {
  const accepted = new Map<string, FindingAcceptance[]>()
  for (const a of by.acceptances ?? []) accepted.set(a.key, [...(accepted.get(a.key) ?? []), a])
  const seen = by.seen ?? {}
  const held = new Set<string>()
  const findings = list.findings.map((f): Finding => {
    const mine = accepted.get(f.key)
    const marked = Object.hasOwn(seen, f.key) ? seen[f.key] : undefined
    if (!mine && marked === undefined) return { ...f, state: 'open' }
    const mark = findingMark(f, boards)
    if (mine) held.add(f.key)
    const holds = mine?.find((a) => a.mark === mark)
    if (holds) return { ...f, state: 'accepted', acceptance: holds }
    const state: FindingState = marked === mark ? 'seen' : 'open'
    return mine ? { ...f, state, changed: mine[0] } : { ...f, state }
  })
  const notRun = new Set<FindingKind>([...list.pending, ...list.absent])
  const left = (by.acceptances ?? []).filter((a) => !held.has(a.key))
  const known = (a: FindingAcceptance): boolean => { const kind = findingKindOfKey(a.key); return !!kind && !notRun.has(kind) }
  return { ...list, findings, waiting: left.filter((a) => !known(a)), unneeded: left.filter(known) }
}

/** A finding still asks for attention: its severity does, and it is not accepted (seen is not done) */
export const needsAttention = (f: Pick<Finding, 'severity' | 'state'>): boolean => ATTENTION.includes(f.severity as Severity) && f.state !== 'accepted'

/** How many findings in each state */
export function stateCounts(list: readonly Finding[]): Record<FindingState, number> {
  const counts: Record<FindingState, number> = { open: 0, seen: 0, accepted: 0 }
  for (const f of list) counts[f.state ?? 'open']++
  return counts
}
