# 0382. The card fills a cut so that its face is plumb or level in the room, from the part's rotation; the number then belongs to the workpiece

- **Status:** Accepted, 2026-11-30
- **Code:** `components/overlays/EndCutEditor.tsx`, `utils/endCuts.ts` (`roomCut`), `components/overlays/FloatingPropertiesCard.tsx` (the section "End cuts"), `utils/cardFields.ts`
- **Guard:** `tests/unit/end-cuts.test.mjs` (every answer gives a face that is plumb or level; the cases that have none), `tests/e2e/314-end-cuts-panel.spec.ts`

## Context

An end cut is stated as the saw is set: an angle from the square end, across the width or the thickness, with the side of its long point ([decision 0379](0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)). A person who fits a strut thinks otherwise: this end stands flat on the floor, that one lies against a post — level and plumb. The angle follows from how the part is turned.

## Decision

- **A section "End cuts" in the part's card** ("Schrägschnitte"), closed until opened: per end — named by its face edge E1–E4 with its name in the room — square, one cut or two; across the width or the thickness; per cut its angle and, for one cut, the side of its long point; for two cuts the ridge from the `"min"` side and each angle with the side it falls toward.
- **On a part turned at an angle, each cut has "plumb" and "level".** The button shows the angle it gives ("plumb 55°") and fills the cut: its size across, its angle and its side, so that the cut's face holds the room's vertical or lies square to it (`roomCut`). Of two cuts the other keeps its angle and takes the other side.
- **It is a way to fill in a number, not a link.** Once set, the cut is the workpiece's: turning the part afterwards changes neither the angle nor the side, and the button then offers another angle.
- **Where one cut cannot do it, the button says why and does nothing:**
  - the part leans across its width and its thickness at once — the face would be a compound cut, which the model does not hold;
  - the square end is plumb or level already;
  - the face would run along the part;
  - the cut would lie more than 89° from the square end.
- **A part square to the room shows no such buttons:** its cuts are entered by their numbers.
- **A cut that is refused is said under its end** with its rule ([decision 0381](0381-an-end-cut-that-does-not-read-or-fit-is-refused-where-it-is-set-and-one-the-part-outgrew-is-kept-and-said.md)), and one the part outgrew with "not cut".

## Consequences

- For a part turned about one axis the answer is one cut, across the size that leans. A part turned about two axes so that it leans both ways gets no answer though two different plumb faces could be cut, one across each size: which of them is meant is not the app's to guess.
- The head of a strut in a corner is two clicks: "plumb" on one cut, "level" on the other. Where the ridge sits across the section is the person's number; it starts in the middle.
- The window's form patterns, type scale and colours; no colour is added.
