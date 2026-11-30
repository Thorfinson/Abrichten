# 0031. A fastener needs a free tool path at its step

- **Status:** Accepted, 2026-11-28. A first version. Superseded in part by [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md): fasteners of one kind behind one part are one line, and what the check covers stands once per section (in print once per document).
- **Code:** `utils/drillingReach.ts` (`reachProblems`, `toolPath`), shown in `components/panels/AssemblyModePanel.tsx` and `utils/assemblyInstructions.ts`
- **Guard:** `tests/unit/drilling-reach.test.mjs`, `tests/e2e/62-assembly-reach.spec.ts`

## Context

Assembly mode listed the fixings of each step but never asked whether they could still be driven. A screw from inside a compartment that an earlier step had closed went unnoticed until the workshop.

## Decision

- A screw, nail or cam connector is driven at the step in which the second of its parts goes in (as the fixings of a step are counted, `utils/assemblySteps.ts`).
- It needs a free path along its axis, from where it goes in, outward: 250 mm long and 40 mm wide (a cordless screwdriver with its bit, a hammer, a screwdriver for a cam from its housing). These are guide values.
- A part installed in an earlier step that lies in that path is reported at the fastener's step: which fastener, through which part, which part is in the way and in which step it went in. A part of the same step is reported as in the way "if it goes in first", since the order within a step is not stored.
- Not checked, and said under the fixings: dowels, biscuits and brackets (pushed together, or screwed from inside the corner), a tool held at an angle, room for the hand.

## Consequences

- Reordering the steps clears or brings back the report; nothing is changed by the check.
- Parts in no step are not installed and block nothing; joints with a part in no step are not checked.
- Still open: insertion paths of the parts themselves, a tool that may be tilted, the length of a real bit.
