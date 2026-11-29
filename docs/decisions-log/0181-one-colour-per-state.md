# 0181. One colour per state, from one palette

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/stateColors.ts` (`STATE_COLORS`, `STATE_CLASSES`, `SAME_MEANING`), mirrored in `index.css` (`--color-state-*`); the HUD lights in `components/overlays/hudLight.ts`
- **Guard:** `tests/unit/state-colors.test.mjs`

## Context

Every view chose its colours itself. Amber meant a warning in the step list, "not known" in the HUD's "?2", "to mark" and "not checked" on a key dimension, a formula in a size field and the snap accent; green meant "the overlay is switched on" in the HUD and "within its limits" on a key dimension, while the statics view keeps an ok grey because an ok is no proof ([decision 0082](0082-the-statics-view-has-three-levels.md)). Someone reading two views could not tell what a colour said.

## Decision

- **Seven states, one colour each:** critical (red: does not hold, collides, cannot be put in, out of a limit), warning (amber: holds with care, to look at), unknown (violet: the check cannot decide), not checked (slate: the app does not check it), ok (grey: checked, nothing found — no proof, never green), draft and released. A draft shares the critical red because it means the same: open, not to be built or cut as it is. The one green is a release that holds.
- **One place.** `utils/stateColors.ts` holds the screen colour, a softer one for running text on the dark chrome, and the print colour of each state; `index.css` mirrors the first two as `--color-state-*`, so views use `STATE_CLASSES` (Tailwind) or `STATE_COLORS` (3D materials, prints). The release mark on paper reads its colours from there.
- **What is no state keeps its own colour, and says so:** the axis colours of the handles, the joint types, the heat map's utilisation scale, the drilling sources, the room's cool colours, the craft accent. A switch that is on is the action blue, not green. A destructive action and an input error keep the `danger` token.
- **The guard** checks that palette and tokens agree, that two states share a colour only where `SAME_MEANING` says so, and that no file writes a state colour of its own. The files that still do are listed in the test with the reason; the list can only shrink.

## Consequences

- The HUD lights, the 3D collision boxes, the key dimensions, the statics labels and legend, the check lines of the properties card, the layout, the assembly workspace, the findings list and the manufacturing workspace speak one colour language. A key dimension within its limits is grey now, not green; "not known" is violet, not amber.
- Still on the list: the statics summary, the workshop outputs' panels and print builders, the room's 3D layers, the design module. Each can move to the palette on its own; the guard then asks to take it off the list.
