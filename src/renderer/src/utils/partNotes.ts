/**
 * What an optional module beside the project (the design module, design/designOutputs.ts) says about a part, in the
 * form the outputs that list parts read it: the cut list, the shop drawings. The outputs know only this type, never
 * the module; without the module they get nothing and show nothing new (spec 06 item 5, spec 09 part 4).
 */

/** A criterion's result on the part in the model: met, not met, unknown (unknown is never met) */
export type PartCheckResult = 'met' | 'notMet' | 'unknown'

export interface PartCheckLine {
  /** the entry's id, "E2" */
  entry: string
  /** what is to be checked, in words: "E2 Fachboden mindestens 18 mm" */
  text: string
  result: PartCheckResult
  /** the result in words, with the value read: "nicht erfüllt (16 mm)" */
  resultText: string
}

export interface PartNote {
  /** the part's check list: one line per requirement with a criterion that names the part */
  checks: PartCheckLine[]
  /** what is not OK yet about the entries that name the part, one line per kind: "ungeprüft: E1, E3"; `ids`: those
   *  entries by id, for a state chip that counts each once (utils/stateChipItems partNoteChipItems) */
  notOk: { kind: 'unchecked' | 'uncertain' | 'outdated' | 'contradictory'; text: string; ids?: string[] }[]
}

/** Per part id: what the module says; a part it says nothing about is not in it */
export type PartNotes = ReadonlyMap<string, PartNote>

/** What the outputs get from the module: the notes, and a sentence when its file cannot be used (then no notes) */
export interface PartNotesInput {
  notes: PartNotes
  /** the entries file has problems or cannot be read: said where the notes would be */
  problem?: string
}

export const CHECK_SIGN: Record<PartCheckResult, string> = { met: '✓', notMet: '✕', unknown: '?' }

/** The note as lines for a list cell, a CSV cell or below a drawing: "☐ E2 Fachboden mindestens 18 mm – Modell: erfüllt",
 *  then "Nicht OK – ungeprüft: E1" */
export function partNoteLines(note: PartNote | undefined, words: { model: string; notOk: string }): string[] {
  if (!note) return []
  return [
    ...note.checks.map((c) => `☐ ${c.text} – ${words.model}: ${CHECK_SIGN[c.result]} ${c.resultText}`),
    ...note.notOk.map((n) => `${words.notOk} – ${n.text}`)
  ]
}

/** A note asks for attention: a requirement not met or unknown, or an entry not OK yet (marked in every output) */
export const partNoteWarn = (note: PartNote | undefined): boolean => !!note && (note.notOk.length > 0 || note.checks.some((c) => c.result !== 'met'))

/** What is not OK yet about several parts together, one line per kind with every entry once ("ungeprüft: E1, E3, E12"):
 *  for a line that stands for more than one part (utils/orderList). A line without its entries' ids stays as it reads. */
export function notOkOf(notes: readonly PartNote[]): string[] {
  const kinds = new Map<string, { head: string; ids: Set<string> }>()
  const whole = new Set<string>()
  for (const n of notes.flatMap((x) => x.notOk)) {
    const listed = n.ids?.join(', ')
    if (!listed || !n.text.endsWith(listed)) { whole.add(n.text); continue }
    const e = kinds.get(n.kind) ?? { head: n.text.slice(0, -listed.length), ids: new Set<string>() }
    n.ids!.forEach((id) => e.ids.add(id))
    kinds.set(n.kind, e)
  }
  const inOrder = (ids: Set<string>): string[] => [...ids].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  return [...[...kinds.values()].map((k) => k.head + inOrder(k.ids).join(', ')), ...whole]
}

/** The words the lines are made with, in the UI language: the same in the cut list and the shop drawings */
export const partNoteWords = (t: (key: string) => string): { model: string; notOk: string } => ({ model: t('design.list.model'), notOk: t('design.list.notOk') })
