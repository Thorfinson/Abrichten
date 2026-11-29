# 0206. Without planned steps, the suggested order is asked whether a part can be put in

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/insertionSuggested.ts` (`insertionBySuggestedOrder`), `utils/findings.ts` (`FindingSources.suggested`), `components/findings/useFindings.ts`, `utils/findingsDocument.ts`
- **Guard:** `tests/unit/insertion-without-steps.test.mjs`

## Context

Whether a part can still be put in is judged at its assembly step, along a straight way past what is installed before ([decision 0141](0141-a-part-must-come-in-along-a-straight-way.md)). That needs an order. A project without planned steps got no word about it: a shelf inside a box closed on every side passed every check until someone planned the steps.

## Decision

- **The suggested order stands in.** Without planned steps the insertion paths are asked along the order the app would suggest (bottom-up along what carries what, [decision 0140](0140-the-suggested-order-follows-what-carries-what.md)). Nothing is planned by asking: the project keeps no steps.
- **A hint, not a verdict.** A part that is blocked along the suggested order is a warning in the list of findings, not critical: there is no plan yet, and another order may let it in. The finding names the parts that close its ways and says to plan the steps to see where it must go in earlier. A way that is not known is said as not known.
- **With planned steps nothing changes.** The plan is judged as before, and the hint is not given beside it.
- **Worked out with the checks of the steps.** In the window a moment after the last change, with the other checks that cost a run; in the export command's findings document at once.

## Consequences

- A free part says nothing, as with planned steps.
- Not built: the reach of a fastener and the build states along the suggested order (they would name step numbers nobody planned); the hint in the assembly workspace, which shows the suggestion itself.
