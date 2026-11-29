# 0282. The room list says first what it finds; its elements fold to their open values

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/roomSummary.ts` (`roomSummary`), `components/panels/RoomPanel.tsx`
- **Guard:** `tests/unit/room-summary.test.mjs`, `tests/e2e/223-room-and-panels.spec.ts`, `tests/e2e/67-room-list.spec.ts`, `tests/e2e/85-room-editor.spec.ts`

## Context

"Does it fit?" is why the room list is opened, but its findings came after every element card: with fifteen elements about 4000 px down. Each card was about 270 px of values, sources and history lines, always shown. The key of how a value is known stood at the bottom, below the values it explains. The list's colours and its two-step removal were right.

## Decision

- **The order:** the line that the room counts nowhere; the key of how a value is known; one line of counts — conflicts, within a tolerance, unknown; the findings against the room; the cutouts with a purpose; then the elements.
- **The counts** are taken over the findings and the cutouts: a conflict is a part in an element or its keep-free zone, or a cutout blocked, lost or naming a missing element; within a tolerance is a part or cutout that keeps off only within the element's tolerance; unknown is every answer that waits for an open value. Together they are the room's counts in the HUD (`roomCounts`). Nothing found reads "0 conflicts · 0 within tolerance · 0 unknown", never "ok".
- **An element folds to its header and its open values** until its name is clicked; "+ N known values" opens it too. An element just saved is shown open. A value's earlier values wait behind "Verlauf (n)".
- **Unchanged:** the state colours (decision 0218), the drawing notes in the header, the two-step removal, the read-only list in the assembly workspace.

## Consequences

- The first screen of the list answers what it finds; the values are one click away.
- A test that reads a known value opens its element first.
