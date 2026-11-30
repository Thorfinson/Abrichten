# 0370. The realistic look is a part of the build of its own, loaded when it is first chosen; it draws when something changed and leaves the renderer as it found it

- **Status:** Accepted, 2026-11-30
- **Code:** `components/views3d/RealisticLook.tsx` (`useRealisticLook`: the one `import()`), `components/views3d/realistic/` (the look's own code), `components/views3d/realistic/RealisticScene.tsx` (`Rig`), `components/views3d/realistic/environment.ts`, `components/views3d/realistic/patterns.ts`
- **Guard:** `tests/unit/realistic-view.test.mjs` (the one door, nothing fetched), `tests/e2e/308-realistic-loads-when-chosen.spec.ts`, `tests/e2e/306-realistic-look.spec.ts` (the working view as before), `tests/e2e/200-no-long-tasks.spec.ts`

## Context

The window answers a click within 50 ms of work on its thread ([architecture, Performance](../dev/architecture.md#performance)), and the web page is one build that fetches nothing from elsewhere ([decision 0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)). A realistic look needs what the working view never uses: passes over the picture, patterns, a surrounding light, shadows. Most people who open a project never choose it.

## Decision

- **Its own part of the build.** Everything the look needs lives in `components/views3d/realistic/`, and one file outside that folder reaches it: `RealisticLook.tsx`, with a dynamic `import()`. The bundler makes a part of its own from it (about 110 kB), which the window fetches when the look is first chosen and never before. A guard test reads the sources: no other file imports from the folder, and the door imports it dynamically.
- **While the part is on its way the working look stays drawn.** The canvas gets the realistic scene only once it is there, so the view is never empty. If it cannot be loaded (a broken install), the status bar says so and the look goes back to working.
- **Nothing is fetched at run time.** No picture file and no sky file: the patterns are small pictures computed from numbers (`patterns.ts`), the surrounding light is a small scene turned into light by three.js (`environment.ts`). The post-processing passes come from the installed `three` package (`three/examples/jsm`). No new dependency. A guard test scans the folder for loaders and addresses; the web page's spec holds that every request stays inside the page's folder.
- **The working view's files get a switch and a branch.** `UnifiedCanvas.tsx` asks `useRealisticLook(view)` and draws what it gets in place of the working content; `ViewTabs.tsx` mounts the switch. The working look's own code is untouched.
- **The renderer is put back.** The look sets tone mapping, the shadow map, the scene's background, surrounding light and fog for itself, before each frame it draws, and restores what it found when it is left. The working view is drawn after it as before it, pixel for pixel (held by a test that compares the two pictures).
- **It draws when something changed,** not on every frame: the camera, the size of the view, the model, the light, the quality. A still view costs nothing. The shadow picture is drawn again only when the model or the light changed, not when the camera moved.

## Consequences

- With the look never chosen, starting the app, opening a project and working cost what they cost before; the long-task guard runs with the look built.
- The first choice of the look takes a moment: the part is fetched, its patterns are computed (a few tens of milliseconds each, once per material in the project) and the shaders are compiled. After that, switching is immediate.
- New code of the look goes into the folder, never beside it; a component of the working view that wants something of it asks through the door.
