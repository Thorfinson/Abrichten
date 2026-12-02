# 0408. A block fixed by its broad face is a block too, and one held so by a single screw or glue is a cantilever

- **Status:** Accepted, 2026-12-02. Adds to [0313](0313-a-block-fixed-to-the-side-of-a-part-is-carried-in-shear-by-its-joint.md) (a block fixed to the side of a part is carried in shear by its joint).
- **Code:** `services/static-bracket.ts` (`bracketOf`: `Bracket.axis`; `bracketResult`); `services/static-sim.ts` (`bracketOutcome`; in `simulateOnce` the parts held on their broad face, `heldAcross`, and their note `eingespannt`)
- **Guard:** `tests/unit/sim-bracket.test.mjs` (0408)

## Context

Decision 0313 reads a seat block screwed to the side of a post as carried in shear by its joint: rated by its shear and the bearing on its top, with what its screws hold said and the moment of its lever in the post. It found such a block by its joint lying on an upright end of its own plane: the block edge on, its narrow side against the post.

A structural review on 2026-12-02 cut the block from the same batten and turned it, its broad face on the post, invented: 35 × 100 × 55, edge on 35 across the post's face and reaching 55 from it, flat on 55 across and reaching 35. Edge on it read as 0313 has it, with its note and its lever in the post; on one screw, on glue alone or on two nails it kept the reading of a cantilever, unsure, the post carrying one. Flat on it read "ok" without a note on two screws, on one screw, on glue and on nails, and the post had no lever: in its own plane the block rests on its joint over its whole broad face, and what acts off that face, across its plane, its calculation does not take.

## Decision

- **A block is found on either of its upright faces.** Its joint to the part it is fixed to lies on an upright end of its plane (edge on) or on one of its broad faces, over the block's middle along its plane (flat on); the axis it reaches out along from that face is along its plane in the first case, across it in the second (`Bracket.axis`). A part held by its broad face at one edge only (a door hung on a side) is a cantilever in its own plane, which its own calculation reads (decision 0405). Everything else of decision 0313 holds as it is: nothing else holds it, it reaches no farther from the face than the joint is high, its joint has at least two screws.
- **A block flat on is rated, said and handed on as one edge on:** the shear through its section beside the face, the bearing on its top, what its screws hold and how far off the face ("acting 35 mm off the face"), the moment of its lever in the part it is fixed to where that part stands along the axis the block reaches along, else that part is unsure ("… the moment that block's load brings is across this part's plane").
- **A part held by nothing but its joints on its broad face to one part, over its middle, which is no block** (one screw, glue alone, nails or dowels, too long for its joint), and loaded by what rests on it, **keeps the reading of a cantilever:** unsure, "hangs as a cantilever on its joint to …", and the part it hangs on "carries a cantilever", as one fixed by its edge does.

## Consequences

- Files are read as they are. **Reads worse:** a block flat on reads its shear and bearing (a few per cent) and says what its screws hold, unsure for them; on one screw or glue it is unsure as a cantilever; the part it is fixed to takes its lever or says that it does not. Its utilisation may read higher than the "ok" it had (3.6 % where it read 1.3 % on two screws).
- What else is fixed only by its broad face to one part with two screws or more, and reaches no farther than its joint is high, is such a block too: a drawer front screwed onto the front piece of its box, the leg of a metal angle screwed flat to a side wall. They say what their screws carry and how far off the face, and the part they are fixed to says where that moment is across its plane. In the published example: two drawer fronts and the vertical legs of the two angles under the oven; the box front pieces and the side walls they are fixed to.
- Not built, as in decision 0313: the capacity of the screws; the moment of a block on the broad face of the part it is fixed to.
