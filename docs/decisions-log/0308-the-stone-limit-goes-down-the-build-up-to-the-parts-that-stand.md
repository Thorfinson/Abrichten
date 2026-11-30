# 0308. The stone limit goes down the build-up through what spans, to the parts that stand; an appliance passes it on to nothing

- **Status:** Accepted, 2026-11-30. Extends [0023](0023-stone-deflection-limit.md) and [0163](0163-a-deflection-limit-per-case-set-per-part.md) (stone, and what carries stone, may sag much less).
- **Code:** `services/static-layers.ts` (`stoneTop`, `stoneCarriers`); `services/static-sim.ts` (`Member.underStone`, set in `simulateOnce`; `deflectionLimits`)
- **Guard:** `tests/unit/sim-buildup.test.mjs`, `tests/unit/sim-spec10.test.mjs` (S45, S46)

## Context

Stone, a board a stone layer bends with and a board stone rests or hangs on were held against span/720 (decision 0023). The limit stopped there: a slate top glued on a sheet screwed to two battens held the slate and the sheet to span/720, while the battens, which are what sags, kept span/300 (S45). In a build-up of stone on a bed, cork and fibre cement on battens the battens are two levels down and kept the furniture limit, unless it was set on each by hand. And a ceramic sink, an appliance of the material class stone, made the battens it rests on "carry stone" (S46), though a sink does not crack from the sag of what holds it.

## Decision

- **A stone top** is a part of the class stone that is not an appliance (part role) or an appliance placeholder. Only a stone top passes the limit on; a ceramic appliance keeps the stone limit for itself, if it is rated, and passes it to nothing.
- **Down the build-up.** Every part a stone top rests or hangs on carries the stone limit, and so on down through every part that spans, to the first that stands. Spans: a lying part (a board, a lying batten), and a standing part at least twice as long as it is high (a batten on edge, a rail). Stands: a standing part at least half as high as it is long (a post, a side panel, a partition): it carries the limit itself and passes it on to nothing, as the floor. What sags under the stone, at any level, cracks it; what stands carries it down by compression.
- It is the limit of the stone, as before: span/720, critical span/480; a part that names a stricter limit keeps its own (decision 0163). The result says "stone" as where it comes from.

## Consequences

- Files are read as they are. The battens and rails under a stone top's build-up are held against span/720 without being set by hand, and parts the old rule gave the limit through a ceramic sink alone get the furniture limit again.
- Under what stands, the limit is not followed: a sill under the posts of a frame keeps its own. Where a part that stands rests on one that spans (a post on a sill between levelling feet), the sill's sag reaches the stone through the post; set its limit by hand where it matters.
