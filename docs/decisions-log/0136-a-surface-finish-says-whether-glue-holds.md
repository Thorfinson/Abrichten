# 0136. A part's surface finish is stated, printed, and says whether glue holds

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/surfaceFinish.ts` (`finishOf`, `glueProblems`, `finishText`, `cleanFinish`), `components/overlays/PartFinishField.tsx`, `components/panels/CuttingList.tsx`, `utils/binderDrawings.ts`
- **Guard:** `tests/unit/surface-finish.test.mjs`, `tests/e2e/114-finish-and-installation.spec.ts`

## Context

The backlog's "Surface finish, exposure and ageing per part": a part had a role but no finish, so the cut list and the drawings could not say that a front is lacquered or a shelf film-faced, and nothing noticed a glue joint planned on a face that takes no glue — a joint that fails in use.

## Decision

- **A finish per part or per role.** A part may state its finish (`Board.finish`: raw, oiled, waxed, lacquered, painted, film-faced, melamine, sealed; and whether its edges are sealed), or its role does for all its parts (`Project.roleFinishes`). Without either it is not given.
- **Printed.** The cut list (screen, print, CSV) and every part drawing (shop drawings, binder) print it.
- **Glue only on raw.** Only a raw face takes glue; a sealed edge takes none. A glue joint (glued, dowels, biscuits, dovetail, lap) whose part is glued with its face on another finish, or with a sealed edge, is reported on the part's drawing and in the properties card, naming the joint and the other part.
- **Not given is not judged.** A part without a finish is neither a problem nor said to be fine.
- **In the release** with the part's material (only where set), and the role finishes with the materials.

## Consequences

- Files without the fields behave as before; an older build keeps them unread.
- Not modelled: a finish per face (the inside of a carcass raw, the outside lacquered), the faces masked off before finishing, exposure and ageing (the backlog's second step).
