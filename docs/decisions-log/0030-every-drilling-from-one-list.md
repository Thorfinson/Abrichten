# 0030. Every drilling comes from one list, placed from where the parts touch

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/drillings.ts` (`collectDrillings`, `jointDrillings`, `jointContact`, `spreadAlong`, `insideFace`), `data/fasteners.ts` (`FASTENER_RULES`)
- **Guard:** `tests/unit/drillings.test.mjs`, `tests/unit/workshop-dxf.test.mjs`, `tests/e2e/60-drillings.spec.ts`

## Context

The drilling list took its holes from the hardware and the 32 mm rows and kept its row settings to itself. The shop drawings asked the hardware for its bores on their own, and the DXF had no drillings at all. A joint with three Confirmat screws gave no hole anywhere, and nothing said which of its two parts the screws go through first.

## Decision

- **One list.** `collectDrillings` gathers the drillings of the parts that count from the 32 mm rows, the hardware on the parts and the joints' fasteners, numbers them per part and keeps every note on what is not drilled. The drilling list, the drilling diagram of each part, the shop drawings and the DXF read this list, with the row settings of the drilling panel (`utils/drillingRows.ts`, for the session).
- **Where a joint's holes go.** From where the two parts touch now (`jointContact`): the plane between them, the line along its longer side, the fasteners on the middle of its shorter side. A joint gives a count: the pieces are spread evenly between an end distance at each end (`spreadAlong`); a contact too short for the end distances is spread over its length, and a gap larger than the guide value between two is said. The holes follow when a part moves.
- **Which part first.** A driven fastener (screw, nail, cam) goes through the part that touches with its face into the edge of the other. Face to face it goes through the part the joint names (`Joint.fastenFrom`); without one it is not drilled and the list says so. A joint that names the edge part is not drilled either.
- **What each kind needs** is one table (`FASTENER_RULES`): a clearance hole through the first part and a pilot hole for the rest of a screw, dowel holes at most 2/3 into a face and the rest into the edge, slots for biscuits, bolt, edge bore and housing for a cam; nails and brackets need no drilling; pocket holes are drilled with a jig and only their positions are given. The sizes are guide values for chipboard, MDF, plywood and softwood and say so; a maker's sheet comes first.
- **Not placed, but said.** A screw too short to reach the second part, one that would come out of its other face, a dowel longer than its two holes, a fastener over a cutout, a fastener of a kind without data or without a size, a screw or dowel joint without its fastener, parts that do not touch or are turned at an angle.
- **The face of a fitting.** Hinge cups, runner holes and row holes go into the face toward the parts behind (`insideFace`); where neither side or both sides have parts (a middle panel), the face is "not known" and said, and the DXF puts such holes on a layer of their own.

## Consequences

- Older files whose joints carry fasteners get drillings without any change to the file; the sample cabinet now drills its Confirmat joints.
- The drilling list has more columns (number, kind, face or edge, source); tests that pinned the old columns were changed.
- Still open: positions stated per joint (instead of a count), the angle of pocket holes, whether a screw grips (its strength is not checked), the source of the hardware catalogue's values ([W24](../known-defects.md)).
