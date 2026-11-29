# Testing

## Commands

```bash
npm run build            # the E2E tests run against the build output in out/renderer
npm test                 # all E2E specs (Playwright)
npm run test:e2e:headed  # the same, with the browser visible
npm run test:unit        # node:test unit tests, no extra dependencies
npm run test:electron    # the built Electron app itself (tests/integration), after npm run build
npm run typecheck        # tsc for renderer and main
```

`npm run test:unit` imports TypeScript directly and needs Node.js 22.18 or later.

## End-to-end tests (`tests/e2e/`)

Playwright drives the built renderer in headless Chromium, served by `tests/e2e/static-server.mjs`; Electron is not needed. Shared drag and camera helpers are in `tests/e2e/helpers.ts`.

They cover boot, selection, keyboard shortcuts, undo/redo, gizmo drags (translate, resize, rotate) and interrupting them, camera pan and zoom, view switching, the quad layout, marquee versus drag selection, cutouts, project-file validation with joint pruning and hostile files, every panel opening without a page error, hidden assemblies dropping out of the cutting list, the assembly tree, the carcass generator, printing, parameters and formulas, dialogs and the context menu from the keyboard, the static heat map, snapping to other boards, joint editing, the calculators acting on the model, the layout (drawer, tool strip, labels never over dialogs), and the workshop documents: the binder, the plan set, key dimensions and fastener positions per joint (`95`–`98`), and every workshop document the same from the window and from `scripts/export-documents.mjs` (`100`); the modelling fields: a fastener's own direction, the front of an assembly, a room tolerance per side, stock forms and where a part comes from, a surface finish and an appliance's installation requirements (`110`–`114`); the suggested assembly order, editing the steps and putting parts in (`115`), the design module written in the window and marked in the outputs and at the steps (`117`, `118`), and the modelling tools through their window entry points: a bulk edit by a plane and a split (`120`), a notch and joints from contacts (`121`), same function same material, a grade and replace before delete (`122`), consumables, compensation and variants (`123`), and a cut-out dragged on the part drawing (`124`).

## Unit tests (`tests/unit/`)

They check the board rotation and resize maths against Three.js, the thickness rule, the solvers against closed-form plate, beam and plane-stress results (`sim-plate.test.mjs`, `sim-plane.test.mjs`), the load paths of the simulation, its load balance on 400 seeded random models (`statics-balance.test.mjs`, a property test) and that small changes give small changes (`sim-smooth.test.mjs`, sweeps), that the grid of one board does not make a result under a narrow load (`sim-mesh.test.mjs`), that the statics' contact limits agree with the collision check where they must (`contact-limits.test.mjs`), the proof status of each support (`sim-proof.test.mjs`) and the deflection cases (`sim-deflection.test.mjs`), nesting, export escaping, collision with grooves (the outputs' groove, unknown said apart), joint and groove positions, fastener positions, key dimensions, plan sets and the binder, file validation, formulas, store actions, snapping, the sample project and cutting dimensions. Where the branches of wave 3 meet, three tests hold the connection: the stability data in the statics view (`statics-stability-view.test.mjs`), one release mark on every workshop document (`workshop-release.test.mjs`, with what voids a release in `release-gate.test.mjs`), and the same step checks in the step panel's print and the binder (`assembly-binder-checks.test.mjs`). Where the branches of wave 4 meet: the export command with the modelling fields and with the design entries beside the project (`export-documents.test.mjs`; end to end, the window's documents byte for byte with the command's in `100`), the cut list's check lines as the design module's own type (`export-documents.test.mjs`, `surface-finish.test.mjs` through the cut list builder), and a fastener's own direction, a screw into each part and the reach check on the way through a third part (`fastener-path.test.mjs`). The modelling fields of wave 4 each have their own: `fastener-direction`, `part-front`, `cutout-touch`, `room-tolerance-sides`, `stock-forms`, `surface-finish`, `appliance-installation`. The modelling tools each have their own (`bulk-edit`, `split-notch-contacts`, `same-material`, `grades-consumables`, `compensation-variants`, `replace-and-cutout-drawing`), and through `scripts/edit-project.mjs` `modelling-headless`. The assembly order bottom-up on an invented frame-on-plinth kitchen, with no step needing a support (`assembly-order.test.mjs`), the insertion paths (`insertion-paths.test.mjs`) and the design module's notes in the outputs and its checks at a step (`design-outputs.test.mjs`).

