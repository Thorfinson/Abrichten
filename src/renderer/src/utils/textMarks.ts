import type { AcceptedTexts, Lang, Project, WordStamp } from '../types/furniture'
import { STATE_CLASSES, knownClass, type UiState } from './stateColors'
import {
  printedText, textSides, textsOf, textTag, UNREAD_MARK, type PrintedText, type ShownText, type TextHolder, type TextOwner, type TextPair, type Texts
} from './texts'
import { byWordSaid, heldByWord, projectWordOf } from './byWord'

/*
 * The marks of a text in two languages (spec 13; decisions 0420, 0431): what the window shows beside a text and what a
 * print says of it, from the one rule (utils/texts.ts). Nothing here uses React, the store or the window: the
 * components (components/ui/ShownText, TextField), the documents and the scripts call it.
 *
 * In the window a text stands in the window's language and carries one mark per state it is in:
 *  other    no text in this language: the other language's stands, muted, with its tag ("DE") — no state colour, a
 *           missing translation is no finding (decision 0420)
 *  older    what stands is the older side: the other language's text changed after it — "to look at", the colour of a
 *           warning (decision 0181)
 *  changed  both languages changed since they last said the same — which one is current the app cannot tell, the
 *           colour of "not known" (decision 0181)
 *  unread   written by a script or the assistant, and no person has read it in the window — the look of an estimated
 *           value (decision 0364) and the print's "†"
 *  quote    the translation of a quote: the quote itself stays as it was said (the owner's word, spec 13)
 * Where only plain text fits (a tooltip, an option, a label drawn on the model) a text carries its tag and its "†".
 *
 * On paper a print is in one language, and each text is said by printText: its tag where it stands in the other
 * language, "†" where no person read it. A print counts both and says them in its head line, and a foot note says what
 * "†" means.
 */

// ── In the window ────────────────────────────────────────────────────────────────

export const TEXT_MARKS = ['other', 'older', 'changed', 'unread', 'quote'] as const
export type TextMark = (typeof TEXT_MARKS)[number]

/** The state whose colour a mark takes (decision 0181); null: none — `other` is muted, `unread` takes the look of an
 *  estimated value (decision 0364), `quote` the text's own colour */
export const TEXT_MARK_STATE: Readonly<Record<TextMark, UiState | null>> = { other: null, older: 'warning', changed: 'unknown', unread: null, quote: null }

/** The class of a mark's words on the dark chrome: its state's soft colour, the estimated look, or muted */
export function textMarkClass(mark: TextMark): string {
  const state = TEXT_MARK_STATE[mark]
  if (state) return STATE_CLASSES[state].soft
  return mark === 'unread' ? knownClass('estimated') : 'text-chrome-muted'
}

/**
 * The marks of a text as it stands in a language (ShownText), in the order they are shown. `base`: the language its
 * field is in (textSides), to tell the translation of a quote from the quote; without it a quote carries no mark.
 * A text of a project that states no language, and an empty one, carries none.
 */
export function textMarks(s: ShownText, base?: Lang | null): TextMark[] {
  if (s.state === 'unstated' || !s.text) return []
  const out: TextMark[] = []
  if (!s.own) out.push('other')
  if (s.older) out.push(s.state === 'bothChanged' ? 'changed' : 'older')
  if (s.unread) out.push('unread')
  if (s.quote && base && s.lang && s.lang !== base) out.push('quote')
  return out
}

/** The marks of a text of an owner, read through a resolver (the language the field is in found from the owner) */
export function textMarksOf(tx: Texts, kind: TextOwner, owner: TextHolder & object, path: string): { shown: ShownText; marks: TextMark[] } {
  const shown = tx.shown(kind, owner, path)
  return { shown, marks: textMarks(shown, textSides(kind, owner, path, tx.textLanguage)?.base) }
}

/** A text as plain text in the window, where no mark can stand beside it: with "†" where no person read it, and its
 *  tag where it is in the other language ("Steckdose [DE]") */
export function plainShown(s: ShownText): string {
  if (s.state === 'unstated' || !s.text) return s.text
  return `${s.text}${s.unread ? UNREAD_MARK : ''}${!s.own && s.lang ? textTag(s.lang) : ''}`
}

/**
 * The words of a mark, for its chip and its tooltip (i18n `texts.mark`): `other` shows the tag of the language that
 * stands ("DE"), `older` names the other language ("älter als EN"), `unread` is "†" and says who wrote it.
 * `other`: the language beside the one the text is read in.
 */
export function textMarkWords(mark: TextMark, s: ShownText, other: Lang, t: (key: string, o?: Record<string, unknown>) => string): { label: string; title: string } {
  if (mark === 'unread') return { label: UNREAD_MARK, title: t(`texts.mark.unread_${s.unread === 'assistant' ? 'assistant' : 'script'}`) }
  if (mark === 'other') {
    const tag = (s.lang ?? other).toUpperCase()
    return { label: tag, title: t('texts.mark.otherTitle', { tag }) }
  }
  const tag = other.toUpperCase()
  return { label: t(`texts.mark.${mark}`, { tag }), title: t(`texts.mark.${mark}Title`, { tag }) }
}

/** The words of each mark in the key of the marks (TextMarkKey), with the other language's tag */
export function textMarkKeyWords(t: (key: string, o?: Record<string, unknown>) => string, other: Lang): { mark: TextMark; words: string }[] {
  const tag = other.toUpperCase()
  return TEXT_MARKS.map((mark) => ({
    mark,
    words: mark === 'other' ? t('texts.mark.otherKey', { tag }) : mark === 'unread' ? `${UNREAD_MARK} ${t('texts.mark.unread')}` : t(`texts.mark.${mark}`, { tag })
  }))
}

