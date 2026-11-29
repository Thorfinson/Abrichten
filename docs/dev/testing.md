# Testing

## Commands

```bash
npm run build            # the E2E tests run against the build output in out/renderer; stamps it (out/build-stamp.json)
npm test                 # all E2E specs (Playwright), headless; PORT=… for another port
npm run test:e2e:headed  # the same, with the browser visible
npm run test:unit        # node:test unit tests, no extra dependencies
npm run test:electron    # the built Electron app itself (tests/integration), after npm run build
npm run typecheck        # tsc for renderer and main
npm run privacy-scan     # what git would publish: machine paths, e-mail addresses, a private term list
npm run verify           # all of it in order, see below; --quick for typecheck, unit tests and the privacy scan
```

`npm run test:unit` imports TypeScript directly and needs Node.js 22.18 or later.

### The build that is tested

`npm run build` writes `out/build-stamp.json`: a hash over every file that goes into the build (`src/`, the bundler config, `package.json`, the lock file; `scripts/build-stamp.mjs`). Both Playwright configs check it first (`tests/build-fresh.ts`) and refuse a build older than the sources, or one without a stamp, with a sentence that says to run `npm run build`; a run names the build it tests in its first line. The end-to-end config never reuses a server already running on its port (it could serve another folder's build): a busy port is said by Playwright, choose another with `PORT=…`. `node scripts/build-stamp.mjs check` says the same without running a test.

### Before a commit

There is no CI, on purpose: the app is a local tool. `npm run verify` (`scripts/verify.mjs`) runs, in this order, typecheck, unit tests, the privacy scan, build, end-to-end tests and the real app, stops at the first that fails, and ends with a summary of each step and the steps not run. `npm run verify -- --quick` runs the first three (about half a minute), `--port 4483` the end-to-end tests on another port, `--list` says what would run. Every child runs without a window of its own; the end-to-end tests are headless, and the real app's window is never shown.

`npm run hooks:install` (`scripts/install-hooks.mjs`) writes a git pre-commit hook that runs `npm run verify -- --quick`; `npm run hooks:uninstall` removes it, `node scripts/install-hooks.mjs --status` says whether it is there. It is opt-in: nothing installs it, not `npm install`, not a build. The hook goes into git's own hooks folder (`git rev-parse --git-path hooks`, so `core.hooksPath` is followed), which all worktrees of a repository share; it never replaces another tool's pre-commit hook. Skip it once with `git commit --no-verify`.

### Checks of a project file

`scripts/check-project.mjs FILE` gives the file's format, what loading would change, and the workshop outputs checked against each other ([decision 0172](../decisions-log/0172-the-outputs-are-checked-against-each-other.md)); `--impact BEFORE FILE` what changes from one file to the other in the design, every output and every check; `--write-for 1 OUT FILE` a copy for an app of format 1 ([decision 0170](../decisions-log/0170-a-project-file-names-its-format.md)). The window has the same in the command palette. `scripts/app-state.mjs [FILE]` says what a running app holds ([decision 0171](../decisions-log/0171-the-running-app-says-what-it-holds.md)). `npm run trust-map` writes [trust-map.md](trust-map.md), the light of each function from its tests and known defects, tied to a hash of its sources; `--check` says whether the page belongs to the code ([decision 0173](../decisions-log/0173-a-trust-map-per-function-and-code-version.md)).

## End-to-end tests (`tests/e2e/`)

Playwright drives the built renderer in headless Chromium, served by `tests/e2e/static-server.mjs`; Electron is not needed. Shared drag and camera helpers are in `tests/e2e/helpers.ts`.

They cover boot, selection, keyboard shortcuts, undo/redo, gizmo drags (translate, resize, rotate) and interrupting them, camera pan and zoom, view switching, the quad layout, marquee versus drag selection, cutouts, project-file validation with joint pruning and hostile files, every panel opening without a page error, hidden assemblies dropping out of the cutting list, the assembly tree, the carcass generator, printing, parameters and formulas, dialogs and the context menu from the keyboard, the static heat map, snapping to other boards, joint editing, the calculators acting on the model, the layout (drawer, tool strip, labels never over dialogs), and the workshop documents: the binder, the plan set, key dimensions and fastener positions per joint (`95`–`98`), and every workshop document the same from the window and from `scripts/export-documents.mjs` (`100`); the modelling fields: a fastener's own direction, the front of an assembly, a room tolerance per side, stock forms and where a part comes from, a surface finish and an appliance's installation requirements (`110`–`114`); the suggested assembly order, editing the steps and putting parts in (`115`), the design module written in the window and marked in the outputs and at the steps (`117`, `118`), and the modelling tools through their window entry points: a bulk edit by a plane and a split (`120`), a notch and joints from contacts (`121`), same function same material, a grade and replace before delete (`122`), consumables, compensation and variants (`123`), and a cut-out dragged on the part drawing (`124`); one key press acting once on macOS with the menu run as Electron runs it (`130`, E9), a file of a newer format read only and a copy for format 1 (`131`), the outputs against each other and the impact of unsaved changes (`132`), and an auto-save set aside as unreadable given back as a file (`133`); the one list of findings and its light (`135`), the manufacturing workspace (`136`), the three levels of the assembly workspace with the hold point, the tips and an empty step (`137`), and a step's own picture view (`138`).

## Unit tests (`tests/unit/`)

They check the board rotation and resize maths against Three.js, the thickness rule, the solvers against closed-form plate, beam and plane-stress results (`sim-plate.test.mjs`, `sim-plane.test.mjs`), the load paths of the simulation, its load balance on 400 seeded random models (`statics-balance.test.mjs`, a property test) and that small changes give small changes (`sim-smooth.test.mjs`, sweeps), that the grid of one board does not make a result under a narrow load (`sim-mesh.test.mjs`), that the statics' contact limits agree with the collision check where they must (`contact-limits.test.mjs`), the proof status of each support (`sim-proof.test.mjs`) and the deflection cases (`sim-deflection.test.mjs`), nesting, export escaping, collision with grooves (the outputs' groove, unknown said apart), joint and groove positions, fastener positions, key dimensions, plan sets and the binder, file validation, formulas, store actions, snapping, the sample project and cutting dimensions. Where the branches of wave 3 meet, three tests hold the connection: the stability data in the statics view (`statics-stability-view.test.mjs`), one release mark on every workshop document (`workshop-release.test.mjs`, with what voids a release in `release-gate.test.mjs`), and the same step checks in the step panel's print and the binder (`assembly-binder-checks.test.mjs`). Where the branches of wave 4 meet: the export command with the modelling fields and with the design entries beside the project (`export-documents.test.mjs`; end to end, the window's documents byte for byte with the command's in `100`), the cut list's check lines as the design module's own type (`export-documents.test.mjs`, `surface-finish.test.mjs` through the cut list builder), and a fastener's own direction, a screw into each part and the reach check on the way through a third part (`fastener-path.test.mjs`). The modelling fields of wave 4 each have their own: `fastener-direction`, `part-front`, `cutout-touch`, `room-tolerance-sides`, `stock-forms`, `surface-finish`, `appliance-installation`. The modelling tools each have their own (`bulk-edit`, `split-notch-contacts`, `same-material`, `grades-consumables`, `compensation-variants`, `replace-and-cutout-drawing`), and through `scripts/edit-project.mjs` `modelling-headless`. The assembly order bottom-up on an invented frame-on-plinth kitchen, with no step needing a support (`assembly-order.test.mjs`), the insertion paths (`insertion-paths.test.mjs`) and the design module's notes in the outputs and its checks at a step (`design-outputs.test.mjs`). The files and tooling of wave 5: the file format and the copy for an older format (`file-format-version.test.mjs`), open, edit, save and reopen without unintended change (`round-trip.test.mjs`, ready-for-use A01), the running app's state file and a script's refusal to edit over unsaved work (`app-state.test.mjs`), the outputs against each other and the impact report, with stood-in builders that drift (`output-cross-check.test.mjs`), the trust map (`trust-map.test.mjs`), the build stamp (`build-stamp.test.mjs`), the verify run and the hook (`verify-hook.test.mjs`) and the privacy scan (`privacy-scan.test.mjs`). The list of findings (`findings.test.mjs`), the one palette of state colours with its guard (`state-colors.test.mjs`), the levels of the assembly workspace (`assembly-levels.test.mjs`), the workshop tips and their sources (`workshop-tips.test.mjs`), a step's picture view (`step-view.test.mjs`). Where the branches of wave 5 meet: a difference between two outputs as a finding (`findings-cross-checks.test.mjs`, with a stood-in DXF that drifts), the modelling tools' findings in the list (`findings-tools.test.mjs`), and the fields that came with format 2 left out of a copy for format 1 and named (`file-format-new-fields.test.mjs`).

