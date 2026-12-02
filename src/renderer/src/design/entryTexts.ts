import {
  isQuote, otherLang, ownerTextRows, printText, shownText, textAt, textHash, textMatches, textSides, UNREAD_MARK,
  type Lang, type ShownText, type TextOwner, type TextRow
} from '../utils/texts'
import type { TextDoor } from '../types/furniture'
import type { Translate } from '../services/contactText'
import type { DesignBundle, DesignEntry } from './designModel'

/*
 * The texts of an entry and of a bundle in a language (spec 13, decision 0423), read through the one rule of
 * utils/texts: what the entries panel shows, the decisions log prints, the view an AI gets says and a search finds.
 * The language of an entry's texts is its own `translations.base`, else the project's `textLanguage`; neither: every
 * text reads as written. Nothing here writes: the actions are designModel's. No React.
 *
 * A quote — the person's own words, where it is recorded, a page's title and passage as read — stays as it was said, in
 * its own language; where that is not the language read in, its translation stands beside it, marked as the
 * translation of a quote (quoteIn).
 */

/** What holds the texts of the entries file: an entry, or a bundle */
export type EntryHolder = DesignEntry | DesignBundle
const kindOf = (h: EntryHolder): TextOwner => ('statement' in h ? 'entry' : 'bundle')

/** The label of a text of an entry or a bundle, by its path (the two-language view, the assistant's proposal card) */
export function textLabel(path: string, t: Translate): string {
  const at = /^(variants|history)\[(\d+)\]\.(text|reason)$/.exec(path)
  if (at) {
    const key = at[1] === 'history' ? 'historyReason' : at[3] === 'text' ? 'variantText' : 'variantReason'
    return t(`texts.entries.field.${key}`, { n: Number(at[2]) + 1 })
  }
  const key = ({ statement: 'statement', reason: 'reason', toCheck: 'toCheck', wording: 'wording', 'provenance.source': 'source', 'web.title': 'webTitle', 'web.passage': 'webPassage', title: 'title' } as Record<string, string>)[path]
  return key ? t(`texts.entries.field.${key}`) : path
}

/** A text of an entry or a bundle as the window shows it in `lang` (utils/texts shownText) */
export const entryShown = (h: EntryHolder, path: string, lang: Lang, tl: Lang | undefined): ShownText => shownText(kindOf(h), h, path, lang, tl)

/** A text as a print in `lang` says it: tagged where it stands in the other language, "†" where a script or the
 *  assistant wrote it and no person read it (utils/texts printText) */
export const entryPrint = (h: EntryHolder, path: string, lang: Lang, tl: Lang | undefined): string => printText(kindOf(h), h, path, lang, tl)

/** A quote as said, in its own language, and — where that is not `lang` — its translation into `lang` beside it */
export interface QuoteInLang {
  /** the quote as said */
  said: string
  /** its language; null where none is stated */
  saidIn: Lang | null
  /** its translation into `lang`, where the quote is in the other language and has one that is not older than it */
  translation?: { text: string; unread?: TextDoor }
  /** its translation into `lang` is older than the quote (the quote changed since): not shown as current */
  older?: true
}

export function quoteIn(h: EntryHolder, path: string, lang: Lang, tl: Lang | undefined): QuoteInLang {
  const kind = kindOf(h)
  const said = textAt(h, path).text
  const sides = textSides(kind, h, path, tl)
  if (!sides || !said) return { said, saidIn: sides?.base ?? null }
  if (sides.base === lang || !sides.record) return { said, saidIn: sides.base }
  const shown = shownText(kind, h, path, lang, tl)
  if (shown.older) return { said, saidIn: sides.base, older: true }
  return { said, saidIn: sides.base, ...(shown.own && shown.text && shown.text !== said ? { translation: { text: shown.text, ...(shown.unread ? { unread: shown.unread } : {}) } } : {}) }
}

/** A quote for a print in `lang`: as said, with its translation in brackets where it has one ("„…“ (Übersetzung: …†)") */
export function quotePrint(h: EntryHolder, path: string, lang: Lang, tl: Lang | undefined, word: string): string {
  const q = quoteIn(h, path, lang, tl)
  return q.translation ? `${q.said} (${word}: ${q.translation.text}${q.translation.unread ? UNREAD_MARK : ''})` : q.said
}

