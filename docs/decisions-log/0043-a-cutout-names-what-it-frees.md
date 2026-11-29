# 0043. A cutout may name what it is for; the check looks along the part's thickness to the element it frees

- **Status:** Accepted
- **Code:** `BoardCutout.purpose`, `BoardCutout.roomElementId` (`types/furniture.ts`), `utils/roomChecks.ts` (`cutoutCheck`), `utils/roomText.ts` (`cutoutPurposeText`), `components/overlays/CutoutPurposeFields.tsx`, `utils/cutoutText.ts`, `utils/dxf.ts`
- **Guard:** `tests/unit/room-checks.test.mjs` ("a cutout whose purpose is blocked"), `tests/unit/room-outputs.test.mjs`, `tests/e2e/68-room-cutout.spec.ts`

## Context

A cutout was a rectangle or a circle through a part; it did not know whether it was there for a socket, a pipe or air. A post standing behind the opening for a socket, or a socket that moved after a new measurement, went unnoticed. The fork's check scripts listed, per cutout, what passes through it and what lies behind it. Spec 07 asked whether this belongs with the room or with machining (spec 08); it is built here because the answer needs the room.

## Decision

- **A cutout may say what it is for** in words (`purpose`, one line) and which room element it frees (`roomElementId`). Both are printed: after the cutout in the cut list (screen, CSV, print) and the shop drawings' list, and in the cutout itself on the DXF's TEXT layer ("für Steckdose (Steckdose links)").
- **"Behind" is along the part's thickness, towards the element.** The cutout's opening, where it overlaps the element across the part's face, is followed from the part's face to the element's near face; a part that reaches into that channel lies directly behind the cutout and blocks it. An element that reaches into the part (a socket standing into the hole) is followed over its own depth.
- **The answers:** clear (the element lies behind it and nothing is in between), blocked (with the parts in the way), lost (the element no longer lies behind it across the face), within the tolerance, missing (the room has no such element), unknown (a value it needs is open, or the part is turned by other than 90° steps).
- **Without a room element** it is not checked: what it must reach is not known. The nearest part behind it on each side is listed, and the answer counts as unknown, not clear.
- A removed room element does not clear the cutout's link: the check says it is missing.

## Consequences

- Purposes and links are kept in the file and read by older builds as unknown fields (kept, named).
- A circular cutout is looked through as its square; a part turned at an angle is not checked.
- Whether a part can be put in through a closed cutout (backlog "Can it be put in?") is not decided here.
