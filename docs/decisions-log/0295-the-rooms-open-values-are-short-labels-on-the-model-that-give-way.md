# 0295. The room's open values are short labels on the model that give way; the sentence opens on hover and for the open row

- **Status:** Accepted, 2026-11-30. Supersedes [0255](0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md) in part: what the label of an element drawn past the model or flat says on the model, and where it stands; what is drawn, and the sentence itself, are unchanged.
- **Code:** `utils/roomLabels.ts` (`roomShortName`, `roomLabelOrder`, `ROOM_LABEL_MAX_CHARS`), `components/views3d/RoomGeometry3D.tsx` (`RoomLabels`), `components/layout/layoutRules.ts` (`placeLabels`, as decision 0250 introduced it), store `roomFocus`, `setRoomFocus`, `components/panels/RoomPanel.tsx`, the word `room.view.openMark`
- **Guard:** `tests/unit/room-labels.test.mjs`, `tests/e2e/235-room-labels.spec.ts`, `tests/e2e/195-room-walls-drawn.spec.ts`

## Context

Decision 0255 labels every wall, floor and connection drawn while a value of it is open with a sentence: "Wand hinten, Fliesenfeld (Musterfliese) – offen: Breite · bis über das Modell gezeichnet", "Abfluss (Wanddurchführung) – offen: Breite · flach gezeichnet". On the published example, opened at 1280 × 720 and at 1920 × 1080, these sentences stood over each other and over the model where connections sit close together. The key dimensions (0250) and the statics (0285) had the same problem and solved it with short labels that give way; the room's labels had been left out ("Not built: giving way … the room's open values").

## Decision

- **A label is short:** the element's name — without a trailing remark in brackets, cut at a word that fits in 18 characters, with "…" — and a small "offen" / "open" mark in the unknown colour of the palette (decision 0181). The mark is a word, so it reads without its colour.
- **The full sentence** of 0255 shows while the pointer rests on the label, and while the element's row is the one the room list has open (unfolded last, or being edited). It opens where its short label was, on top; nothing moves away from under the pointer.
- **The labels give way** as the key dimensions' and the statics' do, in one layer over each view: in a fixed order — the room list's open row, then the connections (a piece meets them), then the walls and the floor, each by name — each is centred on its spot (the top edge of a wall, the front edge of a floor, above a connection) and kept inside the view; one that would cover a label placed before it moves a row up or down, or gives way to a dot whose sentence opens on hover. The layer places again only when the camera, the view, the labels, the pointer or the open row change.
- **Unchanged:** what is drawn and how (0255), that a wall or floor seen from behind hides its label, the room list's words, and that nothing of the room takes a click into the model. A label under the pointer keeps the pointer, as the key dimensions' do.

## Consequences

- The example kitchen opens with a short name and an "offen" mark at each open element; the sentences no longer cover each other or the model.
- A label that gave way leaves its dot, so every element with an open value is still marked.
- Not built: giving way between the room's labels and the other labels of the view (the key dimensions, the statics).