### Guard tests

Some unit tests do not run code but read the sources, and fail when a file bypasses the one place a rule is kept ([architecture.md](architecture.md#where-the-rules-live)). Examples: `input-numbers.test.mjs` (every number field reads through the two parsers in `utils/units.ts`), `part-name-guard.test.mjs` (a part's name always comes with its label), `montage-read-only.test.mjs` (the assembly workspace does not change the design). An intended exception is written down with its reason, either in the test's own list (`AUSNAHMEN` in `input-numbers.test.mjs`) or as a note on the line in the source (`part-name-ok: <reason>`, `design-lock-ok: <reason>`).

When a guard test builds a path to a source file, it uses `srcPath` and `relative` from `tests/unit/src-paths.mjs`, never `URL.pathname` or `path.relative` directly. Those two give `/C:/…` and back-slashes on Windows, and the allow-lists in the tests are written with forward slashes.

## The real app (`tests/integration/`)

`npm run test:electron` starts the built app (`out/`, so `npm run build` first) with Playwright's Electron driver: the `electron` package from `node_modules`, a temporary `--user-data-dir` (your own auto-save is not touched), its own config `tests/integration/playwright.config.ts`. Main process, preload and renderer run together as shipped; only the native open and save dialogs are answered in the main process (`app.evaluate`).

`app.spec.ts` opens a project with the open key through the real `file:open` handler, edits it with the keys, saves with the save key through the real `file:save` handler and compares the file with the window's project and with the same edit made by `scripts/edit-project.mjs`. Then a script changes the file next to the running app: with nothing unsaved the app reloads, with unsaved work it asks, and a save in between is refused. After a restart the app holds its file again, and asks about a change made while it was closed. It runs on Windows and macOS (the keys follow the platform); it takes about half a minute.

## Headless editing

`scripts/edit-project.mjs` is tested as a module and as a command line in `tests/unit/project-file-edit.test.mjs` (spec [01](../specs/01-headless-editing.md)), its room actions in `tests/unit/room-headless.test.mjs` (spec [07](../specs/07-room-reference.md)); the rule it shares with the window's room import in `tests/unit/room-import.test.mjs`, the release for cutting through it in `tests/unit/release-gate.test.mjs`. `scripts/edit-design.mjs`, the design module's entries beside the project file, in `tests/unit/design-headless.test.mjs` (specs [06](../specs/06-design-decisions.md), [09](../specs/09-design-module.md)). The ids a request names and its time of change, and that a change of the time alone is refused, in `tests/unit/project-file-edit-ids.test.mjs`; the one loader of the scripts (`scripts/lib/app.mjs`) in `tests/unit/script-loader.test.mjs`.

`scripts/export-documents.mjs`, every workshop document without the window, in `tests/unit/export-documents.test.mjs` (the set, the manifest, the same bytes twice, the folder rule, the settings, the line pictures, the command line, and the binder's PDF and the 3D pictures, for which it starts Electron with a window that is never shown) and in `tests/e2e/100-documents-headless.spec.ts`, which exports and prints every document in the window and compares each, byte for byte and by name, with what the command writes from the window's project for the same day. That spec starts the command as a child process (hidden, no window); WebGL is taken away for the instruction's pictures there, so both print without them.

## What the tests do not cover

Printing in the real window, and the macOS menu with native key presses (whether a key the page handles also reaches the menu, [E9](../known-defects.md)), are not tested. For anything else Electron-only, smoke-test the built app with `electron.exe .` and a separate `--user-data-dir`.

## Platforms

Both suites are meant to pass on macOS and Windows; for a spec this is part of being done ([specs/README.md](../specs/README.md#rules-that-apply-to-every-spec)).
