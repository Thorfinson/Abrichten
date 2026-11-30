/*
 * An answer of the assistant, read as formatted text (decision 0375). A provider's answer is text in the light markup
 * such answers are written in (Markdown): headings, lists, tables, emphasis, code. This file reads that text into a
 * small tree of a fixed set of kinds; components/ai/AnswerText.tsx draws each kind as an element of its own choosing.
 * Nothing in the text names an element: a tag, an attribute or a script written into an answer is no kind of this
 * tree, and stays the characters it is.
 *
 * What is read: headings (# to ######), paragraphs with their line breaks, **strong** and *emphasis* (also with _),
 * `code`, fenced code, bullet and numbered lists with nesting, tables whose rows begin with |, quotes, a rule, and
 * links — [words](address) and a bare http or https address. An address is a link only when links.ts takes it (http
 * or https); a picture (![words](address)) is read as a link to it and is never loaded. Everything else stays text.
 *
 * Stricter than the usual readers where a number could change: a mark of emphasis counts only at the edge of a word,
 * so "600*400*18" and "count_parts" stay as written.
 *
 * While an answer is still being written (`live`), only finished markup is read. What is not finished stays text: a
 * line that may yet become a heading, a rule, an item of a list or a table (kind `raw`), and within a line everything
 * from the first mark that is not closed yet. So nothing drawn is taken back when the next piece arrives: the kinds
 * read from a beginning of a text are the beginning of the kinds read from any longer one
 * (tests/unit/answer-text.test.mjs holds this for every length of a long answer).
 */
import { safeHref } from './links'

/** A piece of a line */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'em'; children: Inline[] }
  | { kind: 'code'; text: string }
  /** `href` is an address links.ts took: http or https */
  | { kind: 'link'; href: string; children: Inline[] }

/** How a table's column is set: as its rule under the head says, or not said */
export type Align = 'left' | 'center' | 'right' | null

/** A piece of an answer */
export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { kind: 'paragraph'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'list'; ordered: boolean; /** the number of the first item of a numbered list */ start: number; items: Block[][] }
  | { kind: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'rule' }
  /** Only while an answer is being written: text whose markup is not finished, shown as the characters it is */
  | { kind: 'raw'; text: string }

/** Lists and quotes inside one another; deeper, the text is a paragraph */
const MAX_NESTING = 8
/** Strong and emphasis inside one another; deeper, the marks stay text */
const MAX_EMPHASIS = 6
/** The longest words and the longest address of a link; longer, the brackets stay text */
const MAX_LINK_WORDS = 1000
const MAX_ADDRESS = 2000

const BLANK = /^\s*$/
const HEADING = /^(#{1,6})[ \t]+(\S.*)$/
const RULE = /^(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/
const FENCE = /^(`{3,}|~{3,})(.*)$/
const ITEM = /^([-*+]|\d{1,9}[.)])([ \t]+)(\S.*)$/
const QUOTED = /^ *> ?/
/** The row under a table's head: a rule per column, with a colon where the column is set to a side */
const TABLE_RULE = /^\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
/** The beginning of such a row, as far as it is written */
const TABLE_RULE_BEGUN = /^(?:\|[|:\- \t]*)?$/
const PUNCTUATION = /[!-/:-@[-`{-~]/
const WORD = /[\p{L}\p{N}]/u
const SPACE = /\s/
const ADDRESS = /https?:\/\/[^\s<>`]*/y

/**
 * The answer as its pieces. `live`: the text is still being written, its last line has no end yet, and only finished
 * markup is read (above). It never throws, whatever the text.
 */
export function parseAnswer(text: string, options: { live?: boolean } = {}): Block[] {
  const live = options.live === true
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/^[ \t]+/, (space) => space.replace(/\t/g, '    ')))
  // a text that is whole: the line end at its very end begins no further line
  if (!live && lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return blocksOf(lines, live, 0)
}

const indentOf = (line: string): number => /^ */.exec(line)![0].length
const dedent = (line: string, by: number): string => line.slice(Math.min(by, indentOf(line)))

/**
 * A line still being written that may yet become something else than a paragraph's text: a heading without its
 * words, a rule, the mark of a list's item, a quote without its words, a fence, the first row of a table. It stays
 * text until it is decided.
 */
function undecided(s: string, inParagraph: boolean): boolean {
  if (/^#{1,6}[ \t]*$/.test(s)) return true
  if (/^(?:(?:-[ \t]*)+|(?:\*[ \t]*)+|(?:_[ \t]*)+|\+[ \t]*)$/.test(s)) return true
  // a numbered item begins a list within a paragraph only with 1
  if (/^\d{1,9}(?:[.)][ \t]*)?$/.test(s)) return !inParagraph || /^1(?:[.)][ \t]*)?$/.test(s)
  if (/^>[ \t]*$/.test(s)) return true
  if (/^(?:`{1,2}|~{1,2})$/.test(s) || /^`{3,}[^`]*$/.test(s) || /^~{3,}/.test(s)) return true
  return s[0] === '|'
}

