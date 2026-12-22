import type { Assembly, Board } from '../types/furniture'
import { treeOrder } from './assemblyTree'
import type { Texts } from './texts'

/*
 * Part labels for the workshop: the assembly's short word plus the part's number
 * within the assembly — "Regal 2", "Schub 4", "Unterbau 12". A plain word, not a
 * code to learn; the full name stands next to it wherever there is room. The
 * label is the same in the parts column, the properties card, the cutting list,
 * the nesting sheets, the shop drawings, the boring list and the assembly
 * instruction.
 *
 * The number is stored on the board (Board.partNo) and stays when other parts
 * change; the store gives every new part the next free number of its assembly
 * (numberParts), and renumberParts closes the gaps before printing.
 */

/** Longest short word; it has to fit on a batten. */
export const MAX_SHORT_NAME = 16
/**
 * What a stored short word may hold: the first word of an assembly's name is kept whole when it is renamed
 * ("Unterkonstruktion", 17 letters). Cutting it to the typing limit on loading or showing made labels like
 * "Unterkonstruktio 12". The typing limit stays for words you type.
 */
export const MAX_STORED_SHORT_NAME = 64
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g

/** A usable short word: one line, trimmed, at most MAX_SHORT_NAME characters; '' when empty. */
export function cleanShortName(v: unknown, max = MAX_SHORT_NAME): string {
  if (typeof v !== 'string') return ''
  return v.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
}

/** The longest mark written on a piece (Board.writtenMark): what stands beside a part's label in a row. */
export const MAX_WRITTEN_MARK = 12

/** What was written on a piece, as the file keeps it: one line, trimmed, at most MAX_WRITTEN_MARK characters; '' when empty. */
export const cleanMark = (v: unknown): string => cleanShortName(v, MAX_WRITTEN_MARK)

/** The first word of the assembly name, whole: "Regalfach links" → "Regalfach" (the length limit is for words you type). */
export const defaultShortName = (name: string): string =>
  (name.replace(CONTROL_CHARS, ' ').split(/\s+/).find(Boolean) ?? '').trim()

/** The assembly's short word as the file holds it: set by the user, else the first word of its name — in the language
 *  its fields are written in. For what is kept as it is (a release's record, the order of a list: the same in both
 *  languages); a label a person reads takes shortNameIn. */
export const shortNameOf = (a: Pick<Assembly, 'name' | 'shortName'>): string =>
  // text-ok: the stored word, in the fields' language: records and sort keys, and the stand-in of shortNameIn
  cleanShortName(a.shortName, MAX_STORED_SHORT_NAME) || defaultShortName(a.name)

/** A part as its copy starts: without what names the one piece of wood — its number (the store gives the next free one)
 *  and what is written on it (decision 0467). A new part may state a mark of its own. */
export function copiedPart<T extends Partial<Board>>(b: T): T {
  const { writtenMark: _mark, ...rest } = b
  return { ...rest, partNo: undefined } as T
}

/** A usable part number: a whole number from 1 to 99 999. */
export const isPartNo = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99_999

/** "Regal 2"; a part without a number yet shows "Regal –". The label as the file holds it (shortNameOf); a label a
 *  person reads takes partLabelIn. */
export const partLabel = (a: Pick<Assembly, 'name' | 'shortName'>, b: Pick<Board, 'partNo'>): string =>
  `${shortNameOf(a)} ${isPartNo(b.partNo) ? b.partNo : '–'}`

/**
 * The assembly's short word in a language (spec 13, the owner's word; decision 0431): the word follows the language,
 * the number stays — "Regal 2" / "Shelf 2". Its short word in that language; else the first word of its name in that
 * language; else the word as stored (the other language's: a label carries no tag, it is written on the part). A
 * project that states no language for its texts: the stored word, as before.
 */
export function shortNameIn(a: Assembly, tx: Texts): string {
  const short = tx.shown('assembly', a, 'shortName')
  if (short.own && short.text) return cleanShortName(short.text, MAX_STORED_SHORT_NAME)
  const name = tx.shown('assembly', a, 'name')
  return (name.own && defaultShortName(name.text)) || shortNameOf(a)
}

/** "Shelf 2": a part's label in the resolver's language (shortNameIn); the number is the same in both */
export const partLabelIn = (a: Assembly, b: Pick<Board, 'partNo'>, tx: Texts): string =>
  `${shortNameIn(a, tx)} ${isPartNo(b.partNo) ? b.partNo : '–'}`

/** The label of every numbered part in the resolver's language, by board id (as partLabels) */
export function partLabelsIn(assemblies: Assembly[], tx: Texts): Map<string, string> {
  const out = new Map<string, string>()
  for (const a of assemblies) {
    if (!a.boards.some((b) => isPartNo(b.partNo))) continue
    const word = shortNameIn(a, tx)
    for (const b of a.boards) if (isPartNo(b.partNo)) out.set(b.id, `${word} ${b.partNo}`)
  }
  return out
}

/**
 * How a part is named in running text, options and tooltips: label and name,
 * "Regal 2 Seitenwand rechts". Every place that names a part uses this
 * (or components/ui/PartName in JSX); tests/unit/part-name-guard.test.mjs checks it.
 */
export const partTitle = (label: string | undefined, name: string): string => (label ? `${label} ${name}` : name)

/** The label of every numbered part, by board id (the store numbers every part; one without stays unlabelled). */
export function partLabels(assemblies: Assembly[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const a of assemblies) for (const b of a.boards) if (isPartNo(b.partNo)) out.set(b.id, partLabel(a, b))
  return out
}

