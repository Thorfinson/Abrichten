import type { Board, FindingNote, Project } from '../types/furniture'
import { ATTENTION, FINDING_KINDS, SEVERITIES, type Finding, type FindingKind, type FindingList, type FindingState, type Severity } from './findings'
import { canonical, hashText } from './release'

/**
 * What the person notes on a finding of the checks (decision 0211): seen — looked at, still to do — or accepted with a
 * reason — left as it is. The notes are kept in the project file (Project.findingNotes), by the finding's key. The
 * checks stay as they are: a note changes no result, no severity and no output; it only says where the person stands
 * with a finding.
 *
 * A note holds as long as the finding is the one it was written on: the same severity and the same basis (its parts as
 * they are, its number, its step). A finding that has changed since is open again, and says what was noted before.
 * A note whose finding the checks no longer give is resolved — unless its check has not been worked out, which is
 * said apart and never read as resolved.
 */

export const NOTE_STATES = ['seen', 'accepted'] as const
/** Where the person stands with a finding: open (nothing noted, or changed since), seen, accepted with a reason */
export const FINDING_STATES: readonly FindingState[] = ['open', 'seen', 'accepted']

const KEY_MAX = 400
const TEXT_MAX = 600

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneLine = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '')

/** One note as a file may hold it, or nothing: a key, a state, a known check and severity; accepted needs its reason */
export function cleanFindingNote(raw: unknown): FindingNote | undefined {
  if (!isRecord(raw)) return undefined
  const key = typeof raw.key === 'string' && raw.key.length > 0 && raw.key.length <= KEY_MAX && !/[\u0000-\u001f]/.test(raw.key) ? raw.key : ''
  const state = NOTE_STATES.find((s) => s === raw.state)
  const kind = FINDING_KINDS.find((k) => k === raw.kind)
  const severity = SEVERITIES.find((s) => s === raw.severity)
  if (!key || !state || !kind || !severity) return undefined
  const reason = oneLine(raw.reason, TEXT_MAX)
  if (state === 'accepted' && !reason) return undefined
  // what the app does not know of a note is kept (decision 0017); its own fields are there only when they hold something
  const out: Record<string, unknown> = { ...raw, key, state, kind, severity }
  const put = (field: string, value: string): void => { if (value) out[field] = value; else delete out[field] }
  put('reason', reason)
  put('basis', typeof raw.basis === 'string' && /^[0-9a-f]{1,32}$/.test(raw.basis) ? raw.basis : '')
  put('text', oneLine(raw.text, TEXT_MAX))
  put('at', oneLine(raw.at, 40))
  return out as unknown as FindingNote
}

/** The notes of a file: each cleaned (cleanFindingNote), one per finding (the first one stays); none: undefined */
export function cleanFindingNotes(raw: unknown): FindingNote[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const out = raw.flatMap((r) => {
    const note = cleanFindingNote(r)
    if (!note || seen.has(note.key)) return []
    seen.add(note.key)
    return [note]
  })
  return out.length ? out : undefined
}

/** A part as a note's basis reads it: everything that shapes it, not its name, colour or number */
const partBasis = (b: Board): unknown => { const { name: _n, color: _c, partNo: _p, ...rest } = b; return rest }

/**
 * What a note is written on, besides the finding's key and severity: the parts the finding is about as they are now,
 * its number (the utilisation, the depth of an overlap, the pieces out of reach) and its step. Independent of the
 * language and of the parts' names. A finding with the same basis is the same finding.
 */
export function findingBasis(f: Pick<Finding, 'partIds' | 'value' | 'step'>, boards: ReadonlyMap<string, Board>): string {
  const parts = [...f.partIds].sort().map((id) => { const b = boards.get(id); return [id, b ? canonical(partBasis(b)) : null] })
  return hashText(canonical({ parts, value: f.value ?? null, step: f.step ?? null }), true)
}

/** The parts of the project by id, for findingBasis */
export const boardsById = (project: Pick<Project, 'assemblies'>): Map<string, Board> => new Map(project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b])))

/** A note for a finding as it is now: what the list writes when the person marks it (the time from the caller) */
export function noteFor(f: Finding, state: (typeof NOTE_STATES)[number], reason: string | undefined, boards: ReadonlyMap<string, Board>, at: string): FindingNote {
  return { key: f.key, state, kind: f.kind, severity: f.severity, ...(reason?.trim() ? { reason: reason.trim() } : {}), basis: findingBasis(f, boards), text: f.text, at }
}

export interface NotedList extends FindingList {
  /** Notes whose finding the checks no longer give: resolved */
  resolved: FindingNote[]
  /** Notes whose check was not worked out or is not there: whether their finding is still there is not known */
  waiting: FindingNote[]
}

/**
 * The list with where the person stands with each finding (Finding.state, Finding.note): a note holds while the finding
 * has the severity and the basis it was written on; else the finding is open again and carries the old note as
 * `changed`. The notes left over are resolved, or waiting where their check gave no list (pending or absent).
 */
export function applyNotes(list: FindingList, notes: readonly FindingNote[] | undefined, boards: ReadonlyMap<string, Board>): NotedList {
  const byKey = new Map((notes ?? []).map((n) => [n.key, n]))
  const used = new Set<string>()
  const findings = list.findings.map((f): Finding => {
    const note = byKey.get(f.key)
    if (!note) return { ...f, state: 'open' }
    used.add(f.key)
    const holds = note.severity === f.severity && (!note.basis || note.basis === findingBasis(f, boards))
    return holds ? { ...f, state: note.state, note } : { ...f, state: 'open', changed: note }
  })
  const unknown = new Set<FindingKind>([...list.pending, ...list.absent])
  const left = (notes ?? []).filter((n) => !used.has(n.key))
  return { ...list, findings, resolved: left.filter((n) => !unknown.has(n.kind as FindingKind)), waiting: left.filter((n) => unknown.has(n.kind as FindingKind)) }
}

/** A finding still asks for attention: its severity does, and it is not accepted (seen is not done) */
export const needsAttention = (f: Pick<Finding, 'severity' | 'state'>): boolean => ATTENTION.includes(f.severity as Severity) && f.state !== 'accepted'

/** How many findings in each state */
export function stateCounts(list: readonly Finding[]): Record<FindingState, number> {
  const counts: Record<FindingState, number> = { open: 0, seen: 0, accepted: 0 }
  for (const f of list) counts[f.state ?? 'open']++
  return counts
}

/** The notes with one set, replaced or taken away (null), in the order they were made; none left: undefined */
export function withNote(notes: readonly FindingNote[] | undefined, key: string, note: FindingNote | null): FindingNote[] | undefined {
  const rest = (notes ?? []).filter((n) => n.key !== key)
  const next = note ? [...rest, note] : rest
  return next.length ? next : undefined
}
