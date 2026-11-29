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
| A cutout knows what it is for and what lies behind it | [07](07-room-reference.md), built (`BoardCutout.purpose`, `roomElementId`; [decision 0043](../decisions/0043-a-cutout-names-what-it-frees.md)); [08](08-machining.md) |
| Grooves, chamfers, rebates, mitres on the part | [08](08-machining.md); built |
| Entries with provenance and life cycle, typed relations, checks per relation, "not OK yet" in every output, views for people and AI, change propagation | [09](09-design-module.md) |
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
| **One report per contact, naming both parts and its kind; a part that moves (by hardware or role) gets its fitting advised, never a screw** (its review points are open, see [known-defects](../known-defects.md#one-report-per-contact-open-review-points)) | `services/static-sim.ts:240-281, 1246-1376`, `services/contactText.ts:17-59`, [decision 0014](../decisions/0014-one-report-per-contact.md) |
| A part's own weight from its data sheet (an appliance) | `types/furniture.ts:103-104` (`weightKg`), `services/static-sim.ts:116-118` |
| Fixed part labels, the same in every list and drawing | `utils/partLabel.ts`, `services/partNumbers.ts`, `utils/nesting.ts:203` |
| Part role on every board; cost and cut list grouped by role; the parts drawer groups by assembly, role or material | `types/furniture.ts:23`, `components/panels/CostPanel.tsx:93-105`, `store/useUIStore.ts:177`, `utils/boardGroups.ts` |
| Workspaces for design and assembly; the assembly workspace cannot change the design | `components/layout/WorkspaceSwitcher.tsx`, `store/designLock.ts` |
| Assembly mode with a suggested order and a printable instruction with pictures; earlier steps ghosted, later parts hidden | `utils/assemblySteps.ts:107, 232`, `utils/assemblySnapshots.ts:27`, `components/views3d/Board3D.tsx:80-93` |
| A joint belongs to its two boards, wherever it is stored | `utils/activeParts.ts:32-44` |
| Ask before deleting a material or hardware item that boards use; a missing item stays in the cost list | `services/confirmRemoval.ts:11`, `utils/usage.ts:16-20, 29-37` |
| Loading says what it changed in the file; startup asks when the file changed outside | `utils/loadChanges.ts:26`, `components/onboarding/ChangedFileDialog.tsx` |
| Saving through a temporary file, refusing read-only targets with a reason | `src/main/safeWrite.ts:130-156` |
| Number fields keep the typed value; "1.200" is refused as ambiguous | `utils/units.ts:53-60` |
| macOS shortcuts and menu, trackpad gestures | `utils/shortcutKeys.ts`, `src/main/appMenu.ts`, `utils/canvasInput.ts` |
| A marquee no longer selects parts the step view hides | `components/tools/MarqueeSelect.tsx:89-95` |
| A part can be picked out with the X-ray, per part | `components/ui/PartsToggles.tsx:72-75` |
| A missing item in the cost list says what is missing, on which parts and how to fix it; an unpriced material reads "No price" in print and CSV (W25) | `components/panels/CostPanel.tsx`, `utils/usage.ts` |
| **One list of findings for all checks** (statics, stability, collisions and those not judged, room, drilling notes, machining, cut-outs, glue, putting in, reach, build state, key dimensions, installation, design entries, release, cross-checks where the build has them): severity, parts, a short reason in the check's words, a jump to the part and to the check's view; filters by check, severity and part; next and previous; one HUD light; a check not worked out is said as pending | `utils/findings.ts`, `components/findings/` ([decision 0180](../decisions/0180-one-list-of-findings.md)) |
| **One colour, one meaning:** one palette of states (critical, warning, unknown, not checked, ok grey, draft, released) in the HUD lights, the 3D overlays, the card's check lines, the layout, the assembly workspace, the findings list, the release mark on screen and paper; guarded, with the views still to move listed | `utils/stateColors.ts`, `index.css` `--color-state-*`, `tests/unit/state-colors.test.mjs` ([decision 0181](../decisions/0181-one-colour-per-state.md)) |
| Every workshop output is a draft until released; a release that no longer holds names what changed; readable by scripts; the binder, the plan set and the drawings carry the same mark | `utils/release.ts` `releaseState`, `utils/releaseText.ts` `releaseMarkOf`, `components/release/` (decisions [0080](../decisions/0080-outputs-are-a-draft-until-released.md), [0081](../decisions/0081-releasing-is-a-design-change.md), [0104](../decisions/0104-one-binder-and-one-release-function-for-every-workshop-document.md)) |
| Plan sets from the model with dimension chains, printed sets as revisions with what changed since; headless | `utils/planSet.ts`, `utils/planSetLog.ts`, `scripts/export-documents.mjs --only planSet` (decisions [0103](../decisions/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md), [0110](../decisions/0110-every-workshop-document-has-one-builder-for-window-and-script.md)) |
| An order list from one model state: hardware by article number with accessories, sheets, bars, pieces, m², a supplier's cut, survey parts, stock on hand apart | `utils/orderList.ts`, `components/panels/OrderListPanel.tsx` (decisions [0053](../decisions/0053-the-order-list-counts-what-the-plan-uses.md), [0134](../decisions/0134-each-material-says-how-it-is-bought.md), [0135](../decisions/0135-where-a-part-comes-from.md)) |
| The workshop binder: one print with the same labels throughout, also without the window and as PDF | `utils/binder.ts`, `components/panels/BinderPanel.tsx`, `scripts/export-documents.mjs` (decisions [0104](../decisions/0104-one-binder-and-one-release-function-for-every-workshop-document.md), [0110](../decisions/0110-every-workshop-document-has-one-builder-for-window-and-script.md)) |
| **A manufacturing workspace** beside design and assembly: the outputs (cut list and bar plan, sheet layout, drilling list and diagrams, shop drawings, DXF, order list, binder, plan set, key dimensions), the release gate, the cross-checks of the outputs, the findings for the workshop; the design read only | `components/manufacturing/ManufacturingWorkspace.tsx`, `store/useUIStore.ts` `WORKSPACES`, `designLockedIn` ([decision 0182](../decisions/0182-a-manufacturing-workspace-reads-the-design.md)) |
| **Workshop help with experience knowledge, as a framework:** a tip per kind of step or per part with a statement, a reason, a named public source and its kind, in three tiers (short line, hint, the whole tip); five tips with their sources | `utils/workshopTips.ts`, `components/panels/WorkshopTips.tsx`, words under `tips` in `i18n/` ([decision 0185](../decisions/0185-workshop-tips-carry-their-source.md)) |
| **The assembly workspace in three levels:** the overview of every step with its marks, the step, the hand move of one fastener line or one part with its picture and check; a hold point where a step cannot be undone (check list, two people, temporary support, what if it does not fit) | `utils/assemblyLevels.ts`, `components/panels/AssemblyLevels.tsx`, `components/panels/AssemblyModePanel.tsx` ([decision 0183](../decisions/0183-the-assembly-workspace-has-three-levels.md)) |
| The suggested order bottom-up along what carries what; split, merge, suggest from the shown step | `utils/assemblySteps.ts` `supportGraph`, `suggestSteps`, `splitStep`, `mergeWithNext` ([decision 0140](../decisions/0140-the-suggested-order-follows-what-carries-what.md)) |
| Every step checked as built (temporary support, a partial piece that tips, a load path not closed yet), with its check list and crew; a large substructure suggested bay by bay | `utils/buildStates.ts`, `utils/assemblySteps.ts` `substructureBays` ([decision 0093](../decisions/0093-each-step-is-checked-as-built.md)) |
| Every part of every step must come in along a straight way past what is installed before; the order within a step is said | `utils/insertionPaths.ts` ([decision 0141](../decisions/0141-a-part-must-come-in-along-a-straight-way.md)) |
| **A view per step** for the pictures of the printed instruction and the binder | `AssemblyStep.view`, `utils/stepView.ts`, `utils/assemblySnapshots.ts`, `utils/assemblyLinePictures.ts` ([decision 0184](../decisions/0184-a-step-may-choose-its-picture-view.md)) |
| An empty step shows the parts not planned yet, to be picked (E30) | `utils/assemblySteps.ts` `boardStepState`, `stepHiddenIds` ([decision 0186](../decisions/0186-an-empty-step-shows-the-parts-not-planned.md)) |

## Open ideas

### Modelling

**Surface finish, exposure and ageing per part.**
A part says how it is finished (oiled, sealed, film-faced) and what follows from it: whether glue holds on it, and whether cut edges must be sealed. Cut list and workshop output show it, and a glued joint on a face that takes no glue is reported. A second step rates each part's material against what it faces: heat, water, how often it is used, stains, smells, and how the material ages.
Today: **the first step is built** ([decision 0136](../decisions/0136-a-surface-finish-says-whether-glue-holds.md)): a part states its finish, or its role does for all its parts (`Board.finish`, `Project.roleFinishes`: raw, oiled, waxed, lacquered, painted, film-faced, melamine, sealed, and sealed edges); the cut list and every part drawing print it; a glued joint on a face that takes no glue, or on a sealed edge, is reported (`utils/surfaceFinish.ts` `glueProblems`). Still open: a finish per face, whether cut edges must be sealed (said, not checked), and the second step (exposure and ageing).
Source: wish list; the fork's working notes.

**Installation requirements of appliances.**
- **The data.** An appliance carries its installation data: niche size, ventilation gap, connections, fixing.
- **The check.** The app checks the furniture against it, for example a niche that became too narrow.
- **The fork's drafted story:** check a dimension between two named faces against a limit with a source; answer "unknown" while an input is open; never block editing.
Today: **a first form is built** ([decision 0137](../decisions/0137-an-appliance-states-its-installation.md)): an appliance part carries its installation requirements, entered per project with their source (`Board.installation`: niche width, height and depth with their limits, free gaps per side, connection zones, fixing sides); the properties card shows what the furniture around it gives, "not known" where the model gives no side, never met then (`utils/installation.ts`). Still open: the room's walls as niche sides, the appliance's fixing joints generated from it, the limits shared with key dimensions (a niche size is not a key dimension yet), and the checks in the outputs and the assembly steps.
Size: L. Shares its limits with "Key dimensions and tolerances" below; the two need one design, or two systems appear.
Source: wish list; a story drafted in the fork.

**Parts that carry nothing.**
- **The mark.** A part can be marked as cladding (a plinth facing, a tile strip). The statics then never uses it as a support, and says "rests on cladding, not counted".
- **Its own weight still counts.** The fork's drafted story adds that such a part carries no one else's load, but its own weight still needs a path to the floor.
- **A guess.** The app may guess from role and thickness, and ask once where something rests on such a part.
Today: any board whose top lies under another within reach is a support (`services/static-sim.ts:550-582`); no field says otherwise.
Size: S once parts can carry a purpose ([06](06-design-decisions.md)).
Source: wish list; a story drafted in the fork.

**Key dimensions and tolerances.**
Not every dimension matters equally. In stages, each useful alone:
1. **A key dimension** as an annotation between two faces of two parts: target, limits, source, where it is compensated, and the step at which it is checked. It is shown on the part, in the shop drawing as a toleranced dimension, and in the assembly step as a check. This also covers "mark this dimension on the workpiece" for a dimension or drilling that is not final.
2. **A joint gap** between two parts as an annotation with target and limits; the app checks it. A first form is a report of the gaps between all visible parts that face each other.
3. **Tolerance chains** along the contacts, worst case: which parts are in a chain, how much each may deviate, and a warning for a chain without a compensating element. This also tells which cross-sections must be exact and which may vary.
4. **Measured sizes.** Enter the sizes measured after machining, and recompute what depends on them.

Angles, twist and statistics stay out; they remain check steps in assembly. The fork's scripts did stages 2 and 3 outside the app, but with heights written into the code, so they stopped finding chains when the model changed.
Today: the tolerance panel is a fixed list of standard clearances (`components/panels/TolerancePanel.tsx:139-142`). **Stage 1 is built:** a key dimension between two faces of two parts with target, limits, source, compensating part and check step, checked against the model (ok, out, to mark, or not checked with the reason), shown on the parts in 3D, in the shop drawings as a toleranced dimension, at its step in the assembly workspace and in the binder's instruction (`Project.keyDimensions`, `utils/keyDims.ts`, [decision 0102](../decisions/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)). The step panel of the assembly workspace does not list them yet. Nothing names a gap (stage 2).
Size: stage 1 M (built), stages 3 and 4 L with high risk. Stages 1 to 3 need the dimensioning of the drilling plan ([05](05-drillings-from-joints.md)).
Source: wish list; the fork's check scripts.

**Levelling and compensation as a modelled concept.**
Shims and levelling feet under a base, with the zone they take up, as parts with a role instead of loose boards at fixed places. A compensating part is fitted last, and the tolerance chains of the item above end at it.
Today: no such role (`types/furniture.ts:23`); levelling shims exist only as hardware that bridges a floor gap in the statics (`services/static-sim.ts:553-556`).
Source: the fork's check scripts.

**Where a part comes from.**
One field per part: made from stock on hand, made from a bought sheet, cut by the supplier, made to measure after a site survey, or bought ready. The order list, the workshop help and the assembly all read it. It is also the way to keep an appliance's weight in the statics without nesting it as sheet material ([W5](../known-defects.md)).
Today: **built** ([decision 0135](../decisions/0135-where-a-part-comes-from.md)): `Board.origin` (`stock`, `purchase`, `supplier`, `survey`, `ready`), "Comes from" in the properties card. Stock on hand is laid out apart and listed as not ordered; a supplier's part goes into the supplier's cut order with its finished size; a survey part is listed with its planned size and not nested; a part bought ready is not sawn. The order list groups by it on request (`utils/orderList.ts` `groupBy: 'origin'`, `orderSections`). Still open: the workshop help and the assembly do not read it; stock on hand as quantities set against the need.
Source: wish list.

**Material grades and consumables.**
- **Grades:** a material can carry its grade: a veneer quality class, a bond class, a timber strength class. For timber from old, ungraded stock, the class is "unknown", not a silent C24.
- **Consumables:** sealant, glue or resin by length or amount can be hardware items.
- **Fasteners:** an aluminium fastener can be entered.
- **Quality groups:** pieces of one cross-section can be sorted into quality groups.
Today: a material has no grade field (`types/furniture.ts:144-160`). Fastener materials are steel, stainless and brass only (`utils/validateProject.ts:27`). Spruce is fixed at C24 values (`data/materials.ts:36-46`).
Source: fork review.

**Same function, same material.**
A rule the design can be checked against: parts with the same function and the same demands get the same material, and parts seen together that look alike do too, unless construction or function argue otherwise. The app reports where this rule is broken, per role.
Today: grouping by role and by material exists (`utils/boardGroups.ts`); nothing compares them.
Source: the fork's requirement notes (agreed).

**Bulk edits by a plane.**
- **Stretch by a plane.** Move every face beyond a plane by a distance, stretch the parts that cross it, and let joints and fasteners follow. This changes an overall height or length in one step, and warns about stretched parts with cutouts.
- **Change a cross-section.** Change the section of all parts of one kind, with fixed faces staying where they are and neighbours following, and report the conflicts.
Today: formulas tie a part's size to parameters (`types/furniture.ts:105-108`, `store/useProjectStore.ts:95-104`), but there is no formula for a position and no stretch tool.
Size: M.
Source: the fork's check scripts.

**Split a part; notch around a part; joints from contacts.**
- **Split** a part lengthwise into two, with a set joint gap.
- **Notch around a part.** Cut a notch around a part that passes through, with a set clearance, open towards a chosen side.
- **Joints from contacts.** Create joints for a set of touching parts in one step.
Today: none of these commands exists; each was done by a script that writes the file.
Size: S each.
Source: the fork's check scripts.

**Design variants.**
- **Named variants**, compared side by side or by switching in the same view, with the rejected ones and their reasons. The chosen one becomes the plan.
- **"What if" checks**, such as swapping two shelves: what they would hit, rest on and be joined to.
- **Context comes along.** When a chosen variant enters the model, its context, validity, affected parts and open decisions come with it.
Today: the only tool is the assembly tick, which switches whole assemblies on and off (`utils/activeParts.ts:3-13`).
Source: the fork's requirement notes; the fork's check scripts.

### Statics

**Removable and elastic beds as their own joint kind.**
A top laid on cork or a silicone bed, or a loosely laid part, gets a joint kind of its own. It presses, does not pull, does not brace, and explains a gap only by its stated thickness. Requirements that follow from "glued" (glue on a film face) must then not hit it.
Today: such beds can only be typed `glued`, which holds both ways and explains up to 5 mm ([S17](../known-defects.md); `types/furniture.ts:4`, `services/static-sim.ts:75, 1537-1538`).
Size: S.
Source: fork review.

**Bracing only from joints that hold sideways.**
A joint shortens a standing panel's buckling length only where it holds the panel out of its plane. A glue line in the panel's own plane does not.
Today: every joint region braces both members ([S18](../known-defects.md); `services/static-sim.ts:693-694, 786-797`).
Source: fork review.

**Check the joints.**
Report a screw too short to hold or long enough to come out the other side, and glue on a surface that takes none. Rate how many screws really grip, and where they go into end grain or a panel edge.
Today: the drilling list says when a screw is too short to reach the second part or would come out of it, and a joint says which part the screw goes through first ([05](05-drillings-from-joints.md)); each fastener may say its own direction, and a bracket's screws go into each part ([decision 0130](../decisions/0130-a-bracket-screw-goes-into-one-part.md)). Glue on a surface that takes none is reported where the parts state their finish ([decision 0136](../decisions/0136-a-surface-finish-says-whether-glue-holds.md)). How many screws grip, end grain and a panel edge are not checked.
Size: M.
Source: wish list; the fork's check scripts.

**Loose and movable supports as their own kind.**
An adjustable shelf lies on pins, a drawer hangs on runners, a front hangs on its fittings. These are carried and are meant to come apart. The app should rate them as carried when the fitting is modelled, and must not suggest a screw.
Today: built in part ([decision 0014](../decisions/0014-one-report-per-contact.md)). A part with runners, hinges, pins or handles, or with the drawer role, counts as moving and gets its fitting advised (`services/static-sim.ts:1246-1259, 1303-1306`). But a loose shelf without pins is not recognised and still gets screws advised ([S7](../known-defects.md)). A handle makes a fixed front "movable" (review point R04 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). Pins rest at fixed insets whatever their number, and a few mm of side play removes the support ([S6](../known-defects.md)). Runners are in [04](04-drawer-runners.md).
Size: M.
Source: fork review.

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

Today: five kinds without a proof status; the advice comes from one test run with screws at every contact (`services/static-sim.ts:1327-1331`; review point R01 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)).
Size: L.
Source: fork review.

**Payload only where things are put, and as much as is put there.**
The default payload should apply to shelves and worktops only, by role or per board, not to every lying part. Its amount should come from what is really stored: a shelf of cast-iron pots is not 20 kg.
Today: every lying board with a free top gets the global payload unless it has its own (`services/static-sim.ts:856`), and the global default is 20 kg per shelf (`store/useUIStore.ts:284`).
Size: S.
Source: reliability card; the fork's working notes.

**A deflection limit per material and case.**
A stone top on timber needs a much stricter limit than a shelf. The limit belongs to the part or its material, with a source.
Today: span/300 warns and span/200 is critical for everything ([S27](../known-defects.md); `services/static-calc.ts:11-13`).
Size: S.
Source: fork review.

**Say why a part has no support when its carrier has none.**
A part without support because its carrier has none should say so, and name the chain, instead of showing the reason only on the carrier.
Today: each board reports its own state (`services/static-sim.ts:1125`); nothing follows the chain for the explanation.
Source: the fork's working notes.

**Solve the whole structure at once.**
Two stages: first the forces of the whole piece together, with every board a rigid body, contacts that only push, and joints that hold both ways; then each board's finite-element check with those forces. That would remove the load lost in loops ([S2](../known-defects.md)) and the false alarm of S14. The fork built a prototype. It put the whole weight on the floor and matched the app exactly on a simple, determinate shelf, but was never checked a second time, and it is not in this repository.
Today: load flows from board to board in an order, and loops are broken at one board (`services/static-sim.ts:353-375`).
Size: L.
Source: fork review; the fork's working notes.

**Stability at a glance.**
Show the total weight, the centre of gravity and the tipping edge of a free-standing piece, with and without an outside load, and with the heaviest drawer or door open. Also check sliding.
Today: built in part ([decision 0092](../decisions/0092-stability-of-a-free-standing-piece.md)): per free-standing piece its weight, centre of gravity, footprint and a safety factor per direction against a stated outside load, with wall fixings ([decision 0091](../decisions/0091-a-wall-carries-only-through-a-wall-fixing.md)) counted against tipping (`utils/stability.ts`). Still open: the heaviest drawer or door open (open states are not in the model), sliding, tipping over a corner.
Source: wish list; fork review.

**Racking.**
Say whether the piece stays square without a given back or partition.
Today: a first indicator ([decision 0094](../decisions/0094-racking-is-braced-or-not-checked.md)): per free-standing piece and vertical plane, "braced by" a fastened sheet panel or diagonal, else "not checked" (`utils/stability.ts` `racking`). Not modelled: the stiffness of joints, a brace's strength; a standing panel is still assumed to be held by the carcass.
Size: L, uncertain; the wish list defers it.
Source: wish list.

**Checks per build state.**
- **After each assembly step:** does what stands so far stand on its own, and can the parts of this step still be put in (from the front, the side or above)?
- **"Load-bearing only after screwing" becomes "load-bearing only after a proven support; do not load before".**
- **Service and removal states** are states of their own, not the finished one.
Today: built in part ([decision 0093](../decisions/0093-each-step-is-checked-as-built.md)): every step is computed as built with the parts installed so far, and a part without support that the finished piece carries, a load path the finished piece closes only, and a partial piece that tips on its own are named with the temporary support they need (`utils/buildStates.ts`), in the panel and in print. Whether the parts of a step can still be put in, along a straight way from the front, above, the left, the right or the back past what is installed before, is built since ([decision 0141](../decisions/0141-a-part-must-come-in-along-a-straight-way.md), `utils/insertionPaths.ts`), and a design entry can be checked at the step it names ([decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)). Still open: "do not load before", service and removal states.
Size: L. Fastener reach at a step is in [05](05-drillings-from-joints.md).
Source: wish list; fork review.

**Say what is not checked.**
The statics view states in plain words, next to the result, what the simulation leaves out.
Today: the documentation ([statics guide](../user/statics.md#limits)) and a code comment (`services/static-sim.ts:63-65`) say it; no text in `src/renderer/src/i18n/` does.
Size: S.
Source: defect survey.

**A statics view in three levels.**
The fork drew a clickable mock-up, which was never agreed:
1. **Does it hold?** An answer line (for example "1 place breaks · 102 %"), counters that act as filters, labels only where something does not hold, everything else grey, never green.
2. **Where does it break?** A list of places sorted by severity, and the load path highlighted down to the floor.
3. **Why, and what to do?** The properties card shows load, supports, reason and next step.

Breadcrumbs connect the levels, Esc goes back one, and the uncertainty of the calculation is kept separate. The proposed acceptance is a look at the largest real model: no label may hide another, and the critical finding is named first.
Today: one overlay with a label per board, and a summary table that selects a part and closes ([S30, S31](../known-defects.md); `components/overlays/StaticOverlay3D.tsx:85-92`, `components/panels/StaticSummaryPanel.tsx:127-131`). The load-path data exists (`services/static-sim.ts:1461`).
Built ([decision 0082](../decisions/0082-the-statics-view-has-three-levels.md)): the three levels with breadcrumbs and Esc back one level; level 1 an answer line ("Hält nicht: 1 Teil ohne Auflager"), counts by rating with unsure and not checked apart, each a filter, ok grey; level 2 docked beside the model, the row's part framed, its chain down to the floor listed and outlined on the model, the other places worst first; level 3 the part's numbers, where its load goes, its notes and what to do (`utils/staticLevels.ts`, `components/panels/StaticSummaryPanel.tsx`). Labels: only what fails loud, each label once in the four-view layout. Not built: the uncertainty of the calculation as a band of its own beside the result (it stays in the answer's "Nicht sicher" and the notes), and the acceptance look at the largest real model.
Size: L.
Source: the fork's analysis of the views.

### Manufacturing output

**Plan sets from the model** (story `esany/Abrichten#9`).
- **One command, in the app and headless,** makes floor plan, sections and elevations with dimension chains.
- **The title block** names the date, the file's checksum and the decisions used. Each run writes a line to a change log, and the app lists sheets that are behind the model, with a diff.
- **Every dimension shows how its value is known:** measured, read from a photo, calculated or open. Parts that rest on an uncertain value are marked.
- **Line rules:** edges in the material's dark tone, hidden edges dashed, labels thinner, red only for open items.
- **Model or proposal.** A sheet says whether it shows the model or an undecided proposal.

The fork produces such sheets outside the app, with a generator that mixes model data with parts and labels written into its code, which went stale.
Today: **a first version is built** ([decision 0103](../decisions/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)): the "Plan set" panel draws the parts that count from the front, the right and above, and sections across a chosen plane, with dimension chains (overall, per bay, per part), as SVG in the app and in the workshop binder. Edges in the material's dark tone, hidden edges dashed, labels thin, red only for the draft mark. Every printed set is a revision in the project (`Project.planSets`) with its date, the model's fingerprint and what changed since the last set; the panel shows the changes before printing (`utils/planSet.ts`, `utils/planSetLog.ts`). **The headless command is built:** `scripts/export-documents.mjs --only planSet` writes the set as the window prints it, with the last printed revision while the model is unchanged since, else the next one marked "not printed"; it records no revision ([decision 0110](../decisions/0110-every-workshop-document-has-one-builder-for-window-and-script.md)). Still open: how each dimension's value is known, the decisions used, parts that rest on an uncertain value, model or proposal, the file's own checksum.
Size: L (a first version built).
Source: `esany/Abrichten#9`; the fork's working notes.

**Outputs carry their limits and never look released.**
- **Draft by default.** Every list, drawing and export says that it is a design output, not a released manufacturing document, until the designer releases it.
- **Release per part or per list.** A release freezes the state for cutting, and a released part that changes afterwards gives a warning.
- **Check state per line.** Every line of a list says whether it is backed by a check or not checked, and names what it rests on.
- **Readable by machines.** The marks can be read by a script, because the app's main reader may be a script or an AI assistant that must know what holds and what does not.
Built ([decisions 0080](../decisions/0080-outputs-are-a-draft-until-released.md), [0081](../decisions/0081-releasing-is-a-design-change.md)): **draft by default** on every workshop output (cut list, sheet layout, drilling list, shop drawings, DXF, order list; screen, print, CSV, SVG) until the designer releases them with a question; the release keeps a fingerprint of the parts that count (`Project.release`), and after any change the outputs say it no longer holds and name what changed — **a released part that changes gives the warning**, on every output. **Readable by machines:** `utils/release.ts` `releaseState(project)`, and `setReleased` on the fixed list of `scripts/edit-project.mjs`. Not built: a release per part or per list, the check state per line.
Built for the workshop documents ([decision 0104](../decisions/0104-one-binder-and-one-release-function-for-every-workshop-document.md)): the workshop binder, the plan set and the shop drawings carry the same mark from the project's release state on every page and in every title block (`utils/releaseText.ts` `releaseMarkOf`); the binder's cover and the plan set also name the model's fingerprint of the plan sets. A release also holds the key dimensions and wall fixings; a printed plan set does not void it ([decision 0085](../decisions/0085-what-else-a-release-holds.md)).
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
- **A first order list is built** ([04](04-drawer-runners.md), [decision 0053](../decisions/0053-the-order-list-counts-what-the-plan-uses.md)): hardware grouped by article number with its accessories, the sheets of the sheet layout and the bars of the bar plan (waste in whole sheets and bars), fasteners and parts bought ready, with "no price" where the app has none; print and CSV (`utils/orderList.ts`, `components/panels/OrderListPanel.tsx`).
- **Built since** (decisions [0134](../decisions/0134-each-material-says-how-it-is-bought.md), [0135](../decisions/0135-where-a-part-comes-from.md)): stock forms per material stored in the project (`Project.materialStock`: sheets of their own size, bars of their own length, by the piece, by the m², cut by a supplier), for catalogue and project materials; the sheet layout nests only sheet material at its own size; supplier cuts listed per supplier with finished sizes (stone, glass and metal by default); pieces counted, m² summed; parts after a site survey in a group of their own with their planned sizes; parts from stock on hand laid out apart and not ordered; the list grouped by where the parts come from on request. Still open from this item: the planing allowance per material, stock on hand set against the need (quantities), waves, order readiness, a model version, one-off lines and the gates.

Size: M. The cutting kernels exist; the open part is the data per material.
Source: wish list; the fork's requirement notes (draft).

**Workshop binder and part sheet.**
One PDF for the workshop, with the same part labels throughout:
- the cut list and every sheet of the nesting;
- the part drawings and the drilling plans;
- the assembly instruction;
- optional labels;
- a print of a story stick, as one physical reference instead of measuring.

A part sheet per part brings its cutouts, drilling plan and key dimensions together.
Today: **the binder is built** ([decision 0104](../decisions/0104-one-binder-and-one-release-function-for-every-workshop-document.md)): one print with a cover, the cut list, every sheet of the sheet layout, the bar plan, a drawing per part, the drilling list, the assembly instruction with its pictures and step checks, the plan set and optional labels; each section on pages of its own, printable alone; every page with the project's name, page number and draft mark (`utils/binder.ts`, "Workshop binder" panel). Still open: the story stick, and a part sheet with a part's drawing, drilling plan and key dimensions on one page (the part drawing shows all three, but several parts share a page).
**Built without the window** ([decision 0110](../decisions/0110-every-workshop-document-has-one-builder-for-window-and-script.md)): `scripts/export-documents.mjs` writes the binder and every document in it into a folder with a manifest (each file's release state, the model's fingerprint and its hash, the settings used), from the builders the panels call, so the window and the command give the same bytes; the shop drawing of each part is a file of its own (a first step to the part sheet), and the assembly pictures are the window's 3D pictures, drawn in a window that is never shown, or line pictures from the model's geometry where WebGL draws none, said so ([decision 0112](../decisions/0112-without-webgl-the-instruction-shows-line-pictures-said-as-such.md)). `--pdf` prints the binder as PDF with Electron in a window that is never shown.
Size: M, in steps that are each usable (the binder built).
Source: the fork's working notes.

**A manufacturing workspace.**
A third workspace beside design and assembly:
- parts grouped by role, the model coloured by role;
- nesting per sheet material with a grain rule per role (end panels upright, fronts across) and the saw cut;
- the drilling picture, parts list, cost and edges;
- the exports.

The fork mocked it up and half built it, then removed it; that code is not published.
Today: **built as a first form** ([decision 0182](../decisions/0182-a-manufacturing-workspace-reads-the-design.md)): the outputs, the release gate, the cross-checks and the findings for the workshop, the design read only. Still open: the model coloured by role, nesting with a grain rule per role and the saw cut, releasing from there (an open decision; it is a design change, decision 0081).
Size: M.
Source: the fork's workspace mock-ups.

**Workshop help with experience knowledge.**
- **Per work step** (plane, cut to length, drill, notch): the moves in order, what to watch, and the tricks of the trade.
- **Each piece of knowledge** has a statement, a reason, a source and the kind of source.
- **Three tiers:** a short line at the input, a hint when something happens, an expandable tip.
- **A part points to the steps it needs.** Assembly moves and the check list per step use the same form.
Today: **the framework is built** ([decision 0185](../decisions/0185-workshop-tips-carry-their-source.md)): tips per kind of step and per part, each with a statement, a reason, a named public source and its kind, in three tiers; five tips. Still open: the moves in order per work step (plane, cut to length, drill, notch), tips at the input fields, more content — each with its source.
Size: L; the content is the risk, not the code.
Source: wish list.

**Can it be put in? (first stage)**
Report a closed cutout that another part passes through: a post in a hole that is closed all round cannot be inserted. A second stage generates the notch: open towards a chosen side, with a set clearance.
Today: an overlap inside a cutout is simply not a collision (`utils/collision.ts:220-227`), and a round hole counts as its square ([W13](../known-defects.md)). Nothing looks at whether the cutout is open.
Size: S.
Source: wish list; the fork's check scripts.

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
Today: a step has a title, a note and its boards (`types/furniture.ts:165-171`). **Built in part** ([decision 0183](../decisions/0183-the-assembly-workspace-has-three-levels.md)): three levels in the window — the overview with every step's marks, the step, the hand move of one fastener line or one part with its picture and check — and a hold point where a step glues (check list, two people, temporary support, what if it does not fit), with workshop tips. Still open: build sections ending in a stable, measurable state, the fixed form of every step, the record of a step (persons, insertion direction, temporary supports as parts, dependent steps), parts that place themselves.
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
Built in part since ([decision 0140](../decisions/0140-the-suggested-order-follows-what-carries-what.md)): **precedence** from what carries what in the finished piece (the statics' supports and the joints, `utils/assemblySteps.ts` `supportGraph`): a step installs only parts whose carriers are installed before or with it, the roles only break ties; the steps are checked as built (build state, reach, insertion). Still open: step titles from the joining type, a joining direction per part, storing only the user's deviations, choosing the order by criteria, the ranking.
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
A first version is built ([decision 0141](../decisions/0141-a-part-must-come-in-along-a-straight-way.md)): every part of every step must come in along a straight way (front, top, left, right, back) as a swept box past the parts installed before; one that cannot is reported with the step that closes its last way, a way a part turned at an angle may block is "not known", and **order unknown** is said: a part whose free ways pass a part of its own step (`utils/insertionPaths.ts`); the drawer's check along its travel stays (`utils/drawerTravel.ts`). Still open: turning and tilting, paths that are not straight, support while moving, open dimensions as "unknown", tool corridors over groups of screws, removable panels and "removable means checked", the room's walls.
Size: L. Drawers pulled out are in [04](04-drawer-runners.md); fastener reach in [05](05-drillings-from-joints.md).
Source: fork review; a story drafted in the fork; the fork's check scripts.

**Check list per step.**
For every manufacturing and assembly step: what must be right here (with limits and how to check), where there is play, which later step depends on it, and who does it. Shown in the assembly workspace and the workshop help.
Today: built in part for assembly steps ([decision 0093](../decisions/0093-each-step-is-checked-as-built.md), `utils/buildStates.ts` `stepChecks`): per step the joints made, glue (cannot be undone), plumb, level, the diagonals of a frame closed in the step with their length, the wall fixings, a temporary support, the later steps that depend on it, and one person or two (25 kg, 2 m). The key dimensions to check at a step are listed with their limits ([decision 0102](../decisions/0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)), whether its parts can be put in ([decision 0141](../decisions/0141-a-part-must-come-in-along-a-straight-way.md)), and, with design entries, the entries that name the step; per part, the cut list and the shop drawings carry a check list from the design's requirements ([decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)). Still open: where there is play, who does it, manufacturing steps.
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
Today: one camera direction for all pictures (`utils/assemblySnapshots.ts:11-12`). Edges are drawn solid (`components/views3d/Board3D.tsx:567-578`). Earlier steps are ghosted (`Board3D.tsx:80-93`). **A view per step is built** ([decision 0184](../decisions/0184-a-step-may-choose-its-picture-view.md)): a direction and a framing per step, in the 3D and the line pictures; a picture of a hand move with its parts in colour. Still open: the wishes for the assembly view.
Size: S for the view per step; the rest M.
Source: the fork's working notes.

### Files and safety

**Replace before delete.**
Deleting a material or hardware item that is in use offers a replacement first, and is blocked otherwise. The count covers every user of the item, not only boards.
Today: the app asks and names the number of boards (`services/confirmRemoval.ts:11`, `utils/usage.ts:11-20`). A board left without its material then weighs 0 kg in the statics ([S23](../known-defects.md)).
Size: S.
Source: defect survey.

**A format version, and files in both directions.**
- **A version field.** A project file names its format version, so that a reader can tell an old or foreign file.
- **The question it answers.** Must a file written by the fork open in the upstream app? The fork asked for compatibility. Known cases:
  - saving adds part numbers to every board;
  - the fork reports that cutouts measured from the far edge are read wrongly by an older build (not checked here);
  - unknown fields are dropped on three objects ([E15](../known-defects.md)).
Today: `Project` has no version field (`types/furniture.ts:189-212`).
Size: S for the field; the compatibility rule needs a decision.
Source: the fork's requirement notes.

**Which file am I in?**
The window shows enough to tell the working file from a copy or a backup: its folder, its date, a mark for a copy. Copies get their own project id when they are made.
Today: the title shows the file name only (`hooks/useUnsavedChanges.ts:28-31`), and all copies share one project id ([E24](../known-defects.md)).
Size: S.
Source: the fork's acceptance notes.

**Outside tools learn what the app holds.**
The running app tells outside tools which file it has open, its hash, and whether it holds unsaved work. Today tools guess from the process list, the remembered path and the auto-save. This is the other direction of [02](02-outside-changes.md).
Today: the remembered file holds only path and hash (`src/main/lastFile.ts:16-20`).
Size: M.
Source: fork review.

### UI and wording

**One list of findings for all checks.**
- **One list** holds the findings of statics, collision and joints. Each has a rank, a place, a certainty and a state: open, seen, accepted with a reason, or resolved.
- **Getting around:** next and previous keys, a filter by source, the value on hover.
- **Two ways back and forth.** A finding leads to its part, and the part shows its findings.
- **The AI context reads the same list.**
Today: separate overlays. The collision overlay names nothing ([E26](../known-defects.md)), the statics labels pile up ([S30](../known-defects.md)), and the joint markers have no legend ([E29](../known-defects.md)).
Built since: the list, its filters, next and previous, the jump to the part and its check, one light (see "Already built", [decision 0180](../decisions/0180-one-list-of-findings.md)). Still open: a finding's state (open, seen, accepted with a reason, resolved), its certainty apart from its severity, the value on hover, the part's findings in the properties card, the AI context reading the same list.
Size: M.
Source: the fork's analysis of the views.

**One colour, one meaning.**
Every colour is explained, and each has one meaning. A status key (for example "black measured or decided, red estimated, grey planned") is used the same way in every view.
Today: a part has a colour of its own beside its material's colour, and the two can drift (`types/furniture.ts:87, 158`). Most joint markers share one grey ([E29](../known-defects.md)).
Built since: one palette of states, guarded (see "Already built", [decision 0181](../decisions/0181-one-colour-per-state.md)); the joint markers have a colour per type and a legend (E29). Still open: the views the guard still lists (the statics summary, the outputs' panels and print builders, the room's 3D layers, the design module), a status key of how a value is known, and a part's own colour drifting from its material's.
Size: S.
Source: the fork's notes on pictures.

**A calm interface.**
- **Only what the situation needs.** The rest is found when needed.
- **Each view says** which task it serves, and what it shows and what it leaves out.
- **Overview and detail** can be switched in the same picture, in one reference frame.
- **Forms have a hierarchy**, and a hint sits next to what it belongs to.
The fork rated the current interface poorly and deferred a redesign; it should start from what users need to understand.
Today: built in part: the statics labels are loud only where something fails ([decision 0082](../decisions/0082-the-statics-view-has-three-levels.md)), the list of findings and its light show only what needs attention by default, the assembly workspace shows overview and detail in three levels. Still open: each view saying what it shows and leaves out, the hierarchy of the forms.
Size: L.
Source: the fork's working notes.

**Edit cutouts on the part drawing.**
Click a dimension and type, drag a cutout, click an edge to measure from it, with the hint at the cutout. A short help explains how to choose the reference edge and the centre of a round hole. The fork has a working browser prototype.
Today: the cutout editor is a form (`components/overlays/CutoutEditor.tsx`), with no pointer handling.
Size: M.
Source: the fork's working notes.

### Tooling

**A test in the real app.**
Start the built Electron app in a test, press real keys, save through the real handler. Prior work:
- **A first test** that starts the built app through Playwright's Electron driver, a native key helper for macOS, and a drag guard. An implementation candidate exists in the fork but is not published; it is marked unfinished.
- **A technique the fork used on macOS:** a small native add-on posts key events, the built main process runs with a throwaway user-data folder, and the state is read through `window.__projectStore`. It works only while the window has key focus.
Today: no test starts Electron; the end-to-end tests drive the renderer in a browser with a stand-in for the Electron API (`tests/e2e/`).
Size: M.
Source: code review; fork review notes.

**Named scope and a stable interface for outside evaluations.**
- **A small supported interface.** Scripts that import the app's code to check a project file get one. *Built in part:* one loader for scripts (`scripts/lib/app.mjs`) loads the app's TypeScript with every import form it uses and gives the window's words; the workshop documents have builders a script calls as the window does (`utils/documentSet.ts`, [decision 0110](../decisions/0110-every-workshop-document-has-one-builder-for-window-and-script.md)). No contract test, and no list of what is stable.
- **Every result names** its scope (ticked assemblies or all) and its code version.
- **What is exported.** The interface exports the "problems only" filter and the report texts, so that tools do not copy them and drift.
- **A contract test** breaks when either side changes, including how "unsure" is passed on. A tool that kept only the status once showed "ok" where the app said "unsure".
Today:
- The scope is one function (`utils/activeParts.ts:46-65`, `staticInputs`).
- The contact texts and the filter can be imported (`services/contactText.ts:21, 57`), but the per-board notes for the AI cannot (`services/chat.ts:47`, not exported).
- `simulateStatics` takes any set of boards (`services/static-sim.ts:1221`).
- There is no contract test.

Belongs with [01](01-headless-editing.md).
Source: reliability card; fork review.

**Run the tests before a commit.**
A CI run of typecheck, unit and end-to-end tests on macOS and Windows for every push. End-to-end tests run on a fresh port and record the build they tested.
Today: no CI configuration ([T9](../known-defects.md)), and Playwright reuses a server already running on its port ([T8](../known-defects.md); `playwright.config.ts:28`).
Size: S.
Source: the fork's rule check; fork review.

**Cross-checks of all outputs, and an impact report per change.**
- **One test per question,** such as "where is this board", "where is this cutout", "do these two touch" or "how heavy is it". It compares every consumer of the same boards, with half millimetres, rotations and notches in standing parts.
- **An impact report per change:** a before and after across statics, cut list, nesting, DXF, assembly and cost, on a copy of a large real model, with every difference explained.
- **Known crossings get tests.** For example, the load report and the auto-save (discarding after a report).
Today: the guard tests check where a value is read, not what the consumers make of it ([T10](../known-defects.md)).
Size: M.
Source: fork review; the fork's package plans.

**A trust map per function and code version.**
Each app function has a traffic light per code state (reliable, with care, not reliable, not computed), with its evidence. A planner, or a planning tool, reads it before trusting a result, and every finding from the app names the tool, the code state and the line of the map.
Today: [known-defects.md](../known-defects.md) is such a list for one code state; nothing keeps it per version or lets a tool read it.
Size: S.
Source: the fork's working notes.

## The fork's check scripts

The fork kept 37 scripts next to its project, and 35 of them stand for something the app cannot do yet. Most of the scripts that write the project file did so with plain `JSON.stringify` and no validation by the app. They were one-off rebuilds, later replaced by one change script with a guard. The two scripts not listed here served the way of working, not the app.

| # | What the script does | App capability it stands for | Covered by |
|---|---|---|---|
| 1 | Adds levelling shims under a base at fixed places, with a material for them | Levelling elements as a modelled concept | backlog "Levelling and compensation" |
| 2 | Moves every face beyond a plane, stretches the parts that cross it, moves joints, shortens screws | Stretch by a plane | backlog "Bulk edits by a plane" |
| 3 | Reports the gap between every pair of visible parts that face each other | Reveal and joint-gap report | backlog "Key dimensions", stage 2 |
| 4 | Follows vertical dimension chains from the underside of the top down to the floor | Tolerance chains | backlog "Key dimensions", stage 3 |
| 5 | Finds which part dimensions lie in a closed chain, and so must be exact | Critical dimensions | backlog "Key dimensions", stages 1 and 3 |
| 6 | Changes the cross-section of every timber part; fixed faces stay, others follow their neighbours, conflicts are reported | Section change with neighbours following | backlog "Bulk edits by a plane" |
| 7 | Lists parts lying over a gap of 0.5–5 mm, which the statics then counted as support | Gap-as-support warning | already built ([decision 0006](../decisions/0006-air-counts-only-when-explained.md)) |
| 8 | Adds glued joints for a set of touching parts | Joints from contacts | backlog "Split a part; notch around a part; joints from contacts" |
| 9 | Moves runner hardware from a drawer bottom to each drawer side | Runners on the right parts, as a pair | [04](04-drawer-runners.md) |
| 10 | Adds the joints an appliance's manual asks for (front screwed to the side panels) | Appliance fixing from installation data | backlog "Installation requirements of appliances" |
| 11 | Per cutout: which parts pass through, with how much play per side, and what blocks the opening behind it | Insertability; what lies behind an opening | backlog "Can it be put in?"; [07](07-room-reference.md) item 7 (built: what lies behind it, for a cutout that names its room element) |
| 12 | Cuts notches around passing posts, open towards the wall, with clearance | Generate a notch around a part | backlog "Can it be put in?" (second stage) |
| 13 | Sets an appliance's weight from its data sheet | Appliance data from the data sheet | already built (`Board.weightKg`); the rest in backlog "Installation requirements of appliances" |
| 14 | Lists the parts in a region of the model | Spatial query | [09](09-design-module.md) part 6 (an id and its neighbours); backlog "Named scope and a stable interface" |
| 15 | Lists the parts present at only one of two shelf heights | Spatial query | as 14 |
| 16 | Checks whether two shelves could swap heights: what they would hit, rest on, and be joined to | "What if" check of a variant | backlog "Design variants" |
| 17 | Validates a file, counts parts and joints, and compares collisions before and after a change | Change report | [01](01-headless-editing.md) dry run; [02](02-outside-changes.md) "compare" |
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
| 28 | Changes the worktop height: parts above a plane move, crossing parts stretch, appliances stay, joints move; warns about stretched parts with cutouts | Stretch by a plane; parametric overall height | backlog "Bulk edits by a plane" |
| 29 | Applies a change list (set, create or remove a part, joint, hardware item or material; a "before" guard; a base hash) to a temporary copy, runs the checks, backs up, logs, replaces atomically; aborts if the file changed | Headless editing with the app's rules; outside-change guard | [01](01-headless-editing.md) (built; a request names the ids of what it creates, so it can create and join in one run: [decision 0111](../decisions/0111-a-script-names-the-ids-it-creates-and-the-time-of-its-change.md)); [02](02-outside-changes.md) item 4 |
| 30 | Shows what the validator would change on load (by id), and joints stored in an assembly that holds neither board | Load report; joint ownership | already built (`utils/loadChanges.ts`, `utils/activeParts.ts`); [01](01-headless-editing.md) item 4 |
| 31 | Splits a shelf lengthwise into two boards, with a joint gap and air to the posts | Split a part | backlog "Split a part; notch around a part; joints from contacts" |
| 32 | Lists every value that is not measured (photo, estimate, computed, open), with tolerance, source, parts and the entries that depend on it | How a value is known, and what depends on it | [07](07-room-reference.md) items 2 and 6 (built: the room list shows every value with status, source and tolerance; what depends on it, not yet); [09](09-design-module.md) parts 1 and 8 |
| 33 | Runs the statics without a window and lists what "problems only" would show; "unknown" is never 0 | Headless statics with a named scope | backlog "Named scope and a stable interface" (the scope is built) |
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
