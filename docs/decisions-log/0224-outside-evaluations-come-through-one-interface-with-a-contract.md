# 0224. Outside evaluations come through one interface with a contract

- **Status:** Accepted, 2026-11-29
- **Code:** `scripts/evaluate-project.mjs` (`evaluateProject`, `INTERFACE`)
- **Guard:** `tests/unit/evaluate-contract.test.mjs`

## Context

Scripts that wanted the statics of a project file imported the app's modules as they found them. Each chose its own scope, copied the "problems only" filter and kept what it thought mattered. One kept only a part's status and showed "ok" where the app said "unsure"; another computed every assembly where the window computes the ticked ones, and its numbers differed from the window's with no word why. The scope itself is one function (`utils/activeParts.ts` `staticInputs`, [decision 0004](0004-tick-counts-eye-hides.md)), but nothing said which of the app's functions a tool may rely on, and no test noticed when one of them changed.

## Decision

- **One supported interface.** `scripts/evaluate-project.mjs`, as a command and as a module, evaluates a project file as the window does: the file is read and validated as on opening, the statics run on `staticInputs`, the places that ask for a look come from the window's own filter (`utils/staticLevels.ts` `problemPlaces`) in its order, the reasons from the window's own sentences (`services/contactText.ts`), and the findings from the one list (`utils/findings.ts`).
- **Every result names what it read:** the scope — `counting` (the ticked assemblies, as the window) or `all`, with the assemblies computed and those left out — and the code: the package version and the hash of the sources, the same hash a build is stamped with.
- **A part is read by its verdict, never by its status alone.** `status` is the rating of the part's own bending. `verdict` is `ok` only when nothing about the part asks for a look and nothing is in doubt; a part rated ok whose numbers are unsure, or that is not checked, is `unknown`. The result's `ok` is true only when every part's verdict is ok and no finding above "info" is open.
- **What is not worked out is said.** The checks the command does not run (the drilling list, the assembly steps' checks) are named as pending; what is not there (design entries, cross-checks) as absent. Neither reads as "nothing found".
- **The contract is data, and a test holds both sides.** `INTERFACE` lists the result's fields and its fixed words, with a version. The contract test fails when a field or a word changes without the version, and when the app changes what the interface hands on (the filter, its order, its words, the scope, the code version, how "unsure" arrives).

## Consequences

- A tool reads the result's fields and nothing else of the app. Texts are the app's sentences for people; a tool does not parse them.
- Exit code 1 while anything needs a look or is not known, so a script cannot take a doubtful file for a clean one.
- Not built: the level-1 answer sentence and the per-part notes for the AI assistant as importable functions (they are composed in the statics panel and in the chat service), the assembly steps' checks and the drilling list in the result, spatial queries (the parts in a region).
