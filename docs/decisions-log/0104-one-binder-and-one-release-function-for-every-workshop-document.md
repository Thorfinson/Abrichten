# 0104. One workshop binder from the outputs' own functions, and one release function for every workshop document

- **Status:** Accepted, 2026-11-29. Superseded in part by [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md): the binder lays out with the project's workshop settings and has no sheet or bar fields of its own. Superseded in part by [0391](0391-the-workshop-binder-takes-its-cut-list-and-its-order-list-from-those-lists-own-builders.md): the cut list section is the body of the cut list's own print, and the order list is a section of the binder.
- **Code:** `utils/binder.ts` (`binderHtml`), `utils/binderDrawings.ts` (`partDrawingsSection`, `shopDrawingsHtml`), `utils/releaseText.ts` (`releaseMarkOf`, `withReleaseMark`, `markSvgText`), `components/panels/BinderPanel.tsx`
- **Guard:** `tests/unit/binder.test.mjs`, `tests/e2e/95-binder.spec.ts`

## Context

The workshop needs one document: the cut list, every sheet of the layout, the bar plan, a drawing per part, the drilling list, the assembly instruction and labels, with the same part labels throughout ([backlog](../specs/backlog.md), "Workshop binder and part sheet"). Each panel printed on its own, with its own header, and none said whether it was released. A second set of list builders for the binder would drift from the panels.

## Decision

- **The binder reads the outputs' own functions:** the cut sizes, grain and cutouts (`utils/cuttingDims`, `utils/cutoutText`), the machining and drillings from the one list (`utils/machiningOutput` `workshopOutput`), the sheet layout and its SVG (`utils/nesting`), the bar plan (`utils/barCutting`), the part drawings (moved from the shop drawings panel to `utils/binderDrawings.ts`, which both use), the assembly plan and its lines (`utils/assemblySteps`, `utils/assemblyInstructions`), the reach check, the key dimensions, the plan set. Its own code is only the layout of the document.
- **Sections that stand alone.** Cover (project, date, part count, release state, model fingerprint, last printed plan set, contents), cut list, sheet layout, bar plan, part drawings, drilling list, assembly instruction (with its pictures, the key dimensions to check at each step), plan set, and labels to stick on (left out by default). Each starts on a page of its own with its name, the project and the draft mark, so any one can be printed alone.
- **Every page** carries the project's name, its page number ("Seite 3 von 12") and the draft mark through CSS page margins, also the landscape pages of the plan set; texts placed there are escaped as CSS strings.
- **One release function.** Whether the plan is released is the project's release state ([decision 0080](0080-outputs-are-a-draft-until-released.md)), read in its words by the binder, the plan set and the shop drawings as by every other workshop output (`utils/releaseText.ts` `releaseMarkOf`): "Entwurf – nicht freigegeben" / "Draft – not released" until released, the release with its time and fingerprint once it is, and what changed since a release that no longer holds. The binder carries it on the cover, in the page margin, in every section head and every drawing's title block, on top and at the foot of every printed page (`withReleaseMark`). Built first as a stub that always answered "not released" (the conservative side), it was connected when the release gate and the binder were merged.
- **Printing does what the documents need:** the assembly pictures are drawn when printing (WebGL, `utils/assemblySnapshots`), and a binder with the plan set records the set's revision ([decision 0103](0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)). It prints through the sandboxed print path (`utils/printHtml`); nothing else is changed.

## Consequences

- The shop drawings and the binder draw a part the same way; a change to the drawing shows in both.
- The sheet size and kerf of the binder's sheet layout and the bar length are typed in the binder panel (starting at the order list's values); the drilling rows and the plan set's sections are those of their panels.
- Still open: a story stick print, a part sheet that brings a part's drawing, drilling plan and key dimensions on one page per part, and a check line per list entry.
