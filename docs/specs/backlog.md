# Backlog: ideas not yet specified

Ideas for the app that came out of planning a real piece of fitted furniture with the fork, and that no spec covers ([01](01-headless-editing.md)–[09](09-design-module.md)). None of them has acceptance criteria yet; an idea becomes a numbered spec when someone picks it.

- **"Today" lines** were checked against the code in this repository, and line numbers are for that code.
- **Sizes** are rough (S: a day or two, M: about a week, L: needs a sketch first), and given only where there is a reason for them.
- **Sources:**
  - the fork's wish list and working notes
  - its reviews (fork review), reliability card, code review and analysis of the views
  - its requirement notes and concept drafts
  - its check scripts, and its public stories (`esany/Abrichten#1`–`#9`)
- **Bugs** are in [known-defects.md](../known-defects.md), not here.

## Already covered by a spec

| Idea | Spec |
|---|---|
| Scripts edit a project through the app's own rules instead of writing the JSON | [01](01-headless-editing.md) |
| One named model scope (ticked assemblies or the whole file) for evaluations run outside the window | [01](01-headless-editing.md); the scope itself is built, see "Already built" and "Tooling" |
| Notice a change to the open file while the app runs (today only at startup); answers bound to the version shown | [02](02-outside-changes.md) |
| An implementation candidate for headless editing and file watching (exists in the fork, not published) | [01](01-headless-editing.md), [02](02-outside-changes.md) |
| Grain requirement of the structural check in cut list and DXF; stiffness values for plywood | [03](03-grain-in-statics.md) |
| Drawer runners with real data; bores where the runner is screwed; pulled-out collision; a bridged gap bound to one runner pair | [04](04-drawer-runners.md) |
| Hardware in the assembly steps; order list with article numbers | [04](04-drawer-runners.md); built, see its "Built" section |
| Printable drilling plan per part, all drillings from one place, drillings from joints; which part a screw goes through first | [05](05-drillings-from-joints.md); built (the shop drawings print each part with its drillings) |
| Fasteners as bodies in 3D; can a fastener still be reached at its step | [05](05-drillings-from-joints.md); built (reach as a first version: a free tool path) |
| Link a part to the decision behind it; the "why" on the model for people and machines | [06](06-design-decisions.md) |
| The room as reference: walls, skirting, tiles, sockets, keep-free zones; room values with history; parts that follow a room value | [07](07-room-reference.md); built but for parts that follow a room value (`Project.room`, `utils/roomChecks.ts`) |
| A cutout knows what it is for and what lies behind it | [07](07-room-reference.md), built (`BoardCutout.purpose`, `roomElementId`; [decision 0043](../decisions-log/0043-a-cutout-names-what-it-frees.md)); [08](08-machining.md) |
| Grooves, chamfers, rebates, mitres on the part | [08](08-machining.md); built |
| Entries with provenance and life cycle, typed relations, checks per relation, "not OK yet" in every output, views for people and AI, change propagation | [09](09-design-module.md) |
| Bracing per bay and top plate; a capacity per joint from its fasteners and the timber; design loads as project settings with a source; the assumptions with every result; hand check cases run against the app | [10](10-bracing-joints-loads.md) |
| The criteria for "ready for use" | [ready-for-use.md](ready-for-use.md) |

## Already built

Wishes from the same sources that the code in this repository already does.

