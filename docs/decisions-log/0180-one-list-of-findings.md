# 0180. One list of findings gathers every check, in the checks' own words

- **Status:** Accepted, 2026-11-29. Superseded in part by [0334](0334-the-list-of-findings-has-a-summary-level-and-a-finding-is-one-line.md): the list is not one flat run of findings any more. It opens as its checks, a finding is one line, and what can be done with it shows where its row is opened.
- **Code:** `utils/findings.ts` (`collectFindings`, `filterFindings`, `findingsPrintHtml`), `components/findings/` (`useFindings`, `FindingsPanel`, `FindingsHudPill`, `findingJump`, `designFindings`, `crossCheckSource`)
- **Guard:** `tests/unit/findings.test.mjs`, `tests/e2e/135-findings.spec.ts`; `tests/unit/design-module-guard.test.mjs` (the list reads the design entries as its own type)

## Context

Each check had a view of its own: the statics summary, the collision light, the room list, the drilling list's notes, the card's lines on machining, cut-outs, finish and installation, the step panel's build state, reach and putting in, the key dimensions, the design entries, the release mark. To know what was left to do, one had to open all of them, and nothing said which ones had been worked out at all.

## Decision

- **One list, read from the checks.** `collectFindings` gathers what the checks already give — statics and stability, collisions and the overlaps not judged, the room, the drilling notes, machining and cut-outs that are not built, glue on a face that takes none, putting a part in, the reach of a fastener, the build state of every step, key dimensions and the parts that compensate them ([decision 0153](0153-compensation-is-stated-on-the-part-that-takes-it-up.md)), an appliance's installation, same function same material ([decision 0152](0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md): an open finding is a warning, an accepted one none, parts without a role are said as not compared), the design entries not OK yet, the release, and the cross-checks of the outputs ([decision 0172](0172-the-outputs-are-checked-against-each-other.md)): a difference between two outputs is critical, because one of them is wrong. Each finding keeps the sentence its check uses in its own view, its parts, the step it belongs to and where its detail is. It adds no judgement of its own.
- **Severity is a state of the one palette** ([decision 0181](0181-one-colour-per-state.md)): critical, warning, unknown, not checked; and info for the record (a draft, a dimension to mark, a nail drilled nowhere). The list and the light show what needs attention; info waits under "All".
- **Pending is not "nothing found".** A check that costs a run (the statics, the drilling list, the cross-checks of the outputs, every step's build state) is worked out a moment after the last change, never during a drag; until then the list names it as not worked out yet. A check that is not there (no design entries beside the project) is named as not there.
- **Docked, not modal.** The list stays beside the model; a click on a finding selects and frames its part (showing it where the eye hid it, at its step in the assembly workspace); "Open" goes to the view of its check. The per-check views stay as they are.
- **The design module stays apart** ([decision 0070](0070-design-entries-live-beside-the-project-file.md)): its entries reach the list as `DesignFinding`, made in one mount point (`components/findings/designFindings.ts`). The cross-checks are read through one function (`readCrossChecks` in `components/findings/crossCheckSource.ts`), which runs `utils/outputCrossCheck.ts` `crossCheckOutputs`, gives every difference as its own finding in the report's words with the part it names, and turns a failure into an unknown finding. A finding of the cross-checks leads to the manufacturing workspace and opens the file checks, which list every check.
- **One light** in the HUD counts the critical and the warnings, and apart, in violet, what is not known or not checked.

## Consequences

- Someone can work through every check from one place, worst first, and see which checks have not run.
- Not built yet: a finding's state over time (open, seen, accepted with a reason, resolved), the part's own findings in the properties card, the AI context reading the same list.
