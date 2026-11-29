# 0192. An entry gives its reason in a field of its own, apart from statement, wording and source

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designModel.ts` (`DesignEntry.reason`, `checkEntry`, `EDITABLE`), `design/DesignEntryForm.tsx` (the fields "reason" and "source"), `design/DesignPanel.tsx` (the entry's reason), `design/designView.ts` (`DesignViewEntry.reason`, the topic search), `design/decisionsLog.ts`, `scripts/edit-design.mjs`
- **Guard:** `tests/unit/design-reason.test.mjs`, `tests/e2e/141-design-reason.spec.ts`

## Context

An entry had a statement, a wording and a provenance. There was no place for why: the reason was squeezed into the statement ("shelf 19 mm, because 16 mm sags"), so the statement was no longer what a check or a reader could take as the decision. And the wording field was described as "the decision's own wording, or where it is kept", so it held two different things: a person's own words in one entry, the name of a note in the next.

## Decision

- **Four fields, four questions.** `statement`: what it says. `reason`: why it is so, in words about the piece. `wording`: the person's own words. `provenance.source`: where it comes from or is recorded.
- **`reason` is an optional text** of an entry. It is checked as the other texts are (a value that is no text is a problem of the file), written by `addEntry`, changed by `updateEntry`, and removed with `null`. The window's form has a field for it, and one for the source; the script takes both in its request.
- **Shown where the statement is shown in full:** on the entry in the panel, in the view an AI gets (and found by a topic), and in the decisions log. It is no provenance: `withoutProvenance` keeps it ([0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md)).
- **The format version stays 1.** The format page says what a version is for: a file of a higher version is shown and never written. An older build needs no such protection from `reason`: it keeps a field it does not know, writes it back and names it ([0017](0017-unknown-fields-are-kept-and-named.md)). Raising the version would make every older build refuse to write a file it can still write correctly.
- **Old files stay valid and are not rewritten.** An entry without a reason shows none. A reason that stands in an old statement, or a place named in an old wording, stays where it is until someone moves it; the app does not guess which part of a sentence is the reason.

## Consequences

- The properties card's section still shows the statement only; the reason is one click away in the panel.
- An older build shows "unknown field E3.reason" for a file written by this one. That is true, and harmless.
- Not built: a check that a statement holds no "because", and a way to move an old wording that names a place into the source in one step.
