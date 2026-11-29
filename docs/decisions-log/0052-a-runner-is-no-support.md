# 0052. A runner is no support in the statics; it bridges only its gap range, as before

- **Status:** Accepted, 2026-11-28. Superseded by [0121](0121-a-runner-pair-carries-its-drawer.md)
- **Code:** unchanged: `services/static-sim.ts` (`BRIDGE_USE`, moving parts), `data/hardware.ts` (`bridgesOf`, `shelfPinCount`)
- **Guard:** the statics tests as they are (`tests/unit/sim-supports.test.mjs`, `tests/unit/sim-gaps.test.mjs`); `tests/unit/hardware-data.test.mjs` for the new fields

## Context

Spec [04](../specs/04-drawer-runners.md) asks whether a runner should count as a support in the statics. Today the statics reads only a runner's gap range: across a joint, sideways (`BRIDGE_USE`, review point R05 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). A part with runners counts as moving and is advised its fitting, never a screw. A drawer box carried only by its runners is "kind unknown" ([decision 0014](0014-one-report-per-contact.md)). The spec's review answered that no general answer is needed once the bridge is bound to one runner pair with its direction and load data. The new fields give a runner a nominal length, a load capacity and box rules, but no mounting side and no pair.

## Decision

- **No support.** A runner does not hold a part in the statics. Nothing in `services/static-sim.ts` changes: it reads the gap range as before, and the drawer box stays "kind unknown".
- **Capacity shown, not compared.** A project item's load capacity is shown in the catalogue and kept in the file. The statics compares only catalogue shelf pins with their capacity, as before (S6). Comparing a runner's capacity with the load on it would need the runner as a support with its own load path, which this decision does not make.
- **No new reading of the statics.** The statics reads none of the new fields.

## Consequences

- The statics results of every project stay as they were.
- "Load capacity is compared" from the spec's further requirements stays open. So does binding a bridged gap to one runner pair with its mounting side. Both need a model of the runner pair (which two parts, which side, which direction), which a later decision can add.
- A drawer box made by the generator now has the role drawer box and its runner on the bottom ([0050](0050-runner-data-lives-on-the-hardware-item.md)). The statics reads both as it always did: the box counts as moving and is advised its fitting.
