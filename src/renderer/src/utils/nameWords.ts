/*
 * The words of a part's name, for every place that shortens one (a step's title that says what the names of its parts
 * share, a row's short name): a size written into the name — "48 × 24", "48 x 24 x 1200 mm", "4,8 × 2,4 cm" — is one
 * word. It is kept whole or dropped whole, never cut: "Musterlatte 48 ×" reads as a mistake, and half a size is a
 * wrong size.
 */

/** A number with the unit that may follow it (never the first letters of a word: "24 mittel" has no unit) */
const NUMBER = String.raw`\d+(?:[.,]\d+)?(?:\s?(?:mm|cm|m|in)(?![\p{L}\p{N}])|\s?[″"])?`
/** Two or more numbers with a multiplication sign between them: × or the letter x, with or without spaces */
const SIZE = new RegExp(String.raw`${NUMBER}(?:\s*[×xX]\s*${NUMBER})+`, 'gu')

/** The words of a name, split at its spaces; a size is one word, with what is written onto it ("(48 × 24)," stays one) */
export function nameWords(name: string): string[] {
  // the places inside a size, where a space does not end a word
  const inSize = new Set<number>()
  for (const m of name.matchAll(SIZE)) for (let i = m.index; i < m.index + m[0].length; i++) inSize.add(i)
  const out: string[] = []
  let word = ''
  for (let i = 0; i < name.length; i++) {
    if (/\s/.test(name[i]) && !inSize.has(i)) { if (word) out.push(word); word = '' } else word += name[i]
  }
  if (word) out.push(word)
  return out
}

/**
 * What the names of several parts share from their start, in whole words: the whole name where they are alike, else
 * their first words, without the comma or dash these end in where the names go on ("Musterseite, links"). A size the
 * names do not share to its end is not among them. Empty where they share nothing.
 */
export function sharedName(names: readonly string[]): string {
  const words = names.map(nameWords)
  if (!words.length) return ''
  let k = 0
  while (words.every((w) => k < w.length && w[k] === words[0][k])) k++
  return words[0].slice(0, k).join(' ').replace(/[\s,;:–-]+$/, '')
}

/**
 * A name cut to at most `max` characters at a word (a size is one word): the whole words that fit, where they fill
 * more than half of the room; else the name cut at `max` — but never inside a size, which is then left out whole (and
 * kept whole where the name begins with it). Without what a cut leaves at its end (a comma, a dash). The name itself
 * where it fits.
 */
export function cutAtWord(name: string, max: number): string {
  if (name.length <= max) return name
  const words = nameWords(name)
  let fit = ''
  for (const w of words) {
    const next = fit ? `${fit} ${w}` : w
    if (next.length > max) break
    fit = next
  }
  if (fit.length > max / 2) return fit
  // too little fits in whole words: the name is cut at the limit, unless that lies inside a size
  const cutsSize = [...name.matchAll(SIZE)].some((m) => m.index < max && m.index + m[0].length > max)
  return cutsSize ? (fit || words[0]) : name.slice(0, max)
}