| Wish | Where |
|---|---|
| Cutouts and notches in every board, also standing ones; round holes; measured from a chosen reference edge | `src/renderer/src/types/furniture.ts:44-62`, `components/overlays/CutoutEditor.tsx`, `utils/dxf.ts:86-88` |
| One rule for every picture of a part (shop drawing, boring list, edge picker) | `utils/faceDrawing.ts:26`, `services/boring-calc.ts:9-15` |
| 32 mm rows only when shelf pins are planned in the project (but then on every side panel: [W28](../known-defects.md)) | `components/panels/BoringPanel.tsx:97-101` |
| A gap counts as a support only when a glue bed or hardware explains it; else it is shown as air | `services/static-sim.ts:40-46, 69-79`, `data/hardware.ts:229-247` |
| An end face that only touches is no support; it is reported with what would make it one | `services/static-sim.ts:28-39, 592-599`, `services/contactText.ts:35-39` |
| Same statics numbers whatever order the boards are stored in; doubtful results marked, load balance shown | `services/static-sim.ts:353-375, 805, 1203, 1221-1233` |
| **One statics scope for the window, the AI context and outside tools** | `utils/activeParts.ts:46-65` (`staticInputs`), used at `store/useStaticStore.ts:84-86`, `services/chat.ts:161-163` |
| **One report per contact, naming both parts and its kind; a part that moves (by hardware or role) gets its fitting advised, never a screw** (its review points are open, see [known-defects](../known-defects.md#one-report-per-contact-open-review-points)) | `services/static-sim.ts:240-281, 1246-1376`, `services/contactText.ts:17-59`, [decision 0014](../decisions-log/0014-one-report-per-contact.md) |
| A part's own weight from its data sheet (an appliance) | `types/furniture.ts:103-104` (`weightKg`), `services/static-sim.ts:116-118` |
| Fixed part labels, the same in every list and drawing | `utils/partLabel.ts`, `services/partNumbers.ts`, `utils/nesting.ts:203` |
| Part role on every board; cost and cut list grouped by role; the parts drawer groups by assembly, role or material | `types/furniture.ts:23`, `components/panels/CostPanel.tsx:93-105`, `store/useUIStore.ts:177`, `utils/boardGroups.ts` |
| Workspaces for design and assembly; the assembly workspace cannot change the design | `components/layout/WorkspaceSwitcher.tsx`, `store/designLock.ts` |
| Assembly mode with a suggested order and a printable instruction with pictures; earlier steps ghosted, later parts hidden | `utils/assemblySteps.ts:107, 232`, `utils/assemblySnapshots.ts:27`, `components/views3d/Board3D.tsx:80-93` |
| A joint belongs to its two boards, wherever it is stored | `utils/activeParts.ts:32-44` |
| A material or hardware item that is missing stays in the cost list, named as missing (deleting one that parts use: "Replace before delete", below) | `utils/usage.ts` |
| Loading says what it changed in the file; startup asks when the file changed outside | `utils/loadChanges.ts:26`, `components/onboarding/ChangedFileDialog.tsx` |
| Saving through a temporary file, refusing read-only targets with a reason | `src/main/safeWrite.ts:130-156` |
| Number fields keep the typed value; "1.200" is refused as ambiguous | `utils/units.ts:53-60` |
| macOS shortcuts and menu, trackpad gestures | `utils/shortcutKeys.ts`, `src/main/appMenu.ts`, `utils/canvasInput.ts` |
| A marquee no longer selects parts the step view hides | `components/tools/MarqueeSelect.tsx:89-95` |
| A part can be picked out with the X-ray, per part | `components/ui/PartsToggles.tsx:72-75` |
| A removable or elastic bed and a loose lay-in as joint kinds of their own: they press, never pull, brace nothing, hold no end; what rests on a bed is unsure ([S17](../known-defects.md), [decision 0021](../decisions-log/0021-press-only-joints.md)) | `types/furniture.ts` (`JointType` `bed`, `loose`), `services/static-sim.ts` (`PRESS_ONLY`), `components/panels/JointDialog.tsx` |
| Bracing only from joints that hold sideways: never by a part in the panel's own plane ([S18](../known-defects.md)), and only in the direction the joint holds; a groove alone does not brace its host ([decision 0165](../decisions-log/0165-a-joint-braces-only-in-the-direction-it-holds.md)) | `services/static-sim.ts` (`bracesAcross`, `meetingAxis`, `PairJoints.pullsAcross`) |
| Loose and movable supports as their own kind: a shelf on pins (their number sets the points, catalogue pins compared with their capacity, [S6](../known-defects.md)), a shelf laid in loose (joint type `loose`), a drawer on its runner pair ([decision 0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md)); a moving part is advised its fitting, never a screw; a handle alone is a hint ([R04](../known-defects.md#one-report-per-contact-open-review-points)); the sample's loose shelf rests on four pins ([S7](../known-defects.md)) | `services/static-sim.ts` (`pinPositions`, `bindRunners`, `withContacts`), `data/hardware.ts` (`shelfPinCount`), `assets/sample-project.json` |
| Payload only where things are put, and as much as is put there: the payload per shelf by part role, a Payload field per part, placed loads ([S4](../known-defects.md), [decision 0022](../decisions-log/0022-payload-by-part-role.md)) | `services/static-sim.ts` (`takesPayload`, `ownLoads`), `components/overlays/BoardLoadField.tsx` |
| A deflection limit per material and case, with its source, set per part: general span/300, a shelf under load for years span/400, ceramic tiles span/360, stone span/720 (also for what carries stone), or its own span/N ([S27](../known-defects.md), decisions [0023](../decisions-log/0023-stone-deflection-limit.md), [0163](../decisions-log/0163-a-deflection-limit-per-case-set-per-part.md)) | `services/static-calc.ts` (`DEFLECTION_CASES`), `services/static-sim.ts` (`deflectionLimits`), `Board.deflectionLimit`, `components/overlays/BoardLoadField.tsx` (`BoardDeflectionField`) |
| Say why a part has no support (nothing holds it, its load beside its supports, one narrow point, no pressing state), and name the chain of a broken load path and why it ends there ([decision 0164](../decisions-log/0164-a-broken-load-path-names-its-chain-and-why.md)) | `services/static-sim.ts` (`BoardStatic.unsupported`, `loadPath.chain`, `loadPath.why`), `services/contactText.ts` (`unsupportedText`, `loadPathText`) |
| Say what is not checked, in plain words next to the result: the summary, the legend and the AI context ([S3](../known-defects.md)) | i18n `sim.limits`, `sim.limitsShort`; `components/overlays/StaticLegend.tsx`, `components/panels/StaticSummaryPanel.tsx`, `services/chat.ts` |
| A statics view in three levels (does it hold, where does it break, why and what to do), with breadcrumbs and Esc back one level; only what fails is loud ([S30, S31](../known-defects.md), [decision 0082](../decisions-log/0082-the-statics-view-has-three-levels.md)). Not built: the uncertainty of the calculation as a band of its own, and the acceptance look at the largest real model | `utils/staticLevels.ts`, `components/panels/StaticSummaryPanel.tsx`, `components/overlays/StaticOverlay3D.tsx` |
| Surface finish per part or per role, printed in the cut list and the drawings; a glued joint on a face that takes no glue reported (first step of "surface finish, exposure and ageing") | `Board.finish`, `Project.roleFinishes`, `utils/surfaceFinish.ts`, [decision 0136](../decisions-log/0136-a-surface-finish-says-whether-glue-holds.md) |
| An appliance's installation requirements, entered from its manual and checked against the furniture around it: the niche by the appliance's front (also facing +x or −x), free gaps, connection zones (a cut-out over one frees it), fixing sides; each niche size a key dimension the appliance states, judged by the one limits rule and shown where key dimensions are | `Board.installation`, `utils/installation.ts` (`nicheAxes`, `nicheKeyDimensions`), `utils/limits.ts`, decisions [0137](../decisions-log/0137-an-appliance-states-its-installation.md), [0222](../decisions-log/0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md) |
| A key dimension between faces of two parts, with limits, source, compensating part and check step, in 3D, the shop drawings, the step panel and the instruction (stage 1 of "key dimensions and tolerances") | `Project.keyDimensions`, `utils/keyDims.ts`, [decision 0102](../decisions-log/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md) |
| Where a part comes from: stock on hand, bought material, the supplier's cut, after a site survey, bought ready; the order list groups by it | `Board.origin`, `utils/stockForms.ts`, `utils/orderList.ts`, [decision 0135](../decisions-log/0135-where-a-part-comes-from.md) |
| **Bulk edit by a plane:** what lies beyond a plane moves, what crosses it stretches, joints follow, cutouts, machining and stated fasteners keep their reference edges; a preview first, one undo step (the fork's scripts 2 and 28) | `utils/bulkEdit.ts`, store `editByPlane`, `components/modelling/PlaneEditDialog.tsx`, [decision 0150](../decisions-log/0150-a-bulk-edit-by-a-plane-moves-what-lies-beyond-and-stretches-what-crosses.md) |
| **Split a part** with a joint gap, its cutouts, machining, edges, joints, fasteners and key dimensions shared by where they lie (script 31); **notch around a part** with a clearance, open towards a chosen edge or as a hole (script 12, and the second stage of "Can it be put in?"); **joints from contacts**, proposed with a type and fasteners, added only when confirmed (script 8) | `utils/splitPart.ts`, `utils/notchAround.ts`, `utils/jointsFromContacts.ts`; store `splitBoard`, `notchAround`, `addJoints`; `components/modelling/`; [decision 0151](../decisions-log/0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md) |
| **Same function, same material:** parts of one role and size, or visible parts in one plane, that differ in material or thickness are findings; an exception records its reason; the layers of one build-up (face on face over nearly their whole area) are left out and named | `utils/sameMaterial.ts`, `Board.materialReason`, `components/modelling/SameMaterialDialog.tsx`, decisions [0152](../decisions-log/0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md), [0227](../decisions-log/0227-the-layers-of-one-build-up-are-not-compared.md) |
| **Levelling and compensation:** a shim, a foot or a strip marked as taking up a stated tolerance along an axis; a key dimension naming it is judged against it; the step that installs it says compensation is planned there (script 1) | `Board.compensation`, `utils/compensation.ts`, `components/modelling/CompensationStepSection.tsx`, [decision 0153](../decisions-log/0153-compensation-is-stated-on-the-part-that-takes-it-up.md) |
| **Material grades:** a solid wood graded with an EN 338 strength class and its source, which the statics computes with; "unknown" is not checked, never a silent C24 | `Project.materialGrades`, `data/materials.ts` `STRENGTH_CLASSES`, `utils/materialGrades.ts`, [decision 0154](../decisions-log/0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md) |
| **Consumables** estimated from the model into the order list: glue, oil, wax, lacquer, paint and sealer, edge sealant, silicone, screws and nails by the box; guide values said, the project's own rates on request | `Project.consumables`, `utils/consumables.ts`, `utils/orderList.ts`, [decision 0155](../decisions-log/0155-consumables-are-estimated-from-the-model-said-as-guide-values.md) |
| **Design variants compared** side by side — parts, materials, cost, weight, statics, collisions, key dimensions, findings — from two sets of ticked assemblies or another project file; one chosen in one step | `utils/variants.ts`, store `setCountingAssemblies`, `components/modelling/VariantsDialog.tsx`, [decision 0157](../decisions-log/0157-variants-are-compared-as-the-outputs-count-them.md) |
| **Replace before delete:** a material or hardware item in use is moved to another item on every part (ticked or not) with what the project keeps by its id, then deleted; without a replacement it stays | `utils/replaceItem.ts`, `services/confirmRemoval.ts` `askRemoval`, `components/modelling/ReplaceItemDialog.tsx`, [decision 0156](../decisions-log/0156-a-used-item-is-replaced-before-it-is-deleted.md) |
| **Edit cutouts on the part drawing:** in the shop drawings a cutout is dragged on the part's drawing, which shows what the DXF cuts, and its distances from its reference edges typed | `utils/cutoutDrawing.ts`, `components/modelling/CutoutDrawingEditor.tsx`, store `updateCutout`, [decision 0158](../decisions-log/0158-a-cutout-dragged-on-the-part-drawing-keeps-its-reference-edges.md) |
| **Parts that carry nothing:** a plinth facing, a cladding strip or a cover marked on the part is never a support in the statics, by contact or by a joint, takes no payload and is no standing ground against tipping; the part that lies on it says "lies on …, not counted"; its own weight still needs its way to the floor; a thin unmarked facing that something rests on is asked about | `Board.carriesNothing`, `services/static-sim.ts` (`findSupports`, `applyJoints`, `BoardStatic.onIdle`), `utils/carriesNothing.ts`, `components/modelling/PartModellingFields.tsx`, [decision 0220](../decisions-log/0220-a-part-may-say-that-it-carries-nothing.md) |
| **A profile as one part (first step):** plates that are one piece — an angle, a channel, a T, a tube — say so; the app reads the piece's section ("L 30 × 30 × 3") and length, the statics takes its plates as rigidly joined without a joint drawn, and the cut list's rows say that they are one piece | `Board.pieceOf`, `utils/pieces.ts`, `utils/activeParts.ts` `staticInputs`, [decision 0223](../decisions-log/0223-plates-that-are-one-piece-say-so.md) |
| **The gaps there are (stage 2 of "key dimensions and tolerances"):** every pair of parts whose faces face each other up to 10 mm apart, between the visible parts or all, with its size, what lies in it, the sizes there are and the gaps that differ from the most frequent one; a gap taken over as a key dimension; a limit on one side only ("at least 3") (the fork's script 3) | `utils/gapReport.ts`, `KeyDimension.limit`, `utils/limits.ts` `toleranceLimits`, the key dimension panel, [decision 0225](../decisions-log/0225-the-gaps-there-are-are-reported-and-a-limit-may-be-one-sided.md) |
| **Tolerance chains and measured sizes (first steps of stages 3 and 4):** per key dimension the chain of parts that sets it — sizes and positions, found from the parts that touch — judged worst case against the workshop's stated tolerances: it holds, a compensating part takes the excess up, is too small, or is missing (a finding); what each link may be off where no tolerance is stated; which sizes of a part must be held; the parts installed after the compensating part; sizes measured after machining as records beside the design, which the chains take (the fork's scripts 4 and 5) | `utils/toleranceChains.ts`, `Project.tolerances`, `Project.measured`, store `setTolerances`, `setMeasured`, the key dimension panel and the part's card, [decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md) |
| **An appliance's fixing joints:** a fixing side with its part says whether the joint is in the model; missing joints are a finding and are added in one step, screwed, without invented screws (the fork's script 10) | `utils/installation.ts` (`fixingJoints`, `unjoinedFixings`, `FixingCheck.jointId`), `components/overlays/ApplianceInstallationFields.tsx`, [decision 0229](../decisions-log/0229-an-appliances-fixing-sides-ask-for-joints.md) |
| **A finish per face, and cut edges checked:** a part's own finish names the finish of one face where it differs; glue is judged by the face it lies on; the cut edges of a board that came coated (film-faced, melamine) are named until banded or sealed | `SurfaceFinish.faces`, `utils/surfaceFinish.ts` (`faceFinish`, `openCutEdges`), `components/overlays/PartFinishField.tsx`, [decision 0228](../decisions-log/0228-a-face-may-have-its-own-finish-and-cut-edges-of-a-coated-board-are-checked.md) |
| **A test in the real app:** the built Electron app started in a test, keys pressed, opened and saved through the real handlers, a script next to it; the window never shown | `tests/integration/app.spec.ts` (`npm run test:electron`, T1); the macOS menu run as Electron runs it in `tests/e2e/130-menu-once.spec.ts` (E9). Not built: native key presses on macOS |
| **A format version, and files in both directions:** the file names its format; a newer one opens read only and is never saved over; a copy for an older app leaves out, and names, what it does not know; the load report names the version | `src/shared/projectFile.ts` (`FORMAT_VERSION`, `projectFileContent`), `utils/fileFormat.ts` (`FORMAT_FIELDS`, `projectForFormat`), `utils/loadChanges.ts` (`fileFormatLine`), „Für eine ältere App speichern (Format 1)“ in the palette, `scripts/check-project.mjs --write-for` ([decision 0170](../decisions-log/0170-a-project-file-names-its-format.md)). Not built: converting a new value of a known field for an older format; the upstream app as a target |
| **Which file am I in?** The window names the file, its folder and its state (unsaved, read only); a copy is its own file by path and content, not by project id | `hooks/useUnsavedChanges.ts`, `utils/changedFile.ts` `windowTitle`, `src/main/lastFile.ts` ([decision 0019](../decisions-log/0019-the-open-file.md), E24). Not built: the file's date in the window, a copy getting its own project id (no longer needed for telling files apart) |
| **Outside tools learn what the app holds:** the running app writes the held file, its hash, unsaved yes/no and the last save into a state file; a script does not edit over unsaved work | `src/main/appState.ts`, `scripts/lib/appState.mjs`, `scripts/app-state.mjs`, `scripts/edit-project.mjs` (`app-unsaved`, `--even-if-unsaved`) ([decision 0171](../decisions-log/0171-the-running-app-says-what-it-holds.md)) |
| **Start the app with a project file:** the first `.json` argument of the command line (a start script, `npm start -- FILE`, a file the system opens with the app) is opened at startup through the window's guarded open, after the restore and never over unsaved work | `src/main/startFile.ts`, `src/main/index.ts` (`file:start`), `services/projectFile.ts` `openStartFile` ([decision 0221](../decisions-log/0221-the-app-opens-the-file-it-is-started-with.md)). Not built: one running instance that takes the file of a second start (Windows, Linux), a file association |
| **A supported interface for outside evaluations:** the statics and the list of findings of a file as the window computes and words them, by a command and a module; the scope (ticked assemblies or all) and the code version (package version, hash of the sources) in every result; a verdict per part that is ok only when nothing is in doubt; the fields a contract with a version, and a test that breaks when either side changes | `scripts/evaluate-project.mjs` (`evaluateProject`, `INTERFACE`), `tests/unit/evaluate-contract.test.mjs` ([decision 0224](../decisions-log/0224-outside-evaluations-come-through-one-interface-with-a-contract.md)) |
| **Spatial questions for outside scripts:** the parts that count in a region, at a plane, at one plane and not another, by the box around each part, a turned one marked; the scope and the code version named, the fields a contract of their own | `utils/spatialQuery.ts`, `scripts/evaluate-project.mjs` (`queryProject`, `QUERY_INTERFACE`, `--parts`), `tests/unit/evaluate-contract.test.mjs` |
| **Run the tests before a commit:** one local command for typecheck, unit tests, privacy scan, build, end-to-end tests and the real app, a quick mode, an opt-in pre-commit hook; end-to-end tests refuse an old build and name the one they test | `scripts/verify.mjs` (`npm run verify`), `scripts/install-hooks.mjs` (`npm run hooks:install`), `scripts/build-stamp.mjs`, `tests/build-fresh.ts` ([testing](../dev/testing.md#before-a-commit), T8, T9). No CI, on purpose: a local tool |
| **Cross-checks of all outputs, and an impact report per change:** cut list, sheet layout, bar plan, order list, DXF and drilling list against each other (the same parts, sizes and counts); before and after a change, which outputs and which checks change | `utils/outputCrossCheck.ts`, `utils/impactReport.ts`, the file checks dialog in the palette, `scripts/check-project.mjs` ([decision 0172](../decisions-log/0172-the-outputs-are-checked-against-each-other.md)). Not built: the shop drawings, the plan set and the instruction compared; a run on a copy of a large real model with every difference explained; one test per question ("where is this cutout") across every consumer |
| **A trust map per function and code version:** a light per function (reliable, with care, not reliable) from its tests and known defects, tied to a hash of its sources, readable by a tool | `scripts/trust-map.mjs` (`--json`, `--check`), [dev/trust-map.md](../dev/trust-map.md) ([decision 0173](../decisions-log/0173-a-trust-map-per-function-and-code-version.md)). Not built: a finding of the app naming its line of the map |
| A missing item in the cost list says what is missing, on which parts and how to fix it; an unpriced material reads "No price" in print and CSV (W25) | `components/panels/CostPanel.tsx`, `utils/usage.ts` |
| **One list of findings for all checks** (statics, stability, collisions and those not judged, room, drilling notes, machining, cut-outs, glue, putting in, reach, build state, key dimensions, installation, design entries, release, the cross-checks of the outputs): severity, parts, a short reason in the check's words, a jump to the part and to the check's view; filters by check, severity and part; next and previous; one HUD light; a check not worked out is said as pending | `utils/findings.ts`, `components/findings/` ([decision 0180](../decisions-log/0180-one-list-of-findings.md)) |
| **One colour, one meaning:** one palette of states (critical, warning, unknown, not checked, ok grey, draft, released) in the HUD lights, the 3D overlays, the card's check lines, the layout, the assembly workspace, the findings list, the release mark on screen and paper; guarded, with the views still to move listed | `utils/stateColors.ts`, `index.css` `--color-state-*`, `tests/unit/state-colors.test.mjs` ([decision 0181](../decisions-log/0181-one-colour-per-state.md)) |
| Every workshop output is a draft until released; a release that no longer holds names what changed; readable by scripts; the binder, the plan set and the drawings carry the same mark | `utils/release.ts` `releaseState`, `utils/releaseText.ts` `releaseMarkOf`, `components/release/` (decisions [0080](../decisions-log/0080-outputs-are-a-draft-until-released.md), [0081](../decisions-log/0081-releasing-is-a-design-change.md), [0104](../decisions-log/0104-one-binder-and-one-release-function-for-every-workshop-document.md)) |
| Plan sets from the model with dimension chains, printed sets as revisions with what changed since; headless | `utils/planSet.ts`, `utils/planSetLog.ts`, `scripts/export-documents.mjs --only planSet` (decisions [0103](../decisions-log/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md), [0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md)) |
| An order list from one model state: hardware by article number with accessories, sheets, bars, pieces, m², a supplier's cut, survey parts, stock on hand apart | `utils/orderList.ts`, `components/panels/OrderListPanel.tsx` (decisions [0053](../decisions-log/0053-the-order-list-counts-what-the-plan-uses.md), [0134](../decisions-log/0134-each-material-says-how-it-is-bought.md), [0135](../decisions-log/0135-where-a-part-comes-from.md)) |
| The workshop binder: one print with the same labels throughout, also without the window and as PDF | `utils/binder.ts`, `components/panels/BinderPanel.tsx`, `scripts/export-documents.mjs` (decisions [0104](../decisions-log/0104-one-binder-and-one-release-function-for-every-workshop-document.md), [0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md)) |
| **A manufacturing workspace** beside design and assembly: the outputs (cut list and bar plan, sheet layout, drilling list and diagrams, shop drawings, DXF, order list, binder, plan set, key dimensions), the release gate, the cross-checks of the outputs, the findings for the workshop; the design read only | `components/manufacturing/ManufacturingWorkspace.tsx`, `store/useUIStore.ts` `WORKSPACES`, `designLockedIn` ([decision 0182](../decisions-log/0182-a-manufacturing-workspace-reads-the-design.md)) |
| **Workshop help with experience knowledge, as a framework:** a tip per kind of step or per part with a statement, a reason, a named public source and its kind, in three tiers (short line, hint, the whole tip); five tips with their sources | `utils/workshopTips.ts`, `components/panels/WorkshopTips.tsx`, words under `tips` in `i18n/` ([decision 0185](../decisions-log/0185-workshop-tips-carry-their-source.md)) |
| **The assembly workspace in three levels:** the overview of every step with its marks, the step, the hand move of one fastener line or one part with its picture and check; a hold point where a step cannot be undone (check list, two people, temporary support, what if it does not fit) | `utils/assemblyLevels.ts`, `components/panels/AssemblyLevels.tsx`, `components/panels/AssemblyModePanel.tsx` ([decision 0183](../decisions-log/0183-the-assembly-workspace-has-three-levels.md)) |
| The suggested order bottom-up along what carries what; split, merge, suggest from the shown step | `utils/assemblySteps.ts` `supportGraph`, `suggestSteps`, `splitStep`, `mergeWithNext` ([decision 0140](../decisions-log/0140-the-suggested-order-follows-what-carries-what.md)) |
| Every step checked as built (temporary support, a partial piece that tips, a load path not closed yet), with its check list and crew; a large substructure suggested bay by bay | `utils/buildStates.ts`, `utils/assemblySteps.ts` `substructureBays` ([decision 0093](../decisions-log/0093-each-step-is-checked-as-built.md)) |
| Every part of every step must come in along a straight way past what is installed before; the order within a step is said | `utils/insertionPaths.ts` ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md)) |
| **A view per step** for the pictures of the printed instruction and the binder | `AssemblyStep.view`, `utils/stepView.ts`, `utils/assemblySnapshots.ts`, `utils/assemblyLinePictures.ts` ([decision 0184](../decisions-log/0184-a-step-may-choose-its-picture-view.md)) |
| An empty step shows the parts not planned yet, to be picked (E30) | `utils/assemblySteps.ts` `boardStepState`, `stepHiddenIds` ([decision 0186](../decisions-log/0186-an-empty-step-shows-the-parts-not-planned.md)) |
| **A bracket's own screws split as stated, and a bracket across a gap drilled:** how many of the pieces fixed into each part go into part A, the rest into part B; screws of two sizes as two rows; a bracket whose leg reaches over a gap between the two parts drilled where the leg lies on each, said in the drilling list; a leg that does not reach said, not drilled (from use on a real project) | `Fastener.intoA`, `utils/drillings.ts` `jointDrillings`, `bridgedGap`, `utils/drillingBodies.ts`, `components/panels/JointDialog.tsx` ([decision 0200](../decisions-log/0200-a-bracket-states-its-split-and-reaches-over-a-gap.md)) |
| **The plan set shows the room:** the walls and the floor beside the piece, sockets, connections and the other room elements as outlines over the parts, dimensions running from the room corner to the piece and to each element, each with how its value is known (measured, computed, from a photo, estimated, assumed, to check); an element with an open value named, not drawn; a printed set says when the room changed (from use on a real project; of "Plan sets from the model": how each dimension is known, for the dimensions from the room) | `utils/planSetRoom.ts`, `utils/planSet.ts`, `utils/planSetLog.ts` `roomHash` ([decision 0201](../decisions-log/0201-the-plan-set-shows-the-room-and-dimensions-from-its-corner.md)) |
| **Raw and finished sizes for bar stock:** a planing allowance on the section and an allowance in length per piece, per material, stored in the project; the bar plan cuts the rough lengths, the order list orders the raw section and names the finished one | `StockForm.allowanceMm`, `lengthAllowanceMm`, `utils/barCutting.ts` `planBars`, `utils/orderList.ts`, `components/panels/StockFormFields.tsx` ([decision 0202](../decisions-log/0202-bars-bought-rough-and-a-list-that-names-its-model.md)) |
| **An order list states its model version:** the print and the CSV name the fingerprint a release of that state would keep | `utils/orderList.ts` `OrderList.model`, `utils/orderListDocument.ts` `orderModelLine` ([decision 0202](../decisions-log/0202-bars-bought-rough-and-a-list-that-names-its-model.md)) |
| **Stock on hand of a material the supplier cuts** is not ordered: listed with the stock on hand at its finished size, its cutting said (W29, from use on a real project) | `utils/stockForms.ts` `partSupply`, `utils/orderList.ts` (note `stockCut`) |
| **Can it be put in? (first stage):** a part that passes through a cutout closed all round — the part with the hole goes on only along the part in it, and only while nothing closes that way; said per step as blocked, with the step that closed it | `utils/insertionPaths.ts` ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md)), pinned in `tests/unit/closed-cutout-insertion.test.mjs` |
| **Stock on hand as quantities:** whole sheets, whole bars or m² of a material stated in the project and set against what the plan needs; the parts marked as from stock take from it first, the bought line orders the rest and says its need; more marked as from stock than is on hand is said, not ordered | `Project.stockOnHand`, `utils/stockForms.ts` `cleanStockOnHand`, `stockKey`, `utils/orderList.ts`, `components/panels/StockOnHandFields.tsx` ([decision 0203](../decisions-log/0203-stock-on-hand-is-a-quantity-set-against-the-need.md)) |
| **A state per order line, and one-off material:** every line of the order list says whether it is ready to order or what it waits for (a site survey, parts in no count, an item not known, stock that is short, an entry of the design module on one of its parts), an estimate, or unknown; a stock form marked one-off says on its order line, its sheets and its bars that the material cannot be bought again | `utils/orderList.ts` `lineState`, `StockForm.oneOff`, `utils/nesting.ts`, `utils/barCutting.ts` ([decision 0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md)) |
| **A planing allowance for boards cut from glued sheets:** a sheet form states an allowance on the thickness and per part; the layout lays the rough parts out and says so, the order list orders the raw thickness and names the finished one | `StockForm.allowanceMm`, `lengthAllowanceMm` on a sheet, `utils/nesting.ts`, `utils/nestingDocument.ts` `sheetGroupNotes`, `utils/orderList.ts` ([decision 0205](../decisions-log/0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md)) |
| **Can it be put in? Without assembly steps:** the suggested order is asked, and a part that cannot go in along it is a warning in the list of findings | `utils/insertionSuggested.ts`, `utils/findings.ts` ([decision 0206](../decisions-log/0206-without-planned-steps-the-suggested-order-is-asked.md)) |
| **A part sheet:** one part per page at a larger scale, with its drawing, drillings, machining and key dimensions; the export command's file per part | `utils/binderDrawings.ts` `partDrawingsSection` (`DrawingContext.sheets`), `components/panels/ShopDrawingsPanel.tsx` ([decision 0207](../decisions-log/0207-one-part-drawn-alone-is-its-part-sheet.md)) |
| **The model coloured by role:** the 3D view in the colours of the part roles, parts without a role in red; a view only | `store/useUIStore.ts` `colorByRole`, `utils/boardGroups.ts` `roleColorOf`, `components/views3d/Board3D.tsx`, `components/manufacturing/ManufacturingWorkspace.tsx` ([decision 0208](../decisions-log/0208-the-model-may-be-coloured-by-role.md)) |
| **The order list names a graded timber's class and source, only what is really missing, and wood glue for wood only** (W31–W33, from use on a real project) | `utils/orderList.ts` (`OrderLine.grade`, `OrderList.notListed`), `utils/consumables.ts` (`WOOD_BASED`, `gluedOtherwise`) |
| **The list of findings as a workshop document:** the export set's kind `findings`, every check worked out, with the release mark, the same bytes from the window and the command (W34, from use on a real project) | `utils/findingsDocument.ts`, `utils/documentSet.ts`, `scripts/export-documents.mjs` |
| **The suggested order reads the reach of the tool:** a part in the tool's path of a fastener goes in after the joint is made, where an order can do that without installing a part before what carries it; the check and the suggestion read one geometry; what no order can put right stays reported | `utils/toolPath.ts` (`toolBlocks`, `reachBlocks`), `utils/assemblySteps.ts` `reachOrder`, `suggestSteps` ([decision 0210](../decisions-log/0210-the-suggested-order-reads-the-reach-of-the-tool.md)) |
| **A step says what it builds on and what follows:** the earlier steps whose parts are joined in it, the parts only placed until a later step joins them, the temporary support that can go after it; in the step panel, the instruction and the binder | `utils/buildStates.ts` `stepChecks` (`earlier`, `placed`, `propFree`), `utils/assemblyInstructions.ts` `checkLines` ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)) |
| **The way a part comes in**, per part of every step, in words and as an arrow in the step's picture (3D and line pictures from one computation); the picture of a hand move with its part's arrow | `utils/insertionPaths.ts` `wayIn`, `utils/insertionArrows.ts`, `utils/assemblyInstructions.ts` `insertionWayLines` ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)) |
| **A finding's state, and a part's findings:** open, seen, accepted with a reason, resolved; a note changes no check, holds while the finding is the same (severity, parts, number, step) and is kept in the project; the light counts what is not accepted; the properties card shows the selected part's findings and opens the list for it; keys that name what a finding is about | `utils/findingNotes.ts`, `Project.findingNotes`, store `setFindingNote`, `components/findings/PartFindingsSection.tsx`, `FindingsPanel.tsx` ([decision 0211](../decisions-log/0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)) |
| **The suggested order reads the insertion check and tipping:** a part that could not be put in at its step goes in before the parts that close one of its ways, where those can wait; where several groups can go in, one after which what stands does not tip goes first; a change is taken only when it leaves fewer such findings; a suggested step's title says how its joints are made | `utils/insertionWays.ts` `insertionOf`, `utils/assemblySteps.ts` (`insertionOrder`, `builtStatics`, `joiningOf`, `suggestSteps`) ([decision 0214](../decisions-log/0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)) |
| **The fixed form of a step:** before, do, check, after — the same lines in that order in the step panel, the printed instruction and the binder, every line of the check list in exactly one phase | `utils/assemblyInstructions.ts` (`stepForm`, `phaseLines`, `stepChecksHtml`), `components/panels/AssemblyModePanel.tsx` ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)) |
| **More steps that cannot be undone, and a printed hold point:** a slab of stone or glass set, a part made to measure after a site survey, as well as glue; why, what to do before, who, what to check, what if it does not fit, in the window and on paper. **Where there is play:** parts whose joints only press, parts that take up a tolerance | `utils/buildStates.ts` `stepChecks` (`brittle`, `toMeasure`, `play`, `adjust`), `utils/assemblyInstructions.ts` `holdPoint`, `utils/assemblyLevels.ts` `IRREVERSIBLE` ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)) |
| **A step's picture marks a fastener out of reach** where it goes in and shows the hidden edges of the step's parts dashed, in the 3D and the line pictures from one computation; **a map of the step** in the step panel (the whole piece grey, the step's parts in colour) | `utils/stepPictureMarks.ts`, `utils/toolPath.ts` `toolEntry`, `utils/assemblyLinePictures.ts` `stepMapSvg`, `utils/assemblySnapshots.ts` ([decision 0217](../decisions-log/0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md)) |
| **A finding's certainty apart from its severity** (decided, unsure, open), said beside the severity and as a filter; **the number on hover:** while the list is open, a part in the 3D view shows its findings with the number each is about | `utils/findings.ts` (`Certainty`, `findingValueText`), `components/findings/FindingHover3D.tsx` ([decision 0216](../decisions-log/0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)) |
| **One key for how a value is known** (known, estimated, open) in the palette's colours, said in the room list; the room list, the drawer calculators and the release gate take their colours from the palette | `utils/stateColors.ts` (`knownKind`, `KNOWN_STATE`), `components/ui/KnownKey.tsx` ([decision 0218](../decisions-log/0218-how-a-value-is-known-has-one-key.md)) |

## Open ideas

### Modelling

What waves 1 to 6 built of this section is in "Already built" above; what is left of each item is here. What was judged not to fit [what the app is for](../intent.md) is under "Not planned" at the end of the section.

**Surface finish, exposure and ageing per part: what is left.**
Built (see "Already built"): a finish per part or role and per face, glue judged by the face it lies on, and the cut edges of a board that came coated named until banded or sealed. Still open: a finish per edge; grooves and rebates as cut surfaces of a coated board; the consumables estimated per face (both faces are taken with the part's finish). The second step, rating a material against what it faces, is under "Not planned".
Source: wish list; the fork's working notes.

**Installation requirements of appliances: what is left.**
Built (see "Already built"): the requirements entered and checked, the niche by the appliance's front, a connection zone freed by a cut-out, each niche size as a key dimension under one limits rule, and the joints the fixing sides ask for, said as missing and added in one step (the fork's script 10). Still open:
- **The room's walls as niche sides.** A niche beside a wall has no part on that side and reads "not known"; the room's finished surface would close it, with the wall's status and tolerance handed on (unknown where a value is open). A key dimension's end is a part's face today, so a wall as an end needs a second kind of end.
- **The screws stated with the fixing side** (diameter, length, number, the hole pattern from the manual), so that a generated joint comes complete; today it has no fasteners, and the drilling list and the statics say so.
- **Gaps, connection zones and fixing sides at the assembly step and in the workshop documents** (today in the card and the list of findings).
Size: S each.
Source: wish list; a story drafted in the fork.

**Parts that carry nothing: what is left.**
The mark on the part, its reading in the statics (never a support, no payload, no standing ground; its own weight still needs its way to the floor) and the guess for a thin facing are built (see "Already built"). Still open: the mark per direction (a facing that carries nothing downward but braces sideways), and the question asked at the part in 3D (today it is in the list of findings).
Source: wish list; a story drafted in the fork.

**A profile as one part: what is left.**
Plates can say that they are one piece, with its section read from them and the statics taking them as rigid (see "Already built"). Still open:
- **One row, one order line.** The cut list, the bar plan, the sheet layout, the cost and the order list count each plate; they must list the piece once, with its length and its section ("L 30 × 30 × 3"), and order bars of that section. They read `utils/pieces.ts`.
- **The piece as a whole:** its weight as one number, a drawing of its section with the drillings of its legs, its own stock form (a bar of the section).
- **Its bending as one profile** in the statics (each plate is computed alone today, the safe side).
Today: `Board.pieceOf` names the main plate; every list reads the plates as parts and the cut list's rows say "one piece with …" (`utils/cutListDocument.ts`).
Size: M for the lists, L for the statics.
Source: use on a real project.

**Key dimensions and tolerances: what is left of stages 2 to 4.**
Built (see "Already built"): stage 1; the gaps there are and a limit on one side only (stage 2); the tolerance chain of each key dimension, worst case, with its compensating part (stage 3, first step); measured sizes as records the chains take (stage 4, first step). Still open:
- **Stage 2:** a gap along a part turned at an angle; the gap report in a workshop document and for a script.
- **Stage 3:**
  - a tolerance per part or per link (today one per kind for the whole project: cut size, thickness, position);
  - a chain through a joint whose parts do not touch (hardware across a gap) and through the room (a dimension from the floor or a wall: today "no chain");
  - several chains of equal length side by side — the bottom, the top and a shelf all set a clear width, and must agree (today the first is taken);
  - the chains at the assembly step and in the workshop documents: that the compensating part is fitted last, and that the chains of the item above end at it (`ToleranceChain.order` names the parts installed after it; the assembly side reads it);
  - the sizes that must be held, printed in the cut list (`chainSizes`; today in the part's card).
- **Stage 4:** the positions themselves measured (a drilling's place); measured sizes in the collision check and the gap report; entering them in the manufacturing workspace (today in the design workspace, where the part's card is).

Angles, twist and statistics stay out; they remain check steps in assembly.
Today: `utils/toleranceChains.ts` finds a chain from the parts that touch, square to the room, and takes the first cheapest one; a position link stands for a drilling or marking without reading the drilling plan ([05](05-drillings-from-joints.md)).
Size: the open parts of stage 3 L.
Source: wish list; the fork's check scripts.

**Where a part comes from: what is left.**
Built (see "Already built"). Still open: the workshop help and the assembly do not read it; stock on hand as quantities set against the need.
Source: wish list.

**Material grades and consumables: what is left.**
Timber strength classes with the source of the grading, "unknown" not checked, and consumables estimated into the order list are built (see "Already built"). Still open:
- **Other grades:** a veneer quality class, a bond class.
- **Fasteners:** a fastener's material and head are read from the file and printed (aluminium is among the materials since), but the joint dialog sets neither: steel and countersunk unless a script says otherwise.
- **Consumables as items:** a consumable with its own article number and price (today estimated without a price).
Source: fork review.

**Change a cross-section.**
Change the section of all parts of one kind, with fixed faces staying where they are and neighbours following, and report the conflicts (the other half of "bulk edits by a plane"; stretching by a plane is built, see "Already built").
Today: formulas tie a part's size to parameters (`utils/boardFormulas.ts`), but there is no formula for a position.
Size: M.
Source: the fork's check scripts (script 6).

**Design variants: what is left.**
Two variants compared side by side, and choosing one, are built (see "Already built"). Still open:
- **"What if" checks**, such as swapping two shelves: what they would hit, rest on and be joined to (the fork's script 16).
Named variants with their reasons, and a variant's context coming along, are under "Not planned".
Source: the fork's requirement notes; the fork's check scripts.

**Not planned.**
- **A material rated against what it faces** (heat, water, wear, stains, smells) **and how it ages:** none of the app's four questions, and it would need material knowledge the app cannot give a source for. A need such as "takes water here" is a requirement in the design entries, with its source and a criterion the app checks.
- **Quality groups** (the pieces of one cross-section sorted by quality, the best to the places that show): which piece of stock goes where is decided at the stack with the wood in hand. The model states what a part needs — its material, its grade, its role — and the cut list groups by them; it does not hold single pieces of stock ([intent](../intent.md): boards, bars, sheets and slabs of a plan, not an inventory).
- **Named variants with the rejected ones and their reasons:** a rejected alternative and why is a decision, and decisions live in the entries file beside the project, not a second time in the model ([intent](../intent.md), "Where the reasons live"). The model compares what is drawn.
- **A variant's context coming along when it is chosen** (validity, affected parts, open decisions): entries point at parts by id and stay with them; what a change touches is the design module's change propagation ([09](09-design-module.md)), not a property of a variant.

### Statics

**Check the joints.**
Now in [spec 10](10-bracing-joints-loads.md) ("Joints": a capacity per joint from the fastener data and the timber, compared with the force in it; how many screws grip, end grain and a panel edge belong to that capacity). Built before and not part of it: the drilling list says when a screw is too short to reach the second part or would come out of it ([05](05-drillings-from-joints.md), [decision 0130](../decisions-log/0130-a-bracket-screw-goes-into-one-part.md)), and glue on a surface that takes none is reported ([decision 0136](../decisions-log/0136-a-surface-finish-says-whether-glue-holds.md)).
Source: wish list; the fork's check scripts.

**Contact reports with a proof status.**
A review in the fork drafted a fuller form of the contact reports. Per contact it answers four separate questions:
- **Geometry:** where the two parts touch.
- **Function:** rest, seal, movable, removable, fix or brace.
- **Load transfer:** compression only, unless proven.
- **Proof status:** proven, conditional, open or contradicted.

How it works:
- A remedy is offered only when it fits the function. "Fits by size" is a candidate, never advice.
- Each report is keyed by model version, the id pair, the contact region and the load state.
- Each report is tied to a state: finished, part-assembled, drawer open, shelf removed, service.
- Norms named: DIN EN 14749, EN 16122, DIN 68874.

Today: **the proof status is built** ([decision 0162](../decisions-log/0162-each-support-says-how-its-capacity-is-known.md)): every support a part hands load to says how its capacity is known: proven (compared with an entered capacity: catalogue shelf pins, a runner pair, wall fixings), exceeded, assumed (the floor as rigid, a resting contact, a joint or a groove: their strength is not checked) or not known (a fitting without a capacity) (`services/static-sim.ts` `BoardStatic.carriedBy`, words `services/contactText.ts` `carriedByLines`, level 3 of the summary, the AI context). The contact reports have five kinds, and the advice comes from a test run per board ([R01](../known-defects.md#one-report-per-contact-open-review-points), [decision 0026](../decisions-log/0026-load-path-and-contacts-per-board.md)). Still open: the function of a contact (rest, seal, movable, removable, fix, brace), keys per model version and load state, the states (part-assembled, drawer open, shelf removed, service), and the norms named.
Size: L.
Source: fork review.

**Solve the whole structure at once.**
Two stages: first the forces of the whole piece together, with every board a rigid body, contacts that only push, and joints that hold both ways; then each board's finite-element check with those forces. That would remove the load lost in loops ([S2](../known-defects.md)) and the false alarm of S14. The fork built a prototype. It put the whole weight on the floor and matched the app exactly on a simple, determinate shelf, but was never checked a second time, and it is not in this repository.
Today: not built, by decision ([0166](../decisions-log/0166-the-whole-structure-is-not-solved-at-once-yet.md)): loops are closed by repeated passes and the balance closes on 400 random models ([decision 0025](../decisions-log/0025-loops-are-closed.md), [0122](../decisions-log/0122-a-pull-is-handed-on-only-where-it-is-held.md)), and the S14 alarm was one post's grid, fixed ([decision 0168](../decisions-log/0168-a-narrow-load-is-read-as-it-spreads.md)). Rigid bodies on springs would not tell how an indeterminate frame splits its load; that needs a 3D frame or shell model of the piece, joint stiffnesses with a source (EN 1995-1-1 K_ser for dowel-type fasteners; none for glue lines, grooves, fittings), three-dimensional contacts that only push and a sparse solver, then the per-part check fed with those forces. Every part is still solved alone on rigid supports (`services/static-sim.ts` `solveMember`).
Size: L.
Source: fork review; the fork's working notes.

**Stability at a glance.**
Show the total weight, the centre of gravity and the tipping edge of a free-standing piece, with and without an outside load, and with the heaviest drawer or door open. Also check sliding.
Today: built in part ([decision 0092](../decisions-log/0092-stability-of-a-free-standing-piece.md)): per free-standing piece its weight, centre of gravity, footprint and a safety factor per direction against a stated outside load, with wall fixings ([decision 0091](../decisions-log/0091-a-wall-carries-only-through-a-wall-fixing.md)) counted against tipping (`utils/stability.ts`). Still open: the heaviest drawer or door open (open states are not in the model), sliding, tipping over a corner. The outside load as a project setting with a source is in [spec 10](10-bracing-joints-loads.md) ("Tipping", "Loads").
Source: wish list; fork review.

**Racking.**
Now in [spec 10](10-bracing-joints-loads.md) ("Bracing": per connected top plate, the walls that brace it counted with their direction). The first indicator of [decision 0094](../decisions-log/0094-racking-is-braced-or-not-checked.md) stays until then; where it answers too kindly is [S40](../known-defects.md).
Source: wish list.

**Checks per build state.**
- **After each assembly step:** does what stands so far stand on its own, and can the parts of this step still be put in (from the front, the side or above)?
- **"Load-bearing only after screwing" becomes "load-bearing only after a proven support; do not load before".**
- **Service and removal states** are states of their own, not the finished one.
Today: built in part ([decision 0093](../decisions-log/0093-each-step-is-checked-as-built.md)): every step is computed as built with the parts installed so far, and a part without support that the finished piece carries, a load path the finished piece closes only, and a partial piece that tips on its own are named with the temporary support they need (`utils/buildStates.ts`), in the panel and in print. Whether the parts of a step can still be put in, along a straight way from the front, above, the left, the right or the back past what is installed before, is built since ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md), `utils/insertionPaths.ts`), and a design entry can be checked at the step it names ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)). "Do not load before" is built: a part things are put on that is not yet carried as in the finished piece is named with the step after which it may be loaded ([decision 0167](../decisions-log/0167-load-bearing-only-once-carried-as-finished.md), `BuildState.noLoadYet`). Still open: service and removal states.
Size: L. Fastener reach at a step is in [05](05-drillings-from-joints.md).
Source: wish list; fork review.

### Manufacturing output

**Plan sets from the model** (story `esany/Abrichten#9`).
- **One command, in the app and headless,** makes floor plan, sections and elevations with dimension chains.
- **The title block** names the date, the file's checksum and the decisions used. Each run writes a line to a change log, and the app lists sheets that are behind the model, with a diff.
- **Every dimension shows how its value is known:** measured, read from a photo, calculated or open. Parts that rest on an uncertain value are marked.
- **Line rules:** edges in the material's dark tone, hidden edges dashed, labels thinner, red only for open items.
- **Model or proposal.** A sheet says whether it shows the model or an undecided proposal.

The fork produces such sheets outside the app, with a generator that mixes model data with parts and labels written into its code, which went stale.
Today: **a first version is built** ([decision 0103](../decisions-log/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)): the "Plan set" panel draws the parts that count from the front, the right and above, and sections across a chosen plane, with dimension chains (overall, per bay, per part), as SVG in the app and in the workshop binder. Edges in the material's dark tone, hidden edges dashed, labels thin, red only for the draft mark. Every printed set is a revision in the project (`Project.planSets`) with its date, the model's fingerprint and what changed since the last set; the panel shows the changes before printing (`utils/planSet.ts`, `utils/planSetLog.ts`). **The headless command is built:** `scripts/export-documents.mjs --only planSet` writes the set as the window prints it, with the last printed revision while the model is unchanged since, else the next one marked "not printed"; it records no revision ([decision 0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md)). **The room is on the sheets** ([decision 0201](../decisions-log/0201-the-plan-set-shows-the-room-and-dimensions-from-its-corner.md)): walls and floor beside the piece, room elements as outlines, dimensions from the room corner, each dimension from the room with how its value is known, an open value named instead of drawn, "room changed" in the next set's line. Still open:
- how the dimensions *of the parts* are known: a part whose place or size rests on an uncertain room value is not marked. It waits for parts that follow a room value ([07](07-room-reference.md)): until then no part's size is known to rest on one, and a mark would be a guess;
- the decisions used, in the title block, and a sheet that says it shows a proposal, not the model. Both need the design module to hand the outputs one more thing beside the check list and "not OK yet" of `utils/partNotes`: per part the entries that name it with their status (decided, proposed). With it the title block lists the decided entries of the sheet's parts, and a sheet with a part whose entry is only proposed says for which parts it shows a proposal. The reader stays the module's own (`design/designOutputs.ts`); the plan set would read the new type, as the order list reads the part notes for its lines' state ([decision 0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md));
- the file's own checksum in the title block (the export command's manifest has it, the sheet has the model's fingerprint). The sheet may name it only where what is drawn is the file's content: the command always, the window only while nothing is unsaved. The window's print and the command's file are compared byte for byte today with a window that holds no file, so that test needs a held file first;
- of the room: keep-free zones and tolerances on the sheet (`utils/roomModel.ts` `keepFreeBoxes`, `toleranceOf` have them; `utils/planSetRoom.ts` draws the elements only), the wall the sheet looks at.

Size: M (the views, the revisions and the room built).
Source: `esany/Abrichten#9`; the fork's working notes.

**Outputs carry their limits and never look released.**
- **Draft by default.** Every list, drawing and export says that it is a design output, not a released manufacturing document, until the designer releases it.
- **Release per part or per list.** A release freezes the state for cutting, and a released part that changes afterwards gives a warning.
- **Check state per line.** Every line of a list says whether it is backed by a check or not checked, and names what it rests on.
- **Readable by machines.** The marks can be read by a script, because the app's main reader may be a script or an AI assistant that must know what holds and what does not.
Built ([decisions 0080](../decisions-log/0080-outputs-are-a-draft-until-released.md), [0081](../decisions-log/0081-releasing-is-a-design-change.md)): **draft by default** on every workshop output (cut list, sheet layout, drilling list, shop drawings, DXF, order list; screen, print, CSV, SVG) until the designer releases them with a question; the release keeps a fingerprint of the parts that count (`Project.release`), and after any change the outputs say it no longer holds and name what changed — **a released part that changes gives the warning**, on every output. **Readable by machines:** `utils/release.ts` `releaseState(project)`, and `setReleased` on the fixed list of `scripts/edit-project.mjs`. **The check state per line** is built for the order list ([decision 0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md)): ready to order, open with what the line waits for, an estimate, or unknown, in a column of its own on the screen, in the print and in the CSV. The cut list and the shop drawings carry the design module's check list per part ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)) and no state of their own; the findings of the checks per part are in the list of findings, which is a document of the export set now. Not built: a release per part or per list (a question for the owner, below); a state per line of the cut list and the drilling list from the list of findings.
Built for the workshop documents ([decision 0104](../decisions-log/0104-one-binder-and-one-release-function-for-every-workshop-document.md)): the workshop binder, the plan set and the shop drawings carry the same mark from the project's release state on every page and in every title block (`utils/releaseText.ts` `releaseMarkOf`); the binder's cover and the plan set also name the model's fingerprint of the plan sets. A release also holds the key dimensions and wall fixings; a printed plan set does not void it ([decision 0085](../decisions-log/0085-what-else-a-release-holds.md)).
**A release per part or per list: a decision for the owner.** Today there is one release for all workshop outputs. It stores a hash per part and per joint (`Project.release`), so after a change it names the parts that changed, but it is void as a whole, and every document reads "draft" again until the designer releases again. The question is whether a release should keep holding for what did not change, and whether the designer should be able to release in stages. The options:
1. **Keep the one release** (today). Any change voids it; the mark names what changed. It can never show a false "released". The cost: after a small change the documents of the parts that did not change read "draft" too.
2. **Per part, derived.** One act of releasing, as today. While the release is void, each part says whether it still is as released: the rows of the cut list and the part drawings of unchanged parts keep "released, unchanged since", the changed and the new ones say so, and the document as a whole says for how many parts the release no longer holds. No new data and no new act. To settle first: what "unchanged" covers for a part (its own fields, also its joints, whose drillings and grooves it carries, and its hardware), and that lists which depend on all parts together (the sheet layout, the bar plan, the order quantities) stay void as a whole.
3. **Per part, chosen.** The designer releases some parts first (the frame before the fronts), and the rest later. Every output then mixes released and draft rows, an order line is ready only when all its parts are released, and each document needs a rule for its mark as a whole. This is releasing in stages, close to the order waves and gates that are not planned because they run a project ([intent](../intent.md)).
4. **Per list.** The order list, the cut list and the drilling list are released on their own, each with a fingerprint over what it reads. It lets someone order hardware before the cut list is final. It needs a definition per list of what it reads (the order list also reads the sheet size and the bar length, which the project does not hold), several release states on the screen, and an answer to a false OK between lists: sheets ordered from a layout whose parts change afterwards.

Measured against the app's rules (never a false OK; a wrong OK is worse than a missing feature; not a tool for running a project), option 2 is the next step that is useful on its own, if any step is wanted; options 3 and 4 only if staged cutting or ordering is wanted at all. To decide: (a) should a release keep holding for parts that did not change, (b) is a release in stages wanted, (c) if per list, for which lists. Nothing of it is built.

Size: M.
Source: the fork's requirement notes (criteria A04 and A11 in [ready-for-use.md](ready-for-use.md)).

**Order list with raw and finished sizes, and order readiness.**
- **From the plan to what must be bought:**
  - per material, the stock length or sheet format and the planing allowance, stored in the project;
  - pieces and sheets with waste, and stock on hand set against the need;
  - parts the supplier cuts, listed with finished sizes;
  - a separate group for parts ordered after a site survey;
  - orders in waves.
- **The bar plan becomes an order quantity:** quality groups kept apart, pieces ripped from wider stock, an allowance per piece.
- **A line is ready to order** when kind, quantity and size depend on no open value that the assembly check, a site survey or an open decision could still change.
- **A list states its model version** and turns invalid after any change. It is complete both ways, and holds no duplicates and no appliances as sheet stock.
- **One-off lines.** A line says whether its material can be bought again, with lead time, or is one-off. One-off lines wait for the last gate.
- **The fork's draft gates:**
  1. bought parts;
  2. sheet cutting after a checked assembly;
  3. made-to-measure after measuring on the standing frame.
Today:
- One stock bar length for all materials, kept only while the panel is open (`utils/barCutting.ts:24`, `components/panels/CuttingList.tsx:109`) — now the default for materials that state no bar length of their own.
- One sheet format, also panel state (`components/panels/NestingPanel.tsx:40-41`) — now the default for materials that state no sheet size of their own.
- Cost is face area times a price per m², without waste ([W25](../known-defects.md); `components/panels/CostPanel.tsx:100-114`).
- **A first order list is built** ([04](04-drawer-runners.md), [decision 0053](../decisions-log/0053-the-order-list-counts-what-the-plan-uses.md)): hardware grouped by article number with its accessories, the sheets of the sheet layout and the bars of the bar plan (waste in whole sheets and bars), fasteners and parts bought ready, with "no price" where the app has none; print and CSV (`utils/orderList.ts`, `components/panels/OrderListPanel.tsx`).
- **Built since** (decisions [0134](../decisions-log/0134-each-material-says-how-it-is-bought.md), [0135](../decisions-log/0135-where-a-part-comes-from.md)): stock forms per material stored in the project (`Project.materialStock`: sheets of their own size, bars of their own length, by the piece, by the m², cut by a supplier), for catalogue and project materials; the sheet layout nests only sheet material at its own size; supplier cuts listed per supplier with finished sizes (stone, glass and metal by default); pieces counted, m² summed; parts after a site survey in a group of their own with their planned sizes; parts from stock on hand laid out apart and not ordered; the list grouped by where the parts come from on request. - **Built since** ([decision 0202](../decisions-log/0202-bars-bought-rough-and-a-list-that-names-its-model.md)): the planing allowance per material for bar stock (on the section and in length per piece), so the bar plan becomes the order quantity of the raw section; the model version on the printed list and the CSV; a part from stock on hand of a material the supplier cuts is no longer ordered (W29).
- **Built since** (decisions [0203](../decisions-log/0203-stock-on-hand-is-a-quantity-set-against-the-need.md), [0204](../decisions-log/0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md)): stock on hand as quantities of sheets, bars or m² set against the need; a state per line (ready to order, open with what it waits for, an estimate, unknown); one-off material said on its line and where it is cut; a graded timber's class and source on its line; the foot note naming only what is not in the list; wood glue estimated for wood only (W31–W33).
- **Built since** ([decision 0205](../decisions-log/0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md)): a planing allowance for boards cut from glued sheets — on the thickness (ordered raw, the finished one named) and per part in length and width (laid out rough, said on every sheet).
- **Still open:**
  - for the bar plan: pieces ripped from wider stock (the plan packs lengths of one section; ripping is a layout in two dimensions on boards of solid wood), an allowance per part instead of per material (a filler strip scribed on site, a top trimmed after fitting: it would override the material's allowance for that part in the sheet layout and the bar plan, and the cut list would name the rough size);
  - of the line's state: the findings of the checks (collisions, statics, putting in) per line, and a part whose size follows a room value (no part does yet, [07](07-room-reference.md));
  - stock on hand of hardware and fasteners.

Size: S to M for each open point; the cutting kernels and the data per material exist.
Source: wish list; the fork's requirement notes (draft).

**Workshop binder and part sheet.**
One PDF for the workshop, with the same part labels throughout:
- the cut list and every sheet of the nesting;
- the part drawings and the drilling plans;
- the assembly instruction;
- optional labels;
- a print of a story stick, as one physical reference instead of measuring.

A part sheet per part brings its cutouts, drilling plan and key dimensions together.
Today: **the binder is built** ([decision 0104](../decisions-log/0104-one-binder-and-one-release-function-for-every-workshop-document.md)): one print with a cover, the cut list, every sheet of the sheet layout, the bar plan, a drawing per part, the drilling list, the assembly instruction with its pictures and step checks, the plan set and optional labels; each section on pages of its own, printable alone; every page with the project's name, page number and draft mark (`utils/binder.ts`, "Workshop binder" panel). Still open:
- the story stick: it must print at full size over several pages, and a print that is scaled without a word would be a wrong measure. What it needs first: a check scale printed on every page (a bar of a stated length to hold a rule against), marks to join the pages, and a choice of what the stick shows (the heights of one side panel's shelves and drillings, or a chain of the plan set). Nothing of it is built.
**The part sheet is built** ([decision 0207](../decisions-log/0207-one-part-drawn-alone-is-its-part-sheet.md)): one part drawn alone takes a page of its own at a larger scale, with its drawing, drillings and key dimensions; "one part per page" prints all parts so, and the export command's file per part is the part sheet.
**Built without the window** ([decision 0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md)): `scripts/export-documents.mjs` writes the binder and every document in it into a folder with a manifest (each file's release state, the model's fingerprint and its hash, the settings used), from the builders the panels call, so the window and the command give the same bytes; the shop drawing of each part is a file of its own (a first step to the part sheet), and the assembly pictures are the window's 3D pictures, drawn in a window that is never shown, or line pictures from the model's geometry where WebGL draws none, said so ([decision 0112](../decisions-log/0112-without-webgl-the-instruction-shows-line-pictures-said-as-such.md)). `--pdf` prints the binder as PDF with Electron in a window that is never shown.
Size: M, in steps that are each usable (the binder built).
Source: the fork's working notes.

**A manufacturing workspace.**
A third workspace beside design and assembly:
- parts grouped by role, the model coloured by role;
- nesting per sheet material with a grain rule per role (end panels upright, fronts across) and the saw cut;
- the drilling picture, parts list, cost and edges;
- the exports.

The fork mocked it up and half built it, then removed it; that code is not published.
Today: **built as a first form** ([decision 0182](../decisions-log/0182-a-manufacturing-workspace-reads-the-design.md)): the outputs, the release gate, the cross-checks and the findings for the workshop, the design read only. The saw cut is a field of the sheet layout (its kerf), which opens from the workspace. **The model coloured by role is built** ([decision 0208](../decisions-log/0208-the-model-may-be-coloured-by-role.md)): a view of the 3D model in the roles' colours, from the workspace's band and the command palette. Still open:
- a grain rule per role in the sheet layout (end panels upright, fronts across; today each part states its grain direction). To settle first: the rule gives a part without a direction of its own one from its role and from how it stands, and that direction must reach the statics, the cut list, the layout and the DXF through the one place the parts are read, as an assembly's front reaches its parts ([decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md)); every output then says that the direction comes from the role. A rule only in the layout would cut a part another way than the statics computed it;
- releasing from there (an open decision; it is a design change, decision 0081; see the question on a release per part or per list above).
Size: M.
Source: the fork's workspace mock-ups.

**Workshop help with experience knowledge.**
- **Per work step** (plane, cut to length, drill, notch): the moves in order, what to watch, and the tricks of the trade.
- **Each piece of knowledge** has a statement, a reason, a source and the kind of source.
- **Three tiers:** a short line at the input, a hint when something happens, an expandable tip.
- **A part points to the steps it needs.** Assembly moves and the check list per step use the same form.
Today: **the framework is built** ([decision 0185](../decisions-log/0185-workshop-tips-carry-their-source.md)): tips per kind of step and per part, each with a statement, a reason, a named public source and its kind, in three tiers; five tips. Still open: the moves in order per work step (plane, cut to length, drill, notch), tips at the input fields, more content — each with its source. No content was added with the manufacturing output: a tip needs a named public source that the person who writes it has at hand ([decision 0185](../decisions-log/0185-workshop-tips-carry-their-source.md)), and a tip written from memory would carry a source nobody checked.
Size: L; the content is the risk, not the code.
Source: wish list.

**Can it be put in? Without assembly steps.**
A part that passes through a cutout closed all round is judged per step by the insertion paths (built, see "Already built"); the second stage, the notch open towards a chosen side, is built too ("notch around a part"). **Built** ([decision 0206](../decisions-log/0206-without-planned-steps-the-suggested-order-is-asked.md)): a project without planned steps is judged along the suggested order, and a part that cannot be put in along it is a warning in the list of findings, in the window and in the findings document of the export set.
Today: `utils/insertionSuggested.ts` asks the suggested order when no steps are planned, `utils/insertionPaths.ts` the planned ones; an overlap inside a cutout is no collision (`utils/collision.ts`), and a round hole counts as its circle. Still open: the reach of a fastener and the build states along the suggested order; turning or tilting a part in (the insertion paths check a straight way only).
Size: S (built).
Source: wish list; the fork's check scripts.

**Not planned** (judged against [what Abrichten is for](../intent.md)):
- *Orders in waves, and the fork's draft gates* (bought parts first, sheet cutting after a checked assembly, made-to-measure after measuring on the standing frame): a way of running a project, which the app is not for. The order list groups by where the parts come from, and the survey parts stand apart.
- *Lead time per order line:* procurement, not the plan; the same reason.
- *One-off lines that wait for the last gate:* the gate is not planned; a one-off material says so on its line and where it is cut, and its note says to order and cut it only when its line is ready.
- *Quality groups kept apart within one material:* a quality is a material of its own in the project, with its own grade, stock form and price; the bar plan, the sheet layout and the order list keep materials apart already. A second grouping beside the material would be a second place for the same fact.

### Assembly

**Assembly in three levels, with more help where a step cannot be undone.**
- **Three levels:** a build section, which ends in a stable, measurable state with a hold point; a step (one significant part, or a group of equal parts, with its fasteners); and a hand move (one verb, one object).
- **Every step has a fixed form:** what must hold before, what to do, the check dimension, and the stable state after.
- **Hard rules per step:**
  - something it fastens to already stands;
  - the tool reaches every screw;
  - it is stable afterwards, or names a temporary support that a later step removes;
  - the compensating part comes last in every chain.
- **Support by reversibility.** A step that cannot be undone (gluing, setting stone, cutting to length) gets a hold point with a check list, an answer to "what if it does not fit", and a second person.
- **The record of a step** names the persons, the insertion direction, the temporary supports (as parts with a role), the fastener totals (which are the order quantity), and the later steps that depend on it.
- **Prefer parts that place themselves:** a stop, a spacer block, a pre-drilled hole. Report a step that needs measuring or marking out on site.
Open decision: the form of the instruction (pictures, numbers on the parts, hardware bagged per step, paper or tablet, one person or two).
Today: a step has a title, a note and its boards (`types/furniture.ts:165-171`). **Built in part** ([decision 0183](../decisions-log/0183-the-assembly-workspace-has-three-levels.md)): three levels in the window — the overview with every step's marks, the step, the hand move of one fastener line or one part with its picture and check — and a hold point where a step glues (check list, two people, temporary support, what if it does not fit), with workshop tips. **Built since** ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)): of the fixed form, what must hold before (the earlier steps whose parts are joined in the step) and what follows (the temporary support that can go once its part is carried); of the hard rules, a part that fastens to nothing in its step is named as only placed, with the step that joins it, and the tool's reach is read by the suggested order ([decision 0210](../decisions-log/0210-the-suggested-order-reads-the-reach-of-the-tool.md)); of the record, the insertion direction per part. **Built since** ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)): the fixed form on the page — the step panel, the printed instruction and the binder ordered as before, do, check, after; and more steps that cannot be undone — a slab of stone or glass set (by the material's category) and a part made to measure after a site survey (`Board.origin`) get the hold point like glue, and the hold point is printed. Still open:
- **Build sections** that end in a stable, measurable state with a hold point. A step has no section yet, and the suggestion's groups are gone once it has written its steps. What it takes: a field on the step that opens a section and names it (`AssemblyStep.section`, with validation, the load report, the file format page and the script's `updateAssemblyStep`); the suggestion writing a section per group of roles; the overview and the print grouped by it; and at a section's last step a hold point from what is there already — its build state must stand on its own (else said), the key dimensions checked at it are the measurements, the later sections depend on it.
- **The compensating part last in every chain** (needs the tolerance chains of "Key dimensions and tolerances", stage 3).
- **A cut on site the model does not know:** only a part marked as made to measure after a survey is named; a part trimmed on site without that mark is not.
- **The record of a step:** temporary supports as parts with a role.
- **Parts that place themselves,** and a report of each step that needs measuring or marking out on site.
Size: L.
Source: the fork's requirement notes (draft); wish list.

**An assembly plan derived from the construction.**
- **Precedence** from the joints and the positions, step titles from the joining type, and a joining direction per part.
- **Only the user's deviations** from the derived plan are stored.
- **The order** can be chosen by criteria.
- **Ranking among feasible orders:**
  - irreversible steps as late as possible, after the measurements they need;
  - every section ends measurable;
  - few turns of large parts;
  - messy work bundled;
  - curing times filled.
Today: the suggestion makes one step per kind, the whole substructure first (`utils/assemblySteps.ts:219-232`). A joint goes into the later of its two parts' steps (`:126`), and nothing checks the order.
Built in part since ([decision 0140](../decisions-log/0140-the-suggested-order-follows-what-carries-what.md)): **precedence** from what carries what in the finished piece (the statics' supports and the joints, `utils/assemblySteps.ts` `supportGraph`): a step installs only parts whose carriers are installed before or with it, the roles only break ties; the steps are checked as built (build state, reach, insertion). **Built since:** the suggested order reads the reach of the tool ([decision 0210](../decisions-log/0210-the-suggested-order-reads-the-reach-of-the-tool.md)): a part in a fastener's way goes in after the joint is made, where an order can; and each part of a step has its way in ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)). The suggestion reads the insertion check and the tipping of a partial piece as it reads the reach, and a suggested step's title says how its joints are made ([decision 0214](../decisions-log/0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)). Still open: choosing the order by criteria, and the ranking among feasible orders (irreversible steps late, every section ending measurable, few turns of large parts, messy work bundled, curing times filled). The suggestion repairs the order it has — what carries what, then reach, insertion and tipping, each change taken only when it helps — and makes no search over all orders; a ranking needs such a search with a budget, and the criteria as inputs with a source (a curing time, what counts as messy).
Size: L.
Source: the fork's working notes; requirement notes (draft).

