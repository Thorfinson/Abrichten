# 0313. A block fixed to the side of a part is carried in shear by its joint, not bent as a cantilever

- **Status:** Accepted, 2026-11-30. Adds to [0027](0027-joints-hinge-first-the-pull-is-shown.md) (a part held at one end only is clamped by its joint, and unsure for it) and to [0162](0162-each-support-says-how-its-capacity-is-known.md) (a joint's strength is assumed).
- **Code:** `services/static-bracket.ts` (`bracketOf`, `bracketResult`, `BRACKET_REACH`, `BRACKET_SCREWS`); `services/static-sim.ts` (`Member.bracket`, `bracketOutcome`, `BoardStatic.bracket`, the unsure notes `konsole` and `konsolmoment`); `services/static-fe.ts` (`EnteringLoad.moment` and its bending in `solveStandingWith`, `topBearings`, `standingStrengths`); the words `services/contactText.ts` (`unsureText`)
- **Guard:** `tests/unit/sim-bracket.test.mjs`

## Context

A part held by its joint at one end only is read as a cantilever clamped there, and is unsure for it: "hangs as a cantilever on its joint to …; the moment in the fasteners and in the part carrying it is not checked" (decision 0027). That is the reading of a bracket arm or a shelf screwed at one end.

A seat block is no arm. Invented: a block 40 × 120 × 50 with its grain upright, screwed flat to the side of a post with two screws, the end of a rail with 30 kg on it. Read as a cantilever 50 mm long and 120 mm deep, its "bending" put a pull across its grain at the top of the joint, against a strength across the grain of a sixtieth of the bending strength: 42 % for 30 kg in spruce of class C24, growing with the load, so that a block under a loaded beam read critical. Bending theory does not describe a part that is deeper than it is long: its load goes through it in shear and compression, into the screws. A carpenter checks such a block by its screws, by the pressure of what sits on it, and by the shear through it; and the post it sits on by the moment the block's lever brings. The post, in turn, read "… hangs on it as a cantilever; that moment is not in its calculation".

## Decision

- **A block** is a standing part
  - that nothing holds but its joint to one part, which holds both ways, along one upright edge of the block, face to face;
  - that reaches no farther from that face than the joint is high (`BRACKET_REACH` 1). This is the proportion below which a member is no beam: the check already leaves a span or overhang shorter than a standing part's height out of the deflection limit (its load goes down by shear), and EN 1992-1-1 draws the same line for a corbel (the load no farther from the face than the depth, Annex J.3) and calls a beam "deep" below a span of three depths (5.3.1);
  - whose joints to that part have at least two screws between them (`BRACKET_SCREWS`; wood screws, confirmats, pocket screws): they take the load in shear, and the upper ones the pull from its lever.
- **It is carried in shear by that joint** and rated by
  - the shear through its upright section, τ = 1.5 V / A, against its shear strength (EN 1995-1-1 6.1.7; for solid wood a sixth of the bending strength, as everywhere in the check);
  - the bearing of each part on its top: what that part hands down over the region it rests in, against the compressive strength along the block's height (decisions 0195 and 0306).
  Not by the bending of a cantilever. It has no sag to rate.
- **Its lever goes into the part it is fixed to.** Every load is taken where it enters: what rests on its top at the far edge of the region it rests in (a contact that only presses can lean no farther out), its own weight at half its reach. The block hands its load to the part at that part's face, over the height of the joint, with the moment of the load about the face.
  - A part that stands in the block's plane (a post whose side the block sits on) has that moment in its own calculation: as bending over its whole section, in full at every height, added to what its grid reads there. In this model a part has no sideways support that would share the moment, so that is the safe side.
  - A part that lies, or stands across the block's plane (the block sits on its broad face), does not: the moment would bend it across its plane, which the check does not compute. That part is unsure, and says so: "… is fixed to it as a block; the moment that block's load brings is across this part's plane and not in its calculation".
- **The screws are not compared with a capacity.** The model gives a screw's size and number, not its steel or its thread, and no capacity is computed from a stand-in ([decision 0024](0024-unknown-is-not-checked.md)). The support reads "assumed: the joint's strength is not checked" (decision 0162), and the block is unsure with what its screws have to hold: "fixed to the side of … as a block and carried in shear by that joint, not bent as a cantilever: 32.2 kg on 2 screws (16.1 kg each), acting 50 mm off the face. The strength of the screws is not checked".
- **Anything else keeps the reading of a cantilever,** with its doubt: a block held by one screw (it can turn about it), by glue alone, by nails or dowels (none of them is counted on for the pull across the joint, and the pull across the glue line and across the block's grain is what the cantilever's reading rates), a part that reaches farther than its joint is high, a part that is also held elsewhere.

## Consequences

- Files are read as they are. A seat block on two screws that read "critical" or "warning" as a cantilever now reads its shear and its bearing, usually a few per cent, and stays unsure for its screws; the post it sits on loses "carries a cantilever" and reads the block's moment in its own utilisation. An overloaded block is critical by its shear or its bearing.
- A lying block (both sides shorter than twice its thickness) was and is a block that is not bent; it is not rated, and its lever is not handed on.
- **Not built:** the capacity of the screws in shear and in withdrawal (EN 1995-1-1 section 8; [spec 10](../specs/10-bracing-joints-loads.md), point 2), which needs the screw's steel and the timber's characteristic density in the model; a block held by glue or by a housing (a notch in the post); the moment of a block on the broad face of a post; the rating and the lever of a lying block.
