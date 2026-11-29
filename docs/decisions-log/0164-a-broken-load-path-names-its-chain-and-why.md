# 0164. A part without support says why; a broken load path names its chain and why it ends there

- **Status:** Accepted, 2026-11-29. Adds to [0026](0026-load-path-and-contacts-per-board.md) (the load path shown apart from the rating).
- **Code:** `services/static-sim.ts` (`whyNotHeld`, `BoardStatic.unsupported`, `UnsupportedWhy`, `loadPathEnds`: `chain`, `why`), the words `services/contactText.ts` (`unsupportedText`, `loadPathText`), shown in `components/panels/StaticSummaryPanel.tsx` and the AI context (`services/chat.ts`)
- **Guard:** `tests/unit/sim-unsupported.test.mjs`, `tests/unit/sim-supports.test.mjs`

## Context

A part whose load ended in a part without support said "load path broken: the load ends in …". It named the end, not the parts between, and not why that end carries nothing; and a part without support said only "no adequate support", which has four different causes in the check. Whoever looked at a shelf had to find the plinth two parts down and then guess what it lacks.

## Decision

- **A part without adequate support says which of four causes it is** (`BoardStatic.unsupported`): nothing holds it (`nothing`); the centre of its load lies beside its supports (`offCentre`); its supports cover less than a tenth of its length (`narrow`); no state is found in which its supports only push (`noState`).
- **A broken load path names its chain** (`loadPath.chain`): the shortest way the part's load goes, through the parts it hands load to, to the first part where it ends, that one last; and that part's own reason (`loadPath.why`): one of the four above, or `noWay` (it has a support, but nothing on from it reaches the floor). The note reads "load path broken: its load goes via Side left → Plinth and ends there: nothing holds Plinth".
- The same sentences in the summary and the AI context; the rating of the part itself is unchanged, as before.

## Consequences

- The chain is the shortest way; a part whose load splits goes on to the other ends too, which `endsIn` still lists.
- A part's own contact reports and the fittings the statics reads no connection from (decision [0124](0124-a-part-nothing-holds-says-what-is-missing.md)) stay on the part at the end; the chain leads there.
