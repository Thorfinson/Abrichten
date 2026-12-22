# 05 — Drillings from joints and fasteners

Source: `esany/Abrichten#5` (with a later addition) · Depends on: nothing · Related: 08

## User story

As someone who builds from the plan, I want every drilling the plan needs, from joints and fasteners as well as from hardware and the 32 mm row, to appear on its part in a drilling diagram, in the drilling list and in the DXF, so that I can drill from the app's output and nothing is missing at assembly.

## Today (checked against the code in this repository)

- **Two sources only.** Drillings come from `inferBoringFromHardware` (`src/renderer/src/services/boring-calc.ts:30`) and from `systemBoringRows` (`:100`, the 32 mm row).
- **Joints make no drillings.** Neither source reads joints. A joint with fasteners (`src/renderer/src/types/furniture.ts:123`) creates no drilling; the word "joint" does not occur in `boring-calc.ts`.
- **Hinges and slides only.** Only these two categories make holes (`boring-calc.ts:39, 55`). Handles get none, without a notice.
- **Hinge cups are always on the left** of the part, because no door knows its hinge side ([W2](../known-defects.md)).
- **The panel.** The drilling panel collects holes from the two sources and exports a CSV. Its preview shows only parts that have holes.
- **Which parts get holes.** Only side panels standing with their thickness across x ([W3](../known-defects.md)). Once any shelf pin is planned, every such panel gets 32 mm rows (`components/panels/BoringPanel.tsx:99-101, 123`; [W28](../known-defects.md)).
- **The DXF.** `src/renderer/src/utils/dxf.ts` draws the outline, cutouts (round ones as circles on the cutout layer) and a grain arrow. It contains no drillings. Its outline is the uncut rectangle, with notches as separate rectangles touching it, and each part lies on its raw face axes ([W11](../known-defects.md)).
- **Fasteners have no place.** They are listed and counted (cutting list summary, assembly steps), but they have no position on a part and no body in 3D. A joint does not say which of its two parts a screw goes through first (`types/furniture.ts:123-142`).

## What to build

1. A fastener type carries drilling data: diameter and depth in each of the two parts (clearance hole, pilot hole, dowel hole), and a spacing rule along the joint.
2. A joint with fasteners produces drillings on both parts, positioned from a named edge of each part, following the joint's contact region.
3. One collected list of drillings per part, from all three sources, each with its source.
4. A drilling diagram per part, the drilling list and the DXF all read that one list.
5. Fasteners with a body (angle brackets, flat connectors) are shown in 3D.
6. Assembly mode checks whether a fastener can still be reached at its step. A screw driven from inside a compartment that is closed or filled by an earlier step is reported.

## Acceptance criteria

- A joint with a fastener (screw, dowel, cam, …) creates its drillings on each part it joins, with diameter, depth and position measured from a named edge; the position follows if the part or joint moves.
- Each part has a drilling diagram showing all its drillings (joints, hardware, rows), with dimensions and the source of each.
- The drilling list and the DXF contain the same drillings as the diagram.
- A joint whose fastener has no drilling data is reported instead of silently skipped.
- Test: a project with one screw joint and one hinge gives the expected holes on both parts in list and DXF; deleting the joint removes them.
- Test for reachability: a fastener behind a part placed in an earlier step is reported; reordering the steps clears the report.

## Further requirements from the fork review

Source: fork review. Not yet acceptance criteria.

- **A joint says which part the fastener goes through first.** Clearance and pilot depth per part, and the joint check in the backlog, need that direction. Without it, outside scripts guess the direction from notes and part names.
- **A fastener must hit material.** A screw or staple whose spacing puts it over a gap, or into too little material behind, is reported, not placed.
- **32 mm rows only on the panels next to a shelf with pins**, not on every side panel of the project.
- **Each door knows its hinge side.** Cup bores follow it.
- **Handles** produce their bores, or are listed as "no bores".
- **The DXF draws one closed outline per part** with its notches cut into it. The part lies as the shop drawing shows it, and the edges are named in words, not as E1–E4 ([W8](../known-defects.md)).
- **Hardware data.** Data that drillings depend on (cup-centre distance, plate hole spacing, manufacturer) carries its source. The catalogue's values today are partly wrong or unused ([W24](../known-defects.md)).

## Open questions

- Where a fastener sits along the contact region when the joint only gives a count: evenly spaced with an end distance, or stated per joint?
- How reachability is decided: a free tool path of a given length and diameter along the fastener's axis is the simplest rule that can be tested.
- Whether items 5 and 6 should be a separate spec. They need 3D bodies and step logic, while items 1–4 only need data and output.

## Built

The "Today" section above describes the code before this was built. Decisions [0030](../decisions-log/0030-every-drilling-from-one-list.md) and [0031](../decisions-log/0031-a-fastener-needs-a-free-tool-path.md).

