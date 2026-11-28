# 0013. An end contact is a support only when it is held

- **Status:** Accepted. Superseded in part by [0015](0015-a-joint-holds-only-when-it-can.md): a screw joint holds only with its screw, a dado only where it engages.
- **Code:** `services/static-sim.ts`
- **Guard:** `tests/unit/sim-supports.test.mjs`

## Context

A board whose end face touched another (a shelf between side panels, a rail between posts) rested on it whether or not anything held it there. A butt joint without fasteners counted as a full connection that also pulls. Two halves of a shelf butted together even held each other up, in a loop. A structural engineer or a cabinetmaker would count none of these as a support.

## Decision

- A board lying on something still rests on it.
- An end contact is a support only with one of these:
  - a fastened joint between the two boards;
  - shelf pins in a standing board (a side panel);
  - the board reaching more than 1 mm into the other (a groove).
- A butt or mitre joint holds only with fasteners (screws, nails, an angle bracket). Without them it only presses across its seam.
- Every end contact that is no support is reported as „Auflager nicht nachgewiesen“ (support not proven). The report says what kind of contact it is, why it carries nothing, and what would make it a support. Remedies the dimensions allow come first, among them what the two boards already use. The app changes nothing itself.
- A butt joint without fasteners that is not an end contact is reported the same way, on the board that would hang on it.

## Consequences

- Boards that were carried only by such contacts are now without support, or are rated by the supports they have, which can make them critical.
- How these reports are grouped and worded was decided right after, in [0014](0014-one-report-per-contact.md). The app no longer shows the words „Auflager nicht nachgewiesen“; it counts such contacts as „Kontakte ohne Nachweis“ (contacts without proof), each in one of five kinds.