// ── On paper ─────────────────────────────────────────────────────────────────────

/** What a print said that its reader must know: texts in the other language with their tag, texts no person read */
export interface PrintTally {
  /** The print's language */
  lang: Lang
  /** The project states the language of its texts: without it every text is printed as written, with no marks */
  stated: boolean
  /** Texts printed in the other language with their tag: none in this language, or this language's is the older side */
  tagged: number
  /** Texts printed with "†": a script or the assistant wrote them, and no person read them */
  unread: number
  /** Translations printed that a person accepted on their word outside the window and no person read in it (decision
   *  0444), by the word; only where there are some */
  byWord?: { word: WordStamp; count: number }[]
}

/**
 * The texts of a print in one language: the resolver (utils/texts textsOf) whose text that stands is the one the print
 * says — `tx(kind, owner, path)` and `tx.print` are printText — and which counts, once per text, what it printed
 * with a tag or a "†" (`tally`). One per print: a document builder takes it, says every text through it, and then its
 * head line (printTextsLine) and foot note (printTextsFoot).
 */
export interface PrintTexts extends Texts {
  tally(): PrintTally
  /** A material's or hardware item's name kept as two fields (utils/texts TEXT_PAIRS), as the print says it: in its
   *  language, else the other's with its tag ("Eiche [DE]"), counted as the texts are */
  printPair(item: TextPair): string
}

export function printTextsOf(project: Pick<Project, 'textLanguage' | 'acceptedByWord'>, lang: Lang): PrintTexts {
  const base = textsOf(project, lang)
  const tagged = new WeakMap<object, Set<string>>(), unread = new WeakMap<object, Set<string>>(), accepted = new WeakMap<object, Set<string>>()
  let nTagged = 0, nUnread = 0
  // by the word as said: every entry keeps a stamp of its own, and one word is said once
  const words = new Map<string, { word: WordStamp; count: number }>()
  // the word a translation printed in its own language stands by (decision 0444): an entry's or a bundle's own stamp,
  // else the project's acceptances
  const wordOf = (kind: TextOwner, owner: TextHolder & object, path: string): WordStamp | null => {
    if (kind === 'entry' || kind === 'bundle') {
      const s = (owner as { acceptedByWord?: WordStamp & { texts?: AcceptedTexts } }).acceptedByWord
      return s && heldByWord(s.texts, owner, lang, path) ? s : null
    }
    return projectWordOf(project.acceptedByWord, kind, kind === 'project' ? null : (owner as { id?: string }).id ?? null, owner, lang, path)
  }
  const note = (seen: WeakMap<object, Set<string>>, owner: object, path: string): boolean => {
    const paths = seen.get(owner) ?? new Set<string>()
    seen.set(owner, paths)
    if (paths.has(path)) return false
    paths.add(path)
    return true
  }
  const print = (kind: TextOwner, owner: TextHolder & object, path: string): string => {
    const p: PrintedText = printedText(kind, owner, path, lang, base.textLanguage)
    if (p.tag && note(tagged, owner, path)) nTagged++
    if (p.unread && note(unread, owner, path)) nUnread++
    const word = p.why === 'own' && !p.unread ? wordOf(kind, owner, path) : null
    if (word && note(accepted, owner, path)) {
      const key = JSON.stringify([word.by ?? null, word.at ?? null, word.wording ?? null])
      words.set(key, { word: words.get(key)?.word ?? word, count: (words.get(key)?.count ?? 0) + 1 })
    }
    return p.text ? `${p.text}${p.unread ? UNREAD_MARK : ''}${p.tag ? textTag(p.tag) : ''}` : ''
  }
  const printPair = (item: TextPair): string => {
    const s = base.pair(item)
    if (!s.own && s.text && note(tagged, item, 'name')) nTagged++
    return plainShown(s)
  }
  const tx = ((kind: TextOwner, owner: TextHolder & object, path: string) => print(kind, owner, path)) as PrintTexts
  return Object.assign(tx, {
    lang, textLanguage: base.textLanguage,
    shown: base.shown, matches: base.matches, pair: base.pair, print, printPair,
    tally: (): PrintTally => ({ lang, stated: base.textLanguage !== undefined, tagged: nTagged, unread: nUnread, ...(words.size ? { byWord: [...words.values()] } : {}) })
  })
}

type T = (key: string, options?: Record<string, unknown>) => string

/**
 * The head line of a print about its texts, in the print's words (`t` of the print's language): the language its
 * texts are in, and how many it printed in the other language and how many no person read — "Texte auf Deutsch ·
 * 3 in der anderen Sprache [EN] · 2 von keiner Person gelesen (†)". null for a project that states no language: its
 * texts are printed as written.
 */
export function printTextsLine(tally: PrintTally, t: T): string | null {
  if (!tally.stated) return null
  const parts = [t('texts.print.head', { language: t(`texts.print.in_${tally.lang}`) })]
  if (tally.tagged) parts.push(t('texts.print.tagged', { count: tally.tagged, tag: textTag(tally.lang === 'de' ? 'en' : 'de').trim() }))
  if (tally.unread) parts.push(t('texts.print.unread', { count: tally.unread, mark: UNREAD_MARK }))
  // what a person accepted on their word outside the window, with the word as said and its translation beside it in
  // the print's language (decisions 0444, 0451)
  for (const { word, count } of tally.byWord ?? []) parts.push(t('texts.print.byWord', { count, word: byWordSaid(word, t as never, 'text', tally.lang) }))
  return parts.join(' · ')
}

/** The foot note of a print that printed a text with "†": what the sign means. null where it printed none */
export const printTextsFoot = (tally: PrintTally, t: T): string | null => (tally.unread ? t('texts.print.foot', { mark: UNREAD_MARK }) : null)
