# 0072. Four kinds of "not OK yet"; typed criteria are met, not met or unknown

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designChecks.ts` (`designReport`, `evaluateCheck`, `decidedBy`, `partSummary`, `filterEntries`), `design/designModel.ts` (`setStatus`, `supersede`)
- **Guard:** `tests/unit/design-entries.test.mjs`, `tests/e2e/80-design-entries.spec.ts`

## Context

Spec [09](../specs/09-design-module.md) part 4 asks that what is not checked be visible, in four kinds, without blocking design. In the fork a value that was only proposed was later read as decided, and a requirement had no check the app could run. A status set by hand can lie ("entered in the model" while the model says otherwise).

## Decision

- **Three things apart.** The decision status (proposed, decided, in the model, superseded) is stored; how a value is known (measured, read off, computed, assumed, decided, open) is stored; the check result and the four kinds of "not OK yet" are computed against the model every time and never stored.
- **The four kinds,** for every entry in use, each with its reasons:
  - **unchecked:** it points into the model and nobody has checked it against it; a requirement without a criterion the app can evaluate; a criterion that is unknown on a part; an entry that stands alone (no pointer, no relation either way);
  - **uncertain:** assumed or open; decided (or entered) by an AI or a tool and not by a person; an open question; it rests (`reads`, `dependsOn`) on an open question, or, while decided, on an entry that is only proposed;
  - **outdated (to check):** what it points at changed since, or is gone ([0071](0071-an-entry-points-and-keeps-fingerprints.md)); a relation to an entry the file does not have; it rests on a superseded entry; marked to check with a reason;
  - **contradictory:** marked "in the model" while its criterion is not met on a part; it supersedes an entry that is not marked superseded; superseding in a circle.
- **Typed criteria.** A criterion is evaluated on every part the entry points at: a dimension range (width, height, depth or thickness, min and/or max), a joint type present among the joints that count (unknown for a part of an unticked assembly), a machining step present (kind, optionally face and edge; one that cannot be made as given is not met), a part role. Each part is met, not met or unknown; the entry is not met if one part is, unknown if one part is or it points at no part, else met. Unknown is never met.
- **Open.** A decided entry is open until it is entered in the model; the panel's filter shows it.
- **Superseded is kept and never used.** Superseding (`supersede`) marks the old entry superseded with the reason in its history and a relation from the new one. It stays in the file and in view, last and faded, with what superseded it; no criterion of it is evaluated, nothing of it counts, and a superseded entry is not changed again.
- **Who decided.** The agent of the history record that set "decided" (else "in the model", else the provenance) decides whether a decision reads as a person's. Only a person releases a bundle.
- **Design is never blocked.** None of this stops an edit; it is shown in the card, the panel, the HUD light and the AI context.

## Consequences

- A decided entry whose criterion the model already meets is still "open" until someone sets it to "in the model"; the result next to it says the model meets it.
- The cut list, drawings and exports do not carry these marks yet (spec 09 part 4 asks for it).
- Only four criteria exist; anything else is unchecked, never green.
