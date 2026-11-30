# 0084. The statics light counts what fails also while its overlay is off, a moment after the last change

- **Status:** Accepted, 2026-11-29. Superseded in part by [0284](0284-the-hud-starts-folded-and-each-light-says-what-it-counts.md): the light counts the failing parts with their unit ("12 Teile") and says the parts not known as "N offen" in the unknown colour, not "?N".
- **Code:** `components/overlays/ContextHUD.tsx` (`useHudStatics`, `hudStaticCounts`), on `store/useStaticStore.ts` `staticSimulation`
- **Guard:** `tests/e2e/89-hud-counts.spec.ts`

## Context

The collision light counts collisions whether its overlay is on or not (E1). The statics and joints lights showed no count (E34), because the statics ran only with its overlay on, and the simulation runs on the interface's thread (S12).

## Decision

- **Statics.** The light runs the same memoised simulation the overlay and the summary use, 400 ms after the last change and never during a drag; with the overlay on it is the run the overlay already made. It turns red and counts the parts that fail (critical, no support, load path broken), and shows in amber "?N" the parts not checked or unsure, never green for those. Its tooltip names the failing parts with their labels.
- **Joints.** The light counts the joints that count (`utils/activeParts` `countingJoints`), neutral; its tooltip lists them by type. Whether a joint holds is the statics' answer, not the joints light's.
- **Names.** Each light keeps its own name as the switch's accessible name; the counts are its description.

## Consequences

- The count lags a change by a moment; a large model costs one run after each pause, the same as with the overlay on.
