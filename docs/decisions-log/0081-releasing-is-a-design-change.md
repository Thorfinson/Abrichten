# 0081. Releasing for cutting is a change of the design, locked in the assembly workspace

- **Status:** Accepted, 2026-11-29
- **Code:** `store/useProjectStore.ts` (`setReleased`, through the store's `set` and `store/designLock.ts` `designChanged`), `components/release/ReleasePanel.tsx`
- **Guard:** `tests/unit/montage-read-only.test.mjs` (`setReleased` among the design actions), `tests/unit/release-gate.test.mjs`, `tests/e2e/88-release-gate.spec.ts`

## Context

The release of the workshop outputs ([decision 0080](0080-outputs-are-a-draft-until-released.md)) is stored in the project. The design lock ([decision 0005](0005-assembly-workspace-reads-the-design.md)) lets the assembly workspace change only the assembly plan and what is about the file (name, unit, language, time). Releasing is neither: it says that the design is ready to be cut. It could be argued either way — the assembly workspace is where the workshop is planned, and a release looks like a step of that work.

## Decision

Releasing and withdrawing a release are design changes. `Project.release` is not among the fields the assembly workspace may change, so the store refuses `setReleased` there like every other design change, says where it belongs, and leaves no undo step. The release dialog opens in both workspaces (it reads), and greys its buttons in the assembly workspace with the usual hint. A script that asks for the assembly workspace is refused the same way.

## Consequences

- The rule stays one rule: nothing in the lock had to change, and the guard test sorts the new action with the design actions.
- Whoever releases is in the design workspace, where the parts that the release fixes are edited. The outputs stay readable in the assembly workspace, marked as a draft or as released.
