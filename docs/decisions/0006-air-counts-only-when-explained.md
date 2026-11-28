# 0006. A gap between boards counts only when something explains it

- **Status:** Accepted. It replaced a first fix, which kept the old tolerances and only reported the gap. Superseded in part by [0021](0021-load-path-and-contacts-per-board.md): a hardware range bridges only what that kind of hardware bridges.
- **Code:** `services/static-sim.ts` (`gapExplainer`), `data/hardware.ts` (`bridgingHardware`, `bridgesOf`)

## Context

Boards up to 5 mm apart counted as resting on each other, and every joint bridged up to 15 mm. Side walls ending 4 mm below a front beam were silently taken as its supports. A screwed joint across 12 mm of air carried full load.

## Decision

- A gap up to 0.5 mm is rounding.
- A larger gap is a support or a connection only where one of two things explains it:
  - a glued joint between exactly these two boards fills it, up to the glue bed (5 mm);
  - hardware on one of the two boards says which gap it bridges, in the field *Überbrückt Spalt (mm)* (gap bridged), from–to. For the project's own hardware the range is kept with the item; for catalogue hardware it is kept per project.
- Any other gap is air. It is no support, and a joint across air connects nothing. Both are reported, with the gap's width.
- A range has no direction, so it explains a contact only within the 5 mm in which boards are taken to touch at all. A larger gap, such as a runner's 12.7 mm, counts only through its joint. Boards further apart are simply apart.

## Consequences

- Results show the real state, which can be "without support" or "overloaded", instead of a silent assumption.
- For drawers and shelves, the user enters the gap their runners or shelf pins bridge. Without it, a drawer is reported as hanging on screws across air.
- The 15 mm that every joint used to bridge is gone.
- See [the statics guide](../user/statics.md) for how gaps and air are shown.
