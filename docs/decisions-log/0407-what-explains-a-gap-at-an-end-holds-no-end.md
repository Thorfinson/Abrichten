# 0407. What explains a gap at an end lets the contact count across it, and holds no end

- **Status:** Accepted, 2026-12-02. Adds to [0013](0013-a-support-must-be-held.md) (an end contact is a support only when it is held) and [0021](0021-press-only-joints.md) (a bed holds no end).
- **Code:** `services/static-sim.ts` (`findSupports`: the end contacts; `movesBy`, `lies`)
- **Guard:** `tests/unit/sim-end-gap.test.mjs`

## Context

An end contact is a support only where something holds the end: a joint of the pair that holds, shelf pins on the lying part against a standing one, a groove (decision 0013). Separately, a gap between two parts counts only where something explains it: glue or an elastic bed up to 5 mm, hardware whose range holds the width (decision 0006). In the check of an end contact the explanation of the gap was also taken as what holds the end.

A structural review on 2026-12-02 found two false readings from it, invented: a shelf between two side panels with an elastic bed joint at each end read "no support" at 0 mm, and "ok" on held ends at 1, 3 and 5 mm, though a bed only presses and holds no end (decision 0021). Shelf pins entered on the two side panels instead of on the shelf, with the play they allow (0–2 mm) entered for the project: at 0 mm the shelf had no support and the report said that the side panel moves; at 1 mm the pins' range explained the gap, the ends counted as held, and a shelf with 200 kg on four pins of 20 kg read "ok", nothing compared with what the pins hold. The same pins on the shelf read "critical" (exceeded).

## Decision

- **What explains a gap only lets the contact count across it.** An end is held by a joint of the pair that holds, by shelf pins on the lying part against a standing one, or by a groove, at any width of the gap; a gap that glue, a bed or hardware explains is a held end only where one of these holds it. A glued joint holds, so a glued end across its bed is held as before.
- **Shelf pins are those of the shelf.** Pins entered on a side panel are no pins of the shelf that meets it: the shelf's end there is not held, and it is reported as a contact the shelf needs, with shelf pins first among what would carry it ("already used", as pins are in the model). The pins are compared with what they hold only where they are entered on the shelf (decision 0162).
- **A standing part with shelf pins does not move.** In the contact reports pins make a lying part a loose shelf (`movesBy`); on a side panel they said that the side panel moves.

## Consequences

- Files are read as they are. **Reads worse:** a shelf or rail held only by an elastic bed at its ends, at any gap up to 5 mm, now has no support (as at 0 mm), and its report says it rests on a bed and is to stay removable; a shelf whose pins are entered on the side panels has no support and its report says it needs the contact, with shelf pins first. Enter the pins on the shelf and they carry it, compared with their capacity.
- Nothing else that holds an end changes: joints, pins on the shelf, grooves, glue.
