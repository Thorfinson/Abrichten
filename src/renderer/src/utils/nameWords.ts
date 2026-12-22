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

/*
 * The words of a name that only say where the part sits, in both languages. Sides stand anywhere in a name after its
 * first word ("Musterfuß vorn links"); what a part sits at — a post, a corner, the oven — is a place only after a comma,
 * a dash, a side or a word like "under" ("Musterfuß, Pfosten 2", "Musterfuß hinten Ecke"), or with its letter or number
 * ("Griff Schublade 2"), because elsewhere it says what the part is ("Griff Schublade"). A list on purpose: a word that is
 * not in it tells two parts apart — a colour, a model, a size, "innen" and "außen" of a runner —, and a list too short
 * only makes one line more.
 */
const SIDES = new Set(('links rechts vorn vorne hinten oben unten mitte left right front rear back top bottom middle centre center').split(' '))
const PLACES = new Set(('linke linker linkes linken rechte rechter rechtes rechten vordere vorderer vorderes vorderen hintere hinterer hinteres hinteren '
  + 'seite ecke wand pfosten stütze ständer ende stirn stirnseite boden fach feld reihe tür schublade auszug nische sockel schrank unterschrank regal insel '
  + 'ofen backofen herd kochfeld spüle spülstein spülbecken spülmaschine geschirrspüler kühlschrank '
  + 'side corner wall post end floor bay row door drawer niche plinth cabinet shelf island oven hob cooktop sink dishwasher fridge').split(' '))
/** German writes a place as one word: "Seitenpfosten", "Fensterseite", "Raumecke" */
const PLACE_ENDS = /(?:seite|ecke|wand|pfosten|stütze|ständer)$/
/** Words that lead to a place, and those that only join two */
const LEADS = new Set(('unter über neben vor hinter an am im in bei beim under above below beside behind at near').split(' '))
const JOINS = new Set(('und der die das dem den des and the of').split(' '))
/** The letter or number of a place: "B", "2", "A1"; more digits may be a size */
const PLACE_NO = /^(?:[a-z]\d?|\d[a-z]?)$/

/** Per word of a name, whether it only says where the part sits; the first word never does: it says what the part is */
function placeFlags(words: readonly string[]): boolean[] {
  const bare = words.map((w) => w.toLowerCase().replace(/^[("„]+|[\s,;:.)"“–-]+$/g, ''))
  const parts = (w: string): string[] => w.split(/[-/]/).filter(Boolean)
  const spot = (w: string): boolean => parts(w).length > 0 && parts(w).every((p) => PLACES.has(p) || SIDES.has(p) || PLACE_ENDS.test(p))
  const side = (w: string): boolean => parts(w).length > 0 && parts(w).every((p) => SIDES.has(p))
  const flags: boolean[] = []
  // after a comma, a dash, a side or a leading word a place is told
  let told = false
  bare.forEach((w, i) => {
    if (i > 0 && (/[,;:–-]$/.test(words[i - 1]) || /^[–-]$/.test(words[i]) || (i > 1 && side(bare[i - 1])) || LEADS.has(w))) told = true
    const numbered = i > 0 && PLACE_NO.test(w) && flags[i - 1] && !SIDES.has(bare[i - 1]) && (spot(bare[i - 1]) || JOINS.has(bare[i - 1]))
    flags.push(i > 0 && (w === '' || side(w) || LEADS.has(w) || JOINS.has(w) || numbered
      || (spot(w) && (told || (i + 1 < bare.length && PLACE_NO.test(bare[i + 1]))))))
  })
  return flags
}

/** What a name says of the part apart from where it sits, as one text to compare: two names with the same are one kind of
 *  thing — "Musterfuß 12 mm, hinten links" and "Musterfuß 12 mm, Pfosten 2" —, any other word tells them apart */
export function placelessName(name: string): string {
  const words = nameWords(name), places = placeFlags(words)
  return words.filter((_, i) => !places[i]).map((w) => w.replace(/[\s,;:–-]+$/, '')).filter(Boolean).join(' ')
}

/**
 * What to call several parts of one kind: their name where it is one, else the words of the first that all of them have
 * and that do not say a place ("Musterfuß 12 mm" for "Musterfuß 12 mm, hinten" and "Musterfuß 12 mm, Pfosten 2").
 */
export function kindName(names: readonly string[]): string {
  if (new Set(names).size <= 1) return names[0] ?? ''
  const all = names.map((n) => new Set(placelessName(n).split(' ')))
  return placelessName(names[0]).split(' ').filter((w) => all.every((s) => s.has(w))).join(' ') || names[0]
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
