# 0436. A lying section sags as one: its parts read its sag where they are joined

- **Status:** Accepted, 2026-12-02. Supersedes in part [0305](0305-parts-joined-along-their-length-are-one-section.md) (each part rated from its own cells: no longer its sag, where it lies side by side with the others as a beam). Settles in part what known defect S60 leaves open: a section is rated by its grid.
- **Code:** `services/static-fe.ts` (`sectionSag`, called in `solveLyingWith` where `LyingInput.partsAcross` is set); `services/static-composite.ts` `partResult` reads each part's cells of it, as before
- **Guard:** `tests/unit/sim-section-sag.test.mjs`

## Context

Parts lying side by side and joined along their length, glued or screwed closely, are one section: one plate over their outline, the load shared by stiffness (decision 0305). Each part was rated from its own cells of that plate, its sag too. Where the load lies on one part and the supports are under the other, the plate turns about its length between the supports, and the part away from the supports read the drop of its outer edge as its sag. Decision 0305 rates no such turn (its parts bend across as beams, decision 0120), but the sag read it, and the parts of one section that the glue holds together read different sags.

Invented, spruce C24: a beam 56 × 36 lying flat on two posts under its ends, 740 mm between the posts' middles, a stone limit on it (span/720, 1.03 mm). A twin of the same section is glued beside it over 680 mm, between two cross beams that rest on posts at their far ends and hold the twin's ends with an angle bracket each; 45 kg lie on the twin. The beam read 0.91 mm, ok; the twin 1.07 mm, a warning, with a minimum thickness of 39 mm. By hand the pair, 112 × 36 over the posts' middles, sags 0.86 mm. Two carriers 56 × 36 glued side by side on the same two posts, 20 kg on one of them: it read 1.37 mm, the other 1.32 mm; by hand 1.32 mm.

## Decision

- **A lying section sags as one beam.** At each grid line across its length, its deflection is the mean of the plate's over the section's width there, each node weighted by the width of material beside it on that line: the sag of the section's middle. Each part reads that line where it lies: its deflection, its sag share, its rating by sag and its minimum thickness by sag. The parts deflect alike along their joint, and none sags more than the section it is joined into.
- **Where a part reaches beyond the others** (a carrier running on past the end of its twin), the line there holds only that part, and it sags as itself.
- **In the share the section is a beam across.** That share is one minus its parts' share of plate bending across (decision 0120, read for its narrowest part, decision 0305). The mean counts in full for parts narrower than two thicknesses and not at all from four. Wider parts are boards that bend across as a plate and keep their own sag (two shelves glued edge to edge, the load on one). Between the two the mean counts in proportion.
- **Glued or screwed close, alike:** decision 0305 makes both one section because they sag together.
- **The strength stays each part's own,** from its own cells (decision 0305). The twin reads its outer edge, where the turn bends it a little more along its length: 0.141 there, 0.131 on the beam, 0.130 by hand for the pair. That is on the safe side and is not changed.
- **Standing sections are as they were.** Parts beside each other across their thickness share the cells of the plane-stress model and have one deflection. Parts one on the other differ along a vertical line only by how the section is squeezed across its height, as a single part does.

## Consequences

- Files are read as they are. Parts of a lying section away from its supports read less sag, and the part under the supports a little more. In the two invented cases both parts read 0.91 mm and both 1.32 mm. In the published example two carrier pairs read so: their twins 2.94 → 2.74 mm and 3.27 → 2.99 mm, their partners 2.67 → 2.74 mm and 2.88 → 2.99 mm. No rating changes.
- The section's sag is that of its own solution. In the first case it is 6 % over the hand value of the doubled section: the twin ends 30 mm inside the posts' middles, and the plate carries the twin's load into the beam across its width.
- The model draws such a section's parts sagging alike, without the turn.
- Not built: the turn of a lying section about its length is not rated. The twin's outer edge drops 0.16 mm below the section's middle in the first case, and nothing tells a part that rests on that edge. What rests on such a section holds it against turning, and the check does not model that either (parts are solved one by one, [decision 0166](0166-the-whole-structure-is-not-solved-at-once-yet.md)). A single board on a support under one side of it still reads its turn in its sag. Known defect S73.
