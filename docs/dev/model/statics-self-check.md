# Model sheet: Statics self-check (emergency brake)

History at the end. Ground truth: conservation of force; the forces in a piece of furniture balance out.

| Field | Content |
|---|---|
| Assumption | Load flows down from board to board, one board after another (in order from top to bottom). If boards carry each other (a loop), the calculation must break the loop at one point; load passed to a board that is already calculated is then lost. The model does not calculate the whole thing together (that is still to come). |
| Home | `services/static-sim.ts`: `simulateStatics` (two runs, comparison), `simulateOnce`, `processingOrder`, `canonicalLists`, `StaticBalance`, `BoardStatic.unsure`. `services/static-fe.ts`: contact solver without memory. |
| Rule equality | Ties broken by the board's id, lists per board sorted by id and position, "stands"/"stands steadily" in rounds: the result does not depend on the place in the file. No warm start of the contact solver: independent of earlier calculations. |
| Rule balance | In (self-weight, payload, placed loads) = at the floor + dropped in loops + stuck in boards with no path to the floor. If load is lost, the summary shows „Unsicher: … kg kommen nicht am Boden an“ ("Unsure: … kg do not reach the floor"), and so do the legend and the AI. |
| Rule unsure | `kreis` (loop) with a direction: the board passed load into the loop that was not counted (`gab`, gave), or it is missing that load (`fehlt`, missing), from 0.05 kg per pair. `folge` (follow-on): the board carries (also through further boards) load from a board that is missing load. `wahl` (choice): with the opposite choice in the loop, a different result comes out (different status, utilisation ±1 %, or load ±0.5 kg and 2 %); both values are shown. The count of critical/warning/unsupported comes from the first run. The pairs of a joint are sorted by id, not by the order in which they were clicked. |
| Guard | `tests/unit/statics-selfcheck.test.mjs`: order reversed = same, earlier runs = same, balance adds up, two loose halves unsure, shelf unit without a loop clean. |
| Limits (not checked) | The emergency brake does not check whether a result is physically right: it only says where it cannot hold. A wall panel standing on air is still called „nicht geprüft“ ("not checked") (it is now counted and shown under „Nur Probleme“ ("Issues only")). Payload on every lying piece, safety factors, tipping, bracing: unchanged (still to come, and partly open decisions). Known wrong value (found by a second review with a script): for a post, the mesh gives a far too high utilisation – a beam passes its load in a strip only a few millimetres wide, and a mesh line just below the top edge multiplies it; spread over the full support it would be low. The emergency brake makes the value fixed instead of letting it jump between ok and critical depending on the order; it is to be fixed at the root, by calculating the whole piece together. Calculation time: cold ~0.3 s instead of 0.17 s, after changing the payload ~0.23 s instead of 0.07 s (no warm start, two runs). |
| Findings | From a review of the fork's statics: results depended on the order of the boards in the file; load was lost in loops; a contact acted as a support that is not there; the states of a board were unclear. |

History:
- Created with the fix "Statics says unsure".
- After a second review: an appliance on the floor is booked correctly; direction for `kreis`; `folge` for everything below; thresholds for `wahl`; joints independent of A/B.
