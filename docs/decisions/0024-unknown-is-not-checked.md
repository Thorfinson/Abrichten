# 0024. What the model cannot rate is not checked, never computed with a stand-in

- **Status:** Accepted
- **Code:** `services/static-sim.ts` (`solveMember`, `BoardStatic.notChecked`), `data/materials.ts` (`missingValues`, `cleanMaterialValues`), `components/panels/MaterialsPanel.tsx`
- **Guard:** `tests/unit/sim-loadpath.test.mjs`, `tests/unit/sim-materials.test.mjs`

## Context

A standing board without any support was "not checked" (taken as hung on a wall the model does not have). A board whose material was missing weighed 0 kg, got no result and left the summary. A new project material started at 80 N/mm², and an empty or missing density, E-modulus or strength became 750 / 10000 / 80.

## Decision

- A part that nothing holds is "unsupported", whatever it is.
- "Not checked" (grey, status `notChecked`, formerly `wallHung`) means the model cannot rate the part, with the reason: its material is not in the project, or the material lacks a density, E-modulus or bending strength. Such a part gets a row, passes what it carries on to its supports, and when its weight is unknown the balance says so and every part carrying it is unsure.
- No value the check needs is filled in. The materials form starts without these three values and saves only numbers above 0. In a file, a missing or unusable value becomes 0, meaning "not given". A k_mod outside 0 < k_mod ≤ 1 or a k_def outside 0 ≤ k_def ≤ 10 is dropped, so the category's value applies, and the load report says it was removed.

## Consequences

- Wall cabinets drawn without anything under them are "unsupported": the wall fixing is not in the model, as the limits text says.
- A file written by a script without these values shows its boards as not checked until the values are entered.