function closesFence(line: string, mark: string): boolean {
  const s = line.trim()
  return s.length >= mark.length && s[0] === mark[0] && /^(?:`+|~+)$/.test(s)
}

/** A table row's cells: split at each | that no backslash stands before, without the | at its ends */
function cellsOf(row: string): string[] {
  const s = row.trim().replace(/^\|/, '')
  const cells: string[] = []
  let cell = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) cell += s[i] + s[++i]
    else if (s[i] === '|') { cells.push(cell.trim()); cell = '' }
    else cell += s[i]
  }
  if (cell.trim() || !cells.length) cells.push(cell.trim())
  return cells
}

const alignOf = (rule: string): Align => (rule.startsWith(':') && rule.endsWith(':') ? 'center' : rule.endsWith(':') ? 'right' : rule.startsWith(':') ? 'left' : null)

interface Item { indent: number; ordered: boolean; number: number; /** where the item's own text begins */ col: number; words: string }

function itemAt(line: string): Item | null {
  const indent = indentOf(line)
  const found = ITEM.exec(line.slice(indent))
  if (!found) return null
  const ordered = found[1].length > 1
  return { indent, ordered, number: ordered ? Number.parseInt(found[1], 10) : 0, col: indent + found[1].length + (found[2].length > 4 ? 1 : found[2].length), words: found[3] }
}

/**
 * The lines as blocks. `live`: the last of the lines is still being written. `depth`: how many lists and quotes
 * these lines stand in.
 */
function blocksOf(lines: readonly string[], live: boolean, depth: number): Block[] {
  const out: Block[] = []
  const end = lines.length
  const last = end - 1
  let para: string[] = []
  /** The paragraph's last line has its end (it is not the line still being written) */
  let paraEnded = true
  /** The paragraph collected so far. `open`: it may still go on, so only its finished marks are read */
  const flush = (open: boolean): void => {
    if (!para.length) return
    const text = para.join('\n')
    out.push({ kind: 'paragraph', children: open ? withoutLineEnd(inlineOf(paraEnded ? `${text}\n` : text, true)) : inlineOf(text, false) })
    para = []
    paraEnded = true
  }
  /** From this line on nothing is decided yet: it stays the text it is, and the paragraph before it may go on */
  const rest = (from: number): Block[] => {
    flush(true)
    const text = lines.slice(from).join('\n').replace(/\s+$/, '')
    if (text) out.push({ kind: 'raw', text })
    return out
  }

  let i = 0
  while (i < end) {
    const line = lines[i]
    const partial = live && i === last
    if (BLANK.test(line)) {
      // nothing has come of the line still being written: what stands before it may go on
      if (partial) break
      flush(false)
      i++
      continue
    }
    const indent = indentOf(line)
    const s = line.slice(indent)
    if (depth < MAX_NESTING) {
      if (partial && undecided(s, para.length > 0)) return rest(i)

      // fenced code: to the fence that closes it, or to the end
      const fence = FENCE.exec(s)
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
        flush(false)
        const body: string[] = []
        let j = i + 1
        for (; j < end; j++) {
          if (closesFence(lines[j], fence[1]) || (live && j === last && lines[j] === '')) { j++; break }
          body.push(dedent(lines[j], indent))
        }
        out.push({ kind: 'code', text: body.join('\n') })
        i = j
        continue
      }

      const heading = HEADING.exec(s)
      if (heading) {
        flush(false)
        const words = partial ? heading[2] : heading[2].replace(/[ \t]+#+[ \t]*$/, '').trimEnd()
        out.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, children: inlineOf(words, partial) })
        i++
        continue
      }

      if (RULE.test(s)) {
        flush(false)
        out.push({ kind: 'rule' })
        i++
        continue
      }

      if (s[0] === '>') {
        const inner: string[] = []
        let j = i
        while (j < end && /^ *>/.test(lines[j])) inner.push(lines[j++].replace(QUOTED, ''))
        // nothing has come of the line still being written: the quote may go on with it
        const waits = live && j === last && BLANK.test(lines[last])
        if (waits) inner.push('')
        const reaches = live && (j === end || waits)
        const children = blocksOf(inner, reaches, depth + 1)
        if (children.length) {
          flush(false)
          out.push({ kind: 'quote', children })
          i = j
          continue
        }
        // a quote without words is none
        if (reaches) return rest(i)
        for (let k = i; k < j; k++) para.push(lines[k].trim())
        i = j
        continue
      }

      const item = itemAt(line)
      if (item && (!para.length || !item.ordered || item.number === 1)) {
        flush(false)
        const list = listAt(lines, i, live, depth)
        out.push(list.block)
        i = list.next
        continue
      }

      // a table: a row, the rule under it with as many columns, then its rows
      if (s[0] === '|' && i + 1 < end) {
        const under = lines[i + 1].trim()
        if (live && i + 1 === last) {
          if (TABLE_RULE_BEGUN.test(under)) return rest(i)
        } else if (TABLE_RULE.test(under)) {
          const head = cellsOf(s)
          const rules = cellsOf(under)
          if (head.length === rules.length) {
            flush(false)
            const rows: Inline[][][] = []
            let j = i + 2
            for (; j < end; j++) {
              const row = lines[j].trimStart()
              if (row[0] !== '|') break
              const cells = cellsOf(row)
              // the row still being written: its last cell is not closed until its | stands
              const writing = live && j === last && !/(?:^|[^\\])\|[ \t]*$/.test(row)
              rows.push(head.map((_, c) => inlineOf(cells[c] ?? '', writing && c === cells.length - 1)))
            }
            out.push({ kind: 'table', align: rules.map(alignOf), head: head.map((cell) => inlineOf(cell, false)), rows })
            i = j
            continue
          }
        }
      }
    }

    para.push(partial ? s : s.trimEnd())
    paraEnded = !partial
    i++
  }
  flush(live)
  return out
}

/** A list from its first item on: the items of one kind that follow one another, each with the lines set in under it */
function listAt(lines: readonly string[], from: number, live: boolean, depth: number): { block: Block; next: number } {
  const end = lines.length
  const last = end - 1
  const first = itemAt(lines[from])!
  const items: Block[][] = []
  let i = from
  for (;;) {
    const item = itemAt(lines[i])!
    const body = [item.words]
    let j = i + 1
    /** One past the last line that is the item's own */
    let own = j
    for (; j < end; j++) {
      const line = lines[j]
      if (BLANK.test(line)) { body.push(''); continue }
      const indent = indentOf(line)
      if (indent >= item.col) body.push(line.slice(item.col))
      // an item set in by two or more is this item's, also where it does not reach the item's text
      else if (indent >= item.indent + 2 && itemAt(line)) body.push(line.slice(indent))
      else break
      own = j + 1
    }
    /** The item holds the line still being written */
    const open = live && j === end
    if (!open) body.length = own - i
    items.push(blocksOf(body, open, depth + 1))
    i = open ? end : own
    let k = i
    while (k < end && BLANK.test(lines[k]) && !(live && k === last)) k++
    const next = k < end ? itemAt(lines[k]) : null
    if (!next || next.ordered !== first.ordered) break
    i = k
  }
  return { block: { kind: 'list', ordered: first.ordered, start: first.number, items }, next: i }
}

/** A mark of emphasis that may still open: a run of * or _ */
interface Mark { kind: 'mark'; ch: string; count: number; at: number }
type Piece = Inline | Mark

/** The pieces as they are drawn: a mark that found no partner is its characters */
function plain(pieces: readonly Piece[]): Inline[] {
  const out: Inline[] = []
  for (const piece of pieces) {
    const node: Inline = piece.kind === 'mark' ? { kind: 'text', text: piece.ch.repeat(piece.count) } : piece
    const before = out[out.length - 1]
    if (node.kind === 'text' && before?.kind === 'text') out[out.length - 1] = { kind: 'text', text: before.text + node.text }
    else out.push(node)
  }
  return out
}

/** Without the line end at the very end (an open paragraph is read with it, so its last line counts as ended) */
function withoutLineEnd(nodes: Inline[]): Inline[] {
  const end = nodes[nodes.length - 1]
  if (end?.kind !== 'text' || !end.text.endsWith('\n')) return nodes
  const text = end.text.slice(0, -1)
  return text ? [...nodes.slice(0, -1), { kind: 'text', text }] : nodes.slice(0, -1)
}

/** Where the runs of backticks begin, by their length */
function tickRuns(s: string): Map<number, number[]> {
  const runs = new Map<number, number[]>()
  for (let i = s.indexOf('`'); i >= 0;) {
    let j = i
    while (s[j] === '`') j++
    const at = runs.get(j - i)
    if (at) at.push(i)
    else runs.set(j - i, [i])
    i = s.indexOf('`', j)
  }
  return runs
}

