# 0218. How a value is known has one key, in the palette's colours

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/stateColors.ts` (`KNOWN_KINDS`, `KNOWN_STATE`, `knownKind`, `knownClass`), `components/ui/KnownKey.tsx`, `components/panels/RoomPanel.tsx`; migrated to the palette with it: `components/panels/DrawerCalcPanel.tsx`, `components/panels/DrawerTravelCheck.tsx`, `components/release/ReleasePanel.tsx`
- **Guard:** `tests/unit/state-colors.test.mjs` (the key, and four views off the list of those left), `tests/e2e/170-known-key.spec.ts`

## Context

One palette gives every state of a check one colour ([decision 0181](0181-one-colour-per-state.md)). A second thing is shown in colour beside it: how a value is known. The room list painted an open value amber, and also a value to be checked again, and also a finding the check could not decide, while the list of findings shows that same finding violet, as "unknown". An estimated value and a measured one looked the same. No view said what its colours for values mean.

## Decision

- **Three kinds, no new colour.** A value is *known* (measured, decided, or computed from such values), *estimated* (estimated, assumed, read from a photo, or to be checked again) or *open* (no value yet, or superseded). Known has the text's own colour: there is nothing to look at. Estimated has the colour of "with care" (the palette's warning). Open has the colour of "not known" (the palette's unknown), because a check that needs an open value answers "unknown" ([decision 0041](0041-room-values-open-and-within-tolerance.md)), and the value and that answer should look alike.
- **One function decides the kind** from a value's status and, where it has one, its life: the less sure of the two (`knownKind`). A status the key does not know is open, never known.
- **The key is said where values are shown.** `KnownKey` is one line with the three kinds in their colours; the room list carries it under its values.
- **The room list follows the palette throughout:** a finding that is a conflict is critical, one within a tolerance is a warning, one the check cannot decide is unknown — as the list of findings shows them.
- **Three more views leave the guard's list** of those with colours of their own: "fits" in the drawer calculator and "free" in the drawer's travel check are the grey of "checked, nothing found", never green ([decision 0082](0082-the-statics-view-has-three-levels.md)); the release gate takes the colours of draft and released from the palette.

## Consequences

- An open room value is violet where it was amber, and an estimated one amber where it had no colour. The numbers and the checks are unchanged.
- Other views that show values with a status (the design module's entries, a material's grade, a load with its source) can use the same function and key; they are not changed here, since they belong to other areas of this wave.
- Still on the guard's list, with whose they are: the statics summary, the outputs' panels and print builders, the room's 3D layers, the board body and machining in 3D, the chat, the design module, the tolerance table (its reds are dimension lines of reference drawings, to be marked as no state).