### Guard tests

Some unit tests do not run code but read the sources, and fail when a file bypasses the one place a rule is kept ([architecture.md](architecture.md#where-the-rules-live)). Examples: `input-numbers.test.mjs` (every number field reads through the two parsers in `utils/units.ts`), `part-name-guard.test.mjs` (a part's name always comes with its label), `montage-read-only.test.mjs` (the assembly workspace does not change the design). An intended exception is written down with its reason, either in the test's own list (`AUSNAHMEN` in `input-numbers.test.mjs`) or as a note on the line in the source (`part-name-ok: <reason>`, `design-lock-ok: <reason>`).

When a guard test builds a path to a source file, it uses `srcPath` and `relative` from `tests/unit/src-paths.mjs`, never `URL.pathname` or `path.relative` directly. Those two give `/C:/…` and back-slashes on Windows, and the allow-lists in the tests are written with forward slashes.

**Through the compiler, where it can be done (T10).** `tests/unit/ts-scan.mjs` builds one TypeScript program over the renderer's tsconfig (about two seconds) and resolves every property access, element access and destructuring to the declaration it reads, through unions, `Pick`, `Omit` and `Partial`. A guard then asks "who reads `Assembly.joints`" (`readersOf`) or "who imports this module" (`importersOf`) and gets exactly those places; comments, strings and a field of the same name on another type do not count. `tests/unit/ts-guards.test.mjs` holds the two built so far: only four files read `Assembly.joints`, each with its reason (the text scan of `.joints` exempted nine), and no app module imports `utils/beam.ts`. Each first checks that the scan finds what it must, so a broken scan cannot pass.

**The rest are text scans**, kept with what they cannot see. Each searches the sources for a pattern and exempts files in a list or lines marked with a reason; none follows an alias (`const j = a.joints` then `j`), a computed property name or a re-export, and an exempted file may break the rule unseen:

| Guard | What it scans for | Exemptions |
|---|---|---|
| `input-numbers.test.mjs` | number fields that read their value without the parsers of `utils/units.ts` | `AUSNAHMEN` in the test |
| `part-name-guard.test.mjs` | a part's name used without its label | `part-name-ok: <reason>` on the line |
| `montage-read-only.test.mjs` | design changes that bypass the design lock | `design-lock-ok: <reason>` on the line |
| `design-module-guard.test.mjs` | the design module mounted outside the named places | its list of places |
| `room-never-counts.test.mjs` | an output that reads the room | its list |
| `boardGeometry.test.mjs` | `board.cutouts` read without `clampCutouts` | its list, with reasons |
| `collision-always.test.mjs`, `hardware-lookup.test.mjs` | a second collision search, a second hardware lookup | none or a short list |
| `state-colors.test.mjs` | a state colour written outside the one palette of `utils/stateColors.ts`: a red, amber, green or violet utility, the success token, a palette hex | `KNOWN_LEFT` in the test, with reasons (it may only shrink); `state-color-ok: <reason>` on the line |
| `drawer-box.test.mjs`, `order-list.test.mjs` | a panel with a rule of its own besides its builder | none |
| `save-file.test.mjs` | a main-process write past `safeWriteFile` and `writeProjectFile` | none |
| `workshop-release.test.mjs` | release words or a release module of their own in a workshop document | none |
| `i18n-keys.test.mjs` | a key used in the code but missing in one language | none |

A new guard that asks which code reads or calls a declared field, type or module should use `ts-scan.mjs`.

## The real app (`tests/integration/`)

`npm run test:electron` starts the built app (`out/`, so `npm run build` first) with Playwright's Electron driver: the `electron` package from `node_modules`, a temporary `--user-data-dir` (your own auto-save is not touched), its own config `tests/integration/playwright.config.ts`. Main process, preload and renderer run together as shipped; only the native open and save dialogs are answered in the main process (`app.evaluate`).

`app.spec.ts` opens a project with the open key through the real `file:open` handler, edits it with the keys, saves with the save key through the real `file:save` handler and compares the file with the window's project and with the same edit made by `scripts/edit-project.mjs`. The app's state file (`<profile>/app-state/<pid>.json`) says which file it holds and whether it has unsaved changes, before and after the save. Then a script changes the file next to the running app: with nothing unsaved the app reloads; with unsaved work the script refuses (`app-unsaved`), and with `--even-if-unsaved` it writes and the app asks, and a save in between is refused. After a restart the app holds its file again, and asks about a change made while it was closed. It runs on Windows and macOS (the keys follow the platform); it takes about half a minute.

## Headless editing

`scripts/edit-project.mjs` is tested as a module and as a command line in `tests/unit/project-file-edit.test.mjs` (spec [01](../specs/01-headless-editing.md)), its room actions in `tests/unit/room-headless.test.mjs` (spec [07](../specs/07-room-reference.md)); the rule it shares with the window's room import in `tests/unit/room-import.test.mjs`, the release for cutting through it in `tests/unit/release-gate.test.mjs`. `scripts/edit-design.mjs`, the design module's entries beside the project file, in `tests/unit/design-headless.test.mjs` (specs [06](../specs/06-design-decisions.md), [09](../specs/09-design-module.md)). The ids a request names and its time of change, and that a change of the time alone is refused, in `tests/unit/project-file-edit-ids.test.mjs`; that it refuses a file of a newer format in `tests/unit/file-format-version.test.mjs`, and a file a running app holds unsaved changes for in `tests/unit/app-state.test.mjs`; the one loader of the scripts (`scripts/lib/app.mjs`) in `tests/unit/script-loader.test.mjs`.

`scripts/export-documents.mjs`, every workshop document without the window, in `tests/unit/export-documents.test.mjs` (the set, the manifest, the same bytes twice, the folder rule, the settings, the line pictures, the command line, and the binder's PDF and the 3D pictures, for which it starts Electron with a window that is never shown) and in `tests/e2e/100-documents-headless.spec.ts`, which exports and prints every document in the window and compares each, byte for byte and by name, with what the command writes from the window's project for the same day. That spec starts the command as a child process (hidden, no window); WebGL is taken away for the instruction's pictures there, so both print without them.

## What the tests do not cover

Printing in the real window is not tested. The macOS menu is tested with the menu run as Electron runs it (`130`, [E9](../known-defects.md)): the page's half, that it acts on a menu key only after preventing it and leaves it alone otherwise. Electron's half, that a prevented key never reaches the menu, needs native key presses on macOS and is not tested. For anything else Electron-only, smoke-test the built app with `electron.exe .` and a separate `--user-data-dir` (its state file is then in `<that folder>/app-state`).

## Platforms

Both suites are meant to pass on macOS and Windows; for a spec this is part of being done ([specs/README.md](../specs/README.md#rules-that-apply-to-every-spec)).