/** Sort key of every part: the assembly in tree order (as the parts column lists it), then the number. */
export function partOrder(assemblies: Assembly[]): Map<string, number> {
  const out = new Map<string, number>()
  treeOrder(assemblies).forEach((a, i) => {
    for (const b of a.boards) out.set(b.id, i * 100_000 + (isPartNo(b.partNo) ? b.partNo : 99_999))
  })
  return out
}

/**
 * Several labels in short: "Regal 1–3, 5 · Anbau 2". Numbers of one short word are
 * sorted and runs joined; the short words keep their first-seen order. A label that
 * comes more than once (two assemblies with the same short word) is not swallowed:
 * it shows how often, "Regal 1 ×2", so the count next to it adds up.
 */
export function joinLabels(labels: string[]): string {
  const byWord = new Map<string, Map<number, number>>()
  const loose = new Map<string, number>()
  for (const l of labels) {
    const m = /^(.*) (\d+)$/.exec(l)
    if (!m) { loose.set(l, (loose.get(l) ?? 0) + 1); continue }
    const nums = byWord.get(m[1]) ?? new Map<number, number>()
    nums.set(Number(m[2]), (nums.get(Number(m[2])) ?? 0) + 1)
    byWord.set(m[1], nums)
  }
  const times = (n: number): string => (n > 1 ? ` ×${n}` : '')
  const parts = [...byWord].map(([word, counts]) => {
    const nums = [...counts.keys()].sort((x, y) => x - y)
    const runs: string[] = []
    for (let i = 0; i < nums.length; i++) {
      // a doubled number stands on its own, with its count
      if (counts.get(nums[i])! > 1) { runs.push(`${nums[i]}${times(counts.get(nums[i])!)}`); continue }
      let j = i
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1 && counts.get(nums[j + 1]) === 1) j++
      runs.push(j > i + 1 ? `${nums[i]}–${nums[j]}` : j === i + 1 ? `${nums[i]}, ${nums[j]}` : `${nums[i]}`)
      i = j
    }
    return `${word} ${runs.join(', ')}`
  })
  return [...parts, ...[...loose].map(([l, n]) => `${l}${times(n)}`)].join(' · ')
}

/**
 * Every part gets a number: missing or doubled numbers (a later part with the
 * same number) become the next free one of the assembly, in list order. The next
 * free one comes after the highest number the assembly has ever given
 * (Assembly.lastPartNo, kept up here), so a deleted part's number is not given
 * again: a label already written on a cut part names one part only. Returns the
 * same arrays and objects where nothing changes.
 */
export function numberParts(assemblies: Assembly[]): Assembly[] {
  let changed = false
  const next = assemblies.map((a) => {
    const given = isPartNo(a.lastPartNo) ? a.lastPartNo : 0
    const used = new Set<number>()
    let ok = true
    for (const b of a.boards) {
      if (!isPartNo(b.partNo) || used.has(b.partNo)) { ok = false; break }
      used.add(b.partNo)
    }
    if (ok) {
      // remember the highest number given (an older file, or numbers set from outside)
      const high = Math.max(given, ...used)
      if (high === given) return a
      changed = true
      return { ...a, lastPartNo: high }
    }
    changed = true
    const taken = new Set<number>()
    const valid = a.boards.map((b) => {
      const keep = isPartNo(b.partNo) && !taken.has(b.partNo)
      if (keep) taken.add(b.partNo as number)
      return keep
    })
    let max = Math.max(given, ...taken)
    const boards = a.boards.map((b, i) => (valid[i] ? b : { ...b, partNo: ++max }))
    return { ...a, boards, lastPartNo: max }
  })
  return changed ? next : assemblies
}

/** Every assembly numbered 1, 2, 3 … in list order, without gaps. Same arrays where nothing changes. */
// design-lock-ok: the pure renumbering; the store's renumberParts applies it under the lock
export function renumberParts(assemblies: Assembly[]): Assembly[] {
  let changed = false
  const next = assemblies.map((a) => {
    // the count starts again after the last part (Assembly.lastPartNo): the gaps are closed on request
    const last = a.boards.length || undefined
    if (a.boards.every((b, i) => b.partNo === i + 1) && (a.lastPartNo ?? undefined) === last) return a
    changed = true
    return { ...a, boards: a.boards.map((b, i) => (b.partNo === i + 1 ? b : { ...b, partNo: i + 1 })), lastPartNo: last }
  })
  return changed ? next : assemblies
}

/** The short words, as shown, that more than one of these assemblies with parts uses (doubledShortNames):
 *  the lists and prints name them, since their labels are not unique. As the file holds them; in a language: doubledWordsIn. */
export function doubledWords(assemblies: Assembly[], word: (a: Assembly) => string = shortNameOf): string[] {
  const doubled = doubledShortNames(assemblies, word)
  const out: string[] = []
  for (const a of assemblies) {
    const w = word(a)
    const key = w.toLocaleLowerCase('de')
    if (a.boards.length && doubled.has(key) && !out.some((o) => o.toLocaleLowerCase('de') === key)) out.push(w)
  }
  return out
}

/** The short words in the resolver's language that more than one of these assemblies with parts uses: two
 *  assemblies may share a word in one language and not in the other */
export const doubledWordsIn = (assemblies: Assembly[], tx: Texts): string[] => doubledWords(assemblies, (a) => shortNameIn(a, tx))

/** Short words (lower case) that more than one assembly with parts uses: their labels would be ambiguous. */
export function doubledShortNames(assemblies: Assembly[], word: (a: Assembly) => string = shortNameOf): Set<string> {
  const seen = new Set<string>()
  const doubled = new Set<string>()
  for (const a of assemblies) {
    if (a.boards.length === 0) continue
    const key = word(a).toLocaleLowerCase('de')
    if (seen.has(key)) doubled.add(key)
    seen.add(key)
  }
  return doubled
}
