# 0312. A part that has a way of its own to what stands carries what lies on it and needs it, and does not hang on it

- **Status:** Accepted, 2026-11-30. Adds to the rule of who carries whom of two joined parts ([0027](0027-joints-hinge-first-the-pull-is-shown.md), the statics guide, "Joints"), beside [0310](0310-a-part-that-stands-without-the-part-beside-it-carries-that-part-when-it-would-tip-alone.md). Superseded in part by [0404](0404-a-part-is-carried-where-it-rests-on-a-part-that-has-a-way-of-its-own-and-is-held-without-it.md): an end that needs the part it meets, and a part lying on one that is held without it, are carried by it where it has a way of its own and is held without them; the corner of two battens stays decided by the distance.
- **Code:** `services/static-sim.ts` (`applyJoints`: `carriesAbove`, `needing`, `walk`)
- **Guard:** `tests/unit/sim-bracket.test.mjs`, `tests/unit/sim-spec10.test.mjs` (S41)

## Context

Of two joined parts the one nearer to what stands carries the other: a part on the floor counts 0, a joint is one step, and a part that rests steadily on others is as near as the nearest of them. A part resting on another is carried by it only where that other is no farther than itself; otherwise the nearer one carries, and the farther hangs on it. That is right for a batten screwed under a top: nothing else holds it.

It was wrong for a seat block (S41). Invented: a post on the floor, a block screwed to its side, a rail lying with one end on the block and screwed to a second post with the other. The block counts 1 (a joint from the post), the rail 0 (it rests steadily on the block and the far post, and the far post stands). With a screw from the rail into the block, the nearer one carried: the block hung on the rail, its weight went up into it, the rail kept the far post alone and read a cantilever of a metre, critical, where it lies on two supports.

## Decision

- **A part that lies on another from above and does not stand steadily without it is carried by it, where that other has a way of its own to what stands,** also where it counts as farther from it: the rail on the block.
- **A way of its own** leads from the part through its joints to what stands, and not through a part that rests on it and needs it. The block has one: its joint to the post. A batten screwed under a top has none, and a post with air under its foot that is held by the rail and the top it was to carry has none either (their ways lead through each other): both hang, as before, and the post says that it stands on nothing ([decision 0198](0198-a-standing-part-whose-foot-joint-is-across-air-stands-on-nothing.md)).
- **Everything else is decided as before, by the distance from what stands:** a part under one that stands without it (a beam held at one end under a board that lies on other beams too) hangs on it, and two parts that meet end to side at one level (the battens of a frame at a corner) are carried by the nearer one. Tried and taken back: carrying every end that needs the part it meets made a batten two metres long, held at one corner, carry the short batten at its other corner as a cantilever, whose clamping couple pushed the batten it was screwed to off its own supports.

## Consequences

- A rail screwed to the block it lies on has its two supports; the block hands the rail's load to its post. What the block then is, and how it is rated: [decision 0313](0313-a-block-fixed-to-the-side-of-a-part-is-carried-in-shear-by-its-joint.md).
- Files are read as they are. A model in which a part hung on what lies on it and needs it, although it is held elsewhere, shows other numbers: the part now carries, and what holds it gets that load.
- Not built: a group of parts joined along their length that only stands as a group (one batten of a doubled beam held at one end, the other at the other) is still read part by part for who carries whom, so a board lying on such a beam can still carry the beam; and an end that needs the part it meets at its own level.
