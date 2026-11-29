# 0216. A finding says how sure it is apart from how bad; a part shows its findings' numbers on hover

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/findings.ts` (`Certainty`, `Finding.certainty`, `FindingFilter.certainties`, `findingValueText`, `findingsPrintHtml`), `components/findings/FindingsPanel.tsx`, `components/findings/FindingHover3D.tsx` (mounted in `components/UnifiedCanvas.tsx`), words under `findings.certainty`, `findings.value`, `findings.hover`
- **Guard:** `tests/unit/finding-certainty.test.mjs`, `tests/e2e/158-finding-certainty.spec.ts`

## Context

The list of findings ([decision 0180](0180-one-list-of-findings.md)) ranked every finding on one scale: critical, warning, unknown, not checked. That scale answers two questions at once. "Unknown" and "not checked" say that a check could not decide; "critical" and "warning" say how bad a result is. A result that is both had no place: a part the statics rates as overloaded while it doubts its own numbers (it rests on an elastic bed) read as critical like any other, and a fastener out of reach read as critical although the check judges it for a tool it assumes.

The number a finding is about (`Finding.value`, [decision 0211](0211-a-finding-is-open-seen-or-accepted-with-a-reason.md)) was only part of its sentence in the list. In the 3D view, a part's findings were a selection and a look at its card away.

## Decision

- **Certainty is its own attribute.** A finding is *decided* (the check decided it from the model), *unsure* (the check gives a result and says itself that its numbers are in doubt, or it rests on a guide value) or *open* (the check could not decide: a value is missing, a part is turned at an angle, a check is not made).
- **The severity stays the result's.** Nothing moves between the severities, the light counts as before, and a release reads nothing of it. "Unsure" is said beside the severity, in the list and on its print; "decided" and "open" add no word, since open is what the severities "unknown" and "not checked" already say.
- **Who is unsure.** The statics, where it marks the part's numbers as doubtful (`BoardStatic.unsure`) and for a load that does not reach the floor in its balance; the stability of a piece with parts it cannot rate; the reach of a fastener, which is judged for an assumed tool ([decision 0031](0031-a-fastener-needs-a-free-tool-path.md)); a design entry of the kind "uncertain". A check says it; the list does not guess.
- **A filter.** The list can be narrowed to what is unsure.
- **The number on hover.** While the list of findings is open and the pointer rests on a part in the 3D view, the part's findings that still ask for attention are said beside it, worst first, each with its number in words (`findingValueText`: the utilisation, the depth of an overlap, the pieces out of reach). It reads the one list, takes no pointer event, shows nothing during a drag and goes when the pointer moves on.

## Consequences

- A person sees which critical findings rest on an assumption before deciding what to change first.
- The hover is shown only with the list open, so it never comes up while modelling. Showing it always would be one condition less; it was left off on purpose.
- Not built: the AI context reading the list with its certainty and states; a certainty per room value (a finding against an estimated wall reads as decided).
- The notes on findings are not built upon ([decision 0213](0213-a-script-cannot-accept-a-finding.md)): a note's basis does not read the certainty.
