# 0419. A translation is in no fingerprint

- **Status:** Accepted, 2026-12-02
- **Code:** `utils/texts.ts` (`withoutTranslations`), applied in `utils/release.ts` `releaseSnapshot`, `utils/planSetLog.ts` `modelPrints`, `utils/findingStates.ts` `partBasis`, `design/designRefs.ts` `fingerprints`
- **Guard:** `tests/unit/texts-fingerprints.test.mjs`

## Context

A translation stands beside its text in the object that holds it ([decision 0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)). Four fingerprints hash such objects whole: a finding's basis takes a part without its name, colour and number, an entry's link to a room element takes the element without its id, name and note, the release takes the project's hardware and key dimensions, the plan set the key dimensions. Without a rule, translating the purpose of a cut-out would void the release for cutting, mark the plan set as changed, open an accepted finding again and make an entry "to check" — though nothing that is built changed.

## Decision

- **No fingerprint reads a translation.** The release, the plan set, a finding's mark, an entry's links and what an entry says (`entryStanding`) are the same with and without translations, whether added, changed, confirmed, read or not, and whether an object states a base.
- **A fingerprint still moves when an original text it holds changes,** as before: a part's name in the release and the plan set, a joint's note in the release, a cut-out's purpose wherever it is hashed, an entry's statement in its standing.
- **Where an object is hashed whole, it is hashed through `withoutTranslations`:** the part of a finding's basis, a room element for an entry's link, the release's hardware and key dimensions, the plan set's key dimensions. The other fingerprints pick their fields and read no translation.
- **A new fingerprint adds itself to `tests/unit/texts-fingerprints.test.mjs`:** a row of `FINGERPRINTS` with what it gives for a project and its entries, and the texts it holds. The test runs every row with a translation on every kind of object and with a change to each text it holds; a fingerprint that hashes an object whole without `withoutTranslations` fails there.

## Consequences

- A release made before translations holds while they are added; translating the example does not void its release.
- What a release does not see is said apart: a later part keeps a hash of the translations beside the release's fingerprint and says when they changed after it (spec 13, part 7). Until then, a release holds across a change of a translation, and a print made after it says the texts' language and its exceptions on its own (decision 0420).
- `withoutTranslations` takes an object's own field: an object that holds texts holds no other such object at any place that hashes one whole. Should one ever do, the test fails.
