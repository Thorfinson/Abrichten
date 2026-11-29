# 0014. One report per contact, in one of five kinds

- **Status:** Accepted. Superseded in part by [0020](0020-a-joint-holds-only-when-it-can.md) (a screw joint without a screw no longer holds) and [0026](0026-load-path-and-contacts-per-board.md) (the test run per board, hardware and role as hints, the load path apart from the rating).
- **Code:** `services/static-sim.ts`, `services/contactText.ts`, `utils/activeParts.ts` (`staticInputs`)
- **Guard:** `tests/unit/sim-supports.test.mjs`

## Context

After [0013](0013-a-support-must-be-held.md), each side of a contact reported it (a worktop seam twice), every report read the same, and a moving front was advised a screw into the fixed bottom.

## Decision

Each contact that is not a proven support is one report naming both parts, in one of five kinds:

| Kind | When |
|---|---|
| *Tragfähigkeit nicht nachgewiesen* (load capacity not proven) | A board needs the contact, and with a connection there it would be carried. The fitting connections are advised. |
| *unkritischer Kontakt* (harmless contact) | Both parts are carried without it, or a part has a finding that a connection there would not change. |
| *bewusst lösbar oder beweglich* (detachable or moving on purpose) | One part moves, judged from its hardware or role (runner, hinge, handle, shelf pins, drawer box), never from its name. Its fitting is advised, and no screw, bracket or dowel into the fixed part. |
| *statisches Problem* (structural problem) | A board needs the contact, and even with a connection it stays critical or without support. It needs a board below or another load path. |
| *Einstufung unbekannt* (kind unknown) | With the reason, e.g. a side hangs on the wall, or a drawer box is carried only by its runners, which the statics do not count. |

- Whether a board needs a contact is found by computing once more with a connection there. Nothing in the model is changed.
- A drawer box and its own front are judged as one part.
- A screw joint with no screw entered still holds, but is reported („welche Schraube, ist nicht angegeben“, which screw is not given).
- Only connections the dimensions allow are advised.

## Consequences

- The overview lists each contact once, under the part that needs it, with counts by kind. *Nur Probleme* (problems only) leaves out the harmless ones.
- The window, the AI context and scripts that call `simulateStatics` directly read the same boards and joints (`staticInputs`), and the window and the AI build the same sentences (`services/contactText.ts`).
- See [the statics guide](../user/statics.md) for what each kind means in practice.
