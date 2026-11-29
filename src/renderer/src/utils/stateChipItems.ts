import { STATE_RANK, type UiState } from './stateColors'
import type { PartNote } from './partNotes'

/**
 * What a state chip (components/ui/StateChip.tsx) stands for: the items it counts, each said once. An item is an entry
 * of the design module by its id (resolved to its title where the design store knows it), or a line of words; `note`
 * says what about it ("ungeprüft"), and an item that comes twice keeps every note once ("ungeprüft, unsicher").
 * Before, the cut list and the order list repeated the same entry ids in every row, once per kind, with duplicates.
 */
export interface ChipItem {
  /** an entry's id ("E15"); the key it is counted by */
  id?: string
  /** the words, where there is no id or besides it */
  text?: string
  /** what about it */
  note?: string
  /** the item's own state, for the worst of a chip */
  state?: UiState
}

export interface ChipLine {
  key: string
  /** "E15 Gerät einbauen", or the words */
  label: string
  /** every note once, ", " between */
  note: string
  state?: UiState
}

/** The items once each, in their first order: by id, else by their words; notes merged; the worst state kept.
 *  `titleOf`: an entry's title by its id, or undefined where it is not known (then the id stands alone). */
export function chipLines(items: readonly ChipItem[], titleOf: (id: string) => string | undefined = () => undefined): ChipLine[] {
  const out = new Map<string, ChipLine & { notes: string[] }>()
  for (const it of items) {
    const key = it.id ?? it.text ?? ''
    if (!key) continue
    const title = it.id ? titleOf(it.id) : undefined
    const label = it.id ? (title ? `${it.id} ${title}` : it.text ? `${it.id} ${it.text}` : it.id) : it.text!
    const prev = out.get(key)
    if (!prev) { out.set(key, { key, label, note: '', notes: it.note ? [it.note] : [], ...(it.state ? { state: it.state } : {}) }); continue }
    if (it.note && !prev.notes.includes(it.note)) prev.notes.push(it.note)
    if (it.state && (!prev.state || STATE_RANK[it.state] < STATE_RANK[prev.state])) prev.state = it.state
  }
  return [...out.values()].map(({ notes, ...l }) => ({ ...l, note: notes.join(', ') }))
}

/** The worst state of the lines, or `fallback` when none says one */
export function chipState(lines: readonly Pick<ChipLine, 'state'>[], fallback: UiState): UiState {
  let worst: UiState | undefined
  for (const l of lines) if (l.state && (!worst || STATE_RANK[l.state] < STATE_RANK[worst])) worst = l.state
  return worst ?? fallback
}

/** The keys every one of these lists holds (none for fewer than two lists): what a panel says once above its rows */
export function sharedKeys(lists: readonly (readonly Pick<ChipLine, 'key'>[])[]): Set<string> {
  if (lists.length < 2) return new Set()
  const [first, ...rest] = lists
  return new Set(first.map((l) => l.key).filter((k) => rest.every((list) => list.some((l) => l.key === k))))
}

/** A line as one text: "E15 Gerät einbauen – ungeprüft, unsicher" */
export const chipLineText = (l: Pick<ChipLine, 'label' | 'note'>): string => (l.note ? `${l.label} – ${l.note}` : l.label)

// ── What the design module says about a part (utils/partNotes), as chip items ──────────────────────────────────────


/** The state of a kind of "not OK yet": a contradiction does not hold, an outdated entry is to look at again, one never
 *  checked or unsure is not known (never ok) */
export const NOT_OK_STATE: Record<PartNote['notOk'][number]['kind'], UiState> = { contradictory: 'critical', outdated: 'warning', uncertain: 'unknown', unchecked: 'unknown' }

/** A part's note as chip items, each entry by its id: the kinds of "not OK yet" (`kindWord`: "ungeprüft") and the
 *  requirements not met or unknown on it (`resultText` of the check); with `met`, the requirements met too, as ok */
export function partNoteChipItems(note: PartNote | undefined, kindWord: (kind: PartNote['notOk'][number]['kind']) => string, met = false): ChipItem[] {
  if (!note) return []
  return [
    ...note.checks.filter((c) => met || c.result !== 'met').map((c): ChipItem => ({ id: c.entry, note: c.resultText, state: c.result === 'notMet' ? 'critical' : c.result === 'met' ? 'ok' : 'unknown' })),
    ...note.notOk.flatMap((n) => (n.ids ?? []).map((id): ChipItem => ({ id, note: kindWord(n.kind), state: NOT_OK_STATE[n.kind] })))
  ]
}