const runOf = (s: string, at: number): number => {
  let j = at
  while (s[j] === s[at]) j++
  return j - at
}

/** Code within a line: its line ends are spaces, and one space at each end is the fence's, not the code's */
function codeOf(text: string): string {
  const flat = text.replace(/\n/g, ' ')
  return flat.length > 2 && flat.startsWith(' ') && flat.endsWith(' ') && flat.trim() ? flat.slice(1, -1) : flat
}

/** A bare address without what stands after it: the full stop of its sentence, the bracket it was written in */
function addressOf(whole: string): string {
  let s = whole
  for (;;) {
    const c = s[s.length - 1]
    const pair = c === ')' ? '(' : c === ']' ? '[' : c === '}' ? '{' : null
    if (/[.,;:!?'"*_~|]/.test(c) || (pair && s.split(c).length > s.split(pair).length)) s = s.slice(0, -1)
    else return s
  }
}

type Link = { words: string; href: string; end: number }

/**
 * A link written as [words](address) or [words](address "title"), from its opening bracket. null: this is none.
 * 'undecided' (only while the answer is being written): it is not finished, and may yet become one.
 */
function linkAt(s: string, open: number, live: boolean, closingTicks: (from: number, n: number) => number): Link | 'undecided' | null {
  const unfinished = live ? 'undecided' : null
  // the words: to the bracket that closes, with no other bracket before it; code among them keeps its brackets
  let j = open + 1
  for (;; j++) {
    if (j >= s.length) return unfinished
    if (j - open > MAX_LINK_WORDS) return null
    const c = s[j]
    if (c === '\\') j++
    else if (c === '`') {
      const n = runOf(s, j)
      const close = closingTicks(j + n, n)
      if (close >= 0 && !(live && close + n >= s.length)) j = close + n - 1
      else if (live) return 'undecided'
      else j += n - 1
    } else if (c === '[') return null
    else if (c === ']') break
  }
  if (j + 1 >= s.length) return unfinished
  if (s[j + 1] !== '(') return null
  // the address: no white space in it, its brackets in pairs
  let k = j + 2
  while (s[k] === ' ' || s[k] === '\t') k++
  const start = k
  for (let depth = 0; ; k++) {
    if (k >= s.length) return unfinished
    if (k - start > MAX_ADDRESS) return null
    const c = s[k]
    if (c === '\\') k++
    else if (c === '(') depth++
    else if (c === ')') { if (depth === 0) break; depth-- }
    else if (SPACE.test(c)) break
  }
  if (k >= s.length) return unfinished
  const href = s.slice(start, k).replace(/\\([!-/:-@[-`{-~])/g, '$1')
  if (s[k] !== ')') {
    // a title in quotes after the address: read over
    while (s[k] === ' ' || s[k] === '\t') k++
    if (k >= s.length) return unfinished
    const quote = s[k]
    if (quote === '"' || quote === '\'') {
      const from = k
      for (k++; ; k++) {
        if (k >= s.length) return unfinished
        if (k - from > MAX_LINK_WORDS || s[k] === '\n') return null
        if (s[k] === '\\') k++
        else if (s[k] === quote) break
      }
      k++
      while (s[k] === ' ' || s[k] === '\t') k++
      if (k >= s.length) return unfinished
    }
    if (s[k] !== ')') return null
  }
  return href ? { words: s.slice(open + 1, j), href, end: k + 1 } : null
}

/**
 * The text of a line, a paragraph or a cell as its pieces. `live`: the text may still go on at its end, so
 * everything from the first mark that is not closed yet stays text. `links`: off within a link's own words.
 */
function inlineOf(s: string, live: boolean, links = true): Inline[] {
  const pieces: Piece[] = []
  /** The places in `pieces` of the marks that may still open, and for each how deep the emphasis after it goes */
  const openers: number[] = []
  const reach: number[] = []
  /** Below this place in `openers` no mark of the character waits */
  const floors: Record<string, number> = { '*': 0, _: 0 }
  let text = ''
  /** While being written: from here on nothing is decided */
  let stop = -1
  let ticks: Map<number, number[]> | null = null

  const settle = (): void => {
    if (text) { pieces.push({ kind: 'text', text }); text = '' }
  }
  /** Where the run of n backticks begins that closes one before `from`; -1: none */
  const closingTicks = (from: number, n: number): number => {
    const at = (ticks ??= tickRuns(s)).get(n)
    if (!at) return -1
    let low = 0
    let high = at.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (at[mid] < from) low = mid + 1
      else high = mid
    }
    return low < at.length ? at[low] : -1
  }
  /** A run of * or _: it closes the nearest run of its character that waits, as strong (two of each) or emphasis */
  const mark = (ch: string, run: number, place: number, opens: boolean, closes: boolean): void => {
    settle()
    let count = run
    let at = place
    while (closes && count > 0) {
      let k = openers.length - 1
      while (k >= floors[ch] && (pieces[openers[k]] as Mark).ch !== ch) k--
      if (k < floors[ch]) { floors[ch] = openers.length; break }
      let deep = 0
      for (let r = k; r < reach.length; r++) deep = Math.max(deep, reach[r])
      if (deep >= MAX_EMPHASIS) {
        // too deep: the marks that wait from here on stay text
        openers.length = reach.length = k
        if (k > 0) reach[k - 1] = Math.max(reach[k - 1], deep)
      } else {
        const opener = pieces[openers[k]] as Mark
        const both = opener.count >= 2 && count >= 2
        const node: Inline = { kind: both ? 'strong' : 'em', children: plain(pieces.splice(openers[k] + 1)) }
        const used = both ? 2 : 1
        opener.count -= used
        count -= used
        at += used
        if (opener.count === 0) { pieces.pop(); k-- }
        openers.length = reach.length = k + 1
        if (k >= 0) reach[k] = Math.max(reach[k], deep + 1)
        pieces.push(node)
      }
      floors['*'] = Math.min(floors['*'], openers.length)
      floors._ = Math.min(floors._, openers.length)
    }
    if (count === 0) return
    if (opens) {
      openers.push(pieces.length)
      reach.push(0)
      pieces.push({ kind: 'mark', ch, count, at })
    } else text += ch.repeat(count)
  }

  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === '\\') {
      if (i + 1 >= s.length) {
        if (live) { stop = i; break }
        text += c
        i++
      } else if (PUNCTUATION.test(s[i + 1]) || s[i + 1] === '\n') {
        // a mark meant as itself; before a line end the backslash asks for the line break, which is kept anyway
        text += s[i + 1]
        i += 2
      } else {
        text += c
        i++
      }
    } else if (c === '`') {
      const n = runOf(s, i)
      const close = closingTicks(i + n, n)
      if (close >= 0 && !(live && close + n >= s.length)) {
        settle()
        pieces.push({ kind: 'code', text: codeOf(s.slice(i + n, close)) })
        i = close + n
      } else if (live) {
        stop = i
        break
      } else {
        text += s.slice(i, i + n)
        i += n
      }
    } else if (links && (c === '[' || (c === '!' && s[i + 1] === '['))) {
      const open = c === '!' ? i + 1 : i
      const link = linkAt(s, open, live, closingTicks)
      if (link === 'undecided') { stop = i; break }
      if (!link) {
        text += s.slice(i, open + 1)
        i = open + 1
        continue
      }
      const href = safeHref(link.href)
      if (href) {
        settle()
        // a picture is its link, never loaded; a link without words shows its address
        pieces.push({ kind: 'link', href, children: link.words.trim() ? inlineOf(link.words, false, false) : [{ kind: 'text', text: link.href }] })
      } else text += s.slice(i, link.end)
      i = link.end
    } else if (c === '*' || c === '_') {
      const n = runOf(s, i)
      // a run at the very end may still grow, and what follows it is not known
      if (live && i + n >= s.length) { stop = i; break }
      const before = i > 0 ? s[i - 1] : ' '
      const after = i + n < s.length ? s[i + n] : ' '
      mark(c, n, i, !SPACE.test(after) && !WORD.test(before), !SPACE.test(before) && !WORD.test(after))
      i += n
    } else if (links && c === 'h' && (s.startsWith('http://', i) || s.startsWith('https://', i)) && (i === 0 || !WORD.test(s[i - 1]))) {
      ADDRESS.lastIndex = i
      const whole = ADDRESS.exec(s)![0]
      if (live && i + whole.length >= s.length) { stop = i; break }
      const address = addressOf(whole)
      const href = safeHref(address)
      if (href) {
        settle()
        pieces.push({ kind: 'link', href, children: [{ kind: 'text', text: address }] })
      } else text += address
      i += address.length
    } else {
      text += c
      i++
    }
  }
  settle()
  if (!live) return plain(pieces)

  // still being written: a mark that waits may yet be closed, so from the first of them on the text stays as it is
  const cut = openers.length ? (pieces[openers[0]] as Mark).at : stop
  const out = plain(openers.length ? pieces.slice(0, openers[0]) : pieces)
  if (cut < 0 || cut >= s.length) return out
  const tail = s.slice(cut)
  const before = out[out.length - 1]
  if (before?.kind === 'text') out[out.length - 1] = { kind: 'text', text: before.text + tail }
  else out.push({ kind: 'text', text: tail })
  return out
}
