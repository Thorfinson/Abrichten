# 0190. The app and each project keep a decisions log of their own

- **Status:** Accepted, 2026-11-29
- **Code:** none; this is a rule for where decisions are written. The places: `docs/decisions-log/` (this log), `src/shared/designFile.ts` (`designFileName`: a project's entries file), `AGENTS.md` (the signpost), `.gitignore` (`/projects/*`)
- **Guard:** none for the rule. `tests/unit/trust-map.test.mjs` reads this folder by its path

## Context

Two kinds of decisions are written down around this app: why the app behaves as it does, and why a piece planned with it is built as it is. They have different owners, different readers and different lifetimes, and they were mixed:

- decisions about the way of working stood among the decisions about a piece;
- a piece's decisions were kept in notes named after the person who took them, beside a second list of someone else's;
- the app's records lived in a folder called `decisions`, a name a project could claim as well;
- nothing told a newcomer, or an AI session, which of them to read.

## Decision

- **Two logs, two places.** The app's decisions are the records in `docs/decisions-log/`. A project's decisions are the entries in its entries file beside the project file ([0070](0070-design-entries-live-beside-the-project-file.md)), in the project's folder `projects/<name>/`.
- **Neither takes the other's.** A decision about the app, or about how the work is done, is no entry of a project. A decision about a piece is no record here.
- **One log each, and nothing is edited away.** A record here is superseded by a new record. An entry is superseded with the action `supersede` and stays in the file, marked.
- **Who decided is a field.** It is the entry's provenance, never part of a file name or of an id. Everyone's decisions about a piece stand in the one log, in one series of ids.
- **The page to read is generated.** A project's `decisions-log.md` is made from its entries file. It is never kept by hand beside it.
- **A signpost at the root.** `AGENTS.md` says which log belongs to which work.

## Consequences

- `projects/` is not in git but for its own page. An example published on purpose is the exception, and its log then holds the decisions about the piece only.
- Open: the app cannot print a project's log as a document. Until it can, the page comes from a script outside the app.
- Open: the AI assistant gets the entries around the selected parts, or else the open ones. A decision in force about the whole piece does not reach it without a selection.
- Open: a script can write an entry as a person. "A person decides" ([intent](../intent.md)) needs the entry to say who typed it.
- A link from outside this repository to `docs/decisions/` no longer resolves.
