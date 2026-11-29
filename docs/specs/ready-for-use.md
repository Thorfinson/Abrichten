# Ready for use: the yardstick

To say when the app is "ready for use" for planning a real project, the fork set up 13 criteria. This page numbers them A01–A13. They are agreed in the fork; their functional acceptance is still open.

This page lists the criteria in general terms, each with its state in the code in this repository (line numbers for that code), and the specs and defects that serve it.
- **Not product features.** Five of the criteria are about the way of working (A05, A07, A08, A09, A13). They are listed for completeness.
- **The overarching rule for A04 and A11:** no check may block design, but what is not checked must be visible.
- **Source:** the fork's requirement notes.

| # | Criterion | State in the code | Served by |
|---|---|---|---|
| A01 | The app is usable without the design module. An existing project file opens, can be edited, saves and reopens without unintended change. | not met (see below) | [01](01-headless-editing.md); E14, E15, E19 |
| A02 | An optional, generic design module keeps requirements, decisions and provenance retrievable, for a real case and for a second project, without built-in knowledge of either. The app stays the visual check. | partly: the room (spec 07) is an optional part of the project whose values keep their status, source and history, shown and checked in the app (`Project.room`, `utils/roomChecks.ts`), and edited or read from JSON in the window by the same rules as without it ([decision 0083](../decisions/0083-the-room-is-edited-in-the-window.md)); decisions, requirements, questions, findings, measurements and sources live in an optional entries file beside the project file, with provenance, status, history and relations, pointing into the model by id, shown in the card, the entries panel and the AI context (`src/renderer/src/design/`, [decision 0070](../decisions/0070-design-entries-live-beside-the-project-file.md)), written in the window or by a script with the same actions ([decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)); the module knows no project | [09](09-design-module.md), [06](06-design-decisions.md), [07](07-room-reference.md) |
| A03 | One clear state of app and model; safe write paths; load, save and undo consistent. | partly (see below) | [01](01-headless-editing.md), [02](02-outside-changes.md); E2, E20, E22–E24 |
| A04 | Uncertainty reaches every consumer, and nothing shows a false OK. A missing or failed check never blocks design. The competence groups behind each check are named. | partly (see below) | [09](09-design-module.md) part 4; backlog "Outputs carry their limits", "Say what is not checked" |
| A05 | User research treats what users say as sources, not as one-to-one tasks. | way of working; nothing in the code | – |
| A06 | Requirements are living entries with provenance, validity and history. A correction (a changed measurement, say) marks every item it affects. | partly: room values have a status, a source, a life cycle (valid, to check, superseded) and a history of what they replaced, and a check that needs an open value says unknown (spec 07, `types/furniture.ts` `RoomValue`); design entries have provenance, a status, a history and a life cycle, and a change to a part, a joint, a cutout or a room element an entry points at, or an entry it rests on being superseded, marks it "to check" with what changed (`design/designChecks.ts`, [decision 0071](../decisions/0071-an-entry-points-and-keeps-fingerprints.md)); the cut list and the shop drawings carry that mark on each part it names ([decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)); order lines are not marked | [06](06-design-decisions.md), [07](07-room-reference.md) item 2, [09](09-design-module.md) parts 1 and 8 |
| A07 | Knowledge continuity: whoever picks up the work finds the valid working agreement and the next task, and does not apply old rules. | way of working; nothing in the code | – |
| A08 | Work is integrated and tested in the state actually used, and checked independently. Prose is no proof. | partly (see below) | T1, T8, T9; backlog "A test in the real app", "CI" |
| A09 | The tools and helpers involved cooperate without a person as messenger, and their effort is visible. | way of working | backlog "Outside tools learn what the app holds" |
| A10 | Assembly mode checks whether the build can really be done, including the states in between. A deliberately impossible step is detected. | partly (see below) | [05](05-drillings-from-joints.md) item 6; backlog "Checks per build state", "Insertion and removal paths", "Assembly in three levels" |
| A11 | Reliable part lists from one model version; unchecked items are marked; a design output is never shown as released. | partly (see below): every workshop output is a draft until released, and a release holds only while the parts are the same ([decision 0080](../decisions/0080-outputs-are-a-draft-until-released.md)); the workshop documents (binder, plan set) carry the mark and the model's fingerprint | backlog "Outputs carry their limits", "Order list with raw and finished sizes"; W1–W28 |
| A12 | Private data is protected, and the public app is usable without anyone's private material. | open (see below) | – |
| A13 | The person whose project it is decides product and acceptance, not whoever administers the work; whoever leads a repair does so for a limited time. | way of working | [09](09-design-module.md) part 7 |

## State in detail

