# 0234. Notes on findings in the project file are kept and no longer applied; an accepted one can be turned into an entry

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/findingNotes.ts` (`cleanFindingNotes`, `oldNotes`, `noteKeyNow`, `notesWithout`), `utils/loadChanges.ts` (`LoadChange` `retired`, `isStandingNote`, `formatLoadChange`), `utils/validateProject.ts` (`KNOWN_FIELDS.findingNote`), store `setFindingNote`, `components/findings/FindingsPanel.tsx` ("Earlier notes"), `scripts/edit-project.mjs` (`personOnly`)
- **Guard:** `tests/unit/finding-notes.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, `tests/unit/load-unknown-fields.test.mjs`, `tests/unit/montage-read-only.test.mjs`, `tests/e2e/172-finding-notes-earlier.spec.ts`

## Context

An accepted finding is an entry of the design module now, and "seen" is a mark of the window ([decision 0233](0233-a-finding-is-accepted-by-an-entry.md)). Before that, both were notes in the project file (`Project.findingNotes`, [decision 0211](0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)). The field existed for a short time, but a file may hold it. Old files stay valid, and nothing is dropped silently ([intent](../intent.md), [decision 0008](0008-loading-reports-every-change.md)).

Three ways were open. Dropping the field on loading loses a person's reason. Making it an unknown field keeps it, but the window could then not read it to move the reason where it belongs. Turning the notes into entries on loading would write a second file while a first one is opened, and would make a decision in the person's name without them.

## Decision

- **The field stays a field the app knows.** Loading checks each note as before and keeps the list as it is. A copy for format 1 leaves the field out and names it, like every field of format 2.
- **No note is applied.** A note changes no finding's state: the finding it was written on is open, and counts.
- **Loading says so, in one line that changes nothing.** The load report gets a line of its own kind (`retired`): how many notes of each state the file holds, that they stay in the file and no longer apply, and where the person deals with them. Like an unknown field kept as it is, the line does not make the project unsaved, and it is said once per project, not on every opening.
- **The app writes no note.** The store's `setFindingNote` only takes a note away (`null`); anything else changes nothing. `scripts/edit-project.mjs` refuses a note with a sentence that says where the state lives now: an accepted finding is an entry written with `scripts/edit-design.mjs`, seen is the window's.
- **The list of findings shows the notes apart,** under "Earlier notes": each with its state, its reason, and what became of its finding — still given as it was noted, changed since, gone, or not known because its check was not worked out.
- **An accepted note can be turned into an entry.** "Make it an entry" writes the decision with the note's reason through the window, pointing at the finding as it is now, and then takes the note out of the project file: the reason has one place. It is offered while the checks give the finding. Every note can be taken away, one by one or all at once.
- **One key is read in its new form.** A note on two parts that collide names them in the order the check found them then; the finding has them in a fixed order now, and the note is matched to it. Other keys whose form changed ([0233](0233-a-finding-is-accepted-by-an-entry.md)) are not translated: such a note reads as "the checks no longer give this finding, or name it otherwise today" and can be taken away.

## Consequences

- A person who opens an old file sees every finding as open that they had accepted, until they turn the notes into entries. That is the conservative side: no acceptance is carried into the new place without them.
- Turning a note into an entry needs what accepting needs: a project file the window holds and the design workspace.
- A "seen" note is not carried into the window's marks. It can only be taken away.
- The field and its checks stay in the code until no file is expected to hold it.