/** Every text an entry or a bundle holds, or has a translation of, with both languages and its state (for the window's
 *  two-language view and scripts/edit-design.mjs --texts) */
export const entryTextRows = (h: EntryHolder, tl: Lang | undefined): TextRow[] => ownerTextRows(kindOf(h), h, h.id, tl)

/** The texts of an entry a word is looked for in (designView's topic, edit-design.mjs --show --topic) */
const SEARCHED = ['statement', 'reason', 'wording'] as const

/**
 * Whether a word looked for is in an entry's statement, reason or wording, in either language (decision 0420): each
 * as written and as translated. 'own' where it is found in the language read in, 'other' where only in the other
 * language, null where not at all. Case is not told apart.
 */
export function entryMatches(e: DesignEntry, query: string, lang: Lang, tl: Lang | undefined): 'own' | 'other' | null {
  let found: 'own' | 'other' | null = null
  for (const path of SEARCHED) {
    const m = textMatches('entry', e, path, query, lang, tl)
    if (m === 'own') return 'own'
    if (m === 'other') found = 'other'
  }
  return found
}

/**
 * The doors through which texts of an entry or a bundle that stand in `lang` came and that no person has read since: a
 * script, the assistant. What the decisions log's door line names ("translated by a script, not read"), and what the
 * window marks.
 */
export function unreadIn(h: EntryHolder, lang: Lang, tl: Lang | undefined): TextDoor[] {
  const doors = new Set<TextDoor>()
  const kind = kindOf(h)
  for (const row of entryTextRows(h, tl)) {
    // a quote stands as said; what stands beside it is its translation
    const u = isQuote(kind, row.path) ? quoteIn(h, row.path, lang, tl).translation?.unread : shownText(kind, h, row.path, lang, tl).unread
    if (u) doors.add(u)
  }
  return [...doors].sort()
}

/** Which texts a listing for a translator holds (scripts/edit-design.mjs --texts): those not translated into the language
 *  asked for, those whose translation is older than the text, those a script or the assistant translated and no person
 *  read, or all */
export const TEXT_LIST_STATES = ['missing', 'older', 'unread', 'all'] as const
export type TextListState = (typeof TEXT_LIST_STATES)[number]

/** One text of the entries file as a translator gets it: where it is, the text as it is in its own language with the hash
 *  a translation made against it names (`of`), and the translation into the language asked for, where there is one */
export interface EntryTextLine {
  kind: 'entry' | 'bundle'
  id: string
  path: string
  /** a quote: it stays as said; what is written is its translation */
  quote: boolean
  /** the language the text is in */
  lang: Lang
  text: string
  /** textHash of the text: what translateEntry's `of` names for a translation made against it */
  of: string
  state: TextRow['state']
  translation?: TextRow['record']
}

/**
 * Every text of the entries file to be had in `lang`, read only: of every entry and bundle, each text that is not in
 * `lang` itself, as `state` picks them. Texts whose language is not stated (neither the entry nor the project says it)
 * are counted, not listed: a translation of them cannot be written until it is.
 */
export function entryTextList(holders: readonly EntryHolder[], tl: Lang | undefined, lang: Lang, state: TextListState): { texts: EntryTextLine[]; unstated: number } {
  const texts: EntryTextLine[] = []
  let unstated = 0
  for (const h of holders) {
    for (const row of entryTextRows(h, tl)) {
      if (!row.base) { unstated++; continue }
      if (row.base === lang) continue
      const picked = state === 'all' || (state === 'missing' && row.state === 'untranslated') ||
        (state === 'older' && (row.state === 'translationOlder' || row.state === 'bothChanged')) || (state === 'unread' && !!row.record?.unread)
      if (!picked) continue
      texts.push({ kind: kindOf(h) as 'entry' | 'bundle', id: h.id, path: row.path, quote: row.quote, lang: row.base, text: row.original, of: textHash(row.original),
        state: row.state, ...(row.record ? { translation: row.record } : {}) })
    }
  }
  return { texts, unstated }
}

/** The language a holder's texts are in, and the other: where it says so, else the project's; null where neither does */
export function holderLangs(h: EntryHolder, tl: Lang | undefined): { base: Lang; other: Lang } | null {
  const base = (h.translations?.base === 'de' || h.translations?.base === 'en') ? h.translations.base : tl
  return base ? { base, other: otherLang(base) } : null
}
