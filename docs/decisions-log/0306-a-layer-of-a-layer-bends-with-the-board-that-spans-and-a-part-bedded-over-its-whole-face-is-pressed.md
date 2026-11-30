# 0306. A layer of a layer bends with the board that spans, and a part bedded over its whole face is pressed, not bent

- **Status:** Accepted, 2026-11-30. Extends [0120](0120-small-changes-give-small-changes.md) (a layer carries no moment at its own ends).
- **Code:** `services/static-layers.ts` (`flattenLayers`, `beddedOn`, `BEDDED_SHARE`, `bearingStrength`, `bearingResult`, `coveredArea`); `services/static-fe.ts` (`BEARING_SPREAD_MM` in `bearingOnTop`); `services/static-sim.ts` (`bedded`, the call of `flattenLayers` in `simulateOnce`, a bedded layer in `layerResult`, `BoardStatic.bearing`, `notChecked` reason `bearing`); the words `services/contactText.ts` (`bearingText`, `notCheckedText`)
- **Guard:** `tests/unit/sim-buildup.test.mjs`, `tests/unit/sim-spec10.test.mjs` (S43, S44)

## Context

A stone top is laid on a bed, on a few millimetres of cork, on a thin board screwed to battens. Two things were read wrong (S43, S44):

- **Layers were followed one level only.** A lying board resting on another over 80 % of its area bends with it (decision 0120), but a layer of a layer did not: a slate on a bed on a thin board glued to the board that spans read 0 % and no sag, the thin board was critical by the carrier's sag, and the carrier bent alone, without the slate's stiffness.
- **A part with the parts below under its whole face was rated as a bending plate.** On rigid supports under all of it, a load goes straight through such a part; the bending its plate model reads is the grid's, between held nodes. A few newtons near the corner of 3 mm of cork read as its whole bending strength (critical, with a span and a sag of 0), where the pressure is a thousandth of a newton per square millimetre.

## Decision

- **Every layer bends with the board that spans.** The layers lying on a part that is itself a layer go to the board under it, over what of them lies over that board, down to the board that is no layer (`flattenLayers`). Its plate carries the stiffness of all of them, and each takes its share of its curvature, as a layer did on the board directly under it. The layers still hand their load down through each other; only the stiffness is shared. Still without composite action (the same curvature, no shear between them): the safe side.
- **Bedded is: lying on the parts below over 95 % of its face** (`BEDDED_SHARE`), counting its resting contacts and its joints at its underside, without its own cutouts and those of the parts under it. Any material, any thickness: on rigid supports under all of it no part bends from its own loads, whatever it is.
- **A bedded part is pressed, not bent.** Its rating is the pressure on its face: what each part resting on it hands down over the region it rests in, a placed load over its patch, its own weight and payload over its face, added where they meet, against its compressive strength under a permanent load (`compressiveStrength` × k_mod; across the grain for solid wood, 0.12 of it as everywhere in the check). Its sag stays that of its plate: it follows what it lies on. A thicker part is pressed as much, so no thickness is advised.
- **Without a compressive strength the pressure is not checked:** the part is "not checked", and says the pressure (`notChecked` reason `bearing`). No other value stands in for it ([S42](../known-defects.md) is the same question for a sheet pressed in its plane).
- **A bedded part that is a layer still bends with its board,** and that bending is rated as before (decision 0120): its rating is the worse of the two. A layer whose pressure cannot be checked is rated by its bending alone and says that its pressure is not checked.
- The part says it: "lies on … over its whole face: pressed, not bent; the highest pressure on it is … of … N/mm² it holds in the long run" (`BoardStatic.bearing`).
- **Timber pressed across its grain bears beyond its contact.** Where a part stands on the top edge of a standing timber whose grain runs along it (a post on a batten on edge, decision 0195), the bearing is its load over the contact and up to 30 mm on each side where the timber goes on: the effective length of EN 1995-1-1 6.1.5, with k_c,90 taken as 1 (the safe side; the standard allows up to 1.75). Before, it was the load over the contact alone: a post with 200 kg on a 56 mm batten read critical where by the standard it is at about a third. The spread is not shortened where two loads come closer than 60 mm.

## Consequences

- Files are read as they are. A thin layer under a stone top, rated "critical" or "warning" by its bending before, now reads its pressure, or "not checked" where its material gives no compressive strength (a project's own cork, most panels of the catalogue). A board that spans under such layers carries their stiffness and sags less; the layers above it sag with it, which they did not before.
- What a bedded part reads between two boards that sag differently (cork across the joint of two boards) is not computed: it lies on both, rigidly. The elastic bed's spreading of the load is not modelled either (unsure "elastic bed", decision 0021).
- Not built: the payload per area rather than per part (S43, spec 10 point 3).
