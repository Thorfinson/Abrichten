# 0420. A text is shown in the window's language and printed in one chosen language; where it has none, the other language's text stands with its tag

- **Status:** Accepted, 2026-12-02
- **Code:** `utils/texts.ts` (`textsOf`, `shownText`, `printText`, `textTag`, `UNREAD_MARK`, `textMatches`, `pairText`, `listTexts`)
- **Guard:** `tests/unit/texts-model.test.mjs`

## Context

With every text in two languages ([decision 0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)), each place that shows or prints a text has to choose one. About 400 places read a text today, most of them directly. If each chose by itself, the window and a document would disagree, a missing translation would be shown as nothing, and a translation made for an older text would be printed as current. The owner's word: both languages stand equal; an older translation is never printed as current; a translation a script wrote and no person read is marked; a missing or older translation is no finding.

## Decision

- **Every text is read through one resolver** (`textsOf(project, lang)`): `tx(kind, owner, path)` is the text that stands in that language; `tx.shown` says which language it is in, whether it is that language's own, its state, whether it is the older side, and whether a script or the assistant wrote it and no person read it; `tx.print` is the text as a print says it; `tx.matches` searches both languages; `tx.pair` reads a material's or hardware item's two names. The entries use the same resolver with the project's text language.
- **The window shows each text in the window's language.** Without a text in that language, the other language's text stands, with its language. A text whose other side is newer says so; neither side is shown as the original.
- **A print, a CSV and a DXF are in one language, chosen per output,** and say each text by one rule (`printText`):
  - in that language and current: as it is;
  - written by a script or the assistant and not read by a person: with "†" (a foot note of the document says what it means);
  - without a text in that language: the other language's, with its tag — "Steckdose [DE]";
  - where that language's text is the older side: the newer side's, with its tag;
  - where both changed since they were in step: the field's text — as it is in its own language, with its tag in the other;
  - with no language stated: as written, no tag.
- **A search finds a text in either language** and says whether the hit is in the language asked for (`'own'`) or only in the other (`'other'`), so a list can say so.
- **A missing or older translation is no finding:** it changes no check, light or release. Its marks are the window's and the documents' own.

## Consequences

- The rule is there; the window's fields, marks and Texts panel, the documents' language switch and their foot note, the assistant and the web page take it up part by part (spec 13). A guard then holds that a reader of a text goes through the resolver.
- A list is the same list in both languages: groups and order are taken from the fields' texts, so a print in English and one in German list the same rows in the same order.
- Tags are the language's two letters in capitals; "†" is a sign, not a word. The words of the marks and the foot note are the app's texts (`texts.mark`, `texts.print`).
