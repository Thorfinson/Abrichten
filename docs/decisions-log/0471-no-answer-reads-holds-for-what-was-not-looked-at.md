# 0471. No answer reads "holds" for what was not looked at

- **Status:** Accepted, 2026-12-22. Changes the answer of [0082](0082-the-statics-view-has-three-levels.md), supersedes the placeholder by thickness of [0411](0411-a-part-that-does-not-bend-shares-its-load-by-statics-and-an-appliance-placeholder-has-a-row-of-its-own.md), adds the free top to the column of [0400](0400-a-standing-part-buckles-as-a-column-of-en-1995-1-1-together-with-its-bending.md), and is version 2 of the contract of [0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md).
- **Code:** `utils/staticLevels.ts` (`NOT_CHECKED_OF_PIECE`, `notCheckedOfPiece`, `shortAnswer`, `answerText`), `utils/plannedLoad.ts` (`plannedLoadHtml`), `utils/evaluation.ts` (`INTERFACE`), `services/static-sim.ts` (`bulkOf`, `freeTopOf`, `topWays`), `services/static-fe.ts` (`StandingInput.freeTop`), `data/board-presets.ts` (`BoardPreset.role`)
- **Guard:** `tests/unit/planned-load.test.mjs`, `tests/unit/free-post.test.mjs`, `tests/unit/thick-metal.test.mjs`, `tests/unit/evaluate-contract.test.mjs`, `tests/unit/static-guide-example.test.mjs`

## Context

The statics view answers "does it hold", and its best answer was "Holds as far as this calculation goes". The calculation is about the parts: how each bends, buckles and bears. It never compares a screw or a glue line with its load, and whether the piece can be pushed over sideways is an indicator only. The limits said so, folded away; the answer did not. A shelf with 60 kg on one thin screw per end read "holds". A script and the assistant were given the verdict "holds", and the papers a person builds from said nothing at all.

Two readings of single parts were kind in the same way. Every post was taken as held at its top, so a post 2.4 m high with its load on a free top read a quarter of what it is used to. And metal or glass over 30 mm thick was taken for an appliance placeholder by its thickness: a solid steel bar 40 mm thick read "ok" under 900 kg, at a fortieth of its weight and never computed.

## Decision

- **The good answer is about the parts, and says in the same sentence what was not looked at:** "The parts hold by this calculation (bending, buckling, bearing); not checked: whether the joints (screws, glue) are strong enough and whether the piece is stiff enough sideways." The verdict is called `partsHold`. "Near its limits" and "not sure" carry the statement too; "does not hold" needs none.
- **It is one statement for the piece, from one place** (`NOT_CHECKED_OF_PIECE`), read by the window's sentence, the legend, the light, a proposal's card, the reading interface and its script, the assistant and the papers. No part is marked unsure for it: a mark on every part would say nothing of any.
- **The binder's first page and the cover of the assembly instruction carry one block, from one builder:** the load it is computed for, which parts are too weak or hang in the air now, what tips, what is not checked, and that a competent person's look or a careful load test is owed where someone could get hurt ([intent](../intent.md)). It is worked out for the loads of the statics view, in a script for the payload of the set's findings. A binder printed without its cover has it at the head of the assembly pages.
- **A standing part whose top nothing in the model holds sideways is a free post:** its buckling length is twice what stands above its highest hold, with the stretch from there down to the next hold where that is not its foot. Its top is held by a wall fixing, or by a part that still stands without it: a top on four legs holds each leg, a board on one post falls with it.
- **Where only the free top makes it fail, its rating is not known:** not checked, with both numbers. The room or a part left out may hold it, so it does not turn red; it never reads "ok". A part that carries nothing up there but itself is read as before.
- **An appliance is one by its part role.** Of other metal and glass over 30 mm thick the model does not say whether it is solid, hollow or an appliance. It is not checked until its weight says that it is solid (from half of what it would weigh solid; then it is computed) or its role says that it is an appliance.
- **The appliance presets have the role now.** In a file from before, a box of metal with every side from 100 mm, and thick glass, stay placeholders while they have no role or are bought in.

## Consequences

- Nothing that was not red is red now, nothing is blocked, and no release goes void: the project file is read and written as before.
- Some parts read "not checked" that read "ok": a loaded post with a free top that would buckle, thick metal without a weight. What carries thick metal is unsure for its weight.
- Whether a whole frame sways is still not computed for any part; a top on four legs counts as holding each of them. Neither is the strength of a joint ([spec 10](../specs/10-bracing-joints-loads.md)).
- A tube drawn as one solid part stays not checked with its real weight: draw it as its plates ([0223](0223-plates-that-are-one-piece-say-so.md)).
- A new appliance from the presets is no longer listed as something to cut; one placed before gets there by its role "Appliance" ("Einbaugerät").
- A script that reads the verdict `holds` finds `partsHold`, and the interface's version says so.
