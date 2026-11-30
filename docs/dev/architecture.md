# Architecture

How the code is laid out, and where each rule that the rest of the app relies on is kept.

## Tech stack

| Area | Technology |
|---|---|
| Desktop | Electron 45 |
| Build | electron-vite 5 + Vite 7 |
| Frontend | React 19 + TypeScript |
| Styling | TailwindCSS v4 |
| State | Zustand 5 + zundo (undo/redo) |
| 3D | React Three Fiber 9 + @react-three/drei 10 |
| Persistence | Dexie (IndexedDB) |
| I18N | i18next + react-i18next |
| AI | A person's own key at Anthropic (the official SDK, `@anthropic-ai/sdk`) or OpenRouter, or an OpenAI-compatible endpoint; behind one seam ([The assistant](#the-assistant)) |

## Layout

```
src/
├── main/                 # Electron main process
│   ├── index.ts          #   window, file dialogs, IPC
│   ├── appMenu.ts        #   macOS application menu (Windows and Linux get none)
│   ├── lastFile.ts       #   the open file (path, target, hash): watched, checked, remembered across restarts
│   ├── startFile.ts      #   the project file named on the command line (decision 0221)
│   ├── appState.ts       #   what the running app holds, in a state file for outside tools (decision 0171)
│   ├── designFile.ts     #   the design module's entries file beside the held project file (read, guarded write)
│   ├── assistant.ts      #   the assistant's keys through the system's key store, and its host (decision 0345)
│   └── safeWrite.ts      #   saving: temp file in the same folder, then rename; guarded project writes
├── preload/              # Electron preload: exposes only the file calls and the assistant's call (electronAPI)
├── shared/               # types and the file serialisation shared by main, preload and renderer
│   └── assistant/        #   the seam to an AI provider, each provider's module, the host that holds the keys
│                         #   (runs in the main process and in a worker of the page; see "The assistant")
└── renderer/
    └── src/
        ├── components/
        │   ├── UnifiedCanvas.tsx     # Single R3F canvas hosting all views
        │   ├── CameraController.tsx  # Ortho + perspective cameras, zoom/pan
        │   ├── OrthoGrid.tsx         # Grid that follows the active view
        │   ├── ErrorBoundary.tsx     # Root error boundary (message instead of a blank window)
        │   ├── layout/     # Toolbar, StatusBar, AssemblyDrawer, CommandPalette, ViewTabs, QuadLayout, PanelHub, SettingsDialog
        │   ├── overlays/   # FloatingPropertiesCard, ContextHUD, gizmo handles, dimension/static/collision overlays
        │   ├── panels/     # CuttingList, NestingPanel, CostPanel, HardwarePanel, KorpusPanel, …
        │   ├── views3d/    # Board3D mesh with drag & transform logic; the room (RoomLayer3D)
        │   ├── tools/      # MarqueeSelect, MeasureTools3D
        │   ├── ai/         # ChatPanel, the kept chat (chatHistory), the key's field, the assistant's settings
        │   ├── findings/   # the one list of findings: its panel, its HUD light, the jump to part and detail
        │   ├── manufacturing/ # the manufacturing workspace: band and column
        │   ├── onboarding/ # WelcomeDialog with sample project
        │   ├── web/        # what the web page says about itself (WebPageNotice); nothing of it in the desktop app
        │   └── ui/         # Dialog, ContextMenu, shared controls
        ├── assistant/      # the assistant in the window (spec 11): the conversation loop, its tools, the transport
        │                   # to the host, the worker that is the host in a browser, settings, what it is told
        ├── design/         # the optional design module (specs 06, 09): entries beside the project file, their
        │                   # checks against the model, card section, entries panel, HUD light, AI view
        ├── config/         # Env-based configuration (.env, dev only)
        ├── data/           # Materials, hardware catalogue, board presets, guide prices
        ├── hooks/          # useKeyboard, useAutoSave, useUnsavedChanges, measurement hooks
        ├── i18n/           # de.json, en.json
        ├── services/       # Statics, boring, the assistant's project text (chat), IndexedDB storage, project file, undo history;
        │                   # webPage (the web page's mark, and that it keeps nothing), webFiles (files as a browser can);
        │                   # checkJobs, checks.worker, checkWorker: the checks that cost a run, in workers (Performance)
        ├── store/          # useProjectStore, useUIStore, useStaticStore (Zustand); designLock; useCheckRuns (the background runs)
        ├── types/          # TypeScript interfaces (Board, Assembly, Joint, …)
        └── utils/          # Units, board face/thickness, collision, snap, DXF, nesting, projection,
                            # printing, project validation, text escaping; fe/ = finite-element solver
scripts/
├── edit-project.mjs      # headless editing: store actions by name, written through the guarded write
├── edit-design.mjs       # the design module's entries without a window: same actions and checks, same guarded write
├── export-documents.mjs  # every workshop document without a window, into a folder with a manifest
├── check-project.mjs     # a file's format, load report, outputs against each other; the impact of a change; a copy for an older format
├── check-cases.mjs       # hand check cases against the app's structural check: each case in itself and against the app (dev/check-cases.md)
├── evaluate-project.mjs  # the supported interface for outside evaluations: statics and findings as the window, with a contract
├── app-state.mjs         # what a running app holds (its state file)
├── verify.mjs            # the local checks in order (no CI but the one workflow that publishes the web page); install-hooks.mjs: the opt-in pre-commit hook
├── build-stamp.mjs       # the build's source hash; the test runs refuse an old build
├── build-pages.mjs       # the folder the web page is published from: the build, marked, and the published example
├── publish-example.mjs   # the example project from a private project folder, without provenance; it reports and never changes
├── trust-map.mjs         # the trust map per function (docs/dev/trust-map.md); privacy-scan.mjs: what would be published
└── lib/                  # app.mjs: the one loader of the app's TypeScript for the scripts, and the window's words;
                          # hidden-window.mjs/.cjs: PDF and 3D pictures by Electron in a window that is never shown;
                          # example.mjs: the one example in git, its name and its four files
tests/
├── e2e/                  # Playwright specs, static server, drag/camera helpers
├── integration/          # the built Electron app, driven by Playwright
└── unit/                 # node:test specs (import .ts directly)
```

## Where the rules live

