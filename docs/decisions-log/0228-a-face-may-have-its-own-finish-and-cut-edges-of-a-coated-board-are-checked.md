# 0228. A face may have its own finish, and the cut edges of a board that came coated are checked

- **Status:** Accepted, 2026-11-29
- **Code:** `SurfaceFinish.faces`; `utils/surfaceFinish.ts` (`faceFinish`, `glueProblems`, `finishText`, `openCutEdges`, `isOpenEdgeWarning`, `cleanFinish`); the card's `PartFinishField`; `utils/findings.ts`
- **Guard:** `tests/unit/surface-finish.test.mjs`, `tests/e2e/162-finish-faces-and-fixings.spec.ts`

## Context

A part had one finish for both faces ([decision 0136](0136-a-surface-finish-says-whether-glue-holds.md)). Two things followed:

- **A wrong finding.** A film-faced board whose inner face is left raw, because it is glued there, was reported as glued on a face that takes no glue. A worktop oiled on top and raw underneath could not be said at all.
- **Cut edges only said.** A board that comes coated — film-faced plywood, a melamine panel — is cut through at every edge and every cut-out, and the core lies open there. That such edges must be banded or sealed stood, if anywhere, in a note; `sealedEdges` was read only for glue.

## Decision

- **A finish per face.** A part's own finish may name the finish of one face where it differs from the part's (`faces.min`, `faces.max`, the faces as machining names them; the outputs and the card name them in the room: "unten roh"). A role's finish names no faces: which face is which differs from part to part, so `faces` there is dropped on loading and reported.
- **Glue is judged by the face it lies on.** `glueProblems` takes the finish of the face that touches the other part.
- **Cut edges that must be closed.** For every sawn part that counts with a face that came coated (film-faced, melamine) and whose edges are not stated as sealed, `openCutEdges` names the outer edges without a band and counts its cut-outs, whose rims can only be sealed. A film face is there against water: its open cut edge is a warning. A melamine part's is listed for the record (hidden edges are commonly left raw).
- **Not judged:** a part without a finish; a finish applied in the workshop (oil, wax, lacquer, paint, sealer), where the edges are finished with the faces and `sealedEdges` says so.

## Consequences

- A release holds the faces' finishes with the part's material: they are printed with it.
- The cut list and the shop drawings print the finish with its faces named in the room (`finishText` takes the part).
- Not built: a finish per edge; grooves and rebates as cut surfaces; the consumables estimated per face (both faces are estimated with the part's finish); whether a material suits what it faces, which is not planned (see the backlog).