**A01 — not met.**
- **Part numbers on first save.** Loading gives every part without a number one (`utils/validateProject.ts:51`, `utils/partLabel.ts:104-125`). So the first save of an older or script-written file changes every such part.
- **Formulas are not evaluated on load** (E19).
- **Unknown fields on fasteners, cutouts and placed loads are dropped** (E15).
- **One part beyond ±100 m makes the whole file unloadable** (E14).
- **The same part id in two assemblies loads without a word** (E16).

**A03 — partly.**
- **Built:** the safe save, through a temporary file (`src/main/safeWrite.ts:130-156`), and undo.
- **Missing:**
  - nothing watches the open file (spec 02);
  - scripts write the file outside the app's rules (spec 01);
  - a save during a drag stores the half-moved state on macOS (E2);
  - Ctrl+S in a text field does nothing on Windows (E20);
  - copies of a project count as the same project (E24);
  - the startup question may acknowledge a version it did not show (E23).
- **An implementation candidate for specs 01 and 02** exists in the fork but is not published; it has one open failure case.

**A04 — partly.**
- **The statics marks uncertainty:** unsure boards (S2) and five kinds of contact report, including "kind unknown" (`services/static-sim.ts:240-281`; decision 0014).
- **But it still gives false "fine" results:** S17–S21, S23, S24.
- **Not marked:** a standing board on air is shown neutral (S1). The cut list, nesting, DXF, drilling list and cost carry no check marks per line; the workshop outputs say whether they are released (A11).
- **The statics window does not say what it leaves out** (S3).
- **The statics view answers in three levels** ([decision 0082](../decisions/0082-the-statics-view-has-three-levels.md)): "does it hold" never reads "holds" while a part is not checked or unsure ("Nicht sicher: …"), the counts keep unsure and not checked apart from the rating, and an ok part is grey, never green. The HUD's statics light counts what fails and, apart, what is not known, also with the overlay off.
- **Built since:** whether a free-standing piece tips is estimated per piece and direction, and a piece with parts without support or of unknown weight is "uncertain", never "ok" ([decision 0092](../decisions/0092-stability-of-a-free-standing-piece.md)); a wall carries only through an explicit wall fixing, and a fixing without a capacity leaves its part "unsure" ([decision 0091](../decisions/0091-a-wall-carries-only-through-a-wall-fixing.md)).
- **Stability in the statics view (integration):** level 1 shows each piece's safety factor per direction, what makes it uncertain and its racking per plane, and its answer adds "Stability: … tips" instead of a bare "holds"; level 2 and 3 name the wall fixing a part hands its load to and whether its capacity is known; the outside load is set beside the payload ([statics guide](../user/statics.md#stability)).
- **No competence groups** are named anywhere.
- **Design is never blocked.** No check stops editing; they are overlays and reports.
- **Grain direction (spec 03):** a part whose rating depends on a grain direction it does not have is "not checked" with both ratings, never "ok"; where the statics relies on a direction, the cut list, the shop drawings and the DXF mark it as required, and nesting keeps it ([decisions 0061, 0062](../decisions/0062-required-grain-is-derived.md)).
- **Design entries (spec 09 part 4):** with an entries file, every entry is marked unchecked, uncertain, outdated or contradictory where it is, summed per part in the properties card and counted by the "Entwurf" light; a criterion the app cannot evaluate is unknown, never met ([decision 0072](../decisions/0072-four-kinds-of-not-ok-and-typed-criteria.md)). Since [decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md) the cut list and the shop drawings carry the marks per part, with the part's check list (met, not met, unknown), and the step panel and its print the entries that name a step, checked as built after it; the drilling list, the order list and the sheet layout carry none yet.

