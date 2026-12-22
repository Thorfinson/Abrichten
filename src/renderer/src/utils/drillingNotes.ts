import type { DrillingNote, DrillingPlan } from './drillings'
import { drillingNoteText, type PairSay } from './drillingText'
import type { Severity } from './findings'

/**
 * What the drilling list says beside its holes, for every output that says it: how much a note asks for, which notes of
 * a part are one line, under which heading they stand, and the lines a part's own paper carries. One place, so the list,
 * its print, the part sheet, the binder, the DXF, the assembly view and the list of findings say the same.
 */

type T = (key: string, options?: Record<string, unknown>) => string

/** Notes for the record: nothing is wrong, something is only not drilled here or placed by a guide value */
const RECORD_NOTES = new Set(['jig', 'noDrilling', 'eachOdd', 'eachGuidePlace', 'eachBridged', 'handleNotPlaced', 'camLockNotPlaced'])
/** Notes that say a fastener does not work as entered: it does not reach, comes out, does not fit or meets another */
const BROKEN_NOTES = new Set(['tooShort', 'comesThrough', 'tooLong', 'eachComesThrough', 'fastenersMeet'])

/** How much a note of the drilling list asks for: the one rule, read by the list of findings and by the drilling list's own rows */
export const drillingSeverity = (n: DrillingNote): Severity => (RECORD_NOTES.has(n.reason) ? 'info' : BROKEN_NOTES.has(n.reason) ? 'critical' : 'warning')

/** Does the note say that two fasteners are in each other's way (utils/fastenerCrossing)? Its holes are drilled, so it
 *  never stands under "not drilled". */
export const saysCrossing = (n: Pick<DrillingNote, 'other'>): boolean => n.other !== undefined

/** A list's notes under their headings, in the order they are read: fasteners in each other's way first (a hole drilled
 *  there is wood lost), then what is not drilled or not fully. Empty groups are left out. */
export function noteGroups(notes: readonly DrillingNote[], t: T): { title: string; notes: DrillingNote[] }[] {
  return [
    { title: t('drilling.crossingTitle'), notes: notes.filter(saysCrossing) },
    { title: t('drilling.notesTitle'), notes: notes.filter((n) => !saysCrossing(n)) }
  ].filter((g) => g.notes.length)
}

/** What two notes of a part must share to be one line: everything but the other part */
const noteKey = (n: DrillingNote): string =>
  [n.source, n.reason, n.hardwareId ?? n.name ?? '', n.spacingMm ?? '', n.jointType ?? '', n.fastenerType ?? '', n.count ?? '', n.mm ?? '', (n.positions ?? []).join(','), n.other?.jointId ?? '', n.other?.fastenerType ?? ''].join('|')

/** Notes of a part that say the same but for the other part of their joint */
export interface NoteLine {
  /** the note, or the first of those that say the same */
  note: DrillingNote
  /** the other parts of the joints it stands for */
  partners: string[]
  /** how many notes of the plan the line stands for */
  count: number
  severity: Severity
}

/** The notes of a part as lines, the worst first */
export function partNoteLinesOf(plan: Pick<DrillingPlan, 'notes'>, partId: string): NoteLine[] {
  const rank = { critical: 0, warning: 1 } as Partial<Record<Severity, number>>
  const lines = new Map<string, NoteLine>()
  for (const note of plan.notes) {
    if (note.boardId !== partId) continue
    const key = noteKey(note)
    const prev = lines.get(key)
    if (!prev) { lines.set(key, { note, partners: note.partnerId ? [note.partnerId] : [], count: 1, severity: drillingSeverity(note) }); continue }
    prev.count++
    if (note.partnerId && !prev.partners.includes(note.partnerId)) prev.partners.push(note.partnerId)
  }
  return [...lines.values()].sort((a, b) => (rank[a.severity] ?? 2) - (rank[b.severity] ?? 2))
}

/** Whom a line's word for a part names: the parts of all its joints where the note says its own partner, else that part */
export const lineNames = (l: NoteLine, say: (ids: string[]) => string) => (id: string): string => say(l.note.other && id !== l.note.partnerId ? [id] : l.partners)

/** The notes a part's own paper carries under its holes — part sheet, card, DXF: whoever drills has that paper and the
 *  piece, not the list. Without the notes that something needs no hole (a nail). */
export function partPaperNotes(plan: Pick<DrillingPlan, 'notes'>, partId: string, t: T, lang: 'de' | 'en', name: (id: string) => string, pair?: PairSay): { text: string; severity: Severity }[] {
  return partNoteLinesOf(plan, partId).filter((l) => l.note.reason !== 'noDrilling')
    .map((l) => ({ severity: l.severity, text: drillingNoteText(l.note, t, lang, lineNames(l, (ids) => ids.map(name).join(', ')), pair) }))
}
