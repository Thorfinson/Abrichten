# 0369. The 3D view has a second look, "Realistic", chosen in its view bar; it is a setting of the window, holds no selection, and is never a check

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/viewLook.ts` (`realisticOffered`, `realisticShown`), `store/useUIStore.ts` (`viewLook`, `setViewLook`, the subscription that goes back to the working look), `components/layout/LookSwitch.tsx`, `components/layout/ViewTabs.tsx`, `components/UnifiedCanvas.tsx`, `components/views3d/RealisticLook.tsx` (`useRealisticLook`), `components/views3d/realistic/RealisticScene.tsx`
- **Guard:** `tests/unit/realistic-view.test.mjs`, `tests/e2e/306-realistic-look.spec.ts`

## Context

The 3D view is made for work: one flat colour per part, and colour, glow and transparency to say what is selected, what a check found and what belongs to a step. That says little about how the piece will look. [Spec 12](../specs/12-realistic-view.md) asks for a second look of the same model, and its owner settled where the switch is: in the 3D view's own bar beside the view tabs, no fifth tab.

Three things the spec leaves open decide whether the look can be trusted: where it is offered, what happens to a selection that it does not draw, and which parts it shows.

## Decision

- **Two looks, one model, one camera.** `viewLook` is `working` or `realistic`. The canvas draws the realistic scene in place of the working content — its lights, grid, parts, room layers, overlays and gizmos — inside the same canvas, with the same camera and the same camera gestures. Nothing is copied, and switching changes no byte of the project, no undo step and not the unsaved mark.
- **A setting of the window,** in `store/useUIStore.ts`, never saved in the project, `working` at every start.
- **Offered in the 3D view shown alone, outside the assembly workspace** (`realisticOffered`). The switch is not there in a 2D view (a drawing has no light), over the four views (three of them are drawings, and they are for working) or in the assembly workspace, which shows a step where the realistic look shows the piece as built. It is offered in the manufacturing workspace. The setting holds while another view is shown: back in the 3D view the look is the one chosen.
- **The switch fits a narrow model area.** It takes the room the view bar has left between the tabs and the layout switch and measures that room itself: with room for the two words it is a switch of two, "Working" and "Realistic"; without — 360 px beside an output docked in the manufacturing workspace — it is one button with an icon, named "Realistic" and pressed while the look is realistic. It needs 28 px.
- **The realistic look holds no selection.** It draws no glow, so a selected part would not show as selected, and Del would hit a part nobody sees marked. Choosing the look lets go of the selection; whatever selects a part afterwards — a click on it in the view, a row of the parts column, select all — goes back to the working look, where selecting and editing happen. A click on a part is therefore the way back to it: it is selected, and the working look shows it.
- **The same parts as the working look shows:** the parts that count (`utils/activeParts.ts`), without those the eye hides. The eye is a view, and so is the look; a person who hides a door to look inside sees the inside in both.
- **Nothing of the working view is drawn:** no selection glow, no state colour, no X-ray, no label, no grid, no gizmo, no dimension, no finding, no room label, no keep-free zone. The marquee is off. The room is drawn as a room ([decision 0372](0372-light-from-all-round-and-one-main-light-in-a-few-named-settings-and-the-room-as-closed-surfaces.md)).
- **Not drawn in the first stage:** fasteners and attached hardware (handles, hinges, runners), and machining that does not go through (grooves, rebates, chamfers, rounds). Cut-outs are part of the shape and are drawn.
- **It is a look, never a check.** Nothing in it says whether the piece fits or holds. The strip over the view says "View only, nothing checked", and so does every saved picture ([decision 0373](0373-a-saved-picture-says-that-it-is-a-view-only-and-the-look-lowers-its-own-quality-and-says-so.md)).
- **No shortcut and no command of the palette** in the first stage: the switch is where the view is.

## Consequences

- A person sees the piece as built with one click and is back in the working look with one click, on the switch or on a part.
- An edit made elsewhere while the look is shown (the properties card is closed with the selection; a script, undo) redraws the look from the same store.
- Code that selects a part while the look is shown changes the look. That is the rule, not a side effect; a new way to select needs nothing more.
- Open: the look in the 3D quadrant of the four views; fasteners, hardware and machining as built; a finer traced still (spec 12, second stage).
