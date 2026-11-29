# 0156. A material or hardware item in use is replaced before it is deleted, and stays otherwise

- **Status:** Accepted, 2026-11-29 (replaces the question of [decision 0012](0012-deleting-used-items-asks.md))
- **Code:** `utils/replaceItem.ts` (`materialUsers`, `hardwareUsers`, `withMaterialReplaced`, `withHardwareReplaced`), the store's `replaceMaterial`, `replaceHardware`; `services/confirmRemoval.ts` `askRemoval`; `components/modelling/ReplaceItemDialog.tsx`
- **Guard:** `tests/unit/replace-and-cutout-drawing.test.mjs`, `tests/unit/delete-in-use.test.mjs`, `tests/e2e/122-material-checks.spec.ts`

## Context

Deleting a project material or hardware item that parts used asked first and named the boards ([decision 0012](0012-deleting-used-items-asks.md)); after "yes" the parts kept a material that was gone and were not checked in the statics (S23), and the count named boards only, not the price, stock forms or bridged gap the project kept by the item's id.

## Decision

- **Every user.** What uses an item is every part in every assembly, ticked or not, and what the project keeps by its id: a material's price, stock forms and grade, a hardware item's bridged gap.
- **Replaced first.** Deleting an item in use opens a dialog that names its users and offers a replacement — another material (the same category first), or another hardware item or "take it off the parts". "Replace and delete" moves every user and deletes the item with what is kept by its id, in one change; "Keep" changes nothing. There is no delete without a replacement.
- A hardware item that a part has already gets the pieces added, with the edge it had. An item that nothing uses, or that a built-in item with the same id takes over, is deleted at once, as before.
- The replacement is also a store action on its own (`replaceMaterial`, `replaceHardware`), for a script or for moving every user without deleting.

## Consequences

- A part is never left with a material that is gone through the window. A file that names an unknown material still loads, and such a part stays "not checked" (S23).
