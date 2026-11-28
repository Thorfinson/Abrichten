# 0021. The load path is shown apart from the rating; contacts are judged per board, from evidence

- **Status:** Accepted. Supersedes in part [0014](0014-one-report-per-contact.md) (the test run with connections everywhere, what counts as moving) and [0006](0006-air-counts-only-when-explained.md) (a hardware range explains a gap in any direction).
- **Code:** `services/static-sim.ts` (`loadPathEnds`, `withContacts`, `gapExplainer`, `BRIDGE_USE`)
- **Guard:** `tests/unit/sim-supports.test.mjs`

## Context

An outside review of 0014 blocked it: the advice came from one run with a screw at every reported contact at once; a board was "ok" while its load ended in a part without support; a handle made a fixed front "movable" and two moving parts hid a missing screw; and any hardware range on either board explained a gap in any direction, so a side runner bridged a vertical gap.

## Decision

- Every run traces where each board's load goes, through appliance placeholders too. A board whose load ends in a part without support, or in parts that hand it nowhere, gets `loadPath` with where it ends, whatever its own rating; the summary, "problems only", the legend, the label and the AI context show it.
- Whether a board needs a contact is computed per board, with only its own contacts connected. The advice reads "possible by size (checked by geometry only, not for strength)".
- Hardware and role are hints. A handle alone gives "class unknown"; two moving parts are one unit only when a drawer box and its front are stored together, else unknown. Loose shelves on pins stay "detachable or moving on purpose".
- A hardware range bridges by what the hardware is: runners and hinges only across a joint, sideways; shelf pins only a shelf's end play; other hardware (feet, shims) only a gap below a board or to the floor. What it carries is not checked.
- A lying board's end against a standing board is advised first what carries it and keeps it removable (pins, cleat, groove), then what fastens it.

## Consequences

- More contacts read "unknown" where the model only had a hint. Gap ranges entered on the wrong kind of hardware no longer explain a gap.
