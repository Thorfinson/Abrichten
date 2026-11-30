import type { Finding } from './findings'

/**
 * A finding as one line (decision 0334): its sentence with the parts it names as their numbers. A check writes a
 * finding's sentence with the full names of its parts ("Regal 2 Seitenwand rechts: …"), which is right for a print and
 * for whoever reads the list as text, and makes a row of the window a paragraph. For a row the names become references
 * — a chip in the window (components/ui/PartRef), with the full name on hover —, the part a row or its group already
 * names is not said again, and the sentence can be cut at its end. Nothing here changes a finding: its `text` stays
 * the check's own words, and the row shows them whole when it is opened. Pure, so a unit test can import it
 * (tests/unit/finding-line.test.mjs).
 */

/** A piece of a finding's line: words, or a part by its id (shown by its number) */
export type LineSegment = string | { part: string }

/** How a part is named: in full, as the checks write it (label and name), and by its label alone */
export interface PartWords {
  title: string
  label: string
}

export interface FindingLine {
  /** The parts that stand before the sentence: the part the sentence was about ("<part>: …"), then the finding's
   *  parts the sentence does not name */
  lead: string[]
  /** The sentence, the parts it names as references */
  segments: LineSegment[]
  /** How many of the finding's parts the line shows nowhere (they are listed where the row is opened) */
  more: number
}

/** How many parts a line shows as chips; a further name in the sentence is written as its label */
export const LINE_CHIPS = 3

const WORD = /[\p{L}\p{N}]/u

/**
 * The line of a finding.
 *  - Every full name of one of the finding's parts in its sentence becomes a reference to that part, the longest name
 *    first, and only where the name stands as a whole (not inside a longer word).
 *  - A sentence that starts with a part and a colon ("Regal 2 Seitenwand rechts: nicht geprüft") is about that part:
 *    the part stands before the sentence, and the name and the colon go. Under a row that names the part already
 *    (`under`), the part is not named again.
 *  - At most `chips` references; a further name in the sentence is written as the part's label, and the finding's
 *    parts the sentence does not name come before it while there is room, the rest counted in `more`.
 */
export function findingLine(f: Pick<Finding, 'text' | 'partIds'>, partOf: (id: string) => PartWords | undefined, opts: { under?: string; chips?: number } = {}): FindingLine {
  const max = opts.chips ?? LINE_CHIPS
  const ids = [...new Set(f.partIds)]
  const named = ids.map((id) => ({ id, words: partOf(id) })).filter((x): x is { id: string; words: PartWords } => !!x.words?.title)
    .sort((a, b) => b.words.title.length - a.words.title.length)
  // where the sentence names a part: the longest name first, none inside another, none inside a longer word
  const hits: { start: number; end: number; id: string }[] = []
  for (const { id, words } of named) {
    for (let at = f.text.indexOf(words.title); at >= 0; at = f.text.indexOf(words.title, at + 1)) {
      const end = at + words.title.length
      if (hits.some((h) => at < h.end && end > h.start)) continue
      if ((at > 0 && WORD.test(f.text[at - 1])) || (end < f.text.length && WORD.test(f.text[end]))) continue
      hits.push({ start: at, end, id })
    }
  }
  hits.sort((a, b) => a.start - b.start)

  let left = max
  const lead: string[] = []
  const segments: LineSegment[] = []
  const push = (s: string): void => {
    if (!s) return
    const last = segments[segments.length - 1]
    if (typeof last === 'string') segments[segments.length - 1] = last + s
    else segments.push(s)
  }
  let at = 0
  hits.forEach((h, i) => {
    push(f.text.slice(at, h.start))
    at = h.end
    // the part the sentence starts with, before a colon: it stands before the sentence, and under its own row nowhere
    if (i === 0 && h.start === 0 && f.text.startsWith(': ', h.end)) {
      at = h.end + 2
      if (h.id === opts.under) return
      if (left > 0) { lead.push(h.id); left-- } else push(`${partOf(h.id)!.label}: `)
      return
    }
    if (left > 0) { segments.push({ part: h.id }); left-- } else push(partOf(h.id)!.label)
  })
  push(f.text.slice(at))

  const said = new Set(hits.map((h) => h.id))
  const unsaid = ids.filter((id) => !said.has(id) && id !== opts.under)
  const shown = unsaid.slice(0, left)
  return { lead: [...lead, ...shown], segments, more: unsaid.length - shown.length }
}

/** A line as plain words: the references as the parts' labels (for a tooltip, a test, a reader without chips) */
export function lineWords(line: FindingLine, partOf: (id: string) => PartWords | undefined): string {
  const label = (id: string): string => partOf(id)?.label ?? id
  const sentence = line.segments.map((s) => (typeof s === 'string' ? s : label(s.part))).join('')
  return [...line.lead.map(label), ...(line.more > 0 ? [`+${line.more}`] : []), sentence].join(' ').trim()
}
