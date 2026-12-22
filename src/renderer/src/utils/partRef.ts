import type { Assembly, Board, Unit } from '../types/furniture'
import { cuttingDims } from './cuttingDims'
import { cutAtWord } from './nameWords'
import { partLabel, partLabelIn, partTitle } from './partLabel'
import { plainShown } from './textMarks'
import type { ShownText, Texts } from './texts'
import { formatNumber } from './units'

/*
 * A part named by its number (decision 0322): where a list, a line or a view refers to a part without room for its
 * name, it shows the part's label as the cutting list numbers it ("Regal 2", utils/partLabel) — the chip of
 * components/ui/PartRef, a callout on the model — and gives the full name on hover and to a screen reader. One place
 * for what such a reference shows, so a chip in a list and a number on the model are the same number. Nothing here
 * knows a workspace.
 *
 * Label and name are in the resolver's language (spec 13; decision 0431): the window's for the window, an output's
 * for an output — "Shelf 2 Side left" / "Regal 2 Seite links"; the number is the same in both. A name with no text in
 * that language is the other language's, with its tag where it is plain text ("Seite links [DE]").
 */

/** What a reference to a part shows of it */
export interface PartRefInfo {
  id: string
  assemblyId: string
  board: Board
  /** "Regal 2": the assembly's short word in the resolver's language and the part's number; "Regal –" for a part without a number yet */
  label: string
  /** What is written on the cut piece ("3b", Board.writtenMark, decision 0467); missing: nothing */
  mark?: string
  /** The part's own name, whole, as it stands in the resolver's language (without its marks) */
  name: string
  /** The name with its language and state, for its marks (components/ui/ShownText) */
  shown: ShownText
  /** Label and name, as running text names a part (utils/partLabel partTitle), the name with its tag and "†" where it
   *  has them (utils/textMarks plainShown): the chip's accessible name */
  title: string
}

const cache = new WeakMap<Assembly[], Map<string, Map<string, PartRefInfo>>>()

/** Every part of these assemblies by id, with its label and name in the resolver's language; worked out once per
 *  version of the parts and language */
export function partRefs(assemblies: Assembly[], tx: Texts): Map<string, PartRefInfo> {
  const key = `${tx.lang}|${tx.textLanguage ?? ''}`
  const byLang = cache.get(assemblies) ?? new Map<string, Map<string, PartRefInfo>>()
  cache.set(assemblies, byLang)
  const hit = byLang.get(key)
  if (hit) return hit
  const out = new Map<string, PartRefInfo>()
  for (const a of assemblies) {
    for (const b of a.boards) {
      const label = partLabelIn(a, b, tx)
      const shown = tx.shown('board', b, 'name')
      out.set(b.id, { id: b.id, assemblyId: a.id, board: b, label, ...(b.writtenMark ? { mark: b.writtenMark } : {}), name: shown.text, shown, title: partTitle(label, plainShown(shown)) })
    }
  }
  byLang.set(key, out)
  return out
}

/** The short label a part is referred to by — "Regal 2" — or undefined for an id that is no part of these assemblies.
 *  The one function a chip, a list and a callout on the model take a part's number from. */
export const partRefLabel = (assemblies: Assembly[], id: string, tx: Texts): string | undefined => partRefs(assemblies, tx).get(id)?.label

/** What stands on a part on the model: what is written on the cut piece where something is ("3b"), so the picture says
 *  what the wood says, else its label (decision 0467). A chip in a list shows both (components/ui/PartRef). */
export const partOnModel = (info: Pick<PartRefInfo, 'label' | 'mark'>): string => info.mark ?? info.label

/** A reference's tooltip: the part's full name and its cut size, "Regal 2 Seitenwand rechts · 720 × 300 × 18 mm" */
export function partRefTooltip(info: PartRefInfo, unit: Unit, lang: string): string {
  const d = cuttingDims(info.board)
  return `${info.title} · ${[d.length, d.width, d.thickness].map((v) => formatNumber(v, unit, lang)).join(' × ')} ${unit}`
}

/** The longest short name, characters: what fits beside a chip in a narrow row */
export const SHORT_NAME_MAX = 28

/**
 * A part's name in short, for a row that also shows its label: without its remarks in brackets ("(E32)", "(shortened
 * to 54)"), and cut at a word with "…" where it is still longer than `max` (never inside a size). The whole name stays a hover away; a name
 * that is nothing but a remark stays as it is.
 */
export function shortPartName(name: string, max = SHORT_NAME_MAX): string {
  let plain = name
  // remarks in brackets, the innermost first
  for (let before = ''; before !== plain;) { before = plain; plain = plain.replace(/\s*\([^()]*\)/g, '') }
  plain = plain.replace(/\s+/g, ' ').replace(/\s+([,;:.])/g, '$1').trim().replace(/[,;:]+$/, '').trim()
  if (!plain) plain = name.replace(/\s+/g, ' ').trim()
  if (plain.length <= max) return plain
  // cut at a word; a size ("48 × 24 mm") is one word, kept whole or left out whole (utils/nameWords)
  return `${cutAtWord(plain, max).replace(/[,;:.\s]+$/, '')}…`
}

const keyCache = new WeakMap<Assembly[], Map<string, string>>()

/** Each part's sort key: its label and name as the file holds them, so a list is in the same order in both languages */
function sortKeys(assemblies: Assembly[]): Map<string, string> {
  const hit = keyCache.get(assemblies)
  if (hit) return hit
  const out = new Map<string, string>()
  // text-ok: a sort key, from the fields as written: the same order in both languages
  for (const a of assemblies) for (const b of a.boards) out.set(b.id, partTitle(partLabel(a, b), b.name))
  keyCache.set(assemblies, out)
  return out
}

/** The ids in the order of their labels and names ("Regal 2" before "Regal 10"), as the file holds them: the same order
 *  in both languages; an id that is no part comes last */
export function sortedPartIds(assemblies: Assembly[], ids: readonly string[]): string[] {
  const keys = sortKeys(assemblies)
  const key = (id: string): string => keys.get(id) ?? `￿${id}`
  return [...new Set(ids)].sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true }))
}

/** How many references a list shows before it folds to "+N" */
export const PART_REFS_SHOWN = 5

/**
 * What a list of references shows: all of them while they are at most `max` or the list is unfolded, else the first
 * `max` and how many more. A list never folds a single one away ("+1" takes the room of the chip it hides).
 */
export function shownPartRefs(ids: readonly string[], open: boolean, max = PART_REFS_SHOWN): { shown: string[]; more: number } {
  if (open || ids.length <= max + 1) return { shown: [...ids], more: 0 }
  return { shown: ids.slice(0, max), more: ids.length - max }
}
