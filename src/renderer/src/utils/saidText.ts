import { plainShown, type PrintTexts } from './textMarks'
import { textTag, type Lang, type TextHolder, type TextOwner, type TextPair, type Texts } from './texts'

/*
 * A text a person wrote, said inside a sentence the app makes (spec 13; decisions 0420, 0431): a finding's sentence, a
 * check's line, the reason of a note. A sentence is plain text, so a mark cannot stand beside the text; it carries its
 * tag and its "†" instead. In the window that is the text as it stands in the window's language (utils/textMarks
 * plainShown: "Steckdose [DE]" where English has none); on paper it is the text as the print says it — the newer side
 * of an older one with its tag — and the print counts it for its head line (utils/textMarks printTextsOf). Which of the
 * two the resolver handed in is: a print's resolver says its texts as the print does. A project that states no language
 * for its texts says every text as written.
 */

/** Whether a resolver is a print's (utils/textMarks printTextsOf): it says each text as the print does, and counts it */
export const isPrintTexts = (tx: Texts): tx is PrintTexts => typeof (tx as Partial<PrintTexts>).tally === 'function'

/** A text of an owner at a path, as a sentence in the resolver's language says it (see above); '' where it has none */
export function saidText(tx: Texts, kind: TextOwner, owner: TextHolder & object, path: string): string {
  return isPrintTexts(tx) ? tx(kind, owner, path) : plainShown(tx.shown(kind, owner, path))
}

/** A material's or hardware item's name kept as two fields (utils/texts TEXT_PAIRS), as a sentence says it: in the
 *  resolver's language, else the other's with its tag ("Eiche [DE]"); on paper counted as the print's texts are */
export function saidPair(tx: Texts, item: TextPair): string {
  return isPrintTexts(tx) ? tx.printPair(item) : plainShown(tx.pair(item))
}

/**
 * A text a record kept as it was then — a released part that is gone, a plan set's change recorded before its part's id
 * was kept (decision 0428) —, as a sentence says it: as kept, in the language it was written in (`lang`, kept with the
 * record: utils/texts recordedIn, E89), so with that language's tag where the resolver's is the other ("Seite links
 * [DE]"); null: no language was stated then, as written. A record older than that rule (`lang` undefined) is taken to be
 * in the language the project's texts are written in now; without one, as written.
 */
export function recordedText(tx: Texts, text: string, lang?: Lang | null): string {
  const said = lang === undefined ? tx.textLanguage : lang ?? undefined
  return text && said && said !== tx.lang ? `${text}${textTag(said)}` : text
}
