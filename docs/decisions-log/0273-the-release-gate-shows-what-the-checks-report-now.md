# 0273. The release gate shows what the checks report now, and blocks nothing

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/releaseChecks.ts` (`releaseGateRows`, `GATE_GROUPS`), `components/release/ReleasePanel.tsx` (`OpenChecks`), `components/release/ReleaseMark.tsx` (`releaseLook`)
- **Guard:** `tests/unit/release-gate-checks.test.mjs`, `tests/e2e/213-release-gate-checks.spec.ts`

## Context

The release gate is the one decision before material that exists only once is cut ([decision 0080](0080-outputs-are-a-draft-until-released.md)). It said only, in grey, as the last of three paragraphs, that releasing checks nothing: "was Statik, Raum und Kollisionen melden, gilt weiter". At the same time the statics view said "Hält nicht: 2 Teile kritisch". Releasing must never wait for a check ("checks inform, they never block designing"), but informing means saying what they report at the place the decision is taken.

## Decision

- **The gate shows what the checks report now:** for the statics (with the stability), the room, the collisions and the whole list of findings, the open findings by state — critical, warning, not known, not checked — each in its state's colour (`STATE_CLASSES`), each group a link to its view (the statics overview, the room's list, the collisions in the model, the list of findings). Nothing open reads "nichts offen" in the ok grey.
- **It counts what the list of findings counts** (`utils/findings`, [decision 0180](0180-one-list-of-findings.md); read through `components/findings/useFindings`): a finding an entry accepts is not counted, a seen one is. The release's own finding (the outputs are a draft) is not counted.
- **A check still being worked out says so, never 0.** Before the list's first run every group reads "wird noch geprüft …"; a group whose check is pending reads so; the whole list counts what is there and names what is still in progress. Without a room the room group says there is none.
- **It informs, it never blocks.** Releasing is open whatever the counts say, as before.
- **The state is the release mark's banner:** "Entwurf – nicht freigegeben" in the tinted look of the mark on every output (`releaseLook`), not plain red text.
- **What the release holds is two short lists,** "Gilt für" and "Gilt nicht für", in place of three paragraphs; the last item of the second says that releasing checks nothing.

## Consequences

- The gate opens the list of findings' checks (`useFindings`): opened on a large project, the counts arrive a moment later, as in the HUD light.
- Not built: a count per output (what the cut list itself marks as open), and a release that records what was open when it was given.
