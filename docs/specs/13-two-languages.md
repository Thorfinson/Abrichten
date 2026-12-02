# 13 — Every project text in German and English

Source: the repository's owner · Depends on: [01](01-headless-editing.md), [06](06-design-decisions.md), [09](09-design-module.md), [11](11-assistant-and-bundle.md) · Used by: every output, the assistant, the web page and the published example

## The owner's word

Asked whether the texts of a project should be in both languages, the owner wrote: "erlaube alles english und deutsch. Komplett zweisprachig." Shown a table of recommendations with exceptions, the owner answered: **"ICH HAB GESAGT KOMPLETT ZWEISPRACHIG!!!!"**. This holds over everything below:

- **Every text a person reads is in German and in English. No exceptions, no stage left half done.** Every part below is built and every area converted; the guard ends with no area pending.
- **Both languages stand equal in the window and on paper.** Which one was written first is kept only to tell which side is older after a change; the window does not present one as the original and the other as a translation.
- **Also in both languages:** the short word of a part label ("Regal 2" / "Shelf 2": the word follows the language, the number is the same; a label and the list it belongs to are printed in one language together); the words loading fills in ("Brett" / "Board", "Baugruppe" / "Assembly" …); material and hardware names (`name` and `nameEn` both filled); the app's own words stored in a text (step titles, preset and carcass names, notch purposes); the decisions log, in the window, on the page and in the repository.
- **A person's wording and quotes stay exactly as said,** and get a translation beside them, marked as the translation of a quote. Proper names, article numbers, file names and formulas are not language and stay as they are.
- **The published example gets every text in both languages** before its next publication: texts already written in the other language come in through the app's own commands, every other text is translated by script through the app's own commands. What a script wrote reads "entered by a script, not read by a person" until a person confirms it in the window.
- An older translation is never printed as current; a translation no person has read carries "†" on paper; a missing translation is no finding; the web page opens in the language its address names (`?lang=`); translations are in no fingerprint, and a release keeps a hash of them apart.

## User story

As someone who plans a piece in one language and builds it, or has it built, with people who read the other, I want every name, note and reason of my project in German and in English — in the window, on every print and in the decisions behind it — so that nobody reads half a plan, and so that I see where a text in one language has run ahead of the other.

## Why

The window's own words are German and English, but every text a person writes into a project is in one language: a part's name, a joint's note, a cut-out's purpose, a room element's source, a key dimension's name, an entry's statement and reason. About 830 texts in the project file of the published example and 420 in its entries. A reader of the other language gets a plan whose labels speak to them and whose contents do not.

## Today (checked against the code in this repository, before this spec)

Paths are under `src/renderer/src/`.

- **`Project.language`** (`types/furniture.ts`) is the window's language when the file was last written; switching the window's language changes the project. It says nothing about the language of the texts.
- **Texts are plain strings in their fields**, read directly by about 400 places; only part titles and part chips go through one function (`utils/partLabel.ts`, `utils/partRef.ts`).
- **Already two fields:** a material's and a hardware item's `name` and `nameEn` (`utils/localName.ts`).
- **Loader defaults are German** (`utils/validateProject.ts`: "Projekt", "Baugruppe", "Brett", "Schritt n"; "Raumelement", "Maß").
- **Fingerprints hash whole objects in four places** (`utils/findingStates.ts`, `design/designRefs.ts`, `utils/release.ts`, `utils/planSetLog.ts`).

## The parts

Each part is built on its own branch, in this order: P0 alone; then P1, P1b, P2, P3a; then P3b, P3c1, P3c2, P3d, P3e, P5; then P3f, P4, P6; then P7 and the guard's end.

