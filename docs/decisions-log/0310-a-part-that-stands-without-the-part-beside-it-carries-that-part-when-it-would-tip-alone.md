# 0310. A part that stands steadily without the part beside it carries that part when it would tip alone

- **Status:** Accepted, 2026-11-30. Adds to the rule of who carries whom of two joined parts ([0027](0027-joints-hinge-first-the-pull-is-shown.md), the statics guide, "Joints").
- **Code:** `services/static-sim.ts` (`applyJoints`: `carriesBeside`)
- **Guard:** `tests/unit/sim-loops.test.mjs`

## Context

Of two joined parts, the one that rests on the other is carried by it, and a lying part whose end or side touches a standing part "rests" on it as a shelf rests on a side panel: the panel carries the shelf's end. A standing panel whose centre is not over what it stands on is carried by its joints to parts that stand steadily.

In a frame both rules meet at one sill. Invented: two rails on the floor, a sill 60 × 40 × 600 across them, a post on each end of the sill under a beam with 80 kg, and a panel 18 × 740 × 520 with 200 kg standing beside the sill with its front 40 mm on the front rail, screwed to the sill along its foot and to the front post along its front edge. The sill's side touches the panel, so the panel "carried" the sill; the panel would tip on its 40 mm, so it hung on the front post; and the post stands on the sill. Three parts carried each other in a loop. On rigid supports the panel became a lever 40 mm long: it pressed the front rail with 17.5 kN and pulled the post up with 15 kN, in a bay that weighs 2.8 kN. With the loop broken at the post, the panel, the post and the sill read critical (150 %, 129 %, 116 %); broken at the panel, 11 %, 25 % and 2 %. By hand the sill carries the panel through the screws along its foot, and nothing is near its strength.

## Decision

- **A part that stands steadily on what is under it without the part beside it carries that part, when that part would tip alone.** Of a joined pair in which one part touches the other with an end or a side (not from above), both standing: where the first stands steadily on its other supports alone, and the second does not stand steadily on what it stands on, the first is the carrier and the second is held by the joint, over the region where they touch. The sill carries the panel; the panel no longer carries the sill.
- **Everything else stays.** A shelf between two side panels has nothing under it but the panels: it is carried by them, also where one of them would tip alone. A part resting on top of another is carried by it. Where both stand steadily, or neither does, the pair is decided as before.

## Consequences

- Such a frame has no loop any more: the panel hands its load to the sill along its foot, the sill to the rails, and both processing orders give the same numbers (the bay above: the sill 36 %, the posts 1 % and 7 %, the panel 1 %). It also costs fewer passes: a frame of 160 parts with two such bays was solved in 164 part solutions instead of 448.
- Files are read as they are. A model in which a lying part is screwed to the side of a panel that stands on one end only shows other numbers: the panel's load now goes into the lying part.
- The strength of the screws that carry the panel is not checked, as for every joint: the support reads "assumed: the joint's strength is not checked" ([decision 0162](0162-each-support-says-how-its-capacity-is-known.md)).
- A loop that is left (a part that does not stand without the other) is rated by [decision 0311](0311-a-part-the-two-orders-of-a-loop-rate-differently-is-not-known.md).
