# 0311. A part the two orders of a loop rate differently is not known, with both ratings

- **Status:** Accepted, 2026-11-30. Supersedes in part [0025](0025-loops-are-closed.md) (the worse order is shown as the rating).
- **Code:** `services/static-sim.ts` (`simulateStatics`, `LoopWay`, `BoardStatic.notChecked` reason `loop`); the words `services/contactText.ts` (`notCheckedText`)
- **Guard:** `tests/unit/sim-loops.test.mjs`, `tests/unit/sim-order.test.mjs` (S58)

## Context

Parts that carry each other in a loop are computed in passes until what goes round no longer changes, and the run is made twice, breaking each loop the other way round (decision 0025). Where the two runs differed, the part showed the worse of the two as its rating, marked "depends on how a loop is broken" with the other value.

The two runs can settle in two different states of the same loop, each in balance. Invented (the plinth frame of `tests/unit/sim-order.test.mjs` with a panel of 120 kg and its cladding marked "carries nothing", S58): a cross batten lies on a sill with one end, a post stands on that end, a panel stands on 60 mm of the sill and is screwed to both. In one order the cross batten pulls the sill up beside the panel by some 6,400 N while the panel presses it down by some 7,600 N; in the other they settle at about 1,200 N. The battens beside the loop read critical at 250 %, 193 % and 136 % one way, and 3 %, 30 % and 3 % the other. "Critical" claimed a failure the check does not know: which state the parts are in follows from how stiff each of them is, and every part is solved on rigid supports ([decision 0166](0166-the-whole-structure-is-not-solved-at-once-yet.md)).

## Decision

- **Two ratings are no rating.** A part that one order rates differently from the other (ok, warning, critical or without adequate support) is **not known**: its status is "not checked", with the reason that it carries and is carried in a loop of parts and that its rating depends on where the loop is broken, and with both ratings and their utilisations ("critical at 250 %; ok at 3 %"), the worse first (`BoardStatic.notChecked`, reason `loop`, `ways`). Its numbers, its picture and what it hands on are those of the worse order, as before. It is not counted as critical, as a warning or as unsupported.
- **The same rating both ways stands.** A part both orders rate alike keeps that rating, with the numbers of the worse order and the note "depends on how a loop is broken – the other way … %", as before: critical in both orders is critical.
- A part that is not checked for another reason in one of the orders (its material, its grain) keeps that reason.

## Consequences

- Files are read as they are. A part that read "critical" or "warning" for one state of a loop and holds in the other now reads "not checked: not known …"; the counts and the light follow. Nothing reads "ok" that did not before: a part rated ok in one order and worse in the other is not known.
- The part still needs a look. What helps is said in the statics guide: make clear in the model who carries whom, or calculate the parts of the loop by hand.
- A loop of a sill, a panel beside it and a post on the sill no longer arises ([decision 0310](0310-a-part-that-stands-without-the-part-beside-it-carries-that-part-when-it-would-tip-alone.md)).
- Not built: solving the parts of a loop together, by their stiffness; that is the whole structure solved at once (decision 0166).
