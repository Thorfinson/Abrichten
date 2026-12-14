# 0453. A saved project file writes every object's translations last

- **Status:** Accepted, 2026-12-14. Builds on [0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md).
- **Code:** `src/shared/projectFile.ts` (`projectFileContent`, `translationsLast`, which `store/textActions` uses and hands on)
- **Guard:** `tests/unit/texts-load.test.mjs` ("a field an edit adds after the translations is written before them …", "old files load byte for byte as before …")

## Context

Loading puts an object's `translations` as its last field (decision 0418, `utils/validateProject` `withTexts`), and the text actions keep them there (`store/textActions` `translationsLast`). Other edits do not: a setter that adds a field the project did not have yet (`setMaterialStock`, `setWorkshopSettings`, `setTolerances`, `setConsumables` and the others written as `{ ...rest, updatedAt, field }`), or `updateBoard` with a field the part did not have, puts it after the translations. The file saved from that state loaded with the translations moved back to the end, so saving it again changed its bytes without a change: a script's edit was not the last word on the file, and the published example failed its test that it loads byte for byte.

## Decision

- **The one serialisation writes `translations` last in every object** that has them: `projectFileContent` passes `JSON.stringify` a replacer that moves them behind the other fields where an edit left a field after them, through the same `translationsLast` the text actions use: the rule has one place. Nothing else changes; an object without translations, or with them last, is written as it is.
- The rule lives where the file is written, not in each action: every action, today's and a new one, is covered by it.

## Consequences

- A file the window or `scripts/edit-project.mjs` saved loads and saves again byte for byte, after any edit.
- In memory the order may still differ from the file's; nothing reads the order of the fields but the file's bytes.
- A file saved before this build with a field after the translations is written in order at its next save.
