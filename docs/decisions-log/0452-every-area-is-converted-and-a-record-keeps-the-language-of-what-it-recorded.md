# 0452. Every area is converted, and a record keeps the language of what it recorded

- **Status:** Accepted, 2026-12-04. The last step of [spec 13](../specs/13-two-languages.md) that [decision 0431](0431-a-text-shows-its-marks-in-the-window-and-its-tags-on-paper-all-outputs-share-one-language-and-a-labels-word-follows-the-language.md) set out. Supersedes in part [0428](0428-a-release-keeps-a-hash-of-the-translations-apart-from-its-fingerprint-and-says-when-they-changed.md): a part that is gone was said with the tag of the language the project's texts are written in now. Builds on [0299](0299-a-number-a-word-and-a-shortcut-each-have-one-place.md), [0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md), [0421](0421-the-windows-language-is-the-apps-switching-it-changes-no-project-and-the-assistant-answers-in-it.md) and [0427](0427-the-apps-own-words-in-a-stored-text-are-written-in-both-languages.md).
- **Code:** `tests/unit/text-guard.test.mjs` (`PENDING_ALLOWED`), `components/manufacturing/OutputFrame.tsx`, `utils/texts.ts` (`recordedIn`, `recordedLang`, `cleanRecordedIn`), `types/furniture.ts` (`RecordedIn`, `ReleaseTexts.in`, `PlanSetLog.textsIn`, `PlanSetChange.lang`), `utils/release.ts` (`releaseTexts`, `cleanReleaseTexts`), `utils/planSetLog.ts` (`changesBetween`, `withPrintedSet`, `validatePlanSets`), `utils/saidText.ts` (`recordedText`), `utils/releaseText.ts` (`releaseNames`), `utils/installation.ts` (`nicheName`), `i18n` `keyDims.niche`, `store/textActions.ts` (`withoutGoneTexts`), `store/useProjectStore.ts` (`newBoard`, `updateBoard`), `services/sketch-parser.ts` (`boardOfModel`)
- **Guard:** `tests/unit/text-guard.test.mjs`, `tests/unit/release-translations.test.mjs`, `tests/unit/texts-last-joins.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, `tests/unit/load-unknown-fields.test.mjs`

## Context

Spec 13 is met only when every area of the guard is converted and none is pending, and every workshop output shows its language switch. With the last parts merged no file of the app reads a text outside a converted area. Left from the parts: a release and a plan set said a part that is gone with the tag of the project's text language as it is now, so a part whose own texts were in the other language got the wrong tag; the niche sizes' names stood in a table of two languages in the code; a cut-out taken away left its translation in the part; a part a model left without a name was named "Brett" in German only.

## Decision

- **The guard has no pending area:** `PENDING_ALLOWED` is false. A file that reads a text a person wrote and lies in no area of `tests/unit/text-guard/` fails; a new one joins the area of what it belongs to, and says there why it reads a field as stored where it does.
- **The language switch is every output's frame's own:** no output can leave it out (the prop that turned it on is gone; a test holds it).
- **A record keeps the language of what it recorded, in no fingerprint** (`utils/texts` `recordedIn`): the project's text language then (missing where none was stated: said as written) and each part whose texts are in the other. The release keeps it with its translations' record (`ProjectRelease.texts.in`), a plan set's log with its prints (`PlanSetLog.textsIn`) and each change it found (`PlanSetChange.lang`, '' for none). A record of an older build keeps today's reading.
- **The niche sizes are named by the language files** (`keyDims.niche`), read without the i18n runtime as the assistant's words are.
- **An edit that takes a list entry away takes its translations with it** (`withoutGoneTexts` in the store's `updateBoard`): what was there before the edit and is not after.
- **A new part without a name is named by the word loading fills in, in both languages** where the project states the language of its texts (the store's `newBoard`); the parser of a model's boards leaves such a name empty.

## Consequences

- Criterion 10 of spec 13 is met in the code: every text a person reads goes through the resolver or says why not, and every output is in its chosen language.
- A release or plan set made by this build names a part that is gone with the tag of its own language; one made before keeps saying it with today's.
- The file's new fields are unknown fields to an older build, kept and named (decision 0017).
