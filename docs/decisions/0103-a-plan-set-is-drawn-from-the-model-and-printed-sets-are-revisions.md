# 0103. A plan set is drawn from the model, and every printed set is a revision that says what changed

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/planSet.ts` (`drawnParts`, `dimensionChains`, `planSheetSvg`, `planSetHtml`), `utils/planSetLog.ts` (`modelFingerprint`, `changesBetween`, `withPrintedSet`), `store/useProjectStore.ts` (`recordPlanSet`), `components/panels/PlanSetPanel.tsx`
- **Guard:** `tests/unit/plan-set.test.mjs`, `tests/e2e/96-plan-set.spec.ts`

## Context

The fork's story #9 asks for plan sets from the model: elevations and sections with dimension chains, a title block with the date and the model's state, and a change log so a sheet that is behind the model is noticed. The fork drew such sheets outside the app, with a generator that mixed model data with parts and heights written into its code, and the sheets went stale unnoticed.

## Decision

- **Drawn from the parts that count, as they are now.** Three views as the app's 2D views see the model (from the front, from the right, from above with the wall side at the top) and sections across a chosen plane, seen from the same side: what lies between the viewer and the plane is left out, a part the plane cuts shows its cut face hatched. Nothing of the drawing is stored.
- **Line rules.** Faces in a light tone of the material's colour, edges in its dark tone; every outline once more thin and dashed on top, so edges hidden behind nearer parts show dashed; part labels thin, only where they fit and do not lie on another; red only for what is open (the draft mark).
- **Dimension chains** along both sheet axes: overall, per bay (between the panels whose thickness runs along that axis and that stand across at least a third of the drawing), per part (every part's ends); a chain that repeats a shorter one is left out, and a segment too short for its number keeps its ticks without it.
- **A nominal scale** (1:5, 1:10, 1:20 …) at which the drawing fits, said as "at 100 % print".
- **A printed set is a revision.** Printing records it in the project (`Project.planSets`): its number, the date, the model's fingerprint (a hash of every counting part's size, place, turn, material and the rest it shows, and of the joints and key dimensions) and what changed since the last printed set — parts new, removed, or changed in size, place, turn, material or details, and the joints. The record keeps a compact print of each part, so the next set can say what changed. Every sheet's title block carries that revision line and, the release mark of the project (`utils/releaseText.ts` `releaseMarkOf`; recording a printed set does not void a release, [decision 0085](0085-what-else-a-release-holds.md)).
- **About the documents, not the design.** Recording a printed set is allowed in the assembly workspace too (`planSets` beside the plan in `store/designLock.ts`) and by a script (`recordPlanSet` in `scripts/edit-project.mjs`).

## Consequences

- The preview shows the revision the set would get and what changed since the last one, before anything is printed.
- Not built yet from the story: a headless command that writes the sheets, how each dimension's value is known (all values come from the model), the decisions used, marks for parts that rest on an uncertain value, a proposal that is not the model, and the file's own checksum (the model's fingerprint stands for it).
- The change list keeps the last 50 sets.
- Recording a set is a change of the project like any other: it makes the project unsaved, and undo takes it back (an undo past the print removes its record).