**Insertion and removal paths.**
- **Move along a path.** Move a loose part along a path into place and out again, as swept boxes, and report what it hits. Turning is allowed where the part must be tilted out.
- **Support while moving.** Report parts that lose their support while another is moved.
- **Order unknown.** Two parts in one step have an unknown order.
- **Open inputs.** An open dimension gives "unknown".
- **Tools.** Check tool corridors above groups of screws.
- **Removable panels.** A panel on a push-on fitting has the fitting's gap in the model and a free path straight off.
- **Removable means checked.** What should come off has no relation that prevents it: no glue, no threading through a closed opening, no carrying role.
The fork has a tested kernel for paths, written on the app's own functions and not integrated, and a script that searches a removal path for a loose shelf.
Today: collisions are checked at rest only (`utils/collision.ts:288`); no part has a "removable" field (`types/furniture.ts:78-109`).
A first version is built ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md)): every part of every step must come in along a straight way (front, top, left, right, back) as a swept box past the parts installed before; one that cannot is reported with the step that closes its last way, a way a part turned at an angle may block is "not known", and **order unknown** is said: a part whose free ways pass a part of its own step (`utils/insertionPaths.ts`); the drawer's check along its travel stays (`utils/drawerTravel.ts`). The way each part comes in is named and drawn since ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)). Still open: turning and tilting, paths that are not straight, support while moving, open dimensions as "unknown", tool corridors over groups of screws, removable panels and "removable means checked", the room's walls. A first form of "removable means checked" would ask every part laid in loose (all its joints of type `loose`) for a straight way out of the finished piece; it waits for open states, because a shelf behind a door would be reported as shut in while the model cannot open the door (the rule which parts move is the statics', `services/static-sim.ts` `movesBy`).
Size: L. Drawers pulled out are in [04](04-drawer-runners.md); fastener reach in [05](05-drillings-from-joints.md).
Source: fork review; a story drafted in the fork; the fork's check scripts.

**Check list per step.**
For every manufacturing and assembly step: what must be right here (with limits and how to check), where there is play, which later step depends on it, and who does it. Shown in the assembly workspace and the workshop help.
Today: built in part for assembly steps ([decision 0093](../decisions-log/0093-each-step-is-checked-as-built.md), `utils/buildStates.ts` `stepChecks`): per step the joints made, glue (cannot be undone), plumb, level, the diagonals of a frame closed in the step with their length, the wall fixings, a temporary support, the later steps that depend on it, and one person or two (25 kg, 2 m). The key dimensions to check at a step are listed with their limits ([decision 0102](../decisions-log/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)), whether its parts can be put in ([decision 0141](../decisions-log/0141-a-part-must-come-in-along-a-straight-way.md)), and, with design entries, the entries that name the step; per part, the cut list and the shop drawings carry a check list from the design's requirements ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)). What the step builds on, what is only placed and when a prop can go are listed since ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)). Where there is play is listed since ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)): the parts of a step whose joints made in it only press (laid in loose, an elastic bed) and the parts that take up a tolerance, with their range. Still open: the play of a fitting (a hinge's or a runner's adjustment: the hardware catalogue has no adjustment ranges), manufacturing steps.
Depends on "Key dimensions and tolerances".
Source: wish list.

**Pictures of the instruction.**
- **A view per step.** A step can use its own view when the fixed one hides what matters.
- **Wishes for the assembly view:**
  - hidden edges dashed;
  - transparency per part, through its outlines rather than a glass look, with solid fills;
  - critical points marked, and the insertion direction as an arrow;
  - exploded views;
  - a short animation per step and per part;
  - a switchable parts list and a small overview map in the assembly workspace.
Today: one camera direction for all pictures (`utils/assemblySnapshots.ts:11-12`). Edges are drawn solid (`components/views3d/Board3D.tsx:567-578`). Earlier steps are ghosted (`Board3D.tsx:80-93`). **A view per step is built** ([decision 0184](../decisions-log/0184-a-step-may-choose-its-picture-view.md)): a direction and a framing per step, in the 3D and the line pictures; a picture of a hand move with its parts in colour. **The insertion direction as an arrow is built** ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)), in both kinds of picture. **Built since** ([decision 0217](../decisions-log/0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md)): hidden edges dashed (the edges of the step's own parts, for steps of up to twelve parts), a critical point marked (where a fastener out of reach goes in), and a small overview map of the shown step in the step panel; the parts of a step are the first block of "Do" in the step panel. Still open:
- **A mark for a part that needs a temporary support.** It is known only from the statics of what stands after the step. The instruction computes that for its pages; the picture functions are called without it (by the binder and the export command too). What it takes: handing the pictures the build states already computed, as an optional argument that every caller passes.
- **Exploded views:** the parts of a step drawn out along their way in. The way and its length are there (`utils/insertionArrows`); it needs a choice per step, a new field in `AssemblyStep.view`, since a step's picture otherwise shows the state after the step.
- **Transparency per part through its outlines:** the dashed edges are a first form; a choice per part is not built.
Size: M.
Source: the fork's working notes.

**Not planned.**
- **Who does a step** (persons by name in the record of a step and in the check list): the app is not a tool for running a project, with no tasks and no coordination of helpers ([intent](../intent.md#what-it-is-not)). It says how many people a step needs, and why.
- **Storing only the user's deviations from a derived plan:** the steps are kept as the person arranged them. A plan derived again on every load would change under a printed instruction whenever the rule or the model changes, without the file saying so; old files stay valid. "Suggest an order" and "Suggest from here" derive a plan when it is asked for.
- **A short animation per step and per part:** the measure is building from the documents the app prints ([intent](../intent.md)); an animation exists in the window only, and what it would show — which part, which way, in which order — is on the page as the step's picture with its arrows, the way of each part in words and the order within the step.

### Files and safety

Nothing open here: the format version and files in both directions, "Which file am I in?", what the running app tells outside tools and "Replace before delete" are built (see "Already built").

### UI and wording

**One list of findings for all checks.**
- **One list** holds the findings of statics, collision and joints. Each has a rank, a place, a certainty and a state: open, seen, accepted with a reason, or resolved.
- **Getting around:** next and previous keys, a filter by source, the value on hover.
- **Two ways back and forth.** A finding leads to its part, and the part shows its findings.
- **The AI context reads the same list.**
Today: separate overlays. The collision overlay names nothing ([E26](../known-defects.md)), the statics labels pile up ([S30](../known-defects.md)), and the joint markers have no legend ([E29](../known-defects.md)).
Built since: the list, its filters, next and previous, the jump to the part and its check, one light (see "Already built", [decision 0180](../decisions-log/0180-one-list-of-findings.md)); it reads the cross-checks of the outputs, "same function, same material" and the compensation of a key dimension as well. **Built since** ([decision 0211](../decisions-log/0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)): a finding's state (open, seen, accepted with a reason, resolved), kept in the project and holding only while the finding is the same; the way back, the part's findings in the properties card; the number a finding is about on the finding itself (`Finding.value`). **Built since** ([decision 0216](../decisions-log/0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)): a finding's certainty apart from its severity (decided, unsure, open), and a part's findings with their numbers beside it in the 3D view while the pointer rests on it and the list is open. A script can no longer accept a finding ([decision 0213](../decisions-log/0213-a-script-cannot-accept-a-finding.md)); the accepted state and its reason are to move from the project file into the entries file as entries linked to the finding ([known defects](../known-defects.md), E42). Still open: the AI context reading the same list with its certainty (the assistant's context belongs to the design module's area), and the hover while the list is closed (left off on purpose: it would come up while modelling).
Size: M.
Source: the fork's analysis of the views.

**One colour, one meaning.**
Every colour is explained, and each has one meaning. A status key (for example "black measured or decided, red estimated, grey planned") is used the same way in every view.
Today: a part has a colour of its own beside its material's colour, and the two can drift (`types/furniture.ts:87, 158`). Most joint markers share one grey ([E29](../known-defects.md)).
Built since: one palette of states, guarded (see "Already built", [decision 0181](../decisions-log/0181-one-colour-per-state.md)); the joint markers have a colour per type and a legend (E29). The printed assembly instruction takes its colours from the palette since ([decision 0212](../decisions-log/0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)). **Built since** ([decision 0218](../decisions-log/0218-how-a-value-is-known-has-one-key.md)): a key of how a value is known — known in the text's own colour, estimated in the colour of "with care", open in the colour of "not known" — decided in one place and said in the room list; the room list, the drawer calculators and the release gate take their colours from the palette. Still open: the views the guard still lists (the statics summary, the outputs' panels and the other print builders, the room's 3D layers, the board body and machining in 3D, the chat, the design module, and the tolerance table, whose reds are dimension lines), the key in the other views that show a value with a status (a design entry, a material's grade, a load's source), and a part's own colour drifting from its material's.
Size: S.
Source: the fork's notes on pictures.

**A calm interface.**
- **Only what the situation needs.** The rest is found when needed.
- **Each view says** which task it serves, and what it shows and what it leaves out.
- **Overview and detail** can be switched in the same picture, in one reference frame.
- **Forms have a hierarchy**, and a hint sits next to what it belongs to.
The fork rated the current interface poorly and deferred a redesign; it should start from what users need to understand.
Today: built in part: the statics labels are loud only where something fails ([decision 0082](../decisions-log/0082-the-statics-view-has-three-levels.md)), the list of findings and its light show only what needs attention by default, the assembly workspace shows overview and detail in three levels; a step has one fixed form in the window and on paper ([decision 0215](../decisions-log/0215-a-step-has-a-fixed-form-before-do-check-after.md)); a part's findings come up beside it only while the list is open and the pointer rests on it ([decision 0216](../decisions-log/0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)). Still open, with what a first step would take:
- **Each view says which task it serves, what it shows and what it leaves out.** One sentence each per workspace and per panel in the words file, shown as the first line of the panel (or under its title), and a guard that every panel the Panels menu opens has them. The sentences have to be written from what a user needs to understand, view by view; that is the work, and it wants a person's read of each view before it is code.
- **The hierarchy of the forms:** the properties card's sections ordered by what the selection needs, a hint next to what it belongs to. It needs a sketch first.
- **Overview and detail in one picture, in one reference frame,** outside the assembly workspace.
Size: L.
Source: the fork's working notes.

**Not planned.**
- **A finding's note in the workshop documents:** "accepted, because …" is a decision about the piece with its reason, and reasons live in the entries file beside the project, in one format ([intent](../intent.md#where-the-reasons-live)). The documents get the decisions from there (the decisions log of the export set); nothing more is built on the notes in the project file ([decision 0213](../decisions-log/0213-a-script-cannot-accept-a-finding.md)).

**Edit cutouts on the part drawing: what is left.**
Dragging a cutout on the part drawing and typing its distances from its reference edges is built (see "Already built"). Still open: click a dimension on the drawing to type it, click an edge to measure from it, drag a cutout's size, the hint at the cutout, and a short help on choosing the reference edge and the centre of a round hole. The fork has a working browser prototype.
Size: S.
Source: the fork's working notes.

### Tooling

**Named scope and a stable interface for outside evaluations: what is left.**
Built (see "Already built"): one supported interface for the statics and the list of findings, its contract and the contract test, the scope and the code version in every result, "unsure" handed on as a verdict, the app started with a project file, spatial questions through the same interface (the parts in a region, at a plane, at one plane and not another: the fork's scripts 14 and 15), the entries file beside the project read for the findings, and one door through which a script runs the structural check, used by the runner of hand check cases ([decision 0232](../decisions-log/0232-a-script-runs-the-structural-check-through-one-door-which-reads-the-entries.md)). Still open:
- **Texts that cannot be imported.** The answer sentence of level 1 is composed in the statics panel (`components/panels/StaticSummaryPanel.tsx`), the per-part notes for the AI in `services/chat.ts`; the interface gives the verdict and the counts as data instead.
- **The checks it does not run:** the assembly steps' checks (build state, putting in, reach), without planned steps the put-in check along the suggested order, and the drilling list are named as pending in its result; the cross-checks of the outputs as absent.
- **How sure a finding is.** A finding of a result has its key, kind, severity, parts and text; its certainty ([decision 0216](../decisions-log/0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md)) is not handed on, so an unsure finding reads like a decided one of its severity. A new field is a new version of the contract.
- **The gap report and the tolerance chains** of a file through the interface (today in the window, and as modules: `utils/gapReport.ts`, `utils/toleranceChains.ts`).
Belongs with [01](01-headless-editing.md).
Source: reliability card; fork review.

## The fork's check scripts

The fork kept 37 scripts next to its project, and 35 of them stand for something the app cannot do yet. Most of the scripts that write the project file did so with plain `JSON.stringify` and no validation by the app. They were one-off rebuilds, later replaced by one change script with a guard. The two scripts not listed here served the way of working, not the app.

| # | What the script does | App capability it stands for | Covered by |
|---|---|---|---|
| 1 | Adds levelling shims under a base at fixed places, with a material for them | Levelling elements as a modelled concept | built: a part marked as compensating ([decision 0153](../decisions-log/0153-compensation-is-stated-on-the-part-that-takes-it-up.md)) |
| 2 | Moves every face beyond a plane, stretches the parts that cross it, moves joints, shortens screws | Stretch by a plane | built ([decision 0150](../decisions-log/0150-a-bulk-edit-by-a-plane-moves-what-lies-beyond-and-stretches-what-crosses.md)); screws keep their size and the drilling list says when one no longer fits |
| 3 | Reports the gap between every pair of visible parts that face each other | Reveal and joint-gap report | built: `utils/gapReport.ts` ([decision 0225](../decisions-log/0225-the-gaps-there-are-are-reported-and-a-limit-may-be-one-sided.md)) |
| 4 | Follows vertical dimension chains from the underside of the top down to the floor | Tolerance chains | built in part: the chain of a key dimension through parts that touch ([decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)); a chain down to the floor, through the room: backlog "Key dimensions", stage 3 |
| 5 | Finds which part dimensions lie in a closed chain, and so must be exact | Critical dimensions | built in part: the sizes in the chain of a key dimension, and whether each must be held (`chainSizes`, [decision 0226](../decisions-log/0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)); parallel chains that must agree: backlog "Key dimensions", stage 3 |
| 6 | Changes the cross-section of every timber part; fixed faces stay, others follow their neighbours, conflicts are reported | Section change with neighbours following | backlog "Change a cross-section" |
| 7 | Lists parts lying over a gap of 0.5–5 mm, which the statics then counted as support | Gap-as-support warning | already built ([decision 0006](../decisions-log/0006-air-counts-only-when-explained.md)) |
| 8 | Adds glued joints for a set of touching parts | Joints from contacts | built ([decision 0151](../decisions-log/0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md)) |
| 9 | Moves runner hardware from a drawer bottom to each drawer side | Runners on the right parts, as a pair | [04](04-drawer-runners.md) |
| 10 | Adds the joints an appliance's manual asks for (front screwed to the side panels) | Appliance fixing from installation data | built: `utils/installation.ts` `fixingJoints` ([decision 0229](../decisions-log/0229-an-appliances-fixing-sides-ask-for-joints.md)); the screws stated with the fixing: backlog "Installation requirements of appliances" |
| 11 | Per cutout: which parts pass through, with how much play per side, and what blocks the opening behind it | Insertability; what lies behind an opening | backlog "Can it be put in?"; [07](07-room-reference.md) item 7 (built: what lies behind it, for a cutout that names its room element) |
| 12 | Cuts notches around passing posts, open towards the wall, with clearance | Generate a notch around a part | built ([decision 0151](../decisions-log/0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md)) |
| 13 | Sets an appliance's weight from its data sheet | Appliance data from the data sheet | already built (`Board.weightKg`); the rest in backlog "Installation requirements of appliances" |
| 14 | Lists the parts in a region of the model | Spatial query | built: `scripts/evaluate-project.mjs --parts --region …` (`utils/spatialQuery.ts`); [09](09-design-module.md) part 6 for an id and its neighbours |
| 15 | Lists the parts present at only one of two shelf heights | Spatial query | built: `scripts/evaluate-project.mjs --parts --at y=… --not-at y=…` |
| 16 | Checks whether two shelves could swap heights: what they would hit, rest on, and be joined to | "What if" check of a variant | backlog "Design variants" (comparing two variants is built, [decision 0157](../decisions-log/0157-variants-are-compared-as-the-outputs-count-them.md)) |
| 17 | Validates a file, counts parts and joints, and compares collisions before and after a change | Change report | [01](01-headless-editing.md) dry run; [02](02-outside-changes.md) "compare"; built: the impact report of every output and check between two versions (`scripts/check-project.mjs --impact`, [decision 0172](../decisions-log/0172-the-outputs-are-checked-against-each-other.md)) |
| 18 | Per screwed joint: which part the screw passes first, embedment, whether it grips or comes out, end grain, panel edge; joints whose parts do not touch | Joint and fastener check | backlog "Check the joints"; [05](05-drillings-from-joints.md): built in part (direction, too short, coming out, parts that do not touch) |
| 19 | Total weight, centre of gravity, distance to the tipping edge, an open door inside the footprint | Stability | backlog "Stability at a glance" |
| 20 | Counts parts, joints and parts per role after validation | Role summary | already built (roles) |
| 21 | Imports requirements per part from a table; checks that part ids exist once and that decisions exist | Requirements attached to parts, with a check criterion | [06](06-design-decisions.md) item 5; [09](09-design-module.md) |
| 22 | A library that loads room knowledge (status, life cycle, relations) and part boxes through the app's geometry | Room and decisions as data beside the model | [07](07-room-reference.md) (built for the room: status, life cycle, history); [06](06-design-decisions.md); [09](09-design-module.md) |
| 23 | Context on demand: one entry with its parts, boxes, joints and neighbours, or every entry for a part or topic | Query the "why" of a part; the view for an AI | [06](06-design-decisions.md) items 3–4; [09](09-design-module.md) part 6 |
| 24 | Self-check of the knowledge (details below the table) | Consistency between decisions, room and model | [06](06-design-decisions.md); [07](07-room-reference.md) items 5–6; [09](09-design-module.md) part 3 |
| 25 | Writes a generated page per topic with a checksum, and detects edits by hand | Generated views for people | [06](06-design-decisions.md) item 4; [09](09-design-module.md) part 6 |
| 26 | Builds an upstand into a copy, with parts placed relative to the room ("x mm in front of the tile"); stops on an open value | Parts positioned from room values | [07](07-room-reference.md), "parts that follow a room value" |
| 27 | Moves an appliance to the wall, splits parts, notches a standing back panel, fits a front between partitions | Positioning against the room; cutouts in standing panels | [07](07-room-reference.md); known defect [S5](../known-defects.md) |
| 28 | Changes the worktop height: parts above a plane move, crossing parts stretch, appliances stay, joints move; warns about stretched parts with cutouts | Stretch by a plane; parametric overall height | built ([decision 0150](../decisions-log/0150-a-bulk-edit-by-a-plane-moves-what-lies-beyond-and-stretches-what-crosses.md)) |
| 29 | Applies a change list (set, create or remove a part, joint, hardware item or material; a "before" guard; a base hash) to a temporary copy, runs the checks, backs up, logs, replaces atomically; aborts if the file changed | Headless editing with the app's rules; outside-change guard | [01](01-headless-editing.md) (built; a request names the ids of what it creates, so it can create and join in one run: [decision 0111](../decisions-log/0111-a-script-names-the-ids-it-creates-and-the-time-of-its-change.md)); [02](02-outside-changes.md) item 4 |
| 30 | Shows what the validator would change on load (by id), and joints stored in an assembly that holds neither board | Load report; joint ownership | already built (`utils/loadChanges.ts`, `utils/activeParts.ts`); [01](01-headless-editing.md) item 4 |
| 31 | Splits a shelf lengthwise into two boards, with a joint gap and air to the posts | Split a part | built ([decision 0151](../decisions-log/0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md)); the air to the posts with "notch around a part" |
| 32 | Lists every value that is not measured (photo, estimate, computed, open), with tolerance, source, parts and the entries that depend on it | How a value is known, and what depends on it | [07](07-room-reference.md) items 2 and 6 (built: the room list shows every value with status, source and tolerance; what depends on it, not yet); [09](09-design-module.md) parts 1 and 8 |
| 33 | Runs the statics without a window and lists what "problems only" would show; "unknown" is never 0 | Headless statics with a named scope | built: `scripts/evaluate-project.mjs` ([decision 0224](../decisions-log/0224-outside-evaluations-come-through-one-interface-with-a-contract.md)) |
| 34 | Searches a path (position and angle) to slide and turn a loose shelf out past posts and walls | Removal and insertion paths | backlog "Insertion and removal paths" |
| 35 | Starts back panels above the skirting, and staples them only where enough wood lies behind | Fastener spacing; a fastener must hit material | [05](05-drillings-from-joints.md) item 1 and "a fastener must hit material": spacing built, over a cutout and too little material behind said |

Script 24 checks:
- the form of every entry, duplicate ids and duplicate entries;
- references that dangle or point at something superseded;
- parts that are missing, renamed or rotated;
- values copied from the model;
- places where the model deviates from the room;
- results that are unknown because a value is open, or conditional on an assumption;
- tools that are not valid, and generated pages edited by hand.

Four of the read-only scripts no longer give a valid answer on the fork's current file. Two have heights written into their code, one needs a room value that is now open, and the statics script uses a different scope from the window. They show why the capabilities belong in the app, read from the model.
