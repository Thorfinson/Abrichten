# 0461. Nothing waits for a part that carries nothing

- **Status:** Accepted, 2026-12-15. Brings [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md) in line with [0220](0220-a-part-may-say-that-it-carries-nothing.md).
- **Code:** `src/renderer/src/utils/restingOn.ts` (`restingOn`)
- **Guard:** `tests/unit/order-carriers.test.mjs`

## Context

A plinth strip touches the underside of the floors above it. The order rule read that as "the floors rest on the strip", so the strip had to go in before them, and a plan with the plinth last was reported as laying floors on something that is not there. The person had already said that the strip carries nothing, and the statics counts it as no support.

## Decision

A part that says it carries nothing (`Board.carriesNothing`) is rested on by nothing. What touches it from above does not wait for it.

## Consequences

- A plinth can go in last, as it is built: nobody kneels and works in front of it any more.
- A suggested order may put such a part later than before.
- A part that does not say so is read as before.
