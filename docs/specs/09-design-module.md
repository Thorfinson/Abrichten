# 09 — The design module (overview)

Source: the fork's requirement notes and concept drafts, its working store of entries, and its yardstick for "ready for use" ([ready-for-use.md](ready-for-use.md)). This is not one of the fork's stories · Depends on: 01, 06, 07 · Related: 02, 05, backlog

This spec gives an overview. It names the parts of the module, says which other specs already build some of them, and lists what is open. Most of the concept comes from drafts that are not agreed yet; each section says how firm it is. "The designer" below is the person whose project it is.

**Status: a first module is built** (see [Built](#built)): entries beside the project file, with provenance, life cycle, typed relations, change propagation, the four kinds of "not OK yet" and views for people and AI. The "Today" section describes the code before it.

## User story

As a person who designs furniture together with an AI assistant, I want an optional design module next to the app. It keeps requirements, decisions, measurements, questions and findings: where each comes from, how it relates to parts and to the others, and how far it has been checked. Then I can see what a change touches and what is not OK yet, while the app stays fully usable without the module.

## Why

The fork planned a real piece of fitted furniture this way, and kept the module's content outside the app because there was no place for it. The reasons, measurements and requirements behind the parts lived in notes and side files. They went out of date when the model changed:
- values were copied and went stale;
- a measured value did not replace an earlier photo reading everywhere;
- a value that was only proposed was later read as decided.

Nothing in the app could check any of this.

## Intent (agreed in the fork)

- **The app stands alone.** It can be used by hand, without any project context.
- **The module is optional and generic.** It adds project context and must work for a second project without built-in knowledge of the first.
- **The module points into the app and copies no values.** It reads a dimension from the model by part id and field.
- **The app is the visual check of design done with an AI assistant.**
- **Private content lives in the module**, not in the shared project file: the designer's own wording, user research.
- **The boundary between app and module follows the decisions likely to change.** A new module docks onto an existing interface without changing the core. Where exactly the boundary runs is an open decision (see the end of this spec).

## Today (checked against the code in this repository)

- **Nothing in the app holds module data.** `Project` has assemblies, materials, hardware, parameters, steps and costs (`src/renderer/src/types/furniture.ts:189-212`). A part has no note, no reference and no status of its values (`:78-109`).
- **One assembly per part.** A part lives in exactly one assembly (`furniture.ts:111-121`). The parts drawer can group by assembly, role or material (`store/useUIStore.ts:177`), but a part cannot belong to several named wholes.
- **"Unsure" exists in the statics only.** The load simulation marks boards unsure and rates contacts, including "kind unknown" ([decision 0014](../decisions-log/0014-one-report-per-contact.md)). No other output carries such a state.
- **The fork has a working prototype outside the app.** It has JSON stores of entries and room data with status, history and relations, and scripts that query them by id or topic and check them against the model (see the backlog table "[The fork's check scripts](backlog.md#the-forks-check-scripts)").

## The parts of the module

### 1. Entries with provenance and life cycle

- **Kinds of entry:** requirement (with a check criterion), decision, open question, finding, measurement, source, tool. Each can name parts by id, and fields of parts.
- **Provenance per statement:**
  - the source, with its kind: model file, decision log, review, expert, manufacturer sheet;
  - the version it was read from: the model file's hash, the document's state, the date;
  - the agent: the designer, another named person, an AI, or a tool with its code state. An AI's "expert view" is marked as such, never as a person.
- **How a value is known**, as one field: measured, read off, computed, assumed, decided, open.
- **Life cycle**, as a separate field: valid, superseded by …, dropped, to check because …. "Assumed" and "superseded" are different questions.
- **Nothing is lost.** A superseded entry stays retrievable under its old version.
- **Ids.** They are fixed, memorable and never reused. Every entry has at least one relation, and similar entries are shown when one is written.

Status: the principle of provenance and life cycle is agreed. The fields are draft; the fork's working store uses most of them.

### 2. Typed relations

- **Relation kinds:** concerns (a part, a field), reads a value from, depends on, raises (a decision raises a requirement), fulfils.
- **Five classes, kept apart:** physical, temporal, functional, provenance, ordering.
- **Each relation says when it holds:** in the finished state, from a step on, or until a step. A temporary support holds only during the build.
- **A part belongs to several wholes at once:** an assembly, a build stage, a load path, a dimension chain, a function, an order line, a visible face. The assembly tree is one view of them ("group by"), not the only truth.

Status: relations and the four or five classes are agreed. Validity in time and the list of wholes are draft.

### 3. Checks per relation and per build state

- **One rule and one test per kind of relation.** They run on the finished state and on every build state, as scripts, as far as possible without an AI.
- **The draft catalogue:**
  - physical: touches, joined, load path both ways, dimension chain, blocks in a direction;
  - temporal: built in at, requires, supports during the build, reachable until;
  - functional: carries, closes, aligns, seals, protects, supplies, removable;
  - provenance: from, replaces, evidenced by;
  - ordering: part → order line → order gate → supplier.
- **Each row of the catalogue says** whether the check can run automatically today, by hand, or not at all.
- **A standing test.** Every change finds the wholes it touches, checks them again, and reports what changes, what must be adapted and what drops out. What cannot be checked becomes "to check", never green.

Status: checks per relation and per build state are agreed; the catalogue is draft.

### 4. Four kinds of "not OK yet"

- **The four kinds:** unchecked, uncertain, outdated and contradicting results.
- **Where they show:** on the part, at the build state, and in every output (lists, drawings, the drilling list, the order list).
- **Design is never blocked** by a missing or failed check.
- **A design output never looks like a released manufacturing document.** Release stays with the designer.
- **Every result carries** its uncertainty, its warnings, the risk of its assumptions and a recommendation.

Status: agreed as principle; the two requirements behind it are candidates.

### 5. Competence-group views

- **The views:** geometry; carpentry, material and assembly practice; statics; installation; manufacturer data; design; use; ordering.
- **Each check says** which views it covers and where its proof ends for each of them. The views are shown on request.
- **A view taken by an AI is marked as an AI view.** Where two views disagree, both are shown, and the designer decides.
- **Who must look at what** (an order line, an irreversible step, a decision) is a table of its own (draft).

Status: "the views run along with every check" is agreed; the group list and the table are draft.

### 6. Views for people and for AI

- **For people:** their question and their phase, overview first, then detail; shown rather than written.
- **For an AI:** an id and its neighbours, loaded on demand, at the smallest size that still answers the question.
- **Relevance is computed per question** from the relations, with no stored weights, and every entry shown names its path from the question. A correction by the designer ("belongs", "does not belong") becomes a relation with a reason.
- **Superseded items** fade from the overview but stay findable.
- **Every view says what it shows and what it leaves out.**
- **Knowledge stays apart from traces of the work.** Decisions, requirements and reasons are not mixed with logs of the process.

Status: the two views are agreed, and so is relevance computed per question with its path shown. The rest is draft.

### 7. Acceptance in bundles

- **Bundles, not pieces.** The designer accepts modules that can be tried out and judged, not single small pieces.
- **A release holds only its own item**; it does not stop everything else.
- **One visible place shows what waits for the designer**, with a classification, a recommendation and the consequences.
- **Acceptance by use.** The designer accepts by using it, from short "do this, you see that" sheets on a marked build, and is not the tester.

Status: agreed.

### 8. Change propagation

- **The cycle** (agreed as the target):
  1. A change comes with its reason and its relations.
  2. Its relations show what it touches, and only the checks of those relations run again.
  3. The result names its uncertainty, who checked it, and what depends on it.
  4. It appears in the designer's view.
  5. The decision goes into the store with its history.
- **The propagation rule itself is still to be set.** The draft rules:
  - a superseded entry makes everything derived from it "to check, because …";
  - a change to a node makes the rule of every whole it belongs to run again;
  - a tool found faulty at a code state makes every finding that used it "to check";
  - a changed decision makes the derived values and order lines "to check";
  - "to check" is never green.

## What other specs already cover

| Part | Covered by | Not covered |
|---|---|---|
| 1 Entries | [06](06-design-decisions.md): decisions by id, status, variants, wording and date; requirements hung on a decision. [07](07-room-reference.md): a status for room values. | Kinds other than decision and measurement; provenance with pinned versions; life cycle and supersession; "how known" apart from life cycle; ids that are reliable in the app ([E16, E17](../known-defects.md)) |
| 2 Relations | [06](06-design-decisions.md): one untyped list of dependencies. [07](07-room-reference.md) item 7: a cutout knows what it frees. | Typed relations, classes, validity in time, several wholes per part |
| 3 Checks | [07](07-room-reference.md): room checks, "unknown, never ok". [05](05-drillings-from-joints.md): fastener reach at a step. Backlog: key dimensions, checks per build state, can it be put in. | Checks attached to a relation; provenance and ordering checks; the standing part-whole test |
| 4 Not OK yet | Statics only: unsure boards, contact kinds (S2, S7, [decision 0014](../decisions-log/0014-one-report-per-contact.md)). Backlog: "Say what is not checked". | Marks on lists, drawings and exports; a release state |
| 5 Competence views | – | all |
| 6 Views | [06](06-design-decisions.md) item 4: one list of entries | People and AI views, relevance per question, "what this view leaves out" |
| 7 Acceptance | – | all (a way of working more than an app feature) |
| 8 Propagation | [07](07-room-reference.md): open values stay open | The rule; marking what depends on a change |
| Write path | [01](01-headless-editing.md), [02](02-outside-changes.md) | Writing the module's store next to the project file, if option (b) of spec 06 is chosen |

## Acceptance criteria

Only where the fork's agreed yardstick supports them (criteria A01, A02, A04, A06 and A11 in [ready-for-use.md](ready-for-use.md)):

- A project without module data loads, edits, saves and reopens without unintended change (A01).
- The module works for a second project without built-in knowledge of the first, and the app stays the visual check (A02).
- No check blocks design. Every unchecked, uncertain, outdated or contradicting result is marked on the part, at the build state and in every output (A04, A11).
- A design output never looks like a released manufacturing document (A11).
- A correction of one value marks every item that depends on it (A06).
- A test makes a representative change with known effects on model, context, statics, assembly and outputs: the affected checks catch the wrong results, and the unaffected results stay the same (A04, candidate).

## Built

The module lives in `src/renderer/src/design/`, `src/main/designFile.ts` and `scripts/edit-design.mjs`; its file beside the project file is described in [design-module-format.md](../dev/design-module-format.md). The app's core does not depend on it: the places that mount it are named in a guard test (the app, the properties card, the HUD, the AI chat, and since [decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md) the panels of the cut list, the shop drawings and the assembly step, whose builders read the notes as their own type, `utils/partNotes.ts`; `tests/unit/design-module-guard.test.mjs`), and without an entries file nothing of it shows. Decisions [0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md)–[0073](../decisions-log/0073-the-ai-gets-an-id-and-its-neighbours.md), 0142.

| Part | Built | Not built |
|---|---|---|
| 1 Entries | kinds decision, requirement, open question, finding, measurement, source; provenance per entry (source and its kind, the version read from, who, agent person / AI / tool, date), and the door each write came through, the window or a script, with what a script entered marked until a person confirms it in the window ([decision 0194](../decisions-log/0194-an-entry-says-through-which-door-it-came.md)); how a value is known, apart from the status; life cycle: proposed, decided, in the model, superseded (kept, never used), and "to check, because …" computed or marked; history of every status; ids fixed and never given twice (`lastEntryNo`); an entry with no relation either way reads unchecked (`design/designModel.ts`) | the kind "tool"; similar entries shown when one is written; dropped, rejected, reactivated |
| 2 Relations | typed relations between entries: concerns, reads, depends on, raises, supersedes; pointers into the model by id: parts, one field of a part, joints, cutouts, room elements, assembly steps (`design/designRefs.ts`) | fulfils; the five classes; validity in time beyond "after a step"; several wholes per part |
| 3 Checks | typed criteria evaluated on every part an entry points at: dimension range, joint type, machining step, part role, stands without a temporary support — met, not met, unknown (`design/designChecks.ts` `evaluateCheck`); an entry that names a step is checked as built after it: a part not installed then does not meet it, a joint counts once both parts are in, "stands" reads the step's build state (`utils/buildStates.ts`; decision 0142) | checks per relation; the catalogue; the standing part-whole test |
| 4 Not OK yet | unchecked, uncertain, outdated, contradictory per entry, with reasons, summed per part in the card, counted by the HUD light, in the panel and the AI context; never blocking; in the cut list and the shop drawings per part, with its check list, and at the step an entry names (step panel and its print; decision 0142) | marks on the drilling list, the order list, the sheet layout and the workshop binder |
| 5 Competence views | the groups as tags on entries (`groups`), shown in the panel and searched by the AI view | where a check's proof ends per view; the table of who looks at what |
| 6 Views | for people: the card section, the panel with filters (open, to check, missing id, not OK, proposed; superseded last); for an AI: always the decisions in force, in short and within a stated budget, with what the budget cuts named ([decision 0193](../decisions-log/0193-the-assistant-always-gets-the-decisions-in-force.md)), and the entries around the selection or a topic with their neighbours, why each is shown, superseded ones named, what is left out (`design/designView.ts`, `--show`); the whole log as a page to read, with or without provenance (`design/decisionsLog.ts`, [decision 0191](../decisions-log/0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md)) | a correction "belongs / does not belong" as a relation |
| 7 Acceptance | bundles: a set of entries released together, by a person only, shown in the panel as released or waiting | a recommendation and consequences per bundle |
| 8 Propagation | a change to a part an entry points at (size, position, material, role, joints, machining), or one field it reads, or to what is built after a step it names, makes it "to check" with what changed; a part that is gone is reported, never dropped; an entry that rests on a superseded one is "to check"; "to check" is never green ([decision 0071](../decisions-log/0071-an-entry-points-and-keeps-fingerprints.md)) | a tool found faulty; derived values and order lines |
| Write path | option (b) of spec 06: the entries file beside the project file, written by the window and by the script through the guarded write of the project file; read again on focus and on a timer, a write over a newer file refused. The window writes new entries, their fields, links and relations with the script's actions (decision 0142) | superseding and bundles in the window |

Against the acceptance criteria:
- **A01:** built for the module: a project without entries loads, edits, saves and reopens as without it; the project file format does not change.
- **A02:** built: nothing in the module knows a project; the tests use an invented shelf unit, and the app stays the visual check (the card, the panel, the light).
- **A04, A11:** partly: marked on the part (card), in the panel, the light and the AI context, at the step an entry names, and in the cut list and the shop drawings per part (decision 0142); not in the drilling list, the order list or the sheet layout. Whether an output is released is the release mark's ([decision 0080](../decisions-log/0080-outputs-are-a-draft-until-released.md)).
- **A06:** partly: a change to a part, or to the field an entry reads, marks every entry that points at it; an entry resting on a superseded one is marked; the cut list and the shop drawings carry the mark on each part it names. Order lines are not marked.
- **The representative change test:** partly: a unit test changes one part and checks which entries turn "to check", contradictory or stay as they were (`tests/unit/design-entries.test.mjs`).

Answers to the open questions, as built:
- Where the entries live: beside the project file ([decision 0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md)).
- The propagation rule: a change to what an entry points at, and a superseded entry it rests on, make it "to check" with the reason; the other draft rules are not built.
- Who keeps the entries up to date by hand: the window marks an entry as checked and sets its status, and since decision 0142 writes entries, their fields, links and relations; superseding and bundles go through the script. Whether that is enough is still open.

## Out of scope

- The fork's way of working, except where it shapes an app feature.
- Anything specific to one project. The module is generic.

## Risks the fork found in its earlier attempt

The fork's first structure for this kind of knowledge failed. What it learned, as constraints for the module:
- **The structure must not become the purpose.** A write checks only what it touches, not the whole store.
- **No size limits that cut content.** Every rule has a check, not only a text.
- **Record who checked a finding**, and which views it covers.
- **Every solution shows its cost**, and a rigid, costly structure is dropped early.

## Open questions

- **Where the entries live:** in the project file or beside it ([06](06-design-decisions.md), "Where the entries live").
- **The propagation rule** (part 8): the draft rules are not agreed.
- **Who keeps the entries up to date** when the app is used by hand, without an AI assistant, and whether the module then adds work for the person using it.
- **The final form of the relation catalogue** and of the competence table; both are drafts.
- **How variants attach to the model.** Small pictures and mock-ups of variants worked well in the fork. Full variant management is not needed, but when a chosen idea enters the model, its context, validity, affected parts and open decisions must come with it.

## Open decisions

Nothing here decides these.
- **The boundary between app and module**, and whether the module stays a separate tool or enters this repository.
- **Planning aid or proof.** Is the statics a planning aid, or must it prove to a standard? This decides how far spec [03](03-grain-in-statics.md) and the statics backlog must go.
- **Real experts or AI views.** Per competence group, and above all before irreversible steps: whether a real expert or an AI view checks.
- **Acceptance**, and how the module reaches the upstream app.
- **The form of the assembly instruction:** pictures, numbers on the parts, hardware bagged per step, paper or tablet, one person or two.
