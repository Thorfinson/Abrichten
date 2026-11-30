# 0380. An end cut that does not read or does not fit is refused where it is set; one that does not read is dropped whole on loading, and one the part outgrew is kept and said

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/endCuts.ts` (`endCutShape`, `cleanEndCuts`, `endCutStates`, `endCutsProblem`, `END_CUT_PROBLEMS`), `utils/validateProject.ts` (`validateBoard`, `KNOWN_FIELDS.endCut`, `KNOWN_FIELDS.endCutFace`), `utils/loadChanges.ts` (`endCutWhy`), `store/useProjectStore.ts` (`refusedEndCut`), `store/designLock.ts` (`LockedKind`, `lockedNoticeText`)
- **Guard:** `tests/unit/end-cuts.test.mjs` (each rule; the store's door; `editProject` with the file byte for byte), `tests/unit/end-cuts-outputs.test.mjs` (the finding), `tests/e2e/314-end-cuts-panel.spec.ts`

## Context

An end cut ([decision 0378](0378-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)) can be wrong in two ways. Its statement may not read — an angle of 90°, three cuts at one end, two cuts toward the same side. Or it reads and does not fit the part as it is: the ridge lies outside the section, or the cuts of the two ends meet and leave nothing. The second depends on the part's sizes, which change after the cut was set: by a handle, by a parameter of a formula, by a script.

## Decision

- **What a statement must be to read** (`endCutShape`, the one rule): an end `"min"` or `"max"`, one statement per end; across `"width"` or `"thickness"`; one cut or two; each angle a number above 0 and at most 89 (beyond it the cut runs along the part); each long side `"min"` or `"max"`; two cuts toward different sides, with a ridge above 0; no ridge with one cut.
- **What it must be to fit** (`endCutStates`): the ridge below the size it lies across; and along every fibre of the part something left between the cuts of the two ends (at least 0.01 mm, asked on the four long edges of the box, where the least lies).
- **Where a cut is set, both are asked, and it is refused with its rule.** The project store refuses a change that gives a part a statement the project did not hold — through `updateBoard`, a new part, a script, a proposal of the assistant, the card — and says the rule in the one channel it has (`LockedKind` `endCuts.<rule>`): a notice in the window, the refusal of `scripts/edit-project.mjs` ("Nicht übernommen: der First liegt nicht im Querschnitt"), with the file byte for byte as it was. The card asks before it calls the store and says the rule under the end.
- **On loading, a statement that does not read is dropped whole,** and the load report says so with the rule in the same words. Never repaired: half a point would be another workpiece. The end is then square, as an older build reads it. Fields the app does not know stay on a statement and on its cuts.
- **A statement that reads but no longer fits is kept and said,** as a machining step that does not fit is ([decision 0032](0032-machining-from-a-named-edge.md)): loading does not ask the sizes, and changing a part's size is never refused for its cuts. Where the cut is read it is then not cut — a ridge outside the section leaves that end square, cuts that meet leave both ends square — and the cut list, the shop drawing, the DXF and the card say so, and it is a finding of the machining check (`machining:<part>:endCut:<end>`), a warning.
- **No format version.** The field is optional and format 2 by itself ([decision 0170](0170-a-project-file-names-its-format.md)); a copy for format 1 leaves it out and names it.

## Consequences

- Unknown is not OK: a cut that cannot be made is never drawn as made, and never dropped without a word.
- A file a person saved after making a part too small for its cuts opens with nothing to report and can be edited by a script; the finding stands until the cut or the size is changed.
- A copy of a part and a part that is only resized carry the statement they had without being asked again; setting it anew asks, and so does a split, which gives each piece the statement of its end.
- `{ "endCuts": null }` through a script takes the field away.
