# 0301. The load path goes on through a part its joints lift, rated or not checked

- **Status:** Accepted, 2026-11-30. Adds to [0026](0026-load-path-and-contacts-per-board.md) and [0164](0164-a-broken-load-path-names-its-chain-and-why.md) (what the load path follows).
- **Code:** `services/static-sim.ts` (`simulateOnce`: `Pass.flows`; read by `loadPathEnds`)
- **Guard:** `tests/unit/sim-pull-path.test.mjs`

## Context

The load path follows where each part hands its load, and a part whose load ends in a part that hands nothing on is "load path broken". It followed only what a part hands on pressing. A part that its joints pull up by more than it carries — a post at the short end of a lever screwed onto it, or a post beside a panel whose joint holds the panel down at one edge — hands what is left, a pull, on to what holds it down, and that was not followed: the post counted as a part that hands nothing anywhere. A bracket hung on that post then read "load path broken: its load goes via the post and ends there: the post has a support, but nothing on from it reaches the floor", although the post is screwed to a sill on the floor.

It showed most where the post's strength is not known (its timber graded "unknown", [decision 0154](0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md)): a part that is not checked hands what it carries to its supports by contact area ([decision 0024](0024-unknown-is-not-checked.md)), all with one sign, so a post lifted as a whole handed on nothing but pulls. A rated post hands on a mix of pushes and pulls, which usually hid it; the same frame with a rated post broke the same way.

## Decision

- **A part hands on what it presses and what it pulls.** The load path follows every part another part hands load to, pressing or pulling (more than 0.05 N, below that float noise of the split). A part that its joints lift hands the pull to what holds it down, and the path goes on through it to the floor, or ends where that part ends, with the same chain and reason as before.
- **Not known stays not known.** A part whose strength is not known is not checked, says why, and passes on what it carries; the parts above it are rated by what reaches them and do not read "broken" because of it.
- Nothing else changes: what a joint may pull is still decided by [decision 0122](0122-a-pull-is-handed-on-only-where-it-is-held.md) (a pull is handed on only where it is held), and the load balance counts as before.

## Consequences

- A part above a lifted post — not checked or rated — no longer reads "load path broken" where that post is held down by a part that reaches the floor. A part that is lifted and held by a part without support now has a broken path that names it, where before it was left out.
- Not built: the load path per share of a load (S56 in the known defects): a part whose load splits is still followed as one.
