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
