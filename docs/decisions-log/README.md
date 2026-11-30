# Decisions log

Each file records one decision that shapes how the app behaves: what the problem was, what was decided, and what follows from it. A record is not edited after it is accepted. When a decision changes, a new record replaces it, and the old one gets the line "Superseded by NNNN".

The CHANGELOG says *what* changed and links here for *why*. The code keeps each rule in one place; the record names that place and the test that guards it. Code paths are relative to `src/renderer/src/` unless they start with `src/` or `tests/`.

| # | Decision | Origin |
|---|---|---|
| [0001](0001-smallest-dimension-is-thickness.md) | The smallest dimension of a board is its thickness | upstream, 2026-11-01 |
| [0002](0002-long-term-characteristic-strength.md) | Boards are rated against long-term characteristic strength | upstream, 2026-11-02 |
| [0003](0003-part-labels.md) | Every part has a fixed label: short word + number | fork |
| [0004](0004-tick-counts-eye-hides.md) | The tick decides what counts; the eye only hides | fork |
| [0005](0005-assembly-workspace-reads-the-design.md) | The assembly workspace reads the design, it does not change it | fork |
| [0006](0006-air-counts-only-when-explained.md) | A gap between boards counts only when something explains it | fork |
| [0007](0007-numbers-stay-as-typed.md) | A number stays as it was typed | fork |
| [0008](0008-loading-reports-every-change.md) | Loading never changes a file silently | fork |
| [0009](0009-same-input-same-statics.md) | The same project gives the same statics, and the check says where they cannot hold | fork |
| [0010](0010-joint-belongs-to-its-boards.md) | A joint belongs to its two boards | fork |
| [0011](0011-safe-saving.md) | Saving is atomic and never replaces what it may not write | fork |
| [0012](0012-deleting-used-items-asks.md) | Deleting something in use asks first; it is not a lock | fork |
| [0013](0013-a-support-must-be-held.md) | An end contact is a support only when it is held | fork |
| [0014](0014-one-report-per-contact.md) | One report per contact, in one of five kinds | fork |
| [0015](0015-size-and-formula-stay-together.md) | A size and its formula stay together | 2026-11-28 |
| [0016](0016-ids-are-unique-and-kept.md) | Part, assembly and joint ids are unique, and a part keeps its id | 2026-11-28 |
| [0017](0017-unknown-fields-are-kept-and-named.md) | A field the app does not know is kept and named | 2026-11-28 |
| [0018](0018-guarded-project-writes.md) | A project file is written only over the version the writer read | this repository |
| [0019](0019-the-open-file.md) | The open file is its path and its content, and the main process is asked first | this repository |
| [0020](0020-a-joint-holds-only-when-it-can.md) | A joint holds only when it can, and the joints of a pair count together | statics |
| [0021](0021-press-only-joints.md) | An elastic bed and a loose lay-in only press | statics |
| [0022](0022-payload-by-part-role.md) | The payload per shelf follows the part role | statics |
| [0023](0023-stone-deflection-limit.md) | Stone, and what carries stone, may sag much less | statics |
| [0024](0024-unknown-is-not-checked.md) | What the model cannot rate is not checked, never computed with a stand-in | statics |
| [0025](0025-loops-are-closed.md) | Loops are closed by repeated passes, and the worse order is shown | statics |
| [0026](0026-load-path-and-contacts-per-board.md) | The load path is shown apart from the rating; contacts are judged per board, from evidence | statics |
| [0027](0027-joints-hinge-first-the-pull-is-shown.md) | Fastened joints hold as hinges first, and their pull is handed on | statics |
| [0028](0028-a-part-may-name-its-thickness.md) | A part may name its thickness; otherwise the smallest dimension is the thickness (supersedes 0001) | 2026-11-28 |
| [0030](0030-every-drilling-from-one-list.md) | Every drilling comes from one list, placed from where the parts touch | workshop |
| [0031](0031-a-fastener-needs-a-free-tool-path.md) | A fastener needs a free tool path at its step (first version) | workshop |
| [0032](0032-machining-from-a-named-edge.md) | A machining step is measured from a named edge, on a named face | workshop |
| [0033](0033-grooves-and-miters-come-from-the-joint.md) | A dado's groove and a miter come from the joint, and follow the parts | workshop |
| [0040](0040-room-axes-and-the-finished-surface.md) | The room uses the parts' axes, and a gap to a wall is measured from its finished surface | room |
| [0041](0041-room-values-open-and-within-tolerance.md) | A room value says how it is known; an open value answers "unknown", a tolerance "within the tolerance" | room |
| [0042](0042-the-room-is-shown-and-checked-never-counted.md) | The room is shown and checked, never counted | room |
| [0043](0043-a-cutout-names-what-it-frees.md) | A cutout may name what it is for; the check looks along the part's thickness to the element it frees | room |
| [0050](0050-runner-data-lives-on-the-hardware-item.md) | A runner's data and box rules live on its hardware item; the catalogue gives no article numbers or rules | drawer runners |
| [0051](0051-travel-direction-comes-from-the-drawer.md) | A drawer pulls out along the depth of the part that carries its runner; two checks, in use and when put in | drawer runners |
| [0052](0052-a-runner-is-no-support.md) | A runner is no support in the statics; it bridges only its gap range, as before (superseded by 0121) | drawer runners |
| [0053](0053-the-order-list-counts-what-the-plan-uses.md) | The order list counts what the plan uses, groups by article number, and a missing price stays missing | drawer runners |
| [0060](0060-values-along-and-across-the-grain.md) | A material may give its stiffness and strength across the grain, and the check uses them for every category | statics |
| [0061](0061-no-direction-is-computed-both-ways.md) | A part without a usable grain direction is computed both ways, and rated only where both agree | statics |
| [0062](0062-required-grain-is-derived.md) | A grain direction the check relies on is required in the outputs, derived each time and never stored | statics, workshop output |
| [0070](0070-design-entries-live-beside-the-project-file.md) | Design entries live beside the project file, never in it | design module, 2026-11-29 |
| [0071](0071-an-entry-points-and-keeps-fingerprints.md) | An entry points into the model by id and keeps fingerprints, never values | design module, 2026-11-29 |
| [0072](0072-four-kinds-of-not-ok-and-typed-criteria.md) | Four kinds of "not OK yet"; typed criteria are met, not met or unknown | design module, 2026-11-29 |
| [0073](0073-the-ai-gets-an-id-and-its-neighbours.md) | The AI gets an entry and its neighbours, and why each is shown | design module, 2026-11-29 |
| [0080](0080-outputs-are-a-draft-until-released.md) | The workshop outputs are a draft until released, and a release holds only while the parts are the same | ui |
| [0081](0081-releasing-is-a-design-change.md) | Releasing for cutting is a change of the design, locked in the assembly workspace | ui |
| [0082](0082-the-statics-view-has-three-levels.md) | The statics view has three levels, read from the one simulation; only what fails is loud | ui |
| [0083](0083-the-room-is-edited-in-the-window.md) | The room is edited in the window by the same rules as without it; a measured value is replaced only with a reason | ui |
| [0084](0084-the-statics-light-counts-with-the-overlay-off.md) | The statics light counts what fails also while its overlay is off, a moment after the last change | ui |
| [0085](0085-what-else-a-release-holds.md) | A release also holds the key dimensions and the wall fixings; a printed plan set does not void it | integration |
| [0090](0090-one-groove-depth-in-the-statics.md) | The statics reads a groove from the joint's machining; an end in a part without a groove joint holds nothing | stability and assembly |
| [0091](0091-a-wall-carries-only-through-a-wall-fixing.md) | A wall carries only through a wall fixing on the part | stability and assembly |
| [0092](0092-stability-of-a-free-standing-piece.md) | Whether a free-standing piece tips is estimated about the sides of its footprint, against a stated outside load | stability and assembly |
| [0093](0093-each-step-is-checked-as-built.md) | Each assembly step is checked as built, and its check list and crew are derived, never stored | stability and assembly |
| [0094](0094-racking-is-braced-or-not-checked.md) | Racking is "braced by …" or "not checked", per vertical plane, never "ok" | stability and assembly |
| [0100](0100-a-groove-excuses-only-the-overlap-it-cuts.md) | A dado's groove excuses only the overlap the outputs cut; where it is not known, the pair is neither a collision nor clear | collision, workshop documents |
| [0101](0101-fastener-places-stated-per-joint.md) | A fastener row may state its places along the joint from a named end; the count follows them, and without them the spread stays even | workshop documents |
| [0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md) | A key dimension is an annotation between two faces, checked against the model; it is never ok when it cannot be checked or is to be marked | workshop documents |
| [0103](0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md) | A plan set is drawn from the parts that count as they are now; every printed set is a revision with the model's fingerprint and what changed | workshop documents |
| [0104](0104-one-binder-and-one-release-function-for-every-workshop-document.md) | The workshop binder is built from the outputs' own functions; every workshop document reads one release function and says "draft" until released | workshop documents |
| [0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md) | Every workshop document has one builder, which the window and a script call alike; a set written by the command is dated by a day and named by its manifest | headless |
| [0111](0111-a-script-names-the-ids-it-creates-and-the-time-of-its-change.md) | A script may name the ids of what it creates and the time of its change; a new time alone is no change | headless |
| [0112](0112-without-webgl-the-instruction-shows-line-pictures-said-as-such.md) | Without the window, the instruction's 3D pictures are drawn in a window that is never shown; without WebGL, line pictures from the model geometry, said as such | headless |
| [0120](0120-small-changes-give-small-changes.md) | Small changes give small changes: a layer carries no moment at its own ends, and a joint's area presses only at its nodes | statics |
| [0121](0121-a-runner-pair-carries-its-drawer.md) | A runner pair carries its drawer across the gap it bridges, and its load is compared with its capacity | statics |
| [0122](0122-a-pull-is-handed-on-only-where-it-is-held.md) | A pull is handed on only where something holds it | statics |
| [0123](0123-a-fastener-may-go-through-a-third-part.md) | A fastener may go through a third part: the statics and the drilling list follow the same path | statics, workshop documents |
| [0124](0124-a-part-nothing-holds-says-what-is-missing.md) | A part nothing holds says what is missing: the parts it only touches, and the fittings the statics reads no connection from | statics |
| [0130](0130-a-bracket-screw-goes-into-one-part.md) | A fastener has its own direction; a bracket's screws go into one part each, never through one into the other | modelling |
| [0131](0131-the-part-front-names-its-edges.md) | Where a part's or assembly's front faces names its edges and faces, lays out its drawing and gives the front edge | modelling, workshop documents |
| [0132](0132-cutouts-that-share-an-edge-are-one-shape.md) | Cutouts that share a stretch of edge are one shape; overlapping, slivers and corner points are still refused | modelling, workshop documents |
| [0133](0133-room-tolerance-per-side-and-zones-of-several-boxes.md) | A room element's tolerance may differ per side, and it may keep several zones free; a finding is judged on the side that matters | room |
| [0134](0134-each-material-says-how-it-is-bought.md) | Each material says how it is bought (sheets of its size, bars of its length, pieces, m², a supplier's cut); only sheet material is nested | workshop documents, order list |
| [0135](0135-where-a-part-comes-from.md) | A part says where it comes from (stock, bought material, supplier, site survey, bought ready); the order list groups by it | workshop documents, order list |
| [0136](0136-a-surface-finish-says-whether-glue-holds.md) | A part's surface finish (or its role's) is printed in the cut list and drawings; glue on a face that takes none is reported | modelling, workshop documents |
| [0137](0137-an-appliance-states-its-installation.md) | An appliance states its installation requirements per project (niche, gaps, connection zones, fixings); the furniture around it is checked, not known is never met | modelling |
| [0140](0140-the-suggested-order-follows-what-carries-what.md) | The suggested assembly order follows what carries what in the finished piece; the part roles only break ties | assembly |
| [0141](0141-a-part-must-come-in-along-a-straight-way.md) | A part must come in along a straight way past what is installed before; one that cannot is said with the step that closes its last way | assembly |
| [0142](0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md) | The design module writes entries in the window, marks the outputs that list a part, and checks an entry at the step it names | assembly, design module |
| [0150](0150-a-bulk-edit-by-a-plane-moves-what-lies-beyond-and-stretches-what-crosses.md) | A bulk edit by a plane moves what lies beyond it and stretches what crosses it; what is measured keeps its reference edge | modelling tools |
| [0151](0151-split-notch-and-joints-from-contacts-follow-where-things-lie.md) | Splitting, notching around a part and joints from contacts follow where things lie; proposed joints wait for confirmation | modelling tools |
| [0152](0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md) | Same function, same material is a finding; an exception gives its reason | modelling tools |
| [0153](0153-compensation-is-stated-on-the-part-that-takes-it-up.md) | Compensation is stated on the part that takes it up, and the assembly says where it is planned | modelling tools, assembly |
| [0154](0154-a-material-grade-names-its-class-and-source-unknown-is-not-checked.md) | A material's grade names its strength class and who graded it; an unknown class is not checked | modelling tools, statics |
| [0155](0155-consumables-are-estimated-from-the-model-said-as-guide-values.md) | Consumables are estimated from the model, each with what it rests on, the guide values said as such | modelling tools, workshop output |
| [0156](0156-a-used-item-is-replaced-before-it-is-deleted.md) | A material or hardware item in use is replaced before it is deleted, and stays otherwise (replaces the question of 0012) | modelling tools, editing |
| [0157](0157-variants-are-compared-as-the-outputs-count-them.md) | Two design variants are compared as the outputs count them; choosing one ticks exactly its assemblies | modelling tools |
| [0158](0158-a-cutout-dragged-on-the-part-drawing-keeps-its-reference-edges.md) | A cutout dragged on the part drawing keeps its reference edges; the drawing shows what the DXF cuts | modelling tools, workshop output |
| [0160](0160-two-touching-limits-for-two-questions.md) | Two touching limits for two questions (collision 0.01 mm, statics 0.5 mm and the rest); where they must agree, they do | statics |
| [0161](0161-a-screwed-groove-holds-as-a-line-and-braces.md) | A groove engaged and screwed holds an end as the groove alone does, as a line; the screws brace the host; a ventilation gap is air that is meant | statics |
| [0162](0162-each-support-says-how-its-capacity-is-known.md) | Each support says how its capacity is known: proven, exceeded, assumed or not known | statics |
| [0163](0163-a-deflection-limit-per-case-set-per-part.md) | A deflection limit per case (general, shelf under load for years, ceramic tile, stone), with its source, set per part | statics |
| [0164](0164-a-broken-load-path-names-its-chain-and-why.md) | A part without support says why; a broken load path names its chain and why it ends there | statics |
| [0165](0165-a-joint-braces-only-in-the-direction-it-holds.md) | A joint braces a panel only in the direction it holds; a groove alone does not hold its host | statics |
| [0166](0166-the-whole-structure-is-not-solved-at-once-yet.md) | The whole structure is not solved at once yet; why, and what it would need | statics |
| [0167](0167-load-bearing-only-once-carried-as-finished.md) | A part is load-bearing at a step only once it is carried as in the finished piece; service and removal states are not built | statics, assembly |
| [0168](0168-a-narrow-load-is-read-as-it-spreads.md) | A standing board reads a narrow load as it spreads, and what rests on its top for its bearing | statics |
| [0170](0170-a-project-file-names-its-format.md) | A project file names its format; a newer one is read only, a file for an older app leaves out, and names, what it does not know | files |
| [0171](0171-the-running-app-says-what-it-holds.md) | The running app writes what it holds (file, hash, unsaved, last save) into a state file; a script does not edit over unsaved work | files, scripts |
| [0172](0172-the-outputs-are-checked-against-each-other.md) | The workshop outputs are checked against each other, and every change has an impact report on the outputs and the checks | workshop documents, tooling |
| [0173](0173-a-trust-map-per-function-and-code-version.md) | A trust map per function, its light from the tests and the known defects, tied to a hash of its sources | tooling |
| [0180](0180-one-list-of-findings.md) | One list of findings gathers every check in the checks' own words, with severity, parts and where its detail is; a check not worked out is pending, never "nothing found" | UI |
| [0181](0181-one-colour-per-state.md) | One colour per state from one palette (critical, warning, unknown, not checked, ok grey, draft as critical, released green), guarded | UI |
| [0182](0182-a-manufacturing-workspace-reads-the-design.md) | A manufacturing workspace gathers the outputs, the release gate and the cross-checks, and reads the design like the assembly workspace | UI, workshop documents |
| [0183](0183-the-assembly-workspace-has-three-levels.md) | The assembly workspace has three levels (overview, step, hand move); a step that cannot be undone gets a hold point | assembly |
| [0184](0184-a-step-may-choose-its-picture-view.md) | A step may choose the view of its picture in the instruction and the binder; without one it keeps the fixed view | assembly, file format |
| [0185](0185-workshop-tips-carry-their-source.md) | Workshop tips are a framework; every tip carries a statement, a reason and a named public source | assembly |
| [0186](0186-an-empty-step-shows-the-parts-not-planned.md) | An empty step shows the parts not planned yet, faint, to be picked (E30) | assembly |
| [0190](0190-the-app-and-each-project-keep-a-decisions-log-of-their-own.md) | The app and each project keep a decisions log of their own; neither takes the other's decisions | documentation |
| [0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md) | A project's decisions log is a page built from its entries by one builder, for the window and the export; superseded entries stay, marked; one rule says what provenance is and leaves it out | design module |
| [0192](0192-an-entry-gives-its-reason-apart-from-statement-wording-and-source.md) | An entry gives its reason in a field of its own, apart from statement, wording and source; the format version stays 1 | design module |
| [0193](0193-the-assistant-always-gets-the-decisions-in-force.md) | The assistant always gets the decisions in force, in short, within a stated budget; what the budget cuts is named; it is told that it does not decide | design module, AI |
| [0194](0194-an-entry-says-through-which-door-it-came.md) | An entry says through which door it came, the window or a script, set by the code path; what a script entered is marked until a person confirms it in the window; an old file reads "not known" | design module, scripts |
| [0195](0195-the-bearing-on-a-top-edge-is-all-a-part-hands-there-over-its-whole-contact.md) | The bearing on a standing board's top is all a part hands there, over its whole contact, not one node's piece (S52) | statics |
| [0196](0196-a-hand-check-case-is-checked-in-itself-and-against-the-app.md) | A hand check case is checked in itself and against the app; what the app cannot give is "not comparable", never "ok" | statics, scripts |
| [0197](0197-a-fastener-of-no-size-is-none.md) | A fastener whose length or diameter is zero is none in the structural check; the file is not changed (S53) | statics |
| [0198](0198-a-standing-part-whose-foot-joint-is-across-air-stands-on-nothing.md) | A standing part whose foot joint goes across air, with nothing else at its foot, stands on nothing: "no adequate support", with the reason (S49) | statics |
| [0200](0200-a-bracket-states-its-split-and-reaches-over-a-gap.md) | A bracket's screws may state how they are split between the two parts, and a bracket reaches over a gap | manufacturing output |
| [0201](0201-the-plan-set-shows-the-room-and-dimensions-from-its-corner.md) | The plan set shows the room, and dimensions run from the room corner, each with how its value is known | manufacturing output |
| [0202](0202-bars-bought-rough-and-a-list-that-names-its-model.md) | Bars may be bought rough (a planing allowance per material), and the order list names the model it was made from | manufacturing output |
| [0203](0203-stock-on-hand-is-a-quantity-set-against-the-need.md) | Stock on hand is a quantity of sheets, bars or m², set against what the plan needs; the rest is ordered | manufacturing output |
| [0204](0204-an-order-line-says-whether-it-is-ready-and-a-one-off-says-so.md) | Every order line says whether it is ready to order and what it waits for; a material that cannot be bought again says so where it is ordered and cut | manufacturing output |
| [0205](0205-a-glued-sheet-is-planed-to-thickness-and-its-parts-cut-out-oversize.md) | A sheet form may state a planing allowance on the thickness and an allowance per part: the layout lays the rough parts out, the order names raw and finished | manufacturing output |
| [0206](0206-without-planned-steps-the-suggested-order-is-asked.md) | Without planned steps the suggested order is asked whether each part can be put in; a block is a warning in the list of findings | manufacturing output |
| [0207](0207-one-part-drawn-alone-is-its-part-sheet.md) | One part drawn alone is its part sheet: a page of its own at a larger scale; all parts as sheets on request | manufacturing output |
| [0208](0208-the-model-may-be-coloured-by-role.md) | The 3D model may be shown in the colours of the part roles: a view, with the colours the parts drawer uses | manufacturing output |
| [0210](0210-the-suggested-order-reads-the-reach-of-the-tool.md) | The suggested order reads the reach of the tool: a part in a fastener's way goes in after the joint, where an order can | assembly |
| [0211](0211-a-finding-is-open-seen-or-accepted-with-a-reason.md) | A finding is open, seen or accepted with a reason; the note holds while the finding is the same; a part shows its findings | findings |
| [0212](0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md) | A step says what it builds on, which parts are only placed, when a prop can go, and how its parts come in (words and an arrow in its picture) | assembly |
| [0213](0213-a-script-cannot-accept-a-finding.md) | A script cannot accept a finding; an accepted finding is to become an entry of the design module (supersedes 0211 in that point) | findings |
| [0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md) | The suggested order reads the insertion check and tipping, and takes a change only when it helps; a suggested step says how it joins its parts | assembly |
| [0215](0215-a-step-has-a-fixed-form-before-do-check-after.md) | A step has a fixed form (before, do, check, after) in the window, the instruction and the binder; a slab of stone or glass and a part cut to measure get a hold point like glue, and it is printed; the check list says where there is play | assembly |
| [0216](0216-a-finding-says-how-sure-it-is-apart-from-how-bad.md) | A finding says how sure it is (decided, unsure, open) apart from how bad; the severity stays the result's; a part shows its findings' numbers on hover while the list is open | findings |
| [0217](0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md) | A step's picture marks where a fastener out of reach goes in and shows the hidden edges of its own parts dashed, in the 3D and the line pictures alike; the step panel has a map of where the step works | assembly |
| [0218](0218-how-a-value-is-known-has-one-key.md) | How a value is known (known, estimated, open) has one key in the palette's colours; the room list, the drawer calculators and the release gate take their colours from the palette | colours |
| [0220](0220-a-part-may-say-that-it-carries-nothing.md) | A part may say that it carries nothing (a facing, a cladding); the statics never takes it as a support, and says what lies on it | statics, model |
| [0221](0221-the-app-opens-the-file-it-is-started-with.md) | The app opens the project file it is started with (an argument, a double click), through the window's guarded open; never over unsaved work | files |
| [0222](0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md) | An appliance's niche follows its front; a cut-out frees a connection zone; niche sizes are key dimensions under one limits rule | model |
| [0223](0223-plates-that-are-one-piece-say-so.md) | Plates that are one piece say so (an angle, a channel): one part with its section, rigid in the statics; the lists say which rows are one piece | model |
| [0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md) | Outside evaluations come through one interface with a contract: scope and code version named, "unsure" handed on | tooling |
| [0225](0225-the-gaps-there-are-are-reported-and-a-limit-may-be-one-sided.md) | The gaps there are between facing parts are reported, never judged; a gap becomes a rule as a key dimension, whose limit may be on one side only ("at least 3") | model |
| [0226](0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md) | A key dimension has a tolerance chain found from the parts that touch, judged worst case against stated tolerances and its compensating part; a measured size is a record beside the design | model |
| [0227](0227-the-layers-of-one-build-up-are-not-compared.md) | The layers of one build-up (face on face over nearly their whole area) are not compared by "same function, same material", and the result says how many were left out | model |
| [0228](0228-a-face-may-have-its-own-finish-and-cut-edges-of-a-coated-board-are-checked.md) | A face may have its own finish, and glue is judged by the face it lies on; the cut edges of a board that came coated are open until banded or sealed | model |
| [0229](0229-an-appliances-fixing-sides-ask-for-joints.md) | An appliance's fixing sides ask for joints: a side with its part and no joint is a finding, and the missing joints are added in one step without inventing screws | model |
| [0230](0230-what-a-map-by-id-holds-may-be-a-kind-of-object.md) | What a map by id holds may be a kind of object (the stock forms of a material): its fields are known, and a copy for an older format leaves out what that format does not know of it | files |
| [0231](0231-a-put-in-check-not-asked-yet-is-pending-and-its-hint-is-unsure.md) | Without planned steps the put-in check that was not asked yet is pending, the hint asks the one suggested order, and it is unsure | findings |
| [0232](0232-a-script-runs-the-structural-check-through-one-door-which-reads-the-entries.md) | A script runs the structural check through one door, and the interface for outside evaluations reads the entries file beside the project | tooling |
| [0233](0233-a-finding-is-accepted-by-an-entry.md) | A finding is accepted by an entry of the design module (a decision in force with its reason that points at the finding's key); seen is the window's mark, resolved is derived; a key names what a finding is about by id (supersedes 0211 in where the states are kept) | findings |
| [0234](0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md) | Notes on findings in the project file are kept and no longer applied; loading says so, and an accepted one can be turned into an entry | findings |
| [0235](0235-an-entry-may-take-a-number-that-was-never-given.md) | An entry's id is refused only when an entry has it or had it; the file keeps the numbers that were never given, and an entry may name one of them | design module |
| [0236](0236-the-assistant-reads-the-list-of-findings.md) | The assistant reads the list of findings the window shows, with its states: accepted named as accepted with its entry, what the statics sections say not repeated, within a stated budget | findings |
| [0237](0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md) | On the web page the entries are read only, and that is said before anything is typed: one rule for "this is the web page", asked by the entries in one place; no action on an entry and no accepting of a finding is offered there (supersedes 0240 in how the refusal is said) | web page, design module |
| [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md) | The web page is the same build, marked; it keeps nothing, on a server or in the browser, and one workflow, deliberately the only automation, publishes it | web page |
| [0241](0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md) | The example project is one folder of four files, written only by a script: the project file as it is, the entries and the decisions log without provenance; the script reports and never changes | web page |
| [0245](0245-who-decided-an-entry-is-never-who-put-it-into-the-model.md) | Who decided an entry is read from the record that set it to decided, else from who wrote it, never from who put it into the model; that is a line of its own in the decisions log, and the mark "decided by an AI or a tool" reads the same | design module |
| [0250](0250-the-views-draw-the-key-dimensions-not-within-their-limits-with-short-labels.md) | The views draw the key dimensions not within their limits by default, and those of a selected part, with short labels that give way to each other inside each view; a light in the HUD and the command palette set none, those or all; the full line on hover and for a selected part (supersedes 0102 in how they show in 3D) | UI |
| [0251](0251-the-properties-card-shows-the-fields-that-are-set.md) | The properties card shows the fields that are set and those a check asks about; the rest wait under "+ N more", and one list says each field's default | UI |
| [0255](0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md) | A wall or floor whose finished surface is known is drawn while its length, height or thickness is open, past the model and labelled with what is open; an element whose position is known is drawn flat where its size is open; a wall seen from behind fades; the checks never read the drawing (extends 0042; the plan set keeps 0201) | room |
| [0256](0256-one-mouse-layout-without-the-middle-button.md) | One mouse layout for every device, without the middle button: a right drag orbits round the part under the pointer, ⇧ + right drag pans, ⌥ + left drag does the same, a right click that does not move opens the menu, the wheel zooms towards the cursor in every view | ui |
| [0257](0257-a-new-room-starts-from-its-corner.md) | A new room starts from its corner: the back wall, the left wall and the floor on the planes through the origin, their coordinates assumed, every size open | room |
| [0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md) | The checks that cost a run (statics, the checks of every assembly step, the suggested order) are worked out in workers, once per version of what they read, and the checks of the steps only while something shows them; the last result stays, said as computing; one implementation, called directly by the scripts | performance |
| [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md) | One set of workshop settings (sheet size, kerf, rotation, grain; bar length, kerf, trim), kept in the project, edited in the sheet layout and shown as one line elsewhere; a release holds them once they differ from the start values (supersedes 0080 and 0104 in part) | workshop documents |
| [0266](0266-a-rows-state-in-a-workshop-list-is-one-chip.md) | A row's state in a workshop list is one state chip, each entry once with its title; what every row has is said once above the table; a property such as the grain is no state; columns empty in every row are left out on the screen | workshop documents |
| [0267](0267-an-open-price-is-no-price-and-a-sum-with-one-is-incomplete.md) | A price of 0 is a price not given; a sum with a line without a price reads "at least … – incomplete" in the unknown colour, on the screen, in print and in the CSV | workshop documents |
| [0268](0268-the-sheet-layout-prints-every-sheet-and-its-yield-is-no-state.md) | The sheet layout prints every sheet at once as its main action; the one-sheet export says so; the yield and the waste are neutral figures; the draft mark stands once on the screen | workshop documents |
| [0269](0269-one-title-key-per-workshop-document.md) | One title key per workshop document (its dialog's), shared by the panel hub, the dialog and the binder's section: Bohrliste, Werkstattzeichnungen, Stabplan …; the binder's dialog carries the release mark and real buttons like every output dialog | workshop documents |
| [0270](0270-the-drilling-list-is-grouped-by-part-and-shows-what-the-situation-needs.md) | The drilling list groups the holes by part with a head row and a part filter, folds the 32 mm row settings while no shelf-pin rows are planned, bounds its diagrams, and prints | workshop documents |
| [0271](0271-labels-in-a-drawing-give-way-and-a-drawings-choices-stand-above-it.md) | Labels in a plan sheet never overprint each other: a name moves to a free place, else stacks with a leader line; a drawing's choices stand in a toolbar above its preview, its footer holds the actions in one row | workshop documents |
| [0272](0272-a-sum-with-a-missing-price-says-it-is-incomplete.md) | A sum with a missing price says it is incomplete: "mind. … – unvollständig (n Materialien, m Beschläge ohne Preis)" in panel, CSV and print, in the colour of what is not known; a hardware price of 0 counts as none; the notes name what has none | outputs |
| [0273](0273-the-release-gate-shows-what-the-checks-report-now.md) | The release gate shows what the checks report now — the open findings by state for the statics, the room, the collisions and the whole list, each a link to its view; a check still being worked out says so, never 0 — and blocks nothing; its state is the release mark's banner | outputs |
| [0274](0274-an-entry-is-one-line-and-each-reason-is-said-once.md) | An entry is one line that opens on a click, contradictions first; each reason it is not OK is said once; the kinds of "not OK" take the state colours (a contradiction critical and in words), the status chip is calm, "Woher bekannt" apart from the status; "not OK" filtered by kind; the module's light like the others | design module |
| [0278](0278-every-view-is-framed-on-its-first-showing-after-a-load.md) | Every view is framed the first time it is shown after a project load, in both layouts, and a view the person moved is left alone; the web page opens its example in 3D | UI |
| [0279](0279-the-web-page-says-itself-in-one-line-and-offers-no-assistant.md) | The web page says itself in one line and, while its example is open, that the example is a project being planned; the status bar line only while the band is closed; no assistant offered on the web page (supersedes 0240 in part) | web page |
| [0280](0280-settings-apply-at-once-and-the-shortcuts-have-one-place.md) | Every setting applies at once and the settings close with one "Close"; the shortcuts have one place, the overview, which is a dialog like every other | UI |
| [0281](0281-the-panel-hub-names-each-panel-as-its-dialog-does.md) | The panel hub names each panel by its dialog's own title key, gives each item its own icon and shows the release gate first under Production with its state | UI |
| [0282](0282-the-room-list-says-first-what-it-finds.md) | The room list says first what it finds — a line of counts, the findings, the cutouts — and folds its elements to their open values, their history behind "Verlauf (n)" | room |
| [0284](0284-the-hud-starts-folded-and-each-light-says-what-it-counts.md) | The HUD starts folded to its lights (the shortcut lines for an empty project and when unfolded, remembered); each light says what it counts with its unit, what it cannot decide as "N offen" in the unknown colour, the joints count neutral; the row wraps between lights (supersedes 0084 and 0250 in part) | UI |
| [0285](0285-the-statics-say-quietly-with-a-marker-what-is-quiet.md) | On the model the statics label what fails, also a part without support, and mark what is quiet with a dot in its state colour whose text opens on hover; one mark per part; labels give way to each other; the legend starts folded to a short answer and a chip per count (supersedes 0082 in part) | statics |
| [0286](0286-one-bar-along-the-bottom-of-the-canvas-and-named-layers.md) | One bar along the bottom of the canvas: the HUD at its left, the legend beside it or above it, never over it; the bar ends left of the floating card and stands above the assembly timeline; named layers from scene to crash in `index.css` | UI |
| [0287](0287-the-canvas-keeps-560-px-and-the-right-column-holds-the-findings-the-card-and-the-assistant.md) | The canvas keeps 560 px: the right column (320 px) docks while it can, else lies over the canvas' edge; it holds the findings, the assistant and, in a window under 1400 px, the properties card, one at a time with tabs; the 3D selection tag no longer names the part the card names | UI |
| [0288](0288-framing-leaves-room-for-what-lies-over-the-canvas.md) | Every framing fits the model into the view less an inset per side for what lies over it — the tool strip, the HUD, the legend, the floating card, the timeline — and puts it in the middle of what is left | UI |
| [0289](0289-the-room-has-one-colour-and-the-assembly-workspace-shows-what-a-step-needs.md) | The room is drawn in one desaturated cool colour that is no state and no workspace's hue; the assembly workspace draws of it only the walls the shown step's parts are fixed to by name | room |
| [0290](0290-the-step-panels-picture-shows-what-stands-after-the-step.md) | The step panel's picture shows what stands after the step — its parts in colour, those before grey, the rest of the piece as an outline — on the dark chrome; no picture for a step without parts (supersedes 0217 in part) | assembly |
| [0291](0291-the-step-timeline-numbers-marks-and-colours-its-steps-and-a-step-name-keeps-its-end.md) | The step timeline numbers its steps (all, every fifth or every tenth), marks the shown one, colours a step by its worst mark and scrolls rather than clip; a step's name keeps its end where its row is narrow | assembly |
| [0292](0292-a-steps-parts-move-by-checked-rows-and-deleting-a-step-asks-twice.md) | A step's parts move to another step by checked rows and one action, one part through its row's menu; deleting a step asks twice; one paging hint; one word for leaving a workspace | assembly |
| [0293](0293-the-statics-overview-says-its-answer-first-and-fits-its-table.md) | The statics overview says its answer and counts first; payload, limits, load balance and stability are one closed disclosure, a piece that tips one line that opens it; the table fits its dialog with the rating after the part, a part's notes a row under it; the palette's colours, one weight format, the shared dialog, crumbs only once reachable (supersedes 0082 in part) | statics |
| [0295](0295-the-rooms-open-values-are-short-labels-on-the-model-that-give-way.md) | The room's open values are short labels on the model — the name, cut, and an "offen" mark in the unknown colour —, the sentence on hover and for the room list's open row; the labels give way to each other or to a dot (supersedes 0255 in part) | room |
| [0296](0296-text-can-be-copied-and-every-modal-is-the-one-dialog.md) | Text can be selected and copied except on the strips that take clicks and drags; every modal is the one dialog (the calculators, the joint dialogs and the panel hub too) in one of four widths, with one close button, closed by a click beside it only when the press began there; one menu at a point | UI |
| [0297](0297-one-type-scale-one-label-and-text-that-reads.md) | One type scale — label 10 px (capitals, keys, badges), meta 11 px, body 12, title 14 — and one uppercase label; nothing that is read is under 11 px; the hint grey at 4.6:1, the glass card's faint white gone | UI |
| [0298](0298-amber-is-only-the-warning-the-accent-and-the-assembly-have-hues-of-their-own.md) | Amber is only the warning: the accent is a desaturated wood tone, the assembly workspace pink; a switch that is on is the action blue; the measuring tools and the joint types take no state's colour | UI |
| [0299](0299-a-number-a-word-and-a-shortcut-each-have-one-place.md) | A number is shown one way — the UI language's numbers, a space before its unit, money in the locale's currency format —, no component formats one by hand; a word and a shortcut each have one place | UI |
| [0300](0300-a-niches-front-is-the-frontmost-of-every-part-that-frames-it.md) | A niche's front is the frontmost front face of every part that frames it at the sides — on each side all parts within 10 mm of the nearest, not the first one found —; of several parts in one plane the one that overlaps the appliance most is named, on a fixing side one it is joined to, so the order of the parts decides nothing (adds to 0222) | statics |
| [0301](0301-the-load-path-goes-on-through-a-part-its-joints-lift.md) | The load path follows what a part hands on pressing and pulling: a part its joints lift hands the pull to what holds it down, and the path goes on through it, rated or not checked; a part whose strength is not known stays not known and breaks no path above it (adds to 0026 and 0164) | statics |
| [0302](0302-a-drawer-pulls-out-toward-its-front.md) | A drawer pulls out toward the front its part or its assembly states, whichever of its sizes runs that way; only without a front along the part's depth axis; one rule for the runner pair and the pulled-out check (supersedes 0051 in part) | drawer runners |
| [0303](0303-a-panel-hung-on-fittings-is-held-where-its-joints-say-so.md) | A panel hung on fittings is held where its joints say so: a butt joint to each part a fitting holds it to, with the fittings there as its fastener (a flat connector of the fitting's size); hardware on the part alone holds nothing; stated once; the evaluation script names the fittings not read (keeps 0124) | statics |
| [0305](0305-parts-joined-along-their-length-are-one-section.md) | Parts joined along their length are one section: glued beside or on each other, or screwed beside each other at the same height with a fastener every 300 mm; screwed one on the other they are not | statics |
| [0306](0306-a-layer-of-a-layer-bends-with-the-board-that-spans-and-a-part-bedded-over-its-whole-face-is-pressed.md) | A layer of a layer bends with the board that spans; a part lying on the parts below over its whole face is pressed, not bent: its pressure against its compressive strength, none given is not checked | statics |
| [0307](0307-a-board-under-layers-is-held-along-its-supports.md) | A board under layers is held along its supports at grid lines no more than two elements apart, whatever the element budget leaves | statics |
| [0308](0308-the-stone-limit-goes-down-the-build-up-to-the-parts-that-stand.md) | The stone limit goes down the build-up through what spans to the parts that stand (posts, side panels); a ceramic appliance passes it on to nothing | statics |
| [0309](0309-a-part-turned-at-an-angle-touches-by-its-real-box-and-is-not-rated-from-its-bounding-box.md) | A part turned at an angle touches by its real box and is "not checked", never rated from its bounding box; what rests on it says so | statics |
| [0310](0310-a-part-that-stands-without-the-part-beside-it-carries-that-part-when-it-would-tip-alone.md) | A part that stands steadily without the part beside it carries that part when it would tip alone: a sill carries the panel screwed to its side, and such a frame has no loop | statics |
| [0311](0311-a-part-the-two-orders-of-a-loop-rate-differently-is-not-known.md) | A part the two orders of a loop rate differently is not known, with both ratings; the same rating both ways stands (supersedes 0025 in part) | statics |
| [0312](0312-a-part-that-has-a-way-of-its-own-to-what-stands-carries-what-rests-on-it.md) | A part that has a way of its own to what stands carries what lies on it and needs it, and does not hang on it: a block screwed to a post carries the rail that is screwed to it | statics |
| [0313](0313-a-block-fixed-to-the-side-of-a-part-is-carried-in-shear-by-its-joint.md) | A block fixed to the side of a part is carried in shear by its joint: rated by its shear and its bearing, its lever in the post's calculation, its screws not checked and said | statics |
| [0314](0314-a-slender-standing-part-is-rated-by-the-forces-in-its-sections-and-by-its-bearings.md) | A slender standing part (a batten on edge, a rail, a post) is rated by the forces in its sections and by its bearings, not by the local stress of its grid at the edge of a support | statics |
| [0320](0320-the-workshop-settings-change-in-the-manufacturing-workspace.md) | The workshop settings change in the manufacturing workspace as in the design workspace, and stay read only in the assembly workspace; one allowed set per workspace in the one lock; a release still holds them, so a change makes the outputs a draft again; the read-only hint names the workspace shown (supersedes 0265 in part) | workshop documents |

## When to write one

Write a record when a change fixes a rule that other code or the user will rely on, especially when the old behaviour was plausible and someone could bring it back by accident. A bug fix that only makes the code do what it always claimed to do needs no record.

## Template

```markdown
# NNNN. <The decision, as a sentence>

- **Status:** Accepted, YYYY-MM-DD
- **Code:** `<file>` (`<function>`)
- **Guard:** `tests/unit/<file>`

## Context
What was wrong or unclear, with a concrete case.

## Decision
The rule, stated so that someone can check the code against it.

## Consequences
What follows for users and for code, including what is still open.
```

The accepted date is the day the change was recorded, taken from git history. Records 0003–0014 came in from the fork and carry no date; their order is their number.
