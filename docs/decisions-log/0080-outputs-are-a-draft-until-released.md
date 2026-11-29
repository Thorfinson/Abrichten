# 0080. The workshop outputs are a draft until released, and a release holds only while the parts are the same

- **Status:** Accepted, 2026-11-29. Superseded in part by [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md): the sheet format, the kerf and the bar length are kept in the project as its workshop settings, and a release holds them once they differ from the start values.
- **Code:** `utils/release.ts` (`releaseSnapshot`, `releaseState`, `releaseChanges`, `cleanRelease`), `utils/releaseText.ts` (`releaseMarkOf`, `withReleaseMark`, `markCsv`, `markDxf`, `markSvg`, `markFileName`), `store/useProjectStore.ts` (`setReleased`), `components/release/ReleaseMark.tsx`, `components/release/ReleasePanel.tsx`
- **Guard:** `tests/unit/release-gate.test.mjs`, `tests/e2e/88-release-gate.spec.ts`

## Context

Ready-for-use criterion A11 asks that a design output is never shown as released; the backlog item "Outputs carry their limits and never look released" asks for "draft by default" and "a released part that changes afterwards gives a warning". Until now no output had a release state: a cut list printed on Monday and a cut list printed after a change on Tuesday looked the same, and nothing on paper said whether anyone had meant it for the saw.

## Decision

- **Draft by default.** The cut list (screen, print, CSV, DXF), the sheet layout and its SVG, the drilling list and its CSV, the shop drawings (preview, print, DXF) and the order list (screen, print, CSV) carry "Entwurf – nicht freigegeben" / "Draft – not released" until the designer releases them. In print the mark stands on top and at the foot of every page, and the title starts with it; in a CSV it follows the table (the header stays the first line, as the exports' other notes), and the file name says "Entwurf"; in a DXF it is a comment in front and a text on the TEXT layer below the parts; in an SVG a band below the sheet.
- **A release is a fingerprint, not a copy.** Releasing (`setReleased(true)`, with a question in the window) stores in the project (`Project.release`) the time and a hash of what the outputs read of the parts that count: per part its label and name, and one short hash per group of fields (name with role and assembly, sizes, position, material and grain, edges, cutouts, machining, hardware); per joint that counts its two parts and a hash; a hash of the project's own materials and hardware; and one fingerprint over all of it.
- **Released only while it holds.** The outputs read as released exactly while the parts that count give the stored fingerprint (`releaseState`, computed each time, never stored as a flag). After any change the release is void: every output says "Entwurf – nicht freigegeben", that the release of that time no longer holds, and what changed since — a part by its label and name with the groups that changed, a part added or removed, a joint, the own materials or hardware. Undoing the change makes the release hold again.
- **What it does not freeze.** What the project does not hold: the panels' own settings (the sheet format and saw kerf of the sheet layout, the 32 mm rows, the bar length). What the outputs do not read: payloads, placed loads, weights and bridged gaps (statics only), prices and labour, the room, the assembly plan, colours, the time of the last change. The release dialog says so.
- **It checks nothing.** Releasing is a statement of the designer, not a check: what the statics, the room and the collisions report still stands, and nothing blocks releasing ("no check may block design", [ready-for-use](../specs/ready-for-use.md)).
- **The file.** An older build keeps the field as an unknown field and marks no output. A release a file cannot use (no time, no fingerprint) is dropped on loading and reported; an unusable part or hash in it is left out, which can only make the release void, never valid where it was not.

## Consequences

- Another output (the workshop binder, a plan set) marks itself with `releaseMarkOf(project, t, lang)` and the helper for its kind of document; it needs nothing else.
- A script reads the state with `releaseState(project)` and can release through the fixed list (`setReleased`, `scripts/edit-project.mjs`), under the design lock ([decision 0081](0081-releasing-is-a-design-change.md)).
- Moving the whole piece in the room voids the release (position is a group of its own), because drillings from joints follow where parts touch. The outputs name it ("Lage"), so the reason is visible.
- Not built from the backlog item: a release per part or per list, the check state per line.