**A08 — partly.**
- **No test starts the real app** (T1), nothing runs the tests before a commit (T9), and the end-to-end tests may run against an old build (T8).
- **The outside review of the contact reports** blocked their acceptance, and its points are still open ([known-defects](../known-defects.md#one-report-per-contact-open-review-points)).

**A10 — partly.**
- **Built:** whether a fastener can still be reached at its step, a first version ([05](05-drillings-from-joints.md) item 6, [decision 0031](../decisions/0031-a-fastener-needs-a-free-tool-path.md)): a screw, nail or cam whose tool path a part of an earlier step crosses is reported, in the panel and the printed instruction.
- **A step is a title, a note and a list of boards** (`types/furniture.ts:165-171`).
- **The suggested order follows part roles**, one step per kind (`utils/assemblySteps.ts:219-232`). **Built since ([decision 0140](../decisions/0140-the-suggested-order-follows-what-carries-what.md)):** it goes bottom-up along what carries what in the finished piece (the plinth first, then the frame bay by bay, then what rests on or hangs from it), the roles only as a tie-breaker; on an invented frame-on-plinth kitchen no suggested step needs a temporary support (`tests/unit/assembly-order.test.mjs`). The steps are split, merged and suggested again from the shown step in the window, and the checks follow at once; the step list marks every step that needs a support, has a fastener out of reach or a part that cannot be put in.
- **A joint goes into the later of its two parts' steps** (`assemblySteps.ts:126`), and nothing checks order or support; reach is checked for screws, nails and cams only, an insertion path for a drawer only. **Built since ([decision 0141](../decisions/0141-a-part-must-come-in-along-a-straight-way.md)):** every part of every step must come in along a straight way (front, top, left, right, back) past the parts installed before; a deliberately impossible step — a shelf planned after the door and the back of its carcass — is reported with the step before which it must go in (`utils/insertionPaths.ts`, `tests/unit/insertion-paths.test.mjs`). Not checked: turning and tilting on the way, the room's walls, parts put in together as a unit.
- **The statics computes the finished model only** (review point R07 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). **Built since:** every step is checked as built: the statics of the parts installed so far names a part without support that the finished piece carries (a temporary support, until which step), a load that does not reach the floor yet, and a partial piece that tips on its own, in the panel and in print; each step has a check list and says when it needs two people; a large substructure is suggested bay by bay ([decision 0093](../decisions/0093-each-step-is-checked-as-built.md)). Not checked: service and removal states, putting a part in, a tool or someone leaning on it at a step.
- **The same checks on paper (integration):** the step panel, its printed instruction and the workshop binder show the same build state, check list, key dimensions to check and wall fixings per step (`utils/assemblyInstructions.ts` `instructionChecks`, `stepChecksHtml`).
- **An empty step hides the whole model** (E30).
- **Built since ([04](04-drawer-runners.md)):** a drawer is checked when it is put in: only the parts installed up to its step stand in the way, and only its parts installed by then move (`utils/drawerTravel.ts` `insertionCheck`, [decision 0051](../decisions/0051-travel-direction-comes-from-the-drawer.md)). A step lists the hardware it fits. Besides this and the reach of fasteners, nothing is checked per step.

**A11 — partly.**
- **Lists carry no version while they are a draft.** Cut list, cost and nesting are computed live; a released output names the time and the fingerprint of the release ("Stand …"), a draft none.
- **A release state (built, [decision 0080](../decisions/0080-outputs-are-a-draft-until-released.md)).** Cut list, sheet layout, drilling list, shop drawings, DXF and order list say "Entwurf – nicht freigegeben" on screen, in print, CSV, SVG and DXF until the designer releases them with a question; the release keeps a fingerprint of the parts that count (`Project.release`, `utils/release.ts` `releaseState`), and after any change every output says it no longer holds and names what changed. Locked in the assembly workspace ([decision 0081](../decisions/0081-releasing-is-a-design-change.md)). Not frozen: the panels' own settings (sheet format, kerf, drilling rows, bar length). The cost list is no workshop output and carries no mark.
- **Wrong parts in the output:** the workshop-output defects W1–W28 include some. Examples: bores from the wrong edge (W1), cutouts trimmed without a word (W12), appliances as sheet material (W5).
- **Marked since spec 03:** a grain direction the structural check relies on reads "Pflicht (Statik)" in the cut list and the shop drawings and has a layer of its own in the DXF, so a part is not cut the way the check never computed.
- **Built since ([04](04-drawer-runners.md)):** an order list from one model state: hardware by article number with its accessories, the sheets and bars of the sheet layout and the bar plan, each with "no price" where the app has none and a note that the total is then too low (`utils/orderList.ts`, [decision 0053](../decisions/0053-the-order-list-counts-what-the-plan-uses.md)). It carries no model version and no release state either.
- **Built since:** every drilling from one list, also from the joints, in the drilling list, the shop drawings and the DXF ([05](05-drillings-from-joints.md)); grooves, rebates, chamfers, rounds and miters in 3D, cut list, shop drawings and DXF ([08](08-machining.md)). What is not drilled or does not fit is said in each output.
- **Unchecked items marked (design module):** with an entries file, the cut list and the shop drawings name per part what is not OK yet about the entries that name it and its check list from the requirements, with the result in the model ([decision 0142](../decisions/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)).
- **Built since (workshop documents):** the workshop binder, the plan set and the shop drawings carry the project's release mark (draft, released with time and fingerprint, or void with what changed) on every page and in every title block, read from the release state as every other output ([decisions 0104](../decisions/0104-one-binder-and-one-release-function-for-every-workshop-document.md), [0085](../decisions/0085-what-else-a-release-holds.md)); the binder's cover and every plan sheet name the model's fingerprint, and every printed plan set is a revision that says what changed since the last ([decision 0103](../decisions/0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)). Still open: a release per part or per list, the cost list's mark, and a model version on each list.

**A12 — open.**
- **Going upstream needs a cleaned, generic cut.** Generic app functions only, with synthetic tests, and no values or attributions from anyone's own project in code comments, tests or the changelog.
- **Not checked here:** whether every code comment, test and changelog entry meets that.