- **P0 — The file format and the one rule.** `Project.textLanguage`; `translations` beside the texts on the objects that hold them; `utils/texts.ts` with every text's path, the states, the resolver, the print rule, the search and the transitions; loading and reporting in both files; no fingerprint reads a translation (decisions 0418, 0419, 0420).
- **P1 — The store and the door.** The store's actions (`setTextLanguage`, `setTexts`, `setTextBase`, `confirmTexts` for a person only, `takeTextTable`), the language of the objects made while the window is in the other language, `scripts/edit-project.mjs` with `writtenIn` and `--texts`; what a script or the assistant writes reads "not read by a person" until confirmed (decision 0422).
- **P1b — The window's language is the app's.** Switching it changes no project; the assistant answers in it (decision 0421).
- **P2 — The entries.** Translating an entry and a bundle, confirming in the window, the entries' two-language view, `scripts/edit-design.mjs`; an entry's translation is not part of what it says, and the wording is never changed (decision 0423).
- **P3a — The display primitives and the guard.** A text field that edits the window's language, the marks and their key, the print language of every output; a guard that every reader of a text goes through the resolver, with the areas not yet converted listed as pending.
- **P3b–P3e — Every reader converted:** the model view and its editors (a part's label the same in both languages, decision 0424); the lists, the same list in both languages (decision 0425); the drawings, the plan set and the export command; the assembly steps, the room and the key dimensions; the findings.
- **P3f — The assistant** reads and proposes texts in both languages, never translating a quote.
- **P4 — The Texts panel:** every text in two columns, filtered by not translated, older, not read; edited in both; confirmed in bulk.
- **P5 — The web page and the example:** the page's language from its address or the browser (decision 0426); the example and its decisions log in both languages.
- **P6 — The app's own words** stored in a text are written in both languages (decision 0427).
- **P7 — The release and the translations:** a release keeps a hash of the translations apart from its fingerprint and says when they changed (decision 0428).
- **The last step**, after every part: in `tests/unit/text-guard.test.mjs` `PENDING_ALLOWED` becomes `false`, so a file that reads a text and lies in no converted area fails; `OutputFrame`'s `languageSwitch` becomes the frame's own, on every output; the trust map is written again. Only then is criterion 10 met.

## Acceptance criteria

1. **Old files:** a project without the new fields loads, saves and shows exactly as today; the published example's two files are written again to the same bytes.
2. **The format:** a file with translations on every kind of object loads with them and writes the same bytes again; a translation that does not read is dropped and reported; an unknown language or path, and a text that is gone, are kept and named; a copy for format 1 leaves the fields out and names them; an older build keeps them as unknown fields.
3. **Every string named:** every string member of both files' types is a text in two languages, a pair of fields, or not translated with its reason; a guard fails for one named nowhere.
4. **Fingerprints:** the release, the plan set, a finding's mark, an entry's links and what an entry says are the same with and without translations, and still move when an original text changes.
5. **The window** shows every text in its language, with the other language's text and its tag where it has none, and marks an older side and a text no person has read; editing writes the window's language.
6. **Every print, CSV and DXF** is in one chosen language by one rule: tags, "†" with its foot note, the newer side of an older text.
7. **Search** finds a text in either language and says when a hit is in the other.
8. **Doors:** a script and the assistant write translations through the app's own actions, marked not read; only a person confirms, in the window.
9. **The entries:** in both languages in the window, on the decisions log page and in the repository; the wording stays as said, its translation marked as a quote's.
10. **The published example:** every text in both languages, the guard with no area pending.

## Built

The parts say here what they built.

- **P0 (the file format and the one rule):** built. `Project.textLanguage` and `translations` on `Project`, `Assembly`, `Board`, `Joint`, `AssemblyStep`, `RoomElement`, `KeyDimension`, `CustomHardwareItem`, and on an entry and a bundle of the entries file ([file format](../dev/file-format.md#translations), [entries file](../dev/design-module-format.md)); `utils/texts.ts` — every text's path (`TEXT_PATHS`), the material and hardware names as pairs (`TEXT_PAIRS`), every other string with its reason (`NOT_TRANSLATED`), the hash (`textHash`), the sides and states (`textSides`, `textState`), the resolver (`textsOf`, `shownText`, `printText`, `textMatches`, `pairText`), the transitions (`writeText`, `sameText`, `confirmTexts`, `setTextBase`, `unreadAfter`), the list of every text (`listTexts`, `ownerTextRows`), the loader's words in both languages (`LOADER_DEFAULTS`, `withDefaultText`), the readers of a file (`cleanTranslations`, `checkTranslations`, `keptTexts`) and `withoutTranslations`; loading and the load report; the four fingerprints. Decisions [0418](../decisions-log/0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md), [0419](../decisions-log/0419-a-translation-is-in-no-fingerprint.md), [0420](../decisions-log/0420-a-text-is-shown-in-the-windows-language-and-printed-in-one-chosen-language-where-it-has-none-the-other-languages-text-stands-with-its-tag.md). Criteria 1–4 hold (`tests/unit/texts-load.test.mjs`, `texts-registry.test.mjs`, `texts-fingerprints.test.mjs`, `file-format-new-fields.test.mjs`); the rule behind 5–7 is in place (`tests/unit/texts-model.test.mjs`), and nothing in the window or on paper reads it yet. The app's own texts have the block `texts` (`mark`, `print`, `door`, `panel`, `entries`, `field`, `load`) for the parts; P0 wrote `texts.load`.
- **P3a (the display primitives and the guard):** built, [decision 0431](../decisions-log/0431-a-text-shows-its-marks-in-the-window-and-its-tags-on-paper-all-outputs-share-one-language-and-a-labels-word-follows-the-language.md). The window's texts through the resolver (`hooks/useTexts`: `useTexts`, `useWindowLang`); one mark per state and the print's tags, head line and foot note (`utils/textMarks`: `textMarks`, `plainShown`, `printTextsOf`, `printTextsLine`, `printTextsFoot`; `utils/texts` `printedText`); a text with its marks and the marks' key (`components/ui/ShownText`); the field that edits the window's language, with the other's below, writing through the store's text actions by an adapter (`components/ui/TextField`, `hooks/useTexts` `TextTarget`, `TextActions`, `storeTextActions`; `CommitTextArea` for a text of several lines); one language for every workshop output, the window's until chosen (`components/manufacturing/outputWords`, the switch `OutputLanguageSwitch`, shown by an output with `OutputFrame` `languageSwitch`); a part's label whose word follows the language (`utils/partLabel` `shortNameIn`, `partLabelIn`, `partLabelsIn`, `doubledWordsIn`), the chips and the window's labels through the resolver (`utils/partRef`, `components/ui/PartRef`, `hooks/usePartLabels`); the words `texts.mark`, `texts.print`, `texts.field`. The guard `tests/unit/text-guard.test.mjs`: every reader of every text, and every use of a label as stored, in a converted area goes through the resolver or says `text-ok: <why>`; the areas are the files of `tests/unit/text-guard/` (`display.json` is this part's); every other file is pending. Criteria 5 and 6 have their pieces (`tests/unit/texts-display.test.mjs`); they hold for an area once it is converted. Known defects E62, E63.
- **P3e (the findings):** built, [decision 0434](../decisions-log/0434-a-finding-names-every-text-in-the-lists-language-and-nothing-that-tells-one-finding-from-another-reads-a-text.md). The list of findings says every text a person wrote that a finding names through the resolver handed in (`utils/findings` `FindingWords.tx`; the window's in `components/findings/useFindings`, a print's in `utils/findingsDocument`): a part by its label and name as its chip names it, a key dimension's name (`utils/compensation` `keyDimensionName`), a compensating part's note, an appliance's source and connection zones (`utils/installationText` `installationSource`, `zoneName`), a further zone of a room element and a cut-out's purpose, where an estimated weight or hardware item comes from, a material's and a hardware item's name; a text inside a sentence carries its tag and "†" (`utils/saidText` `saidText`, `saidPair`). A finding's key, mark, group and order read no text: within a severity, check and step the list goes by its parts' names as the file holds them, then by its key, so it is the same list in both languages and a finding seen or accepted stays so when the language is switched. The document of findings is in one language with the print's head line and foot note; the panel prints the window's findings said again through a print's resolver (`useFindings` `findingsIn`); a cross-check's difference keys its part by id whichever language named it. The part's name in a part's row and the 3D hover carry their marks (`components/findings/FindingTree`, `FindingHover3D`). The area `tests/unit/text-guard/findings.json`; `tests/unit/findings-two-languages.test.mjs`. Sentences other areas make keep their own words until those areas are converted: the room's element names (`utils/roomText`, handed the resolver as `tx`), a key dimension's own line (`utils/keyDims` `keyDimensionLine`), a step's lines (`utils/assemblyInstructions`), the release mark's labels (`utils/releaseText`), an entry's statement and reason (`components/findings/designFindingList.ts`), a cross-check's differences (`utils/outputCrossCheck`). Known defects E68, E69.

## Out of scope

- Languages beside German and English.
- Swapping which language an object's fields are in once both have texts.
- Translating by itself: the app keeps, shows and checks translations; a person, a script or the assistant writes them through the app's own commands.

## Settled by the owner

The recommendations shown to the owner, as the owner's word above changed them: the example's texts are written in English with German beside them; one part label in both languages; the short word follows the language; a translation follows the design lock of its text; the window's language is no longer written into the project; a material's and a hardware item's two names stay; an older translation prints as the newer side with its tag; a translation no person read prints with "†", counted, blocking nothing; CSV and DXF by the same rule; translations not in the release's fingerprint, kept by a hash apart; no finding for a missing or older translation; sources and reasons translated, a quote and a person's wording kept with a translation beside them; the app's own words stored in both languages; the loader's words in both languages; "the same in both languages" as a mark; the decisions log published in both languages; `?lang=` on the web page.

## Open decisions

None for P0. The decisions it took are in record 0418: the material and hardware names stay their two fields; a quote may be in the other language than its object's fields, its translation then standing in the object's own language; the loader's words take the stated language of the texts.
