import { PATH_SEP } from './assemblyTree'
import { STATE_RANK, type UiState } from './stateColors'
import type { ChipLine } from './stateChipItems'

/*
 * What a row of a workshop list shows on the screen (decision 0331): a row is one line; what its cells cannot hold is a
 * tooltip away or unfolds below it; what every row shares is said once above the table. Pure, free of React, so a unit
 * test can import it (tests/unit/list-rows.test.mjs). Nothing here is read by a print, a CSV or an export: the paper
 * keeps its columns.
 */

/** The last name of an assembly's path ("Musterschrank › Gestell" → "Gestell"): what a narrow column shows of it */
export function lastPathSegment(path: string): string {
  const at = path.lastIndexOf(PATH_SEP)
  return at < 0 ? path : path.slice(at + PATH_SEP.length)
}

/** A name up to this long is shown whole or cut at its end; a longer one keeps its end in view (nameEnds) */
export const NAME_WHOLE_MAX = 22
/** The longest end of a name that stays in view, characters */
export const NAME_TAIL_MAX = 14

/**
 * A name as two pieces for a cell of one line: `head`, which is cut with "…" where the cell is too narrow, and `tail`,
 * which stays. Names of parts differ at their end ("…, hob side" / "…, sink side"), so the end is what must stay
 * readable. The tail is the name's last words, as many as fit into `tailMax` characters, with the blank before them;
 * a short name has none (it is cut at its end, as any text). head + tail is the name, character for character.
 */
export function nameEnds(name: string, tailMax = NAME_TAIL_MAX, wholeMax = NAME_WHOLE_MAX): { head: string; tail: string } {
  if (name.length <= wholeMax) return { head: name, tail: '' }
  // the earliest blank from which the rest fits into the tail
  let at = -1
  for (let i = name.length - 1; i > 0 && name.length - i <= tailMax; i--) if (name[i] === ' ') at = i
  // a last word longer than the tail: its last characters
  if (at < 0) at = name.length - tailMax
  return { head: name.slice(0, at), tail: name.slice(at) }
}

/** An entry that several rows of a list share, with how many parts it is open on */
export interface EntryCount { line: ChipLine; parts: number }

/**
 * The entries of the rows of a list, each once, with the number of parts it stands on — what a list says once above
 * its table instead of in every row. `rows`: per row its lines (utils/stateChipItems chipLines) and how many parts the
 * row stands for. An entry's notes are joined and its worst state kept; the entries on the most parts come first, then
 * in the order they were met.
 */
export function entryCounts(rows: readonly { lines: readonly ChipLine[]; parts?: number }[]): EntryCount[] {
  const out = new Map<string, EntryCount & { notes: string[] }>()
  for (const row of rows) {
    for (const l of row.lines) {
      const notes = l.note ? l.note.split(', ') : []
      const prev = out.get(l.key)
      if (!prev) { out.set(l.key, { line: { ...l }, parts: row.parts ?? 1, notes }); continue }
      prev.parts += row.parts ?? 1
      for (const n of notes) if (!prev.notes.includes(n)) prev.notes.push(n)
      if (l.state && (!prev.line.state || STATE_RANK[l.state] < STATE_RANK[prev.line.state])) prev.line.state = l.state
    }
  }
  return [...out.values()].map(({ notes, line, parts }) => ({ line: { ...line, note: notes.join(', ') }, parts })).sort((a, b) => b.parts - a.parts)
}

/** The worst state among these, or undefined for none: the state of a row's one marker */
export function worstOf(states: readonly (UiState | undefined)[]): UiState | undefined {
  let worst: UiState | undefined
  for (const s of states) if (s && (!worst || STATE_RANK[s] < STATE_RANK[worst])) worst = s
  return worst
}
