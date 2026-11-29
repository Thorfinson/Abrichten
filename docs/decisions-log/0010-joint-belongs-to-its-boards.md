# 0010. A joint belongs to its two boards

- **Status:** Accepted
- **Guard:** `tests/unit/joints-belong-to-boards.test.mjs`

## Context

A joint is stored in an assembly. Unticking or deleting that assembly took out the joints stored in it, also joints between boards of other assemblies.

## Decision

- A joint counts while both of its boards count, wherever it is stored. Statics, collisions, joint markers and grooves read it that way.
- Deleting an assembly keeps the joints whose two boards live on; they move to the assembly of the first board. One undo brings the assembly back with all its joints.

## Consequences

- Where a joint is stored is bookkeeping only; it does not change whether it counts.
- Code that collects joints must not read them from the assemblies that count. It has to check both boards.
