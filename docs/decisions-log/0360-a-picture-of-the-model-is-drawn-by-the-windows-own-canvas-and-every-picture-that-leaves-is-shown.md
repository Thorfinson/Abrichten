# 0360. A picture of the model is drawn by the window's own canvas, and every picture that leaves is shown

- **Status:** Accepted, 2026-11-30. Builds part 4 of [spec 11](../specs/11-assistant-and-bundle.md) (acceptance criterion 9). Builds on [0344](0344-the-assistants-reading-tools-answer-through-the-apps-readers-within-a-budget.md) and [0369](0369-the-3d-view-has-a-second-look-chosen-in-its-view-bar-that-holds-no-selection.md).
- **Code:** `assistant/picture.ts` (`modelPicture`, `pictureCamera`, `PICTURE_MAX_PX`), `assistant/pictureSource.ts`, `assistant/see.ts` (`viewPicture`), `assistant/tools.ts` (`view_picture`, `toolsFor`), `components/UnifiedCanvas.tsx` (`CameraSync`), `components/CameraController.tsx` (`ORTHO_CONFIGS`, `FIT_3D_FROM`), `components/views3d/RealisticLook.tsx` (`realisticStill`), `components/ai/ChatPanel.tsx`
- **Guard:** `tests/e2e/287-assistant-picture.spec.ts`, `tests/unit/assistant-context.test.mjs`, `tests/unit/store-ai-import.test.mjs` (a kept chat holds no picture)

## Context

Nothing handed a picture of the model to anyone. The step pictures of the instruction are line drawings made off screen, and the README's picture comes from a script with a headless browser. An assistant that is asked "does that opening sit in front of a post" could read boxes and findings, and could not look.

## Decision

- **One function makes a picture of the model as it is** (`modelPicture`), for the assistant and for the person alike.
- **The window's own canvas draws it,** from the scene the working view shows. So a picture has the states that view shows — the statics' colours while they are on, a collision's mark, the selection, what the eye hides, a proposal's preview — and nothing is drawn a second way.
- **Two kinds of view:**
  - **what the window shows now,** with its own camera (`current`): what the person is looking at;
  - **a named view** — front, side, top or 3D — with a camera placed for the picture. It frames the whole model, or the parts named. Front, side and top are drawings without perspective, as the views are; the directions are the views' own (`ORTHO_CONFIGS`, `FIT_3D_FROM`).
- **The window's view is not disturbed.** The canvas draws the picture, hands it over, and draws its own view again within one turn, before the browser shows anything.
- **A picture is at most 1280 px on its longer side,** a PNG, in the shape of the canvas that drew it.
- **A picture says what it shows and what it leaves out,** in words: the view, how it was framed, the states drawn. The labels and numbers the window writes over the model are text of the page, not of the scene: they are not in the picture, and the answer says so.
- **It is a look, never a check.** The line under every picture says so, and the tool's answer tells the assistant that what it notices is a question or a proposed entry of the kind finding, never a result.
- **The assistant asks with the tool `view_picture`.** The picture goes to the model as the tool's answer (`images`).
- **The person sends what they are looking at** with one control beside the field of the conversation. The picture is attached to the next message and shown there first.
- **Every picture that leaves is shown in the conversation,** with its line: the person's at their message, the tool's at the answer that asked for it. A test compares what the provider was sent with what the conversation shows.
- **A picture is not kept between starts.** Its line is kept, and says that the picture itself is not.
- **A model that cannot read images gets no such tool** (`toolsFor`). The rules it is told say so in words, and the person's control is there and says why it cannot be used. A model whose provider does not say gets the tool: unknown is tried.
- **The realistic still is handed over on request, where that look is shown.** The assistant asks with `look: "realistic"`; the person's control sends it while they look at the realistic look. It is the picture "Save picture" makes, 1280 × 720 with its line "View only", and shows no state of any check ([0373](0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md)).
- **Refused in words, never with an empty picture:**
  - the working picture while the 3D view shows the realistic look: the working scene is not drawn then;
  - the realistic still while that look is not shown;
  - parts that the views do not draw; a view there is none of; a model that is not shown at all.
- **Loaded when a picture is first asked for.** The window's start loads a list of the canvases and nothing else.

## Consequences

- A canvas says what it draws with whenever it draws (`setPictureSource`). In the four views each quadrant is asked for its own view.
- What turns towards the window's camera — a wall faded because it stands between camera and model, a handle sized by its distance — is in a picture from another direction as the window has it. A picture from the window's own camera has no such difference.
- The realistic look is still reached through its one door: the still is asked for there.
- Not built: a picture of an assembly step from the assembly workspace's own pictures; marking a place in a picture; a picture as an attachment of an entry.
