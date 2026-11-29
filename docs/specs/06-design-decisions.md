# 06 — Design decisions as entries on the model

Source: `esany/Abrichten#6` (with a later addition) · Depends on: 01 · Related: 02, 07, 08, 09

**Status: built,** with option (b) below: the entries live beside the project file (see [Built](#built)). The "Today" section describes the code before it.

## User story

As a designer (a person or an AI assistant), I want to record a design decision as an entry, with:
- the statement, and the wording and date of the decision;
- the variants considered and rejected;
- the parts it concerns, by ID;
- its dependencies on other entries;
- its status (proposed, decided, entered in the model);

so that the reason stays attached to the parts without values being kept twice.

## Why

Without a place for decisions, the reasons live outside the project: in documents next to the file, in joint notes, or in part names that carry a reference in brackets. Those copies go out of date as soon as a part changes, and nothing can check them.

## Today (checked against the code in this repository)

- **A part has no note or reference field.** `note` exists only on a joint (`src/renderer/src/types/furniture.ts:131`) and on an assembly step (`:168`). A part carries `id` and `partNo` (`:96`), nothing about why it is as it is.
- **Unknown fields are kept, not dropped.** Correction: an earlier version of this spec said that a field the app does not know is dropped on load and reported. In fact `Project` has optional extension fields, each read explicitly in `src/renderer/src/utils/validateProject.ts:45` ff. Every other field is kept "on purpose (forward compatibility)" (`:39-40`) and written back on the next save. That holds for the project (`:56`), an assembly (`:84`), a board (`:104`), a joint (`:158`), a step (`:143`), a custom material (`:208`), a custom hardware item (`:240`), an attached hardware entry (`:263`) and the edge banding (`:117`).
- **Only three objects drop them.** Unknown fields are dropped on a fastener, a cutout and a placed load, which are rebuilt field by field (`:169-189, 195-199`); the report lists those as removed.
- **The load report does not mention a kept field.** It compares the file with the result (`utils/loadChanges.ts:56-63`), so it sees no difference ([E15](../known-defects.md)).
- **What follows.** An entry stored in an unknown field would survive a save today, but nothing would validate or show it, and a typo would pass silently. A new kind of data in the project file still needs a typed, validated field. See [file format, "Unknown fields"](../dev/file-format.md).
- **Ids are not reliable yet.** The same part id in two assemblies loads without a report, and a part without an id gets a new one on every load ([E16, E17](../known-defects.md)). Anything that points at parts by id depends on fixing that first. Scripted rebuilds that replace parts instead of editing them also give new ids, and references then point at nothing.
- **Nothing shows a part's decision history**, and a decision cannot be seen before the model changes.

## What to build

1. **Store decision entries.** Each entry has an ID, the statement, the wording and date, the variants considered and rejected, the affected part IDs, its dependencies on other entries, and a status. Where the entries live is open; see "Where the entries live" below.
2. **Point, do not copy.** Entries point at parts by ID and copy no values. Where an entry shows a dimension, it reads it from the model.
3. **Per part.** For a selected part, the properties card lists the entries that concern it.
4. **All entries.** A view lists all entries with their status, and can be filtered to "open": decided but not yet in the model, or pointing at a part that no longer exists.
5. **Requirements per part.** Requirements that follow from a decision can hang on the entry, such as a check criterion per part ("drip groove on the underside"). They appear per part in the cut list as a check list.
6. **Without a window.** Entries can be read and written through the path of spec 01.

## Where the entries live

This question is an open decision.

| | (a) A field in the project file | (b) Beside the project file |
|---|---|---|
| What | An optional, typed and validated field of `Project` holds the entries. This is how this spec was first written. | The project file format stays unchanged. Entries live in a file or store next to it and point in by part ID, and by field where needed. The app reads them when they are present. |
| For it | One file to copy, share and keep in step. The app's load report and safe save cover the entries. | The file format stays independent of the design module. Private content, such as the wording of a decision, never travels with a shared project file. The app works the same with or without the module. |
| Against it | Every reader of the format must know the field. The shared file carries what may be private. | Two files can drift apart. The app must check that ids and file versions still match. Headless writing (spec 01) has to cover the second file. |

The fork's concept drafts lean to (b): the app always needs its project file, and the format stays independent of the module, which lies beside it and points in by ID. Spec [09](09-design-module.md) describes the module as a whole.

## Acceptance criteria

- A decision entry has: statement, wording and date, variants considered and rejected, affected parts by ID, dependencies on other entries, status.
- An entry refers to parts by ID and copies no values. If a part's value changes, the entry still shows the current value from the model.
- For a selected part the app lists the entries that concern it, with statement and status.
- A "proposed" entry is visible before the model changes. A "decided" entry without an implementation in the model is shown as open.
- The module is optional: a project without entries loads, saves and behaves exactly as today. Old files stay valid.
- An entry whose part ID no longer exists is reported, not silently dropped.
- Entries can be written without a window through the same path as spec 01, with the same validation.
- Test: one entry on two parts, one old project without entries, one entry with a missing part ID.

## Further requirements from the fork review

Source: fork review, and the fork's working store of entries. Not yet acceptance criteria.

- **Who decided.** An entry names who decided, and points to the decision's own wording instead of copying it. A value proposed by a tool or an AI and never decided by a person must not read as "decided".
- **Stored is not released.** A release names its source and its scope.
- **Three separate fields.** Decision status, check result and strength of the evidence are kept apart. "OK" together with "unsure" is no evidence.
- **Life cycle.** A superseded entry stays retrievable, with a link to what replaced it. The states: superseded, replaced, dropped, rejected, reactivated.
- **Bound to a model version.** An entry is bound to the model version it was checked against, and compared by ID and version, never by display name.
- **Point at a field, not only a part.** An entry about a height reads that height. A check reports numbers in an entry that were copied from the model; such copies went stale in the fork when a value changed.
- **An open value has no number.**
- **Point at check results.** A decision can point at the check results it rests on (with tool and code version). A result later found wrong then flags every decision that used it.
- **Variants as pictures.** Rejected variants can be pictures or model states, not only text; see the backlog item "Design variants".

## Built

The entries live beside the project file, never in it ([decision 0070](../decisions-log/0070-design-entries-live-beside-the-project-file.md)): `<project file name>.entwurf.json`, its final `.json` replaced (`src/shared/designFile.ts`); the format is in [design-module-format.md](../dev/design-module-format.md). The module is `src/renderer/src/design/` (model, checks, words, views, card section, panel, HUD light), `src/main/designFile.ts` with the IPC calls `design:read` and `design:write`, and `scripts/edit-design.mjs`. Spec [09](09-design-module.md) lists what it builds of the module as a whole.

| Criterion | Built | Test |
|---|---|---|
| An entry has statement, wording and date, variants considered and rejected, parts by id, dependencies, status | yes, and more kinds than decisions (requirement, open question, finding, measurement, source), provenance (source, kind, version, who, agent, date), how it is known, typed relations (concerns, reads, depends on, raises, supersedes), a history of its status (`design/designModel.ts`) | `tests/unit/design-entries.test.mjs` |
| Refers by id and copies no values; a changed value shows as it is now | pointers by id at parts (or one field of a part), joints, cutouts and room elements; what an entry keeps of the model is a fingerprint per aspect, no number; every value shown is read from the model ([decision 0071](../decisions-log/0071-an-entry-points-and-keeps-fingerprints.md)) | same; `tests/e2e/80-design-entries.spec.ts` |
| For a selected part, the entries that concern it, with statement and status | the properties card's "Entwurf" section (`design/DesignPartSection.tsx`), with the values read, the criterion's result on the part and why the entry is not OK yet | `tests/e2e/80-design-entries.spec.ts` |
| A proposed entry is visible before the model changes; decided without the model is shown as open | yes; the entries panel filters "Offen" and "Vorgeschlagen" (`design/DesignPanel.tsx`) | same |
| Optional; a project without entries loads, saves and behaves as today; old files stay valid | the project file format does not change; without an entries file nothing of the module shows; only four places mount it | `tests/unit/design-module-guard.test.mjs`, `tests/unit/design-headless.test.mjs`, `tests/e2e/80-design-entries.spec.ts` |
| An entry whose part id no longer exists is reported, not dropped | yes: "to check" and "pointing at a missing id", the pointer stays in the file; checking it again does not confirm it away | `tests/unit/design-entries.test.mjs`, `tests/e2e/81-design-writes.spec.ts` |
| Written without a window through the path of spec 01, with the same validation | `scripts/edit-design.mjs`: the window's actions and checks, the hash of the entries file the request was written against, who writes, a dry run; through the guarded write of the project file (`writeProjectFile`); the project file is read, never written, and one the loader would repair is refused | `tests/unit/design-headless.test.mjs` |
| Test: one entry on two parts, an old project without entries, an entry with a missing part id | yes | the tests above |

Item 5, the check list per part in the cut list, is built since ([decision 0142](../decisions-log/0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)): with an entries file, the cut list (screen, print with a box to tick, CSV) and the shop drawings (under each drawing, in the parts list) list per part every requirement with a criterion that names it, with its result in the model (met, not met, unknown), and what is not OK yet about the entries that name it; a file with problems is said there instead. The lists' builders read the notes as their own type (`utils/partNotes.ts`), never the module; without an entries file they are as before (`tests/unit/design-outputs.test.mjs`, `tests/e2e/118-design-outputs.spec.ts`). Not built: the same in the drilling list, the order list, the sheet layout and the workshop binder.

Writing entries in the window is built since (decision 0142): a new entry with kind, statement, wording, date, how known, variants considered and rejected, the parts selected in the model, a step, a relation and a criterion; its fields edited; parts and steps linked and unlinked; relations added and removed — through the script's actions (`design/DesignEntryForm.tsx`, `design/DesignPanel.tsx`, `tests/e2e/117-design-window-edit.spec.ts`). Superseding and bundles stay with the script.

The decisions log as a page is built since ([decision 0191](../decisions-log/0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md)): `decisions-log.md`, every entry in the order written with who decided, who entered it, the parts it points at and what it supersedes, a superseded entry kept and struck through; with a switch that leaves out the provenance (names, times, sources, wording; one rule, `withoutProvenance`). One builder for the entries panel and the export command (`design/decisionsLog.ts`, `tests/unit/design-decisions-log.test.mjs`, `tests/e2e/140-design-decisions-log.spec.ts`).

Further requirements:
- **Who decided:** built. Who wrote and who set each status is recorded (person, AI, tool), and through which door, the window or a script: an entry a script entered in a person's name says so until the person confirms it in the window ([decision 0194](../decisions-log/0194-an-entry-says-through-which-door-it-came.md)); a decision taken by an AI or a tool and not by a person reads as uncertain ([decision 0072](../decisions-log/0072-four-kinds-of-not-ok-and-typed-criteria.md)). The wording field holds the person's own words; where they are recorded is the provenance's source, and why the entry is so is its reason, a field of its own ([decision 0192](../decisions-log/0192-an-entry-gives-its-reason-apart-from-statement-wording-and-source.md)).
- **Stored is not released:** partly: bundles of entries are released by a person only, with who and when; a release names its entries, not a source.
- **Three separate fields:** built: the status and how a value is known are stored, the check result is computed every time.
- **Life cycle:** superseded is built (kept, linked to what replaced it, never used); replaced, dropped, rejected and reactivated are not.
- **Bound to a model version:** per pointer, by id and fingerprint, never by display name; not to the project file's hash.
- **Point at a field:** built. A check of numbers copied into an entry's text is not built.
- **An open value has no number:** an entry stores none; "how known: open" reads as uncertain.
- **Point at check results** and **variants as pictures:** not built.

Answers to the open questions, as built:
- Where the entries live: beside the project file (b).
- How the app knows "entered in the model": the status is set by hand or by a script; an entry marked "in the model" whose criterion the model does not meet is contradictory.
- A part duplicated gets a new id, and the entries stay with the original; a part deleted (or replaced by a script) leaves its entries pointing at a missing id, reported.
- Entries may point at joints, cutouts and room elements: yes.
- Other kinds of entry: requirements with a criterion, open questions, findings, measurements and sources are in.
- Who keeps them up to date by hand: the window marks an entry as checked and sets its status; everything else goes through the script. Still open whether that is enough. Since decision 0142 the window also writes new entries and their fields, links and relations; superseding and bundles go through the script.

## Out of scope

- **Free-form project documentation.** An entry is a decision with a status, not a notebook.
- **Private wording in the shared file.** If the wording of a decision should not travel with a shared file, it stays outside, and the entry carries only a reference. Option (b) above keeps the whole entry outside.

## Open questions

- Where the entries live: (a) or (b) above.
- How the app knows that a decided entry is "entered in the model". A manual status is simple but can lie. A checkable condition per entry is stronger, but needs specs 08 and 07 for most real cases.
- What happens to entries when a part is duplicated, split or deleted.
- Whether entries may also point at joints, cutouts and room elements (spec 07), not only parts.
- Whether other kinds of entry belong here too: requirements with a check criterion, open questions, findings, measurements. The fork's working store has all of them ([09](09-design-module.md)).
- Who keeps the entries up to date when the app is used by hand, without an AI assistant.
