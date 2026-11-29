# 0278. Every view is framed the first time it is shown after a load; the web page opens its example in 3D

- **Status:** Accepted, 2026-11-29
- **Code:** `components/CameraController.tsx` (`framedFor`, the switch effect, `frameNow`), `components/onboarding/WelcomeDialog.tsx` (the start with an example)
- **Guard:** `tests/e2e/218-view-framing.spec.ts`, `tests/e2e/219-first-visit.spec.ts`

## Context

A project load framed the view that was active, and only that one. The other views kept their start position: the orbit camera at a fixed point near the origin, the 2D views at a fixed zoom round the origin. On the published page, opening the example (in the front view) and clicking "3D View" put the camera inside the kitchen, facing a wall and the floor. `F` fixed it, but a visitor does not know `F`. The same happened to the side and top views of any project loaded in another view.

The first view of the example was the front view of a kitchen in an L, which shows little of it; the picture in the README is the 3D view.

## Decision

- **A view is framed the first time it is shown after a project load.** A load frames the active view, as before. Every other view remembers the project it was last framed for; when it is shown and that is not the project now loaded, it frames the model as `F` would. A project load is a change of the project's id (App, as before): a file opened, the sample, the example, the restore, "New".
- **A view the person has moved is left alone.** Once framed for this project it is shown as it was left: switching away and back does not frame it again. The next load frames it again on its first showing.
- **Both layouts.** In the quad layout every quadrant is shown, so each is framed by the load. A canvas that mounts after a load (switching between the layouts) frames its view on mount and the others on their first showing. A canvas that mounts before any load counts its views as framed: there is nothing to frame.
- **The web page opens its example in the 3D view.** With `?example=<name>` naming a published example, the view is 3D before the example loads, so the load frames it. "Open the kitchen example" in the welcome already chose 3D.

## Consequences

- The first click on any view tab after a load shows the whole model, in every view and layout.
- `F` and a row of the statics view frame as before; they count as the view's framing for this project.
- Not changed: framing does not yet leave room for the HUD and the cards over the canvas beyond the fixed margins (review 2, "framing ignores the overlays").
