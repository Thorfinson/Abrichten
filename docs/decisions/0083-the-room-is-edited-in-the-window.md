# 0083. The room is edited in the window by the same rules as without it; a measured value is replaced only with a reason

- **Status:** Accepted, 2026-11-29
- **Code:** `components/room/RoomElementEditor.tsx`, `components/room/RoomImport.tsx`, `components/panels/RoomPanel.tsx`, `utils/roomImport.ts` (`roomReadingChanges`, `readRoomDescription`, `importedRoom`), used by `scripts/edit-project.mjs` too
- **Guard:** `tests/unit/room-import.test.mjs`, `tests/unit/room-headless.test.mjs`, `tests/e2e/85-room-editor.spec.ts`, `tests/e2e/86-room-import.spec.ts`

## Context

Spec 07 built the room as reference geometry, written only without a window, through the store actions `setRoom`, `setRoomElement` and `removeRoomElement` on the headless path. A person planning in the window had to write JSON and run a script to add a socket.

## Decision

- **Through the store.** The room list creates, edits and removes elements with the same three actions, so the design lock, the reading of a file (`utils/roomModel`) and the history of replaced values (`withHistory`) apply unchanged. Removing asks once on the button; it is one undo step.
- **Every value with how it is known.** The editor asks for each value's number, its status (measured, from a photo, estimated, computed, assumed, open), its source, which side a position gives, and whether it is valid or to be checked. A number without a status is not saved, nor an open value with a number. An untouched number keeps its exact value (the field shows it in the display unit).
- **A measured value is not replaced silently.** Changing the number, status or side of a measured value needs a reason; the old value stays in the history beside it (the store keeps it). Replacing another value may give a reason.
- **One rule for reading a description.** The import reads a pasted text or a file chosen in the system's file dialog (a file input; nothing is opened as a project): a room, a list of elements, or a project file whose room is taken. Each element is read as a file is read; one that reading would change is refused and named with each change in the load report's words — the same lines the headless path refuses with (`roomReadingChanges`, now shared). An id used twice is refused, a missing id is given and said, an unknown field kept and said. The rest is taken: replacing the room, or merged into it by id.

## Consequences

- The headless path and the window cannot drift apart: both call `roomReadingChanges`.
- The window refuses per element, the headless path refuses the whole request; a script is expected to send what it means.
- Not built: binding parts to room values, and a correction that marks what it affects (spec 07's open points).
