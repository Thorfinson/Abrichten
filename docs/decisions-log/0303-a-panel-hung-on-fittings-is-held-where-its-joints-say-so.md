# 0303. A panel hung on fittings is held where its joints say so: each fitting is the fastener of the joint it makes

- **Status:** Accepted, 2026-11-30. Keeps [0124](0124-a-part-nothing-holds-says-what-is-missing.md) (a fitting is not taken as a joint by guess) and says how a model states such a panel.
- **Code:** `services/static-sim.ts` (`fastenedJoint`, `applyJoints`, `fittingsNotRead`, unchanged); `scripts/evaluate-project.mjs` (a part's `why` names the fittings the statics does not read, `services/contactText.ts` `fittingsText`)
- **Guard:** `tests/unit/panel-on-fittings.test.mjs`

## Context

An end panel that stands a few millimetres above the floor and hangs on push-on fittings read "no adequate support: nothing holds" it. The model had the fittings as hardware attached to the panel (an item of the project's own, of a category the statics does not read) and butt joints from the panel to the posts it hangs on, without fasteners. Each says half of it: the hardware says that the panel has fittings, not on which part or where; a butt joint without fasteners only presses across its seam ([decision 0013](0013-a-support-must-be-held.md)). Decision 0124 does not read a fitting as a joint by guess, and named the fittings on the part in the window and to the assistant — but the evaluation script, the door for outside tools, did not say it, so a script saw only "nothing holds".

## Decision

- **Not from the part's hardware.** Hardware attached to a part is what is ordered and drilled for it; it says neither which part the fitting holds it to, nor where, nor that it carries. The statics does not read it as a connection, whatever the item is called (decision 0124 stands).
- **Per joint, by its fastener.** A panel hung on fittings is carried when the model says it per joint: a butt joint between the panel and each part a fitting holds it to, with the fittings at that joint as its fastener of type `flat_connector` (a plate fixed into each part with its own screws, no bore through either part): its quantity the fittings at that joint, its diameter and length the fitting's width and length (above 0, [decision 0197](0197-a-fastener-of-no-size-is-none.md)). Such a joint holds ([decision 0020](0020-a-joint-holds-only-when-it-can.md)) and carries the panel's own weight; the support reads "assumed: the joint's strength is not checked" ([decision 0162](0162-each-support-says-how-its-capacity-is-known.md)). It holds both ways, which is more than a fitting that lifts off does; a panel that carries nothing ([decision 0220](0220-a-part-may-say-that-it-carries-nothing.md)) hands it only its own weight. No new field, joint type or category.
- **Stated once.** The fittings at the joints are what the order list counts for them, as fasteners; the product and how it is fitted go in the joint's note. A hardware entry of the same fittings on the panel is a second count of them in the order list.
- **The script says what the window says.** The evaluation script's `why` of a part nothing holds names the fittings the statics reads no connection from, with what to enter, in the words of the window.

## Consequences

- A model whose panel hangs on fittings entered only as hardware keeps reading "nothing holds", now with the fittings named in the script's result too; entered on its joints, the panel is carried.
- The order list names such a fitting as a flat connector of its size, not by its product. A fastener that names the hardware item it is — so that its product and accessories are ordered once, by name — would be a new field and a new decision.
- Not built: a joint type for a fitting that carries in shear and lifts off, the capacity of a fitting at a joint.
