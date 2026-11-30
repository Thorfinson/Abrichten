# 0300. A niche's front is the frontmost front face of every part that frames it at the sides, whatever their order in the file

- **Status:** Accepted, 2026-11-30. Adds to [0222](0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md) (the niche's depth "to the frontmost front face of the parts beside it").
- **Code:** `utils/installation.ts` (`besideOn`, `nearest`, `NICHE_SIDE_MM`, `installationCheck`)
- **Guard:** `tests/unit/niche-front.test.mjs`

## Context

The niche's depth ran from the part behind the appliance to the frontmost front face of the parts beside it — but "the parts beside it" were one part per side: the first one found in the nearest plane, in the order of the parts in the file. In a bay framed by posts whose front faces are 580 from the back panel, a built-under appliance read 510 deep when, on one side, a recessed plinth rail came first in the file among the parts that end in the nearest plane (the plinth rail, a plinth facing in front of it), and on the other side the wall post came before the front post standing in the same plane. The same model with its parts in another order gave another depth, and the niche's key dimension was out of its limits although the bay is as deep as the appliance needs. The bay's posts stood 3 mm farther off than the plinth parts at the floor, so even every part in the nearest plane would not have reached them.

## Decision

- **What frames a niche at a side** is every part on that side that overlaps the appliance across (in height and along the depth) and whose face toward it lies within 10 mm (`NICHE_SIDE_MM`) of the nearest such face — not only the first part found. A rail or plinth that stands a few millimetres proud of the bay's posts at the floor does not hide the posts; a part farther off than 10 mm (less than the thickness of a carcass side or a post) is not a side of this niche.
- **The niche's front** is the frontmost front face of these parts on both sides, as a cabinetmaker measures a niche: from the back to the front edge of what forms its sides. A recessed plinth does not make the niche shallower.
- **The order of the parts decides nothing.** Of several parts in one plane, the one that overlaps the appliance most is named — the part that forms most of that side — then the first by id: for the part behind, the niche's front, the width's and height's ends and a gap. On a fixing side, of the parts close enough to fix into, one the appliance is joined to is named, else that one. The width and height stay measured to the nearest part on each side (the clear width at the floor, between rails that stand proud).

## Consequences

- A niche whose sides are made of several parts reads its real depth; the same model in any order gives one answer. A file whose niche depth was read from a recessed part beside it now reads deeper, and its key dimension can turn from out to within its limits.
- The rule only adds parts to the frontmost choice, so a niche never reads shallower than before; a part within 10 mm whose front reaches farther forward than the niche's real sides would make it read deeper, which the 3D view shows by the face the key dimension names.
- A key dimension of a niche that names another part than before has the tolerance chain of that part (decision 0226): where several parts end in one plane, the chain runs through the one named, and the chains through the others are not looked at. Before, which one that was followed the order of the parts in the file.
- A fixing side whose appliance is joined to one of several parts in that plane no longer reads "no joint yet" because another part came first in the file.
- Not built: the room's walls as a niche's side or back (as before), a niche whose side parts are turned at an angle, the worst tolerance chain over several parts in one plane.
