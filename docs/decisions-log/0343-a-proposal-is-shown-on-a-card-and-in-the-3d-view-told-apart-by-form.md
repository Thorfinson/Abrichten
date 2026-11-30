# 0343. A proposal is shown on a card and in the 3D view, told apart by form and not by a state's colour

- **Status:** Accepted, 2026-11-30. Builds the person's side of part 3 of [spec 11](../specs/11-assistant-and-bundle.md). Keeps to [0181](0181-one-colour-per-state.md) and [0298](0298-amber-is-only-the-warning-the-accent-and-the-assembly-have-hues-of-their-own.md).
- **Code:** `components/assistant/ProposalCard.tsx`, `components/assistant/ProposalPreview3D.tsx`, `assistant/previewTheme.ts` (`PROPOSAL_COLOR`), `assistant/proposals.ts` (`shownProposal`), mounted in `App.tsx` and `components/UnifiedCanvas.tsx`; the words in the i18n files (`proposal.*`)
- **Guard:** `tests/unit/assistant-proposal-preview.test.mjs`, `tests/unit/state-colors.test.mjs`, `tests/e2e/281-proposal-card.spec.ts`, `tests/e2e/282-proposal-stale-and-lock.spec.ts`, `tests/e2e/200-no-long-tasks.spec.ts`

## Context

A proposal has to be seen before it counts: what would change, in the 3D view and as a list, and what it would do to the checks. The view has one colour per state of a check, and no colour that is no state takes a state's. Added and removed parts are commonly shown green and red; here green is a person's release and red is "does not hold".

## Decision

- **A card over the canvas while a proposal waits,** beside the tool strip. It says the proposal's line, the parts that would be added, changed and removed (a sign, the part with its label, the word), the change in the app's own words on request, the effect on the checks, and that nothing has changed yet. It offers the two things only the person does: "Accept" and "Discard". Of several proposals it shows the newest and steps between them. It keeps inside the model's area down to a width of 360 px, and framing the view leaves room for it ([0288](0288-framing-leaves-room-for-what-lies-over-the-canvas.md)).
- **The 3D view draws the proposal over the model as it is,** which the proposal has not changed. The three kinds are told apart by form:
  - what would be there — a new part, a part's new place or size — is a solid outline with a see-through body;
  - where a part was is a dashed outline, joined to its new place by a line;
  - what would go is a dashed outline with a cross through it.
  A part that would change without moving keeps its place and gets the solid outline alone. Nothing of it takes a pointer event.
- **All of it in the assistant's own hue,** the one its panel has (`--color-ai`, mirrored for three.js in `assistant/previewTheme.ts`). What a proposal would add, move and remove is no result of a check, so it takes no colour of the state palette — as an entry's status "proposed" takes none ([0274](0274-an-entry-is-one-line-and-each-reason-is-said-once.md)).
- **The palette says the effect on the checks.** A finding that would come or go is shown in the colour of how bad it is, the statics' answer in its state's colour ("holds" is grey, never green), a key dimension that would leave its limits as critical.
- **A proposal for another state says so:** the card names it as made for an earlier state of the model and offers no accepting; the 3D view draws nothing for it, because its places would no longer be true. In a workspace that reads the design the card stays and accepting is off, with the lock's hint.
- **A part of an assembly that does not count is listed and not drawn:** the views do not show such a part, and the card says so beside it.
- **It costs the window's start nothing.** The card and the preview are mounted once each beside the other overlays and load the store of proposals alone; what a tool runs — the readers, the proposing, the impact report — loads when a tool is first called.

## Consequences

- The card also hands the list of findings the window shows to the assistant's tools ([0344](0344-the-assistants-reading-tools-answer-through-the-apps-readers-within-a-budget.md)): it is the one place of the assistant that is always mounted.
- The assistant's hue stands near the unknown violet; the form, the card and the short life of a proposal keep the two apart. A hue further off is a change to one constant and its token.
- The card lies over the left of the canvas, where the right column never covers it; a model framed before the proposal came may lie partly under it until the view is framed again. Framing the view by itself when a proposal comes is not built: the camera is the person's.
- Not built: picking a part of the list to frame or highlight it; the preview of a cut-out, a joint or a key dimension that would change (the list says them in words); the preview in the printed documents.
