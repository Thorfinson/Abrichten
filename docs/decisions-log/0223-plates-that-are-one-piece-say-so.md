# 0223. Plates that are one piece say so: an angle or a channel is one part

- **Status:** Accepted, 2026-11-29. Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): the order list, the bar plan, the sheet layout and the cost count a piece once.
- **Code:** `Board.pieceOf`; `utils/pieces.ts` (`pieces`, `sectionLabel`, `pieceJoints`, `pieceNote`, `pieceProblemTexts`); `utils/activeParts.ts` `staticInputs`; `utils/cutListDocument.ts` (the row's note); `utils/release.ts`; the card's `PartModellingFields`; `utils/findings.ts`
- **Guard:** `tests/unit/pieces.test.mjs`, `tests/e2e/160-model-truth.spec.ts`

## Context

The app models boxes: boards, bars, sheets and slabs. An angle, a channel or a T-profile is no box, so it was modelled as two or three plates — and then nothing knew that they are one part. The statics held the plates together only where someone drew a joint between them (an undrawn one left a leg "unsupported"), and the cut list and the order list read each plate as a part to cut and to buy.

A profile as one box with a section was considered and not chosen as the first step: every reader of a part's geometry (the 3D view, the collision check, the statics' contacts, the drillings and their drawings) takes a part as its box, and a part lying in the hollow of an angle would collide with the angle's box and rest on nothing.

## Decision

- **The plates stay, and say that they are one piece.** A plate may name the main plate of the piece it is a leg of (`Board.pieceOf`). The main plate is no leg itself; the piece has the main plate's label and name. The geometry stays what every reader understands: boxes.
- **One place reads the pieces** (`utils/pieces.ts`): which plates belong to a piece, its box, the axis it runs along, its length, the two sizes of its section, its wall thickness (the thinnest plate), and the section's shape told from how the plates lie — an angle (L), a channel (U), a T, a closed tube (□), or no name, then the sizes alone: "L 30 × 30 × 3".
- **The statics takes a piece as rigid.** Every two plates of one piece that touch hold each other both ways, as a glued joint does, without a joint being drawn: `staticInputs` adds these joints (ids `piece:…`, in no file) for the window, the assembly checks, the comparison of variants and scripts alike. Each plate is still computed as a plate; the stiffness the legs give each other is not modelled, which is the safe side.
- **A list that counts plates says so.** The cut list's row of every plate of a piece begins "one piece with …: L 30 × 30 × 3, 2000 long – not to be cut or ordered one by one". A release sees the mark.
- **What is wrong is said, and changes nothing.** A leg whose main plate is not among the parts that count, is a leg itself, or is the leg itself stays a part of its own; plates of a piece that touch no other plate, are turned at an angle or are of two materials are named. Each is a warning in the list of findings and on the part's card.

## Consequences

- Files without the field behave as before; an older build keeps it unread and reads every plate as a part.
- **Not built, and owed to the outputs:** the cut list, the bar plan, the sheet layout, the order list and the cost still count the plates one by one; they only say that the rows are one piece. One row and one order line per piece — its length, its section with the wall thickness, bars of that section — is the next step, and reads `utils/pieces.ts`. The same holds for the piece's weight as one number, a drawing of its section, and its own stock form.
- Not built: a section's bending as one profile in the statics, a piece across assemblies that do not all count (the leg is then a part of its own, said), a T whose stem is off centre told from an angle beyond what the plates' places give.
