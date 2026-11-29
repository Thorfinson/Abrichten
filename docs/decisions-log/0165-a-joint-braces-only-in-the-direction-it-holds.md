# 0165. A joint braces a panel only in the direction it holds

- **Status:** Accepted, 2026-11-29. Refines [0021](0021-press-only-joints.md) (a joint braces a standing panel only across the panel's plane).
- **Code:** `services/static-sim.ts` (`bracesAcross`, `meetingAxis`, `PairJoints.pullsAcross`)
- **Guard:** `tests/unit/sim-joints.test.mjs` ("a joint braces a panel only where it holds it in that direction")

## Context

A joint that holds shortened a standing panel's buckling length wherever it met the panel, unless the other part lay in the panel's own plane ([S18](../known-defects.md)). Buckling moves the panel along its thickness, both ways. A joint holds it there only if it can take that force in that direction. A shelf let into a dado of a side panel, with no fasteners, holds the shelf up, but it does not hold the side: the side can move away from the shelf's end, and the shelf comes out of the groove. It still braced the side as if it were screwed.

## Decision

- **The direction comes from where the two parts meet** (`meetingAxis`): the axis along which they touch or reach into each other.
- **Across the panel's thickness** (a batten on its face, a shelf's end against it): bracing it means pushing one way and pulling the other across the seam. A joint braces there only if it holds a pull across the seam: one with fasteners, a glued joint, or a joint that holds by its form (dowel, biscuit, dovetail, lap). A dado or rabbet without fasteners holds what is let into it across the groove's flanks, not its host: it does not brace the host.
- **Along another axis** (a top on the panel's edge, the panel let into a groove): the sideways force runs along the seam, in shear, which every joint that holds takes, a groove by its flanks.
- A part in the panel's own plane never braces it (as before), and a joint that does not hold braces nothing (as before).

## Consequences

- A side panel whose shelves sit in dados without fasteners buckles over its full height; with screws in the dados it is braced at each shelf. Older projects of that construction get a higher buckling utilisation for those sides.
- The strength of the fasteners in that direction (withdrawal of a screw from end grain, say) is not checked: entered fasteners are taken to hold, as everywhere.
