# 0307. A board under layers is held along its supports, at grid lines no more than two elements apart

- **Status:** Accepted, 2026-11-30
- **Code:** `services/static-fe.ts` (`SUPPORT_HELD_ELEMENTS`, in `solveLyingWith`)
- **Guard:** `tests/unit/sim-buildup.test.mjs`

## Context

A 12 mm fibre cement board with a cooktop cut-out, screwed to battens and carrying slate pieces on a bed, read a stress several times its strength at the corner of the cut-out, with no sag: "edge pressure read as bending stress". The cause was the grid. A plate gets at most about 240 elements; a board under many stone, cork and joint edges has more feature lines than that, so every stretch between them became one element. The strips beside the cut-out, a few centimetres wide and over half a metre long, had grid lines only at their ends: the battens under them held them there and nowhere between. With the stone pieces as layers, the board is a chain of stiff pieces joined by the soft board at their ends (decision 0120); held only at a few nodes, the pieces bridged the battens and the board took the moment of the stone at the joint at the corner. On an invented worktop of that build-up the board read 330 %; held along its battens, 13 %.

## Decision

- A lying board with layers on it is held along each of its supports at grid lines no more than two base elements apart (`SUPPORT_HELD_ELEMENTS`; a base element is max(20 mm, longest side / 24), the grid's size before it is coarsened for the element budget), along the support's longer side. These lines are features: the budget does not take them out.
- A board without layers keeps the grid it had: it bends smoothly, and its result moves little with the spacing of its supports' nodes.

## Consequences

- The board under a stone top now passes its load to all the battens under it, also those its strips lie on, which carried nothing before; their own numbers change with it.
- The grid of such a board has more elements, so it costs more to solve: a whole kitchen's statics take noticeably longer (the boards under its stone top are among its largest plates).
