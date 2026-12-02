# 0412. What stands on a lying part presses it across its plane, and that bearing is rated wherever the part lies

- **Status:** Accepted, 2026-12-02. Extends [0195](0195-the-bearing-on-a-top-edge-is-all-a-part-hands-there-over-its-whole-contact.md) (the bearing on a standing part's top edge) and [0306](0306-a-layer-of-a-layer-bends-with-the-board-that-spans-and-a-part-bedded-over-its-whole-face-is-pressed.md) (a part bedded over its whole face).
- **Code:** `services/static-sim.ts` (`pressedAcross`, `POST_SLENDERNESS`, its calls in `solveMember`, `BoardStatic.pressed`, the unsure reason `druck`); `services/static-layers.ts` (`bearingStrength`, `coveredArea`, read); `services/static-fe.ts` (`BEARING_SPREAD_MM`, exported); the words `services/contactText.ts` (`pressedText`, `unsureText`), `sim.pressedNote`, `sim.unsure.druck`; shown in `components/panels/StaticSummaryPanel.tsx` (`static-pressed`) and `services/chat.ts`
- **Guard:** `tests/unit/sim-bearing-across.test.mjs`, `tests/unit/sim-order.test.mjs` (S58 control)

## Context

The pressure under a post was rated where the part under it stood on edge (its top edge, decision 0195) or lay on the parts below over its whole face (decision 0306). An audit of the structural check on 2 Dec 2026 (finding N6) put a post 35 × 55 with 150 kg on a spruce sill 55 × 35 lying flat: on the floor the sill read 0 % (a part lying on the floor is not bent and was not rated at all); spanning 300 mm between two blocks with the post over one of them, 2.3 % (its bending). By EN 1995-1-1 6.1.5 the post presses it at 58 % of k_mod · f_c,90,k over its contact alone, 28 % with the effective length of the contact plus 30 mm on each side. The same sill standing on edge read 30 %.

## Decision

- **Every standing part that rests on a lying part's top presses it across its plane, wherever the lying part lies:** on the floor, on blocks, spanning, on a board. Per standing part, what it hands there in all, pushes and pulls together, over the region it touches the face in (decision 0195), against the part's long-term compressive strength across its plane (`bearingStrength`: across the grain for solid wood; a material's own value otherwise).
- **Timber pressed across its grain** bears over its contact and up to 30 mm on each side along its grain where it goes on (EN 1995-1-1 6.1.5, k_c,90 = 1), as on a standing part's top edge, from the one constant `BEARING_SPREAD_MM`. Where no grain direction is set, the worse way.
- **Where that bearing is higher than the part's bending, it governs its rating:** its utilisation, its place (where it is pressed), its rating, and the note "… presses on it across its plane with … N/mm², against … N/mm²: this bearing governs its rating". A thicker part is pressed as much: the advice says thicker does not help.
- **A sheet whose material gives no compressive strength** is not known under a post: "unsure: … stands on it and presses it across its plane with … N/mm²; its material gives no compressive strength there". A post is a standing part at least three times as high as its larger side in plan. A panel or a rail standing on a sheet spreads its load along its length and is not asked: its pressure is a few hundredths of a newton per square millimetre.
- **Not such a load:** a lying part on it (a layer, a bed: decision 0306 rates that), an appliance placeholder, a part hanging under it, a pin, a line. A part bedded over its whole face keeps its own pressure (decision 0306, without the spread, which is the safe side) where that is higher.

## Consequences

- Lying timber under posts now reads its bearing: a sill flat on the floor 30 % where it read 0 %; in the published example a rail lying under a post from 5.2 % to 20.6 %, and two levelling pads under posts unsure (their material gives no compressive strength).
- In a frame with the loop of known defect S58, the panel's foot presses the sill with the loop's couple in one processing order (7.1 kN): 100 % one way, 25 % the other, so the sill is not known for the loop (decision 0311) where it read 74 % by its bending.
- Not built: the bearing of a part laid into a notch on the notch's bottom ([known defects](../known-defects.md) S69); the bearing on a lying section of several parts (S71). The strength across the grain is the one `bearingStrength` gives; how it is derived is that function's rule.
