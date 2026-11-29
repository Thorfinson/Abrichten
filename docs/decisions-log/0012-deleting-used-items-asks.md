# 0012. Deleting something in use asks first; it is not a lock

- **Status:** Accepted; the question is replaced by [decision 0156](0156-a-used-item-is-replaced-before-it-is-deleted.md): an item in use is replaced before it is deleted
- **Code:** `services/confirmRemoval.ts`
- **Guard:** `tests/unit/delete-in-use.test.mjs`

## Context

Deleting a project material or hardware item that boards still used went through without a word. The boards lost their weight, and the cost list lost the hardware.

## Decision

- Deleting a material or hardware item that boards use asks first, and says how many boards use it. Boards in every assembly are counted, also in unticked ones.
- Cancel changes nothing. If the user deletes anyway, one undo brings the item back with its boards.
- It is a question, not a lock: the user may still delete.
- A hardware item that is missing stays in the cost list (panel, print, CSV) with its quantity, "fehlt" (missing) and "–" instead of a price, and a note that the total is too low.

## Consequences

- A board without a material weighs nothing and is missing from the statics. The question says so.
- In the assembly workspace the design lock ([0005](0005-assembly-workspace-reads-the-design.md)) comes first: `confirmRemoval` asks nothing, says where the change belongs and deletes nothing, for materials as for hardware.