Each rule the rest of the app depends on is kept in one function, and other code calls it instead of repeating it. Several unit tests scan the sources to enforce that (see [testing.md](testing.md#guard-tests)). All paths are under `src/renderer/src/`.

| Rule | Home |
|---|---|
| The thickness of a board is the dimension it names (`thicknessAxis`), else its smallest; cost, edge banding, nesting, DXF and boring work on the other two | `utils/boardFace.ts` ([decision 0028](../decisions-log/0028-a-part-may-name-its-thickness.md)) |
| An unticked assembly is out of the view and out of every list and total (cutting list, cost, nesting, boring, shop drawings, statics, assembly steps) | `utils/activeParts.ts` `assemblyCounts` ([decision 0004](../decisions-log/0004-tick-counts-eye-hides.md)) |
| Nesting of assemblies: what moves, hides and deletes with a group | `utils/assemblyTree.ts` |
| The web page keeps nothing: what makes a page the web page, the store that ends with the tab in the place of the browser's, no auto-save database; files as a browser can, in the place of the desktop app's bridge | `services/webPage.ts` (`readWebPageMark`, `keepNothing`), `services/storage.ts`, `services/webFiles.ts` ([decision 0240](../decisions-log/0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)) |
| On the web page the entries are read only, said before anything is typed: one rule for "this is the web page", asked by the entries in one place | `services/webPage.ts` `IS_WEB_PAGE`, `design/designSync.ts` (`writesNoEntries`, `notWritable`), `components/findings/designFindings.ts` `useAcceptBlocked` ([decision 0237](../decisions-log/0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md)) |
| A provider's key never reaches the window: who holds it, what a caller can learn of it, that it is blotted out of everything that leaves, and that it goes to its provider's own hosts only | `src/shared/assistant/host.ts` (`createAssistantHost`, `guard`), `src/main/assistant.ts` (`fileKeyStore`), `assistant/assistant.worker.ts`, `components/ai/KeyField.tsx` ([decision 0345](../decisions-log/0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md); `tests/unit/assistant-host.test.mjs`, `assistant-key-store.test.mjs`, `assistant-providers.test.mjs`) |
| The hosts the web page may reach besides its own folder, and which providers are offered there | `scripts/build-pages.mjs` `PROVIDER_HOSTS`, held against `src/shared/assistant/providers.ts` `webPageHosts` (decisions [0346](../decisions-log/0346-a-provider-is-on-the-web-page-when-its-host-takes-a-request-from-a-browser.md), [0347](../decisions-log/0347-the-assistant-is-on-the-web-page-with-a-persons-own-key-and-the-page-says-what-leaves-it.md); `tests/unit/build-pages.test.mjs`) |
| What a provider's answer can make the app do: a tool's input checked against its schema, every call answered, no tool of an answer that was cut off, declined or stopped; which model the assistant can be used with | `assistant/loop.ts` `runAssistant`, `assistant/validateInput.ts`, `assistant/modelUse.ts` ([decision 0349](../decisions-log/0349-what-a-providers-answer-can-make-the-app-do-is-decided-by-the-conversation-loop.md); `tests/unit/assistant-loop.test.mjs`) |
| What a request cost, and a conversation's limit: the provider's report, else the listed price; Anthropic's published prices with their source and day | `src/shared/assistant/prices.ts`, `assistant/loop.ts` `limitReached`, `assistant/modelUse.ts` `priceKnown` ([decision 0348](../decisions-log/0348-every-answer-says-what-it-used-and-a-conversation-has-a-limit.md)) |
| An address from outside as a link: http or https only, opened outside, no referrer; everything else a provider returns is text | `assistant/links.ts` `safeHref`, `components/ai/ExternalLink.tsx` (decision 0345; `tests/unit/assistant-settings.test.mjs`, `tests/e2e/285-assistant-conversation.spec.ts`) |
| The one example in git: its name, its four files, and that it is what the script wrote | `scripts/lib/example.mjs`, `scripts/publish-example.mjs`, `scripts/build-pages.mjs` `exampleToPublish` ([decision 0241](../decisions-log/0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md)) |
| How typed numbers are read and shown; what drag handles write on release | `utils/units.ts`, `utils/handleRelease.ts` ([model sheet](model/inputs.md), [decision 0007](../decisions-log/0007-numbers-stay-as-typed.md)) |
| What loading may change in a file, and that every change is reported | `utils/validateProject.ts`, `utils/loadChanges.ts` ([model sheet](model/load-reports.md), [decision 0008](../decisions-log/0008-loading-reports-every-change.md)) |
| The assembly workspace (Montage) writes only the assembly plan; everything else belongs to the design workspace (Entwurf) | `store/designLock.ts`, applied in the project store and in `services/history.ts` ([decision 0005](../decisions-log/0005-assembly-workspace-reads-the-design.md)) |
| Wherever a part is named, its part label comes with it | `utils/partLabel.ts` ([decision 0003](../decisions-log/0003-part-labels.md)) |
| Load path, supports, joints and gaps in the structural check | `services/static-sim.ts`, with the solver in `services/static-fe.ts` and `utils/fe/` ([statics guide](../user/statics.md); decisions [0006](../decisions-log/0006-air-counts-only-when-explained.md), [0013](../decisions-log/0013-a-support-must-be-held.md), [0014](../decisions-log/0014-one-report-per-contact.md), [0301](../decisions-log/0301-the-load-path-goes-on-through-a-part-its-joints-lift.md)) |
| The self-check: same result in any order, load balance, "unsicher" | `services/static-sim.ts` `simulateStatics` ([model sheet](model/statics-self-check.md), [decision 0009](../decisions-log/0009-same-input-same-statics.md)) |
| Rating of a result (ok, warning, critical) and the colour scale | `services/static-calc.ts` |
| A wall carries only through a wall fixing on the part (`Board.wallFixings`); one groove depth, the joint's machining | `services/static-sim.ts` (`carriesWeight`, `wallSupport`, `jointGrooveDepth`) (decisions [0090](../decisions-log/0090-one-groove-depth-in-the-statics.md), [0091](../decisions-log/0091-a-wall-carries-only-through-a-wall-fixing.md)) |
| A runner pair carries its drawer: the box, the parts it is mounted on, the gap, the capacity | `services/static-sim.ts` `bindRunners`, `runnerStatic` ([decision 0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md), the way out [0302](../decisions-log/0302-a-drawer-pulls-out-toward-its-front.md)) |
| A pull is handed on only where something holds it; the balance has no negative part | `services/static-sim.ts` `simulateOnce` (`Pass.unheld`), `services/static-fe.ts` `collectReactions` ([decision 0122](../decisions-log/0122-a-pull-is-handed-on-only-where-it-is-held.md)) |
| A fastener through a third part: the one path the statics and the drilling list follow | `utils/fastenerPath.ts` `fastenerPath`, read by `services/static-sim.ts` `throughJoints` and `utils/drillings.ts` `jointDrillings` ([decision 0123](../decisions-log/0123-a-fastener-may-go-through-a-third-part.md)) |
| A layer carries no moment at its own ends; a joint's area presses at its nodes; a beam turns into a plate in proportion | `services/static-fe.ts` (`layerShare`, `hostMoments`, `isLine`, `acrossShare`) ([decision 0120](../decisions-log/0120-small-changes-give-small-changes.md)) |
| Whether a free-standing piece tips, and racking per plane; its words | `utils/stability.ts` `pieceStability`, `services/contactText.ts` `stabilityLines` (decisions [0092](../decisions-log/0092-stability-of-a-free-standing-piece.md), [0094](../decisions-log/0094-racking-is-braced-or-not-checked.md)) |
| Each assembly step as built, its check list and crew | `utils/buildStates.ts` (`buildState`, `stepChecks`), words in `utils/assemblyInstructions.ts` ([decision 0093](../decisions-log/0093-each-step-is-checked-as-built.md)) |
| Where the checks that cost a run are worked out: as jobs in two workers, once per version of what they read, the checks of the steps only while something shows them; what the window shows until a result is there; the statics the design module's criterion "stands" reads, never on the window's thread | `services/checkJobs.ts` (`runCheckJob`), `services/checkWorker.ts`, `store/useCheckRuns.ts` (`useStatics`, `useSteps`, `useStepsWanted`), `components/findings/designStatics.ts`, `design/designChecks.ts` `StaticsSource` ([decision 0260](../decisions-log/0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md), [Performance](#performance)) |
| What carries what in the finished piece, and the suggested order bottom-up along it; split, merge, suggest from here | `utils/assemblySteps.ts` (`supportGraph`, `suggestSteps`, `splitStep`, `mergeWithNext`, `carryStepIds`) ([decision 0140](../decisions-log/0140-the-suggested-order-follows-what-carries-what.md)) |
| The path a tool needs to drive a fastener and the parts in it, without the steps: read by the reach check per step and by the suggested order, which puts a part in the way after the joint where an order can | `utils/toolPath.ts` (`toolBlocks`, `reachBlocks`), `utils/drillingReach.ts` `reachProblems`, `utils/assemblySteps.ts` `reachOrder` (decisions [0031](../decisions-log/0031-a-fastener-needs-a-free-tool-path.md), [0210](../decisions-log/0210-the-suggested-order-reads-the-reach-of-the-tool.md)) |
| The ways a part can come in past what is installed before it, without the steps: read by the insertion check per step and by the suggested order, which puts a shut-in part before what closes its way; whether what stands so far tips, for the build state and for the suggested order; how a step joins its parts, for its suggested title | `utils/insertionWays.ts` `insertionOf`, `utils/assemblySteps.ts` (`insertionOrder`, `builtStatics`, `joiningOf`) ([decision 0214](../decisions-log/0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)) |
| The fixed form of a step — before, do, check, after — for the step panel, the printed instruction and the binder; the hold point of a step that cannot be undone (glue, a slab of stone or glass, a part cut to measure), in words for window and print | `utils/assemblyInstructions.ts` (`stepForm`, `phaseLines`, `holdPoint`, `stepChecksHtml`), `utils/assemblyLevels.ts` `IRREVERSIBLE`, `utils/buildStates.ts` `stepChecks` ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)) |
| How sure a finding is, apart from how bad (decided, unsure, open); the number a finding is about, in words; a part's findings beside it in the 3D view while the pointer rests on it | `utils/findings.ts` (`Certainty`, `findingValueText`), `components/findings/FindingHover3D.tsx` ([decision 0216](../decisions-log/0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)) |
| How a value is known (known, estimated, open), in the palette's colours, with its key | `utils/stateColors.ts` (`knownKind`, `KNOWN_STATE`, `knownClass`), `components/ui/KnownKey.tsx` ([decision 0218](../decisions-log/0218-how-a-value-is-known-has-one-key.md)) |
| Whether a part can still be put in at its step, along a straight way past what is installed before | `utils/insertionPaths.ts` `insertionPaths`, words in `utils/assemblyInstructions.ts` `insertionLines` ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md)) |
| Without planned steps: whether each part can be put in along the suggested order, as a hint in the list of findings | `utils/insertionSuggested.ts` `insertionBySuggestedOrder` ([decision 0206](../decisions-log/0206-without-planned-steps-the-suggested-order-is-asked.md)) |
| The way a part comes in, in words and as the arrow of its step's picture (3D and line pictures alike); what a step builds on, what is only placed, when a prop can go | `utils/insertionPaths.ts` `wayIn`, `utils/insertionArrows.ts`, `utils/assemblyInstructions.ts` `insertionWayLines`; `utils/buildStates.ts` `stepChecks` (`earlier`, `placed`, `propFree`) ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)) |
| The marks of a step's picture (a fastener out of reach, where it goes in), the dashed hidden edges of its parts, and the picture of a step in the step panel (what stands after it, [decision 0290](../decisions-log/0290-the-step-panels-picture-shows-what-stands-after-the-step.md)): one computation for the 3D and the line pictures | `utils/stepPictureMarks.ts`, `utils/toolPath.ts` `toolEntry`, `utils/assemblyLinePictures.ts` (`stepMapSvg`), `utils/assemblySnapshots.ts` ([decision 0217](../decisions-log/0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md)) |
| Material strengths, stiffnesses and safety factors | `data/materials.ts` ([decision 0002](../decisions-log/0002-long-term-characteristic-strength.md)) |
| Whether the structural check uses a part's grain direction, and so whether the cut list, the DXF and nesting require it | `utils/grainUse.ts` `grainUse`, with `data/materials.ts` `grainDependent` (decisions [0060](../decisions-log/0060-values-along-and-across-the-grain.md)–[0062](../decisions-log/0062-required-grain-is-derived.md)) |
| Wording of contact reports, shared by the window and the AI | `services/contactText.ts` ([decision 0014](../decisions-log/0014-one-report-per-contact.md)) |
| A joint counts while both its boards count, wherever it is stored | [decision 0010](../decisions-log/0010-joint-belongs-to-its-boards.md) |
| Every drilling of a part, from rows, hardware and joints, in one numbered list that the drilling list, the shop drawings and the DXF read; what each fastener kind needs drilled | `utils/drillings.ts` `collectDrillings`, `data/fasteners.ts` ([decision 0030](../decisions-log/0030-every-drilling-from-one-list.md)) |
| Machining steps on a part and what joints ask of it (a dado's groove, a miter), for 3D, cut list, shop drawings and DXF | `utils/machining.ts` `partMachining`, `jointMachining` ([decisions 0032](../decisions-log/0032-machining-from-a-named-edge.md), [0033](../decisions-log/0033-grooves-and-miters-come-from-the-joint.md)) |
| The layers of the DXF (outline, cutouts, banding, grain and required grain, text, drillings, machining, miters) and what it reads besides the parts: the project's materials and the workshop data | `utils/dxf.ts` `DXF_LAYERS`, `DxfOptions` (`tests/unit/dxf-combined.test.mjs`) |
| Saving writes a temporary file and renames it; it refuses files it may not write | `src/main/safeWrite.ts` ([decision 0011](../decisions-log/0011-safe-saving.md)) |
| A project file is written only over the version the writer read, under one claim, and read back; one serialisation | `src/main/safeWrite.ts` `writeProjectFile`, `src/shared/projectFile.ts` `projectFileContent` ([decision 0018](../decisions-log/0018-guarded-project-writes.md)) |
| The open file is its path and content; main accepts a file before the window loads it; answers are bound to the version shown | `src/main/lastFile.ts`, `services/projectFile.ts` ([decision 0019](../decisions-log/0019-the-open-file.md)) |
| The room is reference geometry: read with every value's status, checked against the parts that count (unknown where a value is open, a third answer within a tolerance), never counted; gaps from the finished surface | `utils/roomModel.ts`, `utils/roomChecks.ts` (decisions [0040](../decisions-log/0040-room-axes-and-the-finished-surface.md)–[0043](../decisions-log/0043-a-cutout-names-what-it-frees.md)) |
| A hardware item's article number, nominal length, capacity, accessories and box rules: what loading and the store keep | `utils/validateProject.ts` `cleanHardwareData` ([decision 0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)) |
| The drawer box from a runner's rules, and what does not fit | `utils/drawerBox.ts` `planDrawerBox`, `drawerBoxParts` ([decision 0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)) |
| A drawer moved along its travel, in use and when put in | `utils/drawerTravel.ts`, on the collision rule of `utils/collision.ts` ([decision 0051](../decisions-log/0051-travel-direction-comes-from-the-drawer.md)) |
| The way a drawer pulls out: toward the front its part or assembly states, else along the part's depth; for the runner pair and the pulled-out check | `utils/pullOut.ts` `pullOutAxis` ([decision 0302](../decisions-log/0302-a-drawer-pulls-out-toward-its-front.md)) |
| What to order: hardware by article number with accessories, sheets, bars; a missing price stays missing | `utils/orderList.ts` ([decision 0053](../decisions-log/0053-the-order-list-counts-what-the-plan-uses.md)) |
| A glued sheet planed to thickness and its parts cut out oversize: the rough sizes in the sheet layout, the raw thickness in the order list, what every sheet says about its material | `utils/nesting.ts` `nestBoards` (`NestingGroup.allowanceMm`, `trimMm`), `utils/nestingDocument.ts` `sheetGroupNotes`, `utils/orderList.ts` ([decision 0205](../decisions-log/0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md)) |
| Whether a line of the order list is ready to order and what it waits for; a one-off material said where it is ordered and cut | `utils/orderList.ts` `lineState`, `utils/stockForms.ts` `partSupply` (`oneOff`) ([decision 0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md)) |
| Stock on hand as a quantity, how it is named and what it is set against: first the parts marked as from stock, then the bought line | `utils/stockForms.ts` `cleanStockOnHand`, `stockKey`, `utils/orderList.ts` (`OrderLine.need`, `onHand`, `short`) ([decision 0203](../decisions-log/0203-stock-on-hand-is-a-quantity-set-against-the-need.md)) |
| A bar bought rough: its planing allowance on the section and in length per piece, for the bar plan and the order list; the model state an order list names | `utils/barCutting.ts` `planBars`, `rawSection`, `utils/orderList.ts` `OrderList.model` ([decision 0202](../decisions-log/0202-bars-bought-rough-and-a-list-that-names-its-model.md)) |
| Design entries live beside the project file, never in it; the entries file's name, its serialisation, its read and its guarded write; only the named places mount the module (the app, the card, the HUD, the AI chat, the cut list, the shop drawings, the step panel) | `src/shared/designFile.ts`, `src/main/designFile.ts`, `design/designSync.ts` ([decision 0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md), `tests/unit/design-module-guard.test.mjs`); format: [design-module-format.md](design-module-format.md) |
| What the design module says per part for the outputs that list it (check list, "not OK yet"), as the outputs' own type; an entry checked at the step it names | `utils/partNotes.ts`, filled by `design/designOutputs.ts` `partNotes`; what the outputs get from what was read of the entries file, for the window and the export command alike: `design/designOutputs.ts` `partNotesInput`, `designStepLines`; read by the cut list builder (`utils/cutListDocument.ts` `cutList`), the shop drawings (`DrawingContext.notes`) and the instruction builder; `design/designChecks.ts` `evaluateCheck` ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)) |
| What an entries file may hold, and the actions on entries, for the window and the script | `design/designModel.ts` `readDesign`, `DESIGN_ACTIONS`, `applyDesignAction` |
| An entry points by id and keeps fingerprints, never values; what changed since it was written or checked | `design/designRefs.ts` ([decision 0071](../decisions-log/0071-an-entry-points-and-keeps-fingerprints.md)) |
| The four kinds of "not OK yet", the criteria (met, not met, unknown), open, to check, missing; superseded is never used | `design/designChecks.ts` `designReport` ([decision 0072](../decisions-log/0072-four-kinds-of-not-ok-and-typed-criteria.md)) |
| What an AI assistant gets of the entries: an id and its neighbours, why each is shown, what is left out | `design/designView.ts` ([decision 0073](../decisions-log/0073-the-ai-gets-an-id-and-its-neighbours.md)) |
| Whether the workshop outputs are released for cutting, and what changed since; the words of the mark on every output, print and export | `utils/release.ts` `releaseState`, `utils/releaseText.ts` `releaseMarkOf` (decisions [0080](../decisions-log/0080-outputs-are-a-draft-until-released.md), [0081](../decisions-log/0081-releasing-is-a-design-change.md)) |
| What the three levels of the statics view say: the answer, the counts, the load chain, the places, the advice — read from the one simulation | `utils/staticLevels.ts` ([decision 0082](../decisions-log/0082-the-statics-view-has-three-levels.md)) |
| How a room description is read in the window and by a script, and what is refused | `utils/roomImport.ts` `roomReadingChanges` ([decision 0083](../decisions-log/0083-the-room-is-edited-in-the-window.md)) |
| Where a joint's fasteners sit along the contact: stated from a named end, or spread evenly; for drillings, DXF, 3D bodies and reach | `utils/drillings.ts` `fastenerPlaces` ([decision 0101](../decisions-log/0101-fastener-places-stated-per-joint.md)) |
| A dado's groove excuses an overlap only where the outputs cut it; a groove not known is neither a collision nor clear | `utils/collision.ts` `grooveVerdict` ([decision 0100](../decisions-log/0100-a-groove-excuses-only-the-overlap-it-cuts.md)) |
| What a key dimension measures in the model and whether it holds (ok, out, to mark, not checked) | `utils/keyDims.ts` `keyDimensionCheck` ([decision 0102](../decisions-log/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) |
| Which key dimensions the views draw (none, only those not within their limits, all; always those of a selected part; at the shown step in assembly) and how their short label reads; labels that give way to each other inside a view | `utils/keyDimView.ts` (`keyDimsInView`, `keyDimShortText`, `labelOrder`), `components/layout/layoutRules.ts` (`labelAnchor`, `placeLabels`) ([decision 0250](../decisions-log/0250-the-views-draw-the-key-dimensions-not-within-their-limits-with-short-labels.md)) |
| Which fields of the properties card show: set, asked for by a check, or waiting under "+ N more" at their default | `utils/cardFields.ts` (`CARD_FIELDS`, `fieldWaits`, `askedFields`) ([decision 0251](../decisions-log/0251-the-properties-card-shows-the-fields-that-are-set.md), `tests/unit/card-fields.test.mjs`) |
| How each fastener is driven (through A or B, or a bracket's screws into each part) and the bracket's inner corner | `utils/drillings.ts` `jointDrillings`, `bracketCorner`, `data/fasteners.ts` `intoEach` ([decision 0130](../decisions-log/0130-a-bracket-screw-goes-into-one-part.md)) |
| How a bracket's screws are split between its two parts, and a bracket that reaches over a gap between them | `utils/drillings.ts` `jointDrillings` (`Fastener.intoA`), `bridgedGap` ([decision 0200](../decisions-log/0200-a-bracket-states-its-split-and-reaches-over-a-gap.md)) |

| Where a part's front faces, and so the names of its edges and faces, its drawing's layout and its front edge; an assembly's front reaching its parts | `utils/partFront.ts` (`roomEnds`, `withFronts`, `boardWithFront`), applied in `utils/activeParts.ts` `activeAssemblies` ([decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md)) |
| Which cut-outs are one shape (sharing an edge), which belong to the outline, and the contours inside it | `utils/geometry.ts` `cutoutProblems`, `cutoutLayout` ([decision 0132](../decisions-log/0132-cutouts-that-share-an-edge-are-one-shape.md)) |
| A room element's tolerance per side and its keep-free zones | `utils/roomModel.ts` `toleranceOf`, `keepFreeBoxes` ([decision 0133](../decisions-log/0133-room-tolerance-per-side-and-zones-of-several-boxes.md)) |
| How a part is supplied: its origin and its material's stock forms (sheets, bars, pieces, m², a supplier's cut), for the sheet layout, the bar plan and the order list | `utils/stockForms.ts` `partSupply`, defaults in `data/materials.ts` `DEFAULT_STOCK` (decisions [0134](../decisions-log/0134-each-material-says-how-it-is-bought.md), [0135](../decisions-log/0135-where-a-part-comes-from.md)) |
| A part's surface finish, also per face, glue on a face that takes none, and the cut edges of a board that came coated | `utils/surfaceFinish.ts` `finishOf`, `glueProblems` (decisions [0136](../decisions-log/0136-a-surface-finish-says-whether-glue-holds.md), [0228](../decisions-log/0228-a-face-may-have-its-own-finish-and-cut-edges-of-a-coated-board-are-checked.md)) |
| An appliance's installation requirements against the furniture around it: the niche by the appliance's front, a zone freed by a cut-out, each niche size as a key dimension, and the joints its fixing sides ask for | `utils/installation.ts` `installationCheck`, `nicheAxes`, `nicheKeyDimensions`, `fixingJoints` (decisions [0137](../decisions-log/0137-an-appliance-states-its-installation.md), [0222](../decisions-log/0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md), [0229](../decisions-log/0229-an-appliances-fixing-sides-ask-for-joints.md), [0300](../decisions-log/0300-a-niches-front-is-the-frontmost-of-every-part-that-frames-it.md)) |
| Whether a measured size lies within its limits, and how limits are written: one rule for key dimensions and niches | `utils/limits.ts` `limitState`, `toleranceLimits`, `limitsText` ([decision 0222](../decisions-log/0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md)) |
| Which faces of two parts face each other across a gap, the gaps there are and the sizes they have; a report that judges nothing | `utils/gapReport.ts` `gapReport`, `oddGaps` ([decision 0225](../decisions-log/0225-the-gaps-there-are-are-reported-and-a-limit-may-be-one-sided.md)) |
| The chain of parts behind a key dimension (sizes, positions), its worst case against the stated tolerances, what compensates it, the sizes that must be held; a measured size as a record the chains take | `utils/toleranceChains.ts` `toleranceChains`, `chainSizes` ([decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)) |
| A plan set's sheets and dimension chains; the model's fingerprint and what changed since the last printed set | `utils/planSet.ts`, `utils/planSetLog.ts` ([decision 0103](../decisions-log/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)) |
| What a plan sheet shows of the room, the room corner its dimensions run from, and how well each such dimension is known | `utils/planSetRoom.ts` `roomOnSheet`, `roomChain` ([decision 0201](../decisions-log/0201-the-plan-set-shows-the-room-and-dimensions-from-its-corner.md)) |
| The workshop binder, the part drawing it shares with the shop drawings, and whether the outputs are released | `utils/binder.ts`, `utils/binderDrawings.ts`, the release mark from `utils/releaseText.ts` `releaseMarkOf` ([decision 0104](../decisions-log/0104-one-binder-and-one-release-function-for-every-workshop-document.md)) |
| Every workshop document's content, the same from its panel and from a script: cut list and bar plan, drilling list and diagrams, sheets, order list, DXF, instruction; a set's settings, file names and the plan set's revision as printed | `utils/cutListDocument.ts`, `utils/drillingDocument.ts`, `utils/nestingDocument.ts`, `utils/orderListDocument.ts`, `utils/dxfDocument.ts`, `utils/instructionDocument.ts`, `utils/findingsDocument.ts` (the list of findings, with every check worked out), `utils/documentSet.ts`; the command `scripts/export-documents.mjs` ([decision 0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md), `tests/e2e/100-documents-headless.spec.ts`) |
| The instruction's pictures without the window: the window's code in a window never shown (`scripts/lib/hidden-window.mjs`), else line pictures from the model geometry, said as such, accepted only when declared | `utils/assemblyLinePictures.ts`, `utils/assemblyInstructions.ts` `instructionPicture` ([decision 0112](../decisions-log/0112-without-webgl-the-instruction-shows-line-pictures-said-as-such.md)) |
| Where a new id and the time of a change come from: random and now in the window, named by a script's request | `store/idSource.ts`, `scripts/edit-project.mjs` ([decision 0111](../decisions-log/0111-a-script-names-the-ids-it-creates-and-the-time-of-its-change.md)) |
| How a script loads the app's code (every import form) and its words | `scripts/lib/app.mjs` (`tests/unit/script-loader.test.mjs`) |
| What an outside tool may read of an evaluation: the result's fields and fixed words, the scope and the code version named, "unsure" handed on as a verdict | `scripts/evaluate-project.mjs` `INTERFACE`, `evaluateProject` ([decision 0224](../decisions-log/0224-outside-evaluations-come-through-one-interface-with-a-contract.md), `tests/unit/evaluate-contract.test.mjs`) |
| Which parts lie in a region, at a plane, at one plane and not another: by the box around each part, a turned one marked | `utils/spatialQuery.ts` `queryParts`, asked through `scripts/evaluate-project.mjs` `queryProject` (`QUERY_INTERFACE`, `tests/unit/evaluate-contract.test.mjs`) |
| How a script runs the structural check: the file check of opening, the scope, the graded inputs, one run | `scripts/evaluate-project.mjs` `runStatics`, read by `evaluateProject` for a file and by `scripts/check-cases.mjs` `appValuesPerPart` for a project with a case's loads ([decision 0232](../decisions-log/0232-a-script-runs-the-structural-check-through-one-door-which-reads-the-entries.md), `tests/unit/check-cases.test.mjs`) |
| Which fields the app knows of an object held in a map by id (the stock forms of a material) | `utils/validateProject.ts` `MAP_KINDS`, read by the load report (`utils/loadChanges.ts`) and the copy for an older format (`utils/fileFormat.ts`) ([decision 0230](../decisions-log/0230-what-a-map-by-id-holds-may-be-a-kind-of-object.md)) |
| A bulk edit by a plane: what moves, what stretches, what keeps its reference edge, and the joints that follow | `utils/bulkEdit.ts` `planeEditPlan`, `applyPlaneEdit` ([decision 0150](../decisions-log/0150-a-bulk-edit-by-a-plane-moves-what-lies-beyond-and-stretches-what-crosses.md)) |
| Splitting a part, a notch around another, joints proposed from contacts | `utils/splitPart.ts`, `utils/notchAround.ts`, `utils/jointsFromContacts.ts` ([decision 0151](../decisions-log/0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md)) |
| Same function, same material: the groups, the reference, the findings and their reasons; the layers of a build-up left out and counted | `utils/sameMaterial.ts` `sameMaterialFindings` (decisions [0152](../decisions-log/0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md), [0227](../decisions-log/0227-the-layers-of-one-build-up-are-not-compared.md)) |
| What an edit did to a project, from the versions before and after it: changed, removed and added, so a field set for the first time is a change | `utils/loadChanges.ts` `describeEdit`, read by `scripts/edit-project.mjs` (`changes`) and `utils/impactReport.ts` |
| What a compensating part takes up, and the key dimensions and steps that name it | `utils/compensation.ts` ([decision 0153](../decisions-log/0153-compensation-is-stated-on-the-part-that-takes-it-up.md)) |
| A part that carries nothing but itself: never a support, no payload, no standing ground; what lies on it, and the guess for an unmarked facing | `services/static-sim.ts` (`findSupports`, `applyJoints`, `takesPayload`, `stabilityParts`), words and the guess in `utils/carriesNothing.ts` ([decision 0220](../decisions-log/0220-a-part-may-say-that-it-carries-nothing.md)) |
| Which plates are one piece (an angle, a channel), its section and its label; the joints the statics takes between them; what is wrong with one | `utils/pieces.ts` (`pieces`, `sectionLabel`, `pieceJoints`), read by `utils/activeParts.ts` `staticInputs` and the cut list ([decision 0223](../decisions-log/0223-plates-that-are-one-piece-say-so.md)) |
| A material's grade and the values the statics takes from it | `data/materials.ts` `STRENGTH_CLASSES`, `utils/materialGrades.ts` `gradedMaterials`, read by `utils/activeParts.ts` `staticInputs` ([decision 0154](../decisions-log/0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md)); every run of the statics reads them, the window's memoised run from each of its callers (`tests/unit/statics-graded-inputs-guard.test.mjs`) |
| The consumables the order list estimates, and their guide values | `utils/consumables.ts` ([decision 0155](../decisions-log/0155-consumables-are-estimated-from-the-model-said-as-guide-values.md)) |
| What uses a material or hardware item, and replacing it everywhere before it is deleted | `utils/replaceItem.ts`, `services/confirmRemoval.ts` `askRemoval` ([decision 0156](../decisions-log/0156-a-used-item-is-replaced-before-it-is-deleted.md)) |
| Two variants summed up as the outputs count them | `utils/variants.ts` ([decision 0157](../decisions-log/0157-variants-are-compared-as-the-outputs-count-them.md)) |
| A part's drawing as the cut-out editor shows it, and a drag on it as a move on the face | `utils/cutoutDrawing.ts` ([decision 0158](../decisions-log/0158-a-cutout-dragged-on-the-part-drawing-keeps-its-reference-edges.md)) |
| The file's format: written first in every file, a newer one read only, a copy for an older format without what it does not know | `src/shared/projectFile.ts` (`FORMAT_VERSION`, `projectFileContent`), `utils/fileFormat.ts` ([decision 0170](../decisions-log/0170-a-project-file-names-its-format.md)) |
| What the running app holds, for outside tools; a script does not edit over unsaved work | `src/main/appState.ts`, `scripts/lib/appState.mjs` ([decision 0171](../decisions-log/0171-the-running-app-says-what-it-holds.md)) |
| The file the app is started with: found on the command line by main, offered once, taken by the window's guarded open; never over unsaved work | `src/main/startFile.ts` `startFileFrom`, `src/main/index.ts` (`file:start`), `services/projectFile.ts` `openStartFile` ([decision 0221](../decisions-log/0221-the-app-opens-the-file-it-is-started-with.md)) |
| The workshop outputs against each other, and the impact of a change on every output and check | `utils/outputCrossCheck.ts`, `utils/impactReport.ts` ([decision 0172](../decisions-log/0172-the-outputs-are-checked-against-each-other.md)) |
| Which code reads a declared field or imports a module, for the guard tests | `tests/unit/ts-scan.mjs` (T10, [testing](testing.md#guard-tests)) |
| What every check finds, in one list: severity, parts, the check's own words, where its detail is; a check not worked out is pending; the design entries as the list's own type, the cross-checks of the outputs through one reading of `utils/outputCrossCheck.ts`, the modelling tools' findings (`utils/sameMaterial.ts`, `utils/compensation.ts`) in their own words | `utils/findings.ts` `collectFindings`, `components/findings/designFindings.ts`, `components/findings/crossCheckSource.ts` `readCrossChecks` ([decision 0180](../decisions-log/0180-one-list-of-findings.md)) |
| One colour per state for every light, overlay, table and print | `utils/stateColors.ts` `STATE_COLORS`, `STATE_CLASSES`, mirrored in `index.css`; the HUD lights' look in `components/overlays/hudLight.ts` ([decision 0181](../decisions-log/0181-one-colour-per-state.md), `tests/unit/state-colors.test.mjs`) |
| Where the person stands with a finding: accepted by an entry of the design module, seen as the window marks it, else open; when an acceptance or a mark holds (the finding's mark), what still needs attention, and what the findings are now for whoever points at one by its key | `utils/findingStates.ts` (`applyStates`, `findingMark`, `findingsNow`, `needsAttention`), `design/designModel.ts` `acceptedFindings` (which entries accept), `components/findings/designFindingList.ts` `findingAcceptancesOf` (the hand-over), `components/findings/seenFindings.ts` ([decision 0233](../decisions-log/0233-a-finding-is-accepted-by-an-entry.md)) |
| The notes on findings an earlier version kept in the project file: checked and kept on loading, said, never applied, turned into entries in the window | `utils/findingNotes.ts` (`cleanFindingNotes`, `oldNotes`), `utils/loadChanges.ts` (`retired`), store `setFindingNote` (takes one away) ([decision 0234](../decisions-log/0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md)) |
| What the AI assistant is told about the findings: the window's list as text, accepted apart from open, what the statics sections say not repeated, a stated budget | `utils/findingsContext.ts` (`findingsContextText`), `components/findings/useFindingsContext.ts`, `services/chat.ts` `saidByStaticsSections` ([decision 0236](../decisions-log/0236-the-assistant-reads-the-list-of-findings.md)) |
| Which workspaces read the design only (assembly, manufacturing) | `store/useUIStore.ts` `designLockedIn`, applied by `store/designLock.ts` (decisions [0005](../decisions-log/0005-assembly-workspace-reads-the-design.md), [0182](../decisions-log/0182-a-manufacturing-workspace-reads-the-design.md)) |
| The levels of the assembly workspace: a step's marks by severity, what a step does (it glues: cannot be undone), the joints and parts of a line of fasteners | `utils/assemblyLevels.ts` ([decision 0183](../decisions-log/0183-the-assembly-workspace-has-three-levels.md)) |
| Where a step's picture looks from, for the 3D and the line pictures | `utils/stepView.ts` `cleanStepView`, `stepViewDirection` ([decision 0184](../decisions-log/0184-a-step-may-choose-its-picture-view.md)) |
| Workshop tips: where each shows, its source; no tip without one | `utils/workshopTips.ts` ([decision 0185](../decisions-log/0185-workshop-tips-carry-their-source.md), `tests/unit/workshop-tips.test.mjs`) |
| What the step view shows of the parts in no step: hidden, but faint while the shown step is empty | `utils/assemblySteps.ts` `boardStepState`, `stepHiddenIds` ([decision 0186](../decisions-log/0186-an-empty-step-shows-the-parts-not-planned.md)) |

## The assistant

The assistant works with a person's own key at the provider they choose; the project runs no server ([spec 11](../specs/11-assistant-and-bundle.md)). Three parts, and who may know what:

| Part | Where | Knows |
|---|---|---|
| The conversation loop, the tools, what a person sees | the window: `assistant/loop.ts` (`runAssistant`), `assistant/tools.ts` (`assistantTools`), `components/ai/` | the conversation; never a key, never a provider's wire format |
| The host | `src/shared/assistant/host.ts` (`createAssistantHost`): in the desktop app the main process (`src/main/assistant.ts`), in a browser a worker of the page (`assistant/assistant.worker.ts`) | the keys; asks the providers, and lets nothing out that holds a key |
| A provider's module | `src/shared/assistant/anthropic.ts`, `openrouter.ts`, `custom.ts` (both on `openaiCompatible.ts`), `standIn.ts` | one provider's wire format: one request and its streamed answer, and its list of models |

- **The seam** is `src/shared/assistant/seam.ts`: `TurnRequest` (the conversation, the tools' names, descriptions and schemas, what the assistant is told, whether research is asked for) goes in; `TurnEvent`s (text, a tool call, a source, a search or a page read) arrive while the answer is written; a `TurnResult` (the answer, why it ended, its usage) comes back. A module is a `ProviderModule`: `listModels` and `runTurn`. What a model can do is `ModelAbilities`; `null` means the provider does not say.
- **The transport** (`assistant/transport.ts` `assistantTransport()`, functions in `src/shared/assistant/transport.ts`) carries a call to the host and its answer: IPC (`assistant:call`, `assistant:event`) or messages to the worker. The window learns of a key that it is set and its last four characters.
- **To add a provider:** its entry in `src/shared/assistant/providers.ts` (name, hosts, where a key and a limit are set, its start model, whether it is offered on the web page); its module in that folder; its line in `MODULES` of `host.ts`; its words (`ai.error.*` are shared); and, to offer it on the web page, its host in `PROVIDER_HOSTS` of `scripts/build-pages.mjs`, after trying whether the host takes a request from a browser ([decision 0346](../decisions-log/0346-a-provider-is-on-the-web-page-when-its-host-takes-a-request-from-a-browser.md)). A contract test plays recorded answers in the provider's wire format through the module (`tests/unit/assistant-wire.mjs`).
- **Tests use the stand-in provider** (`standIn.ts`): it answers from a script of steps and keeps what it was asked. In a unit test: `transportOver(directChannel(createAssistantHost(…)))` and `transport.standIn(script)`. In the window: `window.__assistantStandIn(script, { model })` and `window.__assistantStandInLog()` (`assistant/standInDoor.ts`; `tests/e2e/assistant-fixture.ts`). No test asks a real provider.
- **What the assistant is told before the conversation** has one place, `assistant/context.ts`: `stable` (its rules, the same for every request) and `changing` (today the whole project as text, `services/chat.ts`). Spec 11 part 2 replaces the whole project by an outline there.
- **Switched off:** research. The seam carries it (a provider's own web search and reading, sources with address, title and passage), and the loop is called with `research: false` until part 5 of spec 11 is built (`components/ai/ChatPanel.tsx`).

## Performance

The window answers a click, a selection, a drag, a camera move or a key at once: the budget is under 50 ms of work on the window's thread for one of them, on a project of the size the app is made for (the example project: 161 parts, 305 joints, 75 assembly steps), and a step change in the assembly workspace under 100 ms. A check that takes longer runs where it does not block, and its light says it is computing until the result is there ([decision 0260](../decisions-log/0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md)).

**What runs where.**

| Work | Where | When |
|---|---|---|
| The statics as the window shows them (payload per shelf, outside load) | worker `statics` (`services/checks.worker.ts`) | 150 ms after the last change of what they read, never during a drag; always (the HUD's light counts them) |
| The finished piece's statics, empty, for the design module's criterion "stands" | worker `statics` | when an entry needs them |
| Every step's build state, the insertion and the reach check (without planned steps: the insertion check along the suggested order) | worker `steps` | while the assembly or manufacturing workspace, the list of findings or the assistant shows them, or an entry is checked at a step |
| The suggested order | worker `steps` | on the click; taken if the parts and the steps are still those it was worked out for |
| The assistant's host, a provider's module and Anthropic's SDK | worker `assistant` in a browser, the main process in the desktop app | loaded when the assistant is first used, a provider's module when that provider is first asked; the window's start pays nothing for them ([The assistant](#the-assistant)) |
| The list of findings from the results, the design module's report against it, the drilling list, the cross-checks of the outputs, the tolerance chains, the step panel's check list, map and marks | window, once per version of the model (kept by the identity of what they read) | a moment after a change; a step change reads them |
| Rendering: four views, the parts, the room, the labels | window | every frame (the canvas draws continuously): on the example about 1.5 ms of the window's thread a frame with a graphics card, no frame over 34 ms while orbiting; a headless browser's software renderer takes 50 to 150 ms |

A job (`services/checkJobs.ts`) is the call a script makes; the scripts call the functions directly. The result of a job is kept for the same job asked again (an undo). Inside the statics, every board's finite-element solution is kept on its inputs (`services/static-sim.ts`), so a change re-solves only the boards it reaches.

**Measured** on the example project, on the machine the work was done on: the computations in Node 24, the code before and after run alternately in fresh processes (the quietest of three rounds); the window as the built web page in headless Chromium with the graphics card, the longest task on the window's thread from the Performance API. The results are the same before and after, every one of them compared.

| | Before | After |
|---|---|---|
| Statics, first run (Node) | 1608 ms | 1159 ms |
| Statics, the same input again (Node; the window's worker keeps the result: none) | 932 ms | 476 ms |
| Statics after a 1 mm nudge of one part (Node) | 1304 ms | 788 ms |
| Build states of every step (Node) | 5705 ms | 4287 ms, in a worker |
| Window: first frame with the project | 2.2 s | 0.5 s |
| Window: longest task while loading (15 s) | 4714 ms (11 tasks, 20 s in all) | 93 ms |
| Window: longest task after a selection click | 54 ms | 65 ms |
| Window: longest task after a 1 mm nudge | 4509 ms (9 tasks, 24 s in all) | 76 ms |
| Window: opening the assembly workspace | 4335 ms twice | 104 ms |
| Window: a step change in the assembly workspace (late in the order) | 232 ms | under 12 ms |
| Window: suggesting an order | six tasks of over 4 s | 172 ms |

`tests/e2e/200-no-long-tasks.spec.ts` holds this on an invented model of the same size: no task over 400 ms after a selection click, a 1 mm nudge, opening the assembly workspace and stepping through it, and a step shown within 250 ms of its key. The limits are wider than the budget because a headless browser draws with its software renderer (50 to 150 ms a frame). On that model, in that renderer, the longest task after a 1 mm nudge was 1393 ms before and is 89 ms now, opening the assembly workspace 965 ms and none over 50 ms, suggesting an order 728 ms and 126 ms.

## Model sheets and decisions

- [`model/`](model/README.md) holds one sheet per rule whose correctness is not obvious from the code: what it assumes, where it lives, what it does, which test guards it, and what it does not check.
- [`../decisions-log/`](../decisions-log/README.md) records why a rule is what it is, one decision per file.
- The project file the store reads and writes is described in [file-format.md](file-format.md).
