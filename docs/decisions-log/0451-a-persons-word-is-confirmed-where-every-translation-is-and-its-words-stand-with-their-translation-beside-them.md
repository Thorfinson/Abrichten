# 0451. A person's word is confirmed where every translation is, and its words stand with their translation beside them

- **Status:** Accepted, 2026-12-04. Supersedes in part [0444](0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md): the words of an acceptance were said as given, in one language, everywhere; and only the Texts panel offered to confirm what a word accepted. Builds on [0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md), [0422](0422-a-translation-a-script-or-the-assistant-writes-reads-not-read-by-a-person-until-a-person-confirms-it-in-the-window.md) and [0442](0442-the-texts-panel-shows-every-text-in-both-languages-and-a-person-confirms-what-it-shows-in-one-act.md).
- **Code:** `utils/texts.ts` (`confirmableText`, `quoteSaid`), `utils/byWord.ts` (`wordRefusal`, `wordStamp`, `wordSaid`, `byWordText`, `byWordSaid`, `stampProblem`, `cleanWordAcceptances`, `bareStamp`), `types/furniture.ts` (`WordStamp.translations`), `components/ui/TextField.tsx`, `design/DesignTranslations.tsx`, `components/panels/textsPanelModel.ts` (`confirmable`), `components/panels/TextsPanel.tsx`, `design/designText.ts` (`doorText`, `doorLineText`), `design/decisionsLog.ts`, `utils/textMarks.ts` (`printTextsLine`), `design/designModel.ts` (the stamp's fields), `design/entryTexts.ts` (`quoteIn`)
- **Guard:** `tests/unit/texts-last-joins.test.mjs`, `tests/unit/texts-by-word.test.mjs`, `tests/unit/load-unknown-fields.test.mjs`

## Context

Who may confirm a translation ("Read, says the same") stood in three places: the text field, an entry's two columns and the Texts panel, and only the panel knew a translation a person's word had accepted outside the window. The words of such an acceptance — the person's own, verbatim — were printed as said in the window, the decisions log and a print, in whatever language those were in, though the owner's word is that a person's wording stays as said and gets its translation beside it, marked as the translation of a quote.

## Decision

- **One rule says who can confirm** (`utils/texts` `confirmableText`): a translation a script or the assistant wrote that no person read, one whose side is older or where both changed, and one a person's word accepted that nobody read in the window. The text field and an entry's two columns offer it for such a translation too and say the word beside it; the Texts panel asks the same rule.
- **The words of an acceptance are a quote:** the stamp keeps them as said and holds their translation beside them as an entry holds a person's wording (`WordStamp.translations`, `{ en: { wording: … } }`), read by the one quote rule (`utils/texts` `quoteSaid`; an entry's `quoteIn` is it). The script that enters the word may give it (`acceptByWord`'s word `"translation": { "en": "…" }`, one language, not empty); written by that script, it reads "not read by a person" (†).
- **Said with it everywhere the word is said:** in the language the words were said in, as said; in the other, as said with "(translation of the quote: …)" beside them — the text field, an entry's two columns and door line, the Texts panel, the decisions log's head line, a print's head line (`byWordSaid`).
- **It goes with the words:** published without provenance the translation goes with who, when and the words (`bareStamp`); loading keeps the words where their translation does not read, and drops the translation (reported).

## Consequences

- A translation a word accepted can be confirmed at the field where it is edited and in an entry's columns, not only in the Texts panel; the word is said there.
- The kitchen's acceptance can carry the owner's words in German with their English beside them in one request.
- The translation of a word's words is no text of the Texts panel and cannot be confirmed on its own: it reads "†" while the acceptance stands, and goes with it (known defect E92).
