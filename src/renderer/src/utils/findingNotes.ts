import type { Board, FindingNote } from '../types/furniture'
import { FINDING_KINDS, SEVERITIES, type Finding, type FindingKind, type FindingList } from './findings'
import { findingBasis } from './findingStates'

/**
 * The notes on findings an earlier version kept in the project file (Project.findingNotes, decision 0211): seen, or
 * accepted with a reason. They are no longer how the app knows where a person stands with a finding (decision 0233):
 * an accepted finding is an entry of the design module, seen is a mark of the window (utils/findingStates). The app
 * writes no note any more.
 *
 * What is left here is reading them. A file that has the field keeps it: loading checks each note as before, changes
 * no finding's state by it, and says that the notes are there and no longer apply (utils/loadChanges, decision 0234).
 * The list of findings shows them apart, offers to turn an accepted note into an entry, and takes a note away when
 * the person asks.
 */

export const NOTE_STATES = ['seen', 'accepted'] as const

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

/** The notes without the one on `key`, in their order; none left: undefined (no empty list stays in the file) */
export function notesWithout(notes: readonly FindingNote[] | undefined, key: string): FindingNote[] | undefined {
  const rest = (notes ?? []).filter((n) => n.key !== key)
  return rest.length ? rest : undefined
}

/**
 * The key a finding of an old note has now. Keys name what a finding is about by id (utils/findings); the keys of two
 * parts that collide name the two ids in a fixed order since then, and an old note may have them the other way round.
 * Every other key reads as it was written.
 */
export function noteKeyNow(key: string): string {
  const pair = /^collision:([^:]+):([^:]+)$/.exec(key)
  return pair ? `collision:${[pair[1], pair[2]].sort().join(':')}` : key
}

export interface OldNote {
  note: FindingNote
  /** The finding the note was written on, when the checks give it now */
  finding?: Finding
  /** It is still the finding that was noted: the same severity and, where the note has one, the same basis */
  same: boolean
  /** The list does not hold it and its check was not worked out or is not there: whether it is still given is not known */
  unknown: boolean
}

/**
 * The old notes of a project against the list of findings as it is: which finding each was written on, whether the
 * checks still give it and whether it is still that finding. Nothing here changes a finding's state.
 */
export function oldNotes(list: Pick<FindingList, 'findings' | 'pending' | 'absent'>, notes: readonly FindingNote[] | undefined, boards: ReadonlyMap<string, Board>): OldNote[] {
  const byKey = new Map(list.findings.map((f) => [f.key, f]))
  const notRun = new Set<FindingKind>([...list.pending, ...list.absent])
  return (notes ?? []).map((note): OldNote => {
    const finding = byKey.get(noteKeyNow(note.key))
    if (!finding) return { note, same: false, unknown: notRun.has(note.kind as FindingKind) }
    return { note, finding, same: note.severity === finding.severity && (!note.basis || note.basis === findingBasis(finding, boards)), unknown: false }
  })
}
