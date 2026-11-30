# 0214. The suggested order reads the insertion check and tipping; a suggested step says how it joins its parts

- **Status:** Accepted, 2026-11-29. Superseded in part by [0336](0336-the-suggested-order-keeps-a-kind-of-work-together-and-does-not-depend-on-what-the-statics-can-rate.md) and [0337](0337-a-suggestion-is-measured-by-the-apps-own-checks-and-names-its-steps-by-what-they-install.md): the orders are measured as a whole by the checks of their steps instead of a change being taken one criterion at a time; a part that would make what stands tip is held back, which replaces the choice between two groups; a split group's steps say which instead of counting.
- **Code:** `utils/assemblySteps.ts` (`suggestSteps`, `insertionOrder`, `builtStatics`, `joiningOf`, `SuggestOptions.insertion`, `.tipping`), `utils/insertionWays.ts` (`insertionOf`: the insertion check's geometry without the steps), `utils/insertionPaths.ts` (asks it for the planned steps), `utils/buildStates.ts` (`buildState` reads `builtStatics`), `components/panels/AssemblyModePanel.tsx` (`stepTitle`), words under `montage.join`
- **Guard:** `tests/unit/assembly-order-insertion.test.mjs`; the earlier orders unchanged in `tests/unit/assembly-order.test.mjs`, `assembly-order-reach.test.mjs`, `assembly-sequence.test.mjs`

## Context

The suggested order goes bottom-up along what carries what ([decision 0140](0140-the-suggested-order-follows-what-carries-what.md)) and reads the reach of the tool ([decision 0210](0210-the-suggested-order-reads-the-reach-of-the-tool.md)). Two checks of every step it did not read, and so proposed steps those checks then reported on the suggestion itself:

- **Putting a part in** ([decision 0141](0141-a-part-must-come-in-along-a-straight-way.md)). A carcass was closed in one step, and a partition or a back panel that sits inside it came in a later step with no straight way left.
- **Tipping.** Where several groups could go in, the part roles alone decided. A heavy top that hangs over a narrow base went on before the part that keeps the piece from tipping.

And a suggested step was named by what it installs ("Carcass: Shelf"), not by what is done in it.

## Decision

- **A part that cannot be put in goes in before what closes its way.** After the order is worked out, the insertion check is asked for it, with the geometry it uses for the planned steps (`utils/insertionWays.ts`, one place). A part that is blocked on every way goes in before the parts in one of its ways: those wait for it. The way is one whose every part can wait (it is being ordered, it does not carry the part, and the part does not wait for it); of those the one with the fewest parts in it, then the one that closes last, then from above before the front, the left, the right, the back. The order is asked again up to four times, since a part moved later can close another way.
- **Where several groups can go in, one after which the piece stands goes first.** Whether what stands so far tips on its own is the run of the build state (`builtStatics`, the statics of the installed parts, empty). It is asked only where there is a choice, so an order without one costs no run.
- **A change is taken only when it helps.** The order that reads the insertion check is taken when fewer parts are left that cannot be put in and no more fasteners are out of reach; the order that reads tipping when fewer steps end with a piece that tips, and neither of the other two counts rises. Otherwise the order stays as it was.
- **Nothing is hidden.** What carries what still comes first. What no order can put right — a part shut in by parts that carry it or that are already installed, a piece that tips whatever goes in first — stays in the suggestion, and the check of its step goes on saying so, with the support it needs.
- **A suggested step says how it joins its parts.** The title gets the ways the joints made in the step are made, from their fasteners and their type: glue, screw, nail, dowel, biscuit, cam connector, bracket, groove, bed, laid in. The window writes at most two, the one most joints use first ("Carcass: Shelf – screw and glue"). A step whose joints say nothing about how keeps the plain title.

## Consequences

- A group that waits for a part to be put in is split like one that waits for a fastener: "Carcass: Shelf", "Back panels", "Carcass: Shelf (2)".
- Titles are written when an order is suggested and belong to the person from then on; steps already in a file keep theirs.
- `suggestSteps` hands its title function a fourth argument (the ways of joining); a caller that ignores it gets the titles as before.
- Not built: parts that go in together as one unit, and turning or tilting a part on its way (the insertion check does not judge them either); a search over all orders — the suggestion repairs the order it has and does not look for the best one; ranking feasible orders by other criteria (irreversible steps late, few turns of large parts, curing times).
