# 0226. A key dimension has a tolerance chain, and a measured size is a record beside the design

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/toleranceChains.ts` (`toleranceChains`, `chainSizes`, `isChainProblem`, `chainText`, `cleanTolerances`, `cleanMeasured`); `Project.tolerances`, `Project.measured`; the store's `setTolerances`, `setMeasured`; the key dimension panel, the part's card, `utils/findings.ts`
- **Guard:** `tests/unit/tolerance-chains.test.mjs`, `tests/e2e/161-gaps-chains-measured.spec.ts`

## Context

A key dimension ([decision 0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) was checked against the model, where every size is exact. Nothing said what sets the dimension in the built piece: which parts lie between its two faces, how much each may be off, and whether anything takes a deviation up. A compensating part ([decision 0153](0153-compensation-is-stated-on-the-part-that-takes-it-up.md)) was compared with the model's deviation only, which is 0 in a model that is right. And a size measured after machining had no place: it could only be typed over the design.

## Decision

- **The chain is found, not entered.** For each key dimension the app looks for the cheapest way from one face to the other through parts that touch (within 0.5 mm, over more than 1 mm both ways), along the dimension's axis:
  - through a part: its size along the axis is a **size link** (its thickness, or a cut size);
  - across a contact along the axis: the chain goes on, no link;
  - between two parts that touch across the axis: where one sits on the other is a **position link** (a drilling, a marking, a stop). A chain over one size is preferred to one over two positions.
- **Worst case, from stated tolerances.** `Project.tolerances` states how exactly the workshop holds a cut size, a thickness and a position, ± mm. The worst case of a chain is the sum over its links. A tolerance that is not stated is never 0: the chain then has no worst case and says how much each link may be off for the limits to hold, shared equally.
- **A compensating part in the chain** (`Board.compensation` along the axis) adds no tolerance and takes up what the others add; the part a key dimension names counts too. Outside the limits the chain is *compensated* when the range covers the excess, *beyond* when it does not, *uncompensated* when no such part is there. The last two are warnings in the list of findings.
- **The order is said.** A chain names the parts installed in a later step than its compensating part: the chain is not closed when that part is fitted. It is said, not judged — a foot goes in first and is set last.
- **A measured size is a record beside the design.** `Project.measured` holds, by part id, the sizes measured after machining. The part, every list and every drawing keep the model's sizes. A chain takes a measured size as it is: no tolerance left, and the expected value moves by what it is off. Measured sizes that put a dimension outside its limits with nothing to take it up are a critical finding, as the key dimension itself would be.
- **Which sizes must be held.** `chainSizes` gives, per part and size, whether a chain holds only if the size is held (and to how much), or whether every chain it lies in is compensated: the part's card says so.
- **By part id, at the project.** A measured size belongs to a workpiece: a copied part does not take it along, and it is no part of a release. A record of a part that is gone is kept and never read.

## Consequences

- A project without tolerances and measured sizes gets no finding from this: its chains are shown with what each link may be off.
- A key dimension whose model is itself out of its limits is left to its own finding; the chain adds none.
- The check is worst case, on parts square to the room. Not built: statistical sums, angles and twist; a tolerance per part or per link; a chain through a joint whose parts do not touch (hardware across a gap) or through the room; several chains of equal length shown side by side (the first in the order of the parts is taken); the positions themselves measured; measured sizes in the collision check, the statics or the outputs; entering them in the manufacturing workspace (they are entered in the design workspace, where the part's card is); the chains in the workshop documents and at the assembly step (`ToleranceChain.order` is there for it).
