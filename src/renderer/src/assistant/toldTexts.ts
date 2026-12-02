import type { Assembly, Lang, Project, Room } from '../types/furniture'
import { partLabelsIn, partTitle } from '../utils/partLabel'
import { saidText } from '../utils/saidText'
import { printTextsOf, type PrintTexts } from '../utils/textMarks'
import { isLang, otherLang, textTag, UNREAD_MARK, type TextRow, type TextState, type Texts } from '../utils/texts'

/*
 * The project's texts as the assistant is told them (spec 13, decision 0440). The assistant answers in the window's
 * language (decision 0421), so every text a person wrote — a part's name, a note, a room element's source, an entry's
 * statement — is handed to the model in that language, as a print in that language says it (utils/textMarks
 * printTextsOf, decision 0420): in that language where it is there and current; where it is not — no translation, or
 * one older than its text — the other language's newer text with its tag ("Seite links [DE]"), so an older text is
 * never told as current; with "†" where a script or the assistant wrote it and no person has read it. A text inside a
 * sentence is said through utils/saidText. What the tag and the mark mean is in the assistant's rules (services/chat
 * assistantRules, textRules here); a reading that hands a text over whole (part_details, entries) gives it in both
 * languages with how they stand (bothLanguages).
 */

/** The resolver of what the assistant is told: the window's language, by the print rule */
export const toldTexts = (project: Pick<Project, 'textLanguage'>, lang: Lang): PrintTexts => printTextsOf(project, lang)

/** A part as the assistant names it, by id: its label and its name in the resolver's language; the id for one that is
 *  not there */
export function partTitles(assemblies: Assembly[], tx: Texts): (id: string) => string {
  const labels = partLabelsIn(assemblies, tx)
  const byId = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  return (id) => { const b = byId.get(id); return b ? partTitle(labels.get(id), saidText(tx, 'board', b, 'name')) : id }
}

/** The room with each element's name said through the resolver: the room the room's sentences (utils/roomText) take
 *  an element's name from. Its values and everything else as they are */
export function saidRoom(room: Room, tx: Texts): Room {
  return { ...room, elements: room.elements.map((e) => ({ ...e, name: saidText(tx, 'roomElement', e, 'name') })) }
}

const LANGUAGE: Readonly<Record<Lang, string>> = { de: 'German', en: 'English' }
/** A language by its name, for the model */
export const languageName = (lang: Lang): string => LANGUAGE[lang]

/** How the two languages of a text stand (utils/texts TextState), in the words the model is told */
const STATE_WORDS: Readonly<Record<TextState, string>> = {
  unstated: 'no language stated', empty: 'empty', untranslated: 'not translated', translatedOnly: 'only in the other language',
  same: 'the same in both languages', inStep: 'in step', translationOlder: 'the translation is older than its text',
  originalOlder: 'the text is older than its translation', bothChanged: 'both changed since they were in step: to check'
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/**
 * Each text of an owner in both languages, with how they stand and who wrote a translation no person has read: one line
 * each, for a reading that hands an object over whole (part_details, entries with_texts). Neither language is told as
 * the original.
 */
export function bothLanguages(rows: readonly TextRow[]): string[] {
  return rows.filter((r) => !r.pair).map((r) => {
    const quote = r.quote ? ' (a quote: it stays as said; beside it its translation)' : ''
    if (!r.base) return `- ${r.path}${quote}: "${oneLine(r.original)}" (no language stated for it)`
    const other = otherLang(r.base)
    const said = (l: Lang): string => (r.texts[l] !== undefined ? `"${oneLine(r.texts[l] as string)}"` : '—')
    const unread = r.record?.unread ? `; the ${LANGUAGE[other]} written by ${r.record.unread === 'assistant' ? 'the assistant' : 'a script'} and read by no person (${UNREAD_MARK})` : ''
    return `- ${r.path}${quote}: ${r.base.toUpperCase()} ${said(r.base)} · ${other.toUpperCase()} ${said(other)} (${STATE_WORDS[r.state]}${unread})`
  })
}

/** The line of the project's outline about its texts: the language they are told in, and what the marks mean */
export function textsLine(textLanguage: unknown, lang: Lang): string {
  if (!isLang(textLanguage)) return 'texts: as written (the project states no language for its texts)'
  const other = otherLang(lang)
  return `texts: told in ${LANGUAGE[lang]}, the window's language (the project's texts are written in ${LANGUAGE[textLanguage]}); a text tagged${textTag(other)} has no current ${LANGUAGE[lang]} and stands in ${LANGUAGE[other]}; "${UNREAD_MARK}": a script or the assistant wrote it and no person has read it`
}

// design-lock-ok: the rules name actions for the model to propose with; nothing here calls one
/**
 * What the assistant's rules say of the texts in two languages (services/chat assistantRules), the same for every
 * request while the window's language and the project's text language stay: how texts are told, in which language the
 * assistant writes, how it writes a translation, and that only a person confirms one.
 */
export function textRules(textLanguage: unknown, lang: Lang): string {
  const other = otherLang(lang)
  const told = isLang(textLanguage)
    ? `The project's texts — names, notes, sources, steps, the entries — are written in ${LANGUAGE[textLanguage]}, each with its translation beside it where it has one. You are told every text in ${LANGUAGE[lang]}, the language of this window: a text that has no current ${LANGUAGE[lang]} stands in ${LANGUAGE[other]} with its tag (${textTag(other).trim()}), and "${UNREAD_MARK}" marks a text a script or the assistant wrote that no person has read. part_details and entries (with_texts) give a text in both languages with how they stand.`
    : 'The project states no language for its texts: you are told them as written. A translation can be written only once the language is stated (setTextLanguage, which the person accepts like any change).'
  return `- Texts in two languages (German and English): ${told} Write every text you propose in ${LANGUAGE[lang]}, unless the person asks for the other language; a change to the design may say "written_in". What you add is taken as written in that language. A text of something that is there is changed with setTexts in the language you write it in: in the object's own language that is its text, otherwise its translation beside it — never with updateBoard, renameAssembly and the like, which write the text the object's own language holds (such a proposal is refused). An entry's text in the other language is written with translateEntry. To translate, write the other language with setTexts or translateEntry; a name or a size that reads the same in both languages is { "same": true }. Never translate a person's wording, a quote, a file name, an article number or a citation. A translation you write reads "not read by a person" until the person confirms it in the window; you cannot confirm one (confirmTexts, confirmTranslation are the person's).`
}
