# 0309. A part turned at an angle touches by its real box, and is not rated from its bounding box

- **Status:** Accepted, 2026-11-30. Superseded in part by [0411](0411-a-part-that-does-not-bend-shares-its-load-by-statics-and-an-appliance-placeholder-has-a-row-of-its-own.md): its load goes on to the parts it touches by statics, not by their contact areas, acting where the part really is; where statics does not hold it on its contacts, it is held as it is and unsure.
- **Code:** `utils/orientedBox.ts` (`orientedBox`, `turnedAtAngle`, `boxGap`, `turnedGap`, `clipToBox`); `services/static-turned.ts` (`realContacts`); `services/static-sim.ts` (the gap in `findSupports` and `applyJoints`, the turned part in `solveMember`, `notChecked` reason `turned`, the unsure note `schief` on what rests on it); the words `services/contactText.ts` (`notCheckedText`, `unsureText`)
- **Guard:** `tests/unit/sim-turned.test.mjs`, `tests/unit/sim-loadpath.test.mjs`, `tests/unit/sim-spec10.test.mjs` (S48, still open)

## Context

The statics takes every part as its box along the room's axes. A part turned by other than 90° is larger as that box than it is: a bar 300 × 40 mm at 45° is a box of 240 × 240 mm (S48). The check found one end of it in contact, hung it there as a cantilever, laid the board above it on the whole box and rated the plate of that box: critical, where by hand a short strut between two beams is at a few per cent. A diagonal in a frame took up, through its box, a beam above it over the whole span: the beam read a span of 0 and "ok 0 %", without a note of its own. The part itself was marked unsure ("computed as its bounding box"), the parts around it not.

## Decision

- **Contacts by the real box.** Whether a part turned at an angle touches another is asked of their real boxes, turned about their centres as the 3D view draws them (`boxGap`, by the separating axes: never more than their distance, so two parts it finds apart are apart). Beyond the touch limit they do not touch, unless a glue line or a bed explains the gap, up to theirs; a joint between them across that gap goes across air, as any other.
- **Where they touch.** A support between a turned part and another is narrowed to where their real boxes meet (`clipToBox`, `realContacts`): a beam over a diagonal rests on it only where the diagonal's corner reaches it, if it does, and spans to its posts otherwise.
- **Not rated from its bounding box.** A turned part is "not checked", with the reason: the check computes parts along the room's axes, so its own strength is not computed (`notChecked` reason `turned`). Its load goes on to the parts it touches, shared by their contact areas, as for a part of unknown material, so nothing above it is lost. Never "critical" or "ok" from a box it is not.
- **What touches it says so.** A part that rests on a turned part or is held by it is unsure ("on a part turned at an angle"): its contact there is still where the turned part's bounding box meets it, which for a part lying on a diagonal brace is a square where the brace is a strip.

## Consequences

- Files are read as they are. A knee brace or a diagonal that read "critical" or "ok" now reads "not checked"; parts that rested on its bounding box without touching it span as they do; parts that rest on it or hang on it are unsure.
- Not built: a bar between two joints as a tie or a strut, rated in its own axis (S48, the open part); its drillings and its touching without a collision (utils/drillings, utils/collision); the turned part's real top face as the support of what lies on it.
