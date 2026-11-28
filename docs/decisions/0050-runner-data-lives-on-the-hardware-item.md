# 0050. A runner's data and box rules live on its hardware item; the catalogue gives no article numbers or rules

- **Status:** Accepted, 2026-11-28
- **Code:** `types/furniture.ts` (`CustomHardwareItem`, `HardwareAccessory`, `DrawerBoxRules`), `utils/validateProject.ts` (`cleanHardwareData`), `utils/drawerBox.ts` (`planDrawerBox`), `data/hardware.ts` (`HardwareItem`, `ownCopyOf`)
- **Guard:** `tests/unit/hardware-data.test.mjs`, `tests/unit/drawer-box.test.mjs`

## Context

Spec [04](../specs/04-drawer-runners.md) asks for runners as real hardware: an article number, a nominal length, a load capacity, accessories, and the rules a runner sets for the drawer box. Two questions were open. Should the box rules belong to the hardware item, or to a separate "drawer system" record that several runner lengths share? Should the built-in catalogue carry real article numbers, which go out of date?

The drawer calculator kept its own table of four "slide systems" with a side clearance and height classes. For "Blum TANDEM / Legrabox" it took 12.5 mm per side. That is a typical gap of a side-mounted ball-bearing runner, not a rule of an under-mount runner for wooden drawers, and no maker's table was named. A box planned from it would be cut too narrow.

The built-in runners name no exact variant. "Blum TANDEM 450mm" does not say which extension, soft close or side height. Rules and article numbers differ between those variants.

## Decision

- **On the item.** The box rules are a field of the hardware item (`drawerBox`): deduction per side, length deduction, height deduction, bottom raise, side thickness, push-to-open gap. There is no shared drawer-system record. A project with several lengths of one runner has one item per length, as it orders them, and each carries its rules. That is the conservative choice: no new kind of object, no references that can break, nothing an older build cannot keep as an unknown field.
- **Every rule is optional and never filled in.** A rule the runner does not give is named in the calculator. Without a deduction per side there is no box width, and without a nominal length no box length. A wall thickness of 16 mm and a flush bottom are what the generator builds when the runner names none, and the calculator says so. They are not taken as the runner's rules.
- **The catalogue carries none.** The built-in runners give only their nominal length, the length class in their names. They carry no article number, no accessories and no box rules. The calculator's own table is gone.
- **Copy to fill in.** A catalogue runner can be copied as the project's own, in the catalogue and in the drawer calculator (`ownCopyOf`: names, maker, price, bore, nominal length, capacity, the project's gap range). The copy is then given what the maker's documents say. Nothing is added that the catalogue does not hold.
- **One cleaning rule.** Loading and the store clean the new fields by one function (`cleanHardwareData`). What is unusable is dropped and reported; fields unknown inside an accessory or the rules are kept and named.
- **Accessories count per piece.** An accessory's quantity is per piece of the item as it is counted on the part (`AttachedHardware.quantity`). The order list multiplies and rounds a share up.

## Consequences

- A runner chosen from the catalogue gives no box in the calculator until it is copied and its rules are entered. Before, the calculator gave a box from a table that no maker's rule backed.
- Shared rules for several lengths are entered once per length. A drawer-system record can come later as a new decision, if projects with many lengths make this a burden.
- Load capacity is shown and stored. The statics does not read it for project items ([0052](0052-a-runner-is-no-support.md)).
- An older build keeps the five fields as unknown fields, writes them back unchanged and names them once on loading.
