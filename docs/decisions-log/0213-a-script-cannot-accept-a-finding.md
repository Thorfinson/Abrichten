# 0213. A script cannot accept a finding; an accepted finding is to become an entry of the design module

- **Status:** Accepted, 2026-11-29. Superseded in part by [0233](0233-a-finding-is-accepted-by-an-entry.md) and [0234](0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md): the move it names is made. A script writes no note at all into the project file; an acceptance from a script is an entry written with `scripts/edit-design.mjs`, which reads "entered by a script, not confirmed in the window" until a person confirms it.
- **Code:** `scripts/edit-project.mjs` (`personOnly`)
- **Guard:** `tests/unit/finding-notes.test.mjs` ("a script marks a finding as seen, never as accepted")

## Context

[Decision 0211](0211-a-finding-is-open-seen-or-accepted-with-a-reason.md) keeps where the person stands with a finding in the project file (`Project.findingNotes`) and put the store action `setFindingNote` on the list of `scripts/edit-project.mjs`, with the remark that what a script accepts is a statement in the person's name.

The [intent page](../intent.md) says otherwise in two places. The reasons behind a piece live in the entries file beside the project, in one format, and a fact has one place. And a person decides: scripts and assistants prepare and check. "Accepted, because …" is a decision about the piece with its reason. In the project file it is a second place for reasons, and through the script it could be set by anyone.

## Decision

- **A script cannot set "accepted".** `setFindingNote` through `scripts/edit-project.mjs` refuses a note with the state "accepted", with a sentence that says who decides and what a script can do instead. It can still mark a finding as seen and take a note away. The window is unchanged: the person accepts a finding in the list of findings, with a reason.
- **Nothing more is built on `Project.findingNotes`.** No workshop document prints "accepted" or a note's reason, and no other output reads the notes.
- **Where it is to go.** An accepted finding becomes an entry of the design module linked to the finding's key, with its source and its history, like every other decision about the piece. "Resolved" is derived: the checks no longer give the finding. "Seen" is the window's state, not a fact about the piece. Until that is built, the notes stay where 0211 put them, and [known defects](../known-defects.md) lists it (E42).

## Consequences

- This supersedes 0211 in one point: a script may no longer accept a finding. The rest of 0211 holds until the move.
- A file with accepted notes loads and shows as before; nothing is dropped.
- The backlog no longer plans the notes in the workshop documents.
