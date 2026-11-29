# 0245. Who decided an entry is never who put it into the model

- **Status:** Accepted, 2026-11-29. Corrects how [0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md) reads "who decided it", and the reading behind the mark "decided by an AI or a tool" of the "not OK yet" list ([0072](0072-four-kinds-of-not-ok-and-typed-criteria.md)); [0194](0194-an-entry-says-through-which-door-it-came.md) is unchanged.
- **Code:** `design/designChecks.ts` (`decidedRecord`, `inModelRecord`, `decidedBy`), `design/decisionsLog.ts` (`entryBlocks`), the words `design.log.inModel`
- **Guard:** `tests/unit/design-decisions-log.test.mjs` ("who decided is never who put an entry into the model"), `tests/unit/design-door.test.mjs` and `tests/unit/design-in-force.test.mjs` (unchanged)

## Context

An entry's history records every change of its status with who made it and through which door. To say who decided an entry, the app took the last record that set it to "decided", and where there was none, the last that set it to "in the model". So an entry a person wrote, which a script run by an AI or a tool then moved straight into the model, read in the decisions log "Decided: AI, by script", beside "Entered: person". A stranger reading the published log learns that the AI decided. That is false, and it is the one thing the log must not get wrong. The same reading marked the entry "uncertain: decided by an AI, not a person" in the "not OK yet" list, the list of findings and the view the assistant gets.

## Decision

- **Who decided comes from the record that set the entry to decided.** Where there is none, it is who wrote the entry, its provenance: the kind of agent, and the name where provenance is shown. When and through which door the entry was written is not when or how it was decided, so the log gives neither for it.
- **Putting an entry into the model is a fact of its own.** The log says it on a line of its own, "Put into the model: Werkzeug, by script" ("Ins Modell übernommen: …"), for an entry in the model or superseded from there; it is never the line "Decided".
- **One reading for every view.** The mark "uncertain: decided by an AI or a tool" follows the same rule (`decidedBy`), so the log, the "not OK yet" marks, the list of findings and the assistant's view say the same. Without provenance the log names only the kind of actor, as before.
- **The door still says what a script did.** An entry a script changed reads "entered by a script, not confirmed in the window" until a person confirms it there ([decision 0194](0194-an-entry-says-through-which-door-it-came.md)); that mark is untouched and now carries such an entry's doubt.

## Consequences

- An entry a person wrote and a script put into the model reads "Decided: person" and stays uncertain, "entered by a script, not confirmed in the window", until a person confirms it in the window; before, it read "decided by an AI" or "by a tool". Its "not OK yet" count does not change; the words of its mark do, also in the assistant's view.
- An entry a person wrote and a tool put into the model in the window, with no decision recorded, is no longer marked uncertain at all: nothing says that anyone but the person decided it.
- An entry an AI set to decided still reads "Decided: AI" and is marked so, whoever put it into the model later.
- An entry a person proposed and a script moved straight into the model, skipping "decided", reads as decided by the person who wrote it; that it never was set to decided by anyone is said only by the door's mark and the history in the window. A record that says so on the page would need a word for "in force, not decided by anyone"; it is not built.
