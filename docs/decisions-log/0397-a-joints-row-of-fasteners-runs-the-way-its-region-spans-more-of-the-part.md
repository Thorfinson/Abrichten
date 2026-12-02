# 0397. A joint's row of fasteners runs the way its region spans more of the part, and the solver says what a joint held beyond a hinge

- **Status:** Accepted, 2026-12-02. Applies [0027](0027-joints-hinge-first-the-pull-is-shown.md) and [0120](0120-small-changes-give-small-changes.md) to every orientation and every proportion of a joint's region.
- **Code:** `services/static-fe.ts` (`rowAlongA`, used by `solveLyingWith` and `solveStandingWith`; `JointCouple`, `FeOutcome.couples`, `jointCouples`, `nodeForces`)
- **Guard:** `tests/unit/sim-joint-row.test.mjs`

## Context

Decision 0027 holds a fastened joint first by its row of fasteners alone, as a hinge, and only where a hinge cannot hold the part by the region pushing beside the row, or by a clamp. Which way the row ran was the long way of the joint's region itself. Over a square region the row ran along a: a flat batten 35 × 55 screwed across two cross rails 55 wide was held as a hinge when it lay along z in the room and clamped inside the rail's width when it lay along x. In the second case a frame with a 300 mm overhang read "ok" where the first read "critical": the end sag 69 % too small, the bending 17 % too small, the rail under the overhang 33 % short of the lever law's load and the pull at the far rail gone. The same happened with a rail on edge screwed to the faces of posts as wide as the rail is high, and with any post wider than that: 1 mm of a post's width (54 to 55 mm) moved the end sag by 45 % and the pull at the far post by 55 % (an audit of 2 Dec 2026 with invented frames against hand calculations).

The joint modes that hold more than a hinge (`fastenedArea`, `clamped`) are allowed where nothing else holds the part, but what the joint then held was not told to anyone: the static check marks a clamp as a cantilever and nothing else, and the couple of push and pull inside one support's width nets out in what the part hands that support.

## Decision

- **The row runs the way the region spans more of the part** (`rowAlongA`): the region's length along each axis over the part's length along it; the larger share gives the row's direction. A batten crossing a post is screwed across itself, a hinge about the post's middle, whichever way it lies and whatever the post's width; a shelf screwed at its back edge onto a rail is held along that edge; a timber screwed along its length onto a rail is held along it, as before. Where both shares are equal (a region proportioned like the part), the long way of the region, then a, as before. The same rule holds for a lying part (the plate) and for a standing part in its plane.
- **The solver says what a joint held beyond a hinge** (`FeOutcome.couples`, in the modes `fastenedArea` and `clamped` only): per such joint the pull of its row and the push of its region (N) and the moment it holds about its row (N·mm), the couple of the two, and in the clamped mode the clamp's own moment besides, which no node force shows, from the part's moment balance about the row (shared evenly where several clamped joints have rows the same way). `FeOutcome.jointMode` says which mode held it, as before. The structural check reads both to mark the part and to show its pull; that reading is in `services/static-sim.ts`.

## Consequences

- A frame reads the same in every orientation in the room. A part screwed down onto supports narrower or wider than it is now held as the lever law holds it: under an overhang the support near the load gets more, the far one a pull, and the end sag is the hinge's. Overhangs that read "ok" or "warning" because they were clamped inside a support's width may now read worse; that is the true reading.
- What remains a step: two regions proportioned exactly like their parts pick their row by the tie rule; such a region holds a part of its own shape and does not decide an overhang.
- Fastener strength is still not checked (0027): the couple a joint holds is reported, not compared with anything.
