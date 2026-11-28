# 0005. The assembly workspace reads the design, it does not change it

- **Status:** Accepted
- **Code:** `store/designLock.ts`, applied in `store/useProjectStore.ts` and in `services/history.ts` (undo/redo)
- **Guard:** `tests/unit/montage-read-only.test.mjs`

## Context

Planning the assembly order and editing the design shared every tool. While putting parts into steps, any button, key, panel or AI answer could also move, resize or delete parts.

## Decision

- The app has two workspaces on the same model: design (Entwurf, ⌘1) and assembly (Montage, ⌘2).
- The assembly workspace changes only the assembly plan: the steps, their order, titles and notes, and which part goes into which step. It may also change the project's name, unit and language.
- Everything else belongs to the design: parts, joints, assemblies, parameters, materials, prices and hardware. One rule in the project store refuses every other change, whoever asks, and says where it belongs („Gehört zum Entwurf – dort ändern (⌘1)“).
- In the assembly workspace, undo and redo take back plan changes only. A design change in the history waits for the design workspace, with a message.

## Consequences

- The assembly workspace shows no properties card, no handles and no dragging. Costs and the hardware catalogue are read-only there, and design tools in menus are greyed with a pointer to ⌘1.
- Every store action must be classified. The guard test runs every action in both workspaces. It fails for a new action without an entry, for code that changes the design without reading the lock, for undo or redo outside `services/history.ts`, and for a direct store write without a `design-lock-ok: <reason>` note.