- **Item 1, drilling data.** Every fastener kind has a rule (`data/fasteners.ts` `FASTENER_RULES`): clearance and pilot hole (screws, Confirmat), dowel holes (at most 2/3 into a face, the rest into the edge), biscuit slots, bolt, edge bore and housing (the new kind cam connector), no drilling (nails, angle brackets, joist hangers, the new kind flat connector), pocket holes by jig (positions only). A spacing rule per kind: an end distance and the most between two. The values are guide values and say so.
- **Item 2, a joint drills both parts.** From where the parts touch now (`utils/drillings.ts` `jointContact`, `jointDrillings`), along the contact's longer side, on the middle of its shorter one; the pieces evenly spread between the end distances. A screw goes through the part that touches with its face; face to face through the part the joint names (`Joint.fastenFrom`, "Driven in from" in the joint dialog). Positions follow the parts.
- **Items 3 and 4, one list.** `collectDrillings` gathers rows, hardware and joints, numbered per part, each with its source. The drilling list (with a diagram per part, number, kind, X/Y from the named sides, Ø, depth, face or edge, source), its CSV, the shop drawings and the DXF (`DRILL_FACE`, `DRILL_REVERSE`, `DRILL_EDGE`, `DRILL`) read it; the row settings are one store for all of them (`utils/drillingRows.ts`).
- **Not drilled, said:** a screw or dowel joint without its fastener, a kind without data, no size, parts that do not touch or are turned at an angle, face to face without a direction, a direction through the edge part, a screw too short or one that would come out, a dowel too long, a fastener over a cutout, a contact too short for the end distances, a gap above the guide value.
- **Item 5, bodies.** Angle brackets, joist hangers and flat connectors are bodies in 3D at their places along the joint (`views3d/FastenerBodies3D.tsx`, `utils/drillingBodies.ts`).
- **Item 6, reach (first version).** A screw, nail or cam needs a free tool path of 250 × 40 mm along its axis at its step, its first 70 mm only as wide as a long bit (8 mm, not for a nail; [decision 0459](../decisions-log/0459-a-long-bit-reaches-past-a-low-edge-beside-the-screw.md)); a part of an earlier step in the way is reported in the assembly panel and the printed instruction, a part of the same step as depending on the order (`utils/drillingReach.ts`). Dowels, biscuits and brackets are not checked.
- **Tests:** `tests/unit/drillings.test.mjs`, `workshop-dxf.test.mjs`, `drilling-bodies.test.mjs`, `drilling-reach.test.mjs`; `tests/e2e/60-drillings.spec.ts`, `62-assembly-reach.spec.ts`.
- **Further requirements:** the direction is built; "a fastener must hit material" in part (too short, coming out, over a cutout; not the distance to a panel's edge, nor end grain); rows beside shelves on pins, the hinge side, handles named, one DXF outline per part were built before. The fastener values carry their source; the hardware catalogue's values still carry none ([W24](../known-defects.md)).
- **Positions stated per joint (built since):** a fastener row may state its places as distances from a named end of the contact (`Fastener.positions`, `positionsFrom`; "Places along the joint" in the joint dialog). The drilling list, the DXF, the 3D bodies and the reach check read them through `utils/drillings.ts` `fastenerPlaces`; a place past the contact is not placed and said, one nearer an end than the end distance is said. Old files keep the even spread ([decision 0101](../decisions-log/0101-fastener-places-stated-per-joint.md); `tests/unit/fastener-positions.test.mjs`, `tests/e2e/98-fastener-positions.spec.ts`).
- **Place across the joint, and fasteners that meet (built since):** a fastener row may state where its pieces sit across the contact, or along a bracket's leg (`Fastener.positionsAcross`, "Place across the joint" in the joint dialog); missing, they sit in the middle as item 2 says. Every placed screw, dowel and cam bolt is asked against every other one (`utils/fastenerCrossing.ts`): two that meet are critical, less than 3 mm of wood between them a warning ([decision 0468](../decisions-log/0468-fasteners-of-two-joints-that-meet-in-the-wood-are-said-and-a-fastener-may-state-its-place-across-the-joint.md)). A hole into an edge says its measure across the thickness, and a runner whose height is not known gets a note instead of holes ([decision 0469](../decisions-log/0469-a-drilling-paper-says-every-measure-and-draws-no-hole-at-a-place-nobody-knows.md)).
- **Where a bracket sits, and the check of its body (built since):** an angle sits in an inner corner read from the two parts' boxes, also between two battens; its joint may state the side (`Fastener.seat`, "Where brackets and plates sit" in the joint dialog), and without a statement the app takes a corner that no other part is in and that the angle fits. The bracket's own screws, the 3D body and the reach check read the one rule (`utils/fastenerSeat.ts`). The body is checked against its faces, the other parts and the other brackets, as the check "Brackets and plates" in the list of findings (`utils/fastenerBodyCheck.ts`). Decisions [0376](../decisions-log/0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md) and [0377](../decisions-log/0377-the-body-of-a-bracket-or-plate-is-checked-against-its-faces-the-other-parts-and-the-other-brackets.md); `tests/unit/fastener-seat.test.mjs`, `tests/e2e/311-bracket-seat.spec.ts`, `312-bracket-body-check.spec.ts`.
- **The open questions** were answered so: a count is spread evenly with an end distance, unless the joint states the places (built later, see above); reachability is a free tool path of a given length and width; items 5 and 6 stayed in this spec, item 6 as a first version.
- **Left:** the angle of pocket holes, insertion paths of the parts, a tool held at an angle, the source of the catalogue's values, which face a fitting sits on for a middle panel (said as "not known").
