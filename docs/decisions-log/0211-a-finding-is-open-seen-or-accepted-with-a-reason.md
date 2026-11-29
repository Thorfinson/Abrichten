# 0211. A finding is open, seen or accepted with a reason; the note holds while the finding is the same

- **Status:** Accepted, 2026-11-29. Superseded in part by [0213](0213-a-script-cannot-accept-a-finding.md) (a script cannot accept a finding) and by [0233](0233-a-finding-is-accepted-by-an-entry.md) and [0234](0234-notes-on-findings-in-the-project-file-are-kept-and-no-longer-applied.md): the states are no longer notes in the project file. An accepted finding is an entry of the design module, seen is a mark of the window, resolved is derived; notes a file still holds are kept and no longer applied.
- **Code:** `utils/findingNotes.ts` (`applyNotes`, `findingBasis`, `noteFor`, `cleanFindingNotes`, `needsAttention`), `utils/findings.ts` (`Finding.state`, `Finding.value`, keys without a place in a list), `Project.findingNotes`, store `setFindingNote`, `components/findings/` (`FindingsPanel`, `PartFindingsSection`, `FindingsHudPill`)
- **Guard:** `tests/unit/finding-notes.test.mjs`, `tests/e2e/155-finding-notes.spec.ts`, `tests/unit/montage-read-only.test.mjs` (the action is sorted)

## Context

The list of findings ([decision 0180](0180-one-list-of-findings.md)) gathers what every check finds, but it could not say where the person stands with a finding. A collision that is intended, a fastener that will be driven with an angled tool, a part the statics cannot rate: each came back as "needs attention" on every look, and the light stayed lit for a model the person had worked through. Nothing told the findings looked at from the new ones. And the way led only from a finding to its part, not from a part to its findings.

## Decision

- **Three states, plus resolved.** A finding is *open*, *seen* (looked at, still to do) or *accepted* (left as it is, with a reason). A note whose finding the checks no longer give is *resolved*; it is listed until the person removes it.
- **A note changes no check.** The result, the severity and every output stay exactly as the check gives them. Seen still counts as needing attention. Accepted leaves "needs attention" and the light's count, and the light says how many are accepted, so none disappears without a word. Accepting needs a reason; a note without one is refused in the window, by the store and on loading.
- **A note holds while the finding is the same.** It is written on the finding's key, its severity and a basis: its parts as they are (everything but name, colour and number), its number where it has one (the utilisation, the depth of an overlap, the pieces out of reach) and its step. The basis does not depend on the language. A finding that changed is open again and says what was noted before; an acceptance is never carried over to a different fact.
- **Not known is not resolved.** A note whose check was not worked out, or is not there, is said apart: whether its finding is still there is not known.
- **A key names what the finding is about.** Keys no longer end in a finding's place in its check's list (reach, room and drilling notes did), or a note could move to another finding when the list changed; two findings of one check about the same things are told apart by a count.
- **The notes are in the project file** (`Project.findingNotes`), with the reason, the finding's words when noted and the time. They are the person's record of working through the checks. With an entries file beside the project, a decision entry may give the reasons at length; the note keeps the one line that the list shows.
- **Allowed in every workspace.** A note is about the checks' results; it changes no part, no plan and no output. So it is set where the finding is looked at, also in the assembly and the manufacturing workspace, like the record of a printed plan set ([decision 0103](0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)). A release for cutting is not voided by a note and does not read the notes.
- **From a part to its findings.** The properties card names what the checks find about the selected part — the counts by severity, the worst few in the checks' words, how many are accepted — and opens the list for that part. While a check is not worked out it says so.

## Consequences

- The person can work through the list once and see afterwards only what is new or has changed.
- An older build keeps `findingNotes` as an unknown field and shows every finding as open.
- A script may set a note through `scripts/edit-project.mjs` (`setFindingNote`); without a basis the note holds while the severity stays. What a script accepts is a statement in the person's name: the rule that a person decides holds for it as for a release.
- Not built: the certainty of a finding apart from its severity, the value shown on hover in the 3D view, the AI context reading the list with its states, the notes in the workshop documents.
