# 0352. A sheet laid into rabbets is no bearing for the order: a carcass does not wait for its back panel

- **Status:** Accepted, 2026-11-30. Supersedes in part [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md) (what "rests on" means: contact from above always counted).
- **Code:** `utils/restingOn.ts` (`read`: the sheets laid in, and the pair left out)
- **Guard:** `tests/unit/order-carriers.test.mjs` (the last test), `tests/e2e/33-assembly-mode.spec.ts` (the small sample: the carcass, then its back panel)

## Context

Decision 0339 made "rests on" a matter of geometry and joints: a part that lies or stands on another from above with contact rests on it, and is never installed before it. It also took back the narrowing of 0140 ("a part fastened to some of what carries it needs only those"), because that narrowing had let a sill go in before the pad under it.

The full run of the tests then showed what that costs on the app's own small sample, a wall cabinet of six parts. Its thin back panel stands on the bottom, in rabbets of the sides, and reaches up to the underside of the top. So the top touched the back panel's edge from above, "rested on" it, and had to wait for it: the suggestion gave three steps, the sides with the bottom and the shelf, then the back panel, then the top. Nobody builds a cabinet so. The carcass is put together as a box, and the back panel is laid into its rabbets from behind and fixed, which also squares the box.

The model says this itself. A rabbet is a recess that is open to one side, and the joint between the back panel and each side is a rabbet joint.

## Decision

- **A sheet laid into rabbets and standing on edge is no bearing.** It is the thinner part of a rabbet joint, and its thickness is not its height. A part that only touches its edge from above does not rest on it, so the order does not make that part wait.
- **Fastened down onto it, a part still rests on it.** A joint between the two that holds keeps the pair, rabbets or not.
- **A sheet in a groove is no such case.** A dado joint holds the sheet on both sides: it must be in before the groove is closed, so what closes the groove rests on it, as before.
- **A sheet lying in rabbets is a bearing.** A thin bottom let into the sides carries what stands on its face.
- **Which part a joint names first does not matter;** the sheet is the thinner one. Two parts of the same thickness in a rabbet joint are left as 0339 reads them.
- Whether the sheet can still be put in afterwards is not decided here: the insertion check says it, and a part that cannot be put in is the first weight of a plan's measure (0337, 0339).

## Consequences

- The small sample's suggested order is two steps again: the carcass, then the back panel.
- The faults 0339 fixed stay fixed: a batten, a pad or a rail under a part is no sheet in a rabbet, and goes in first.
- A back panel that is nailed or screwed onto the back of a carcass without a rabbet joint in the model, and reaches under the top, is still read as a bearing: the model does not say that it is laid in. Giving the joint its kind, a rabbet, says it.
