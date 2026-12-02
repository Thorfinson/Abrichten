# 0432. A post's minimum thickness is the one at which every plane it is read in passes

- **Status:** Accepted, 2026-12-02. Adds to [0400](0400-a-standing-part-buckles-as-a-column-of-en-1995-1-1-together-with-its-bending.md) (which of the column's sizes the advice grows) and [0409](0409-a-post-is-read-in-the-plane-its-load-comes-from.md) (the advice of a part read in two planes).
- **Code:** `services/static-sim.ts` (`worsePlane`; `fromFe`, its `across`; `inPlane` in `solveMember`), `services/static-calc.ts` (`ColumnCheck.widthIsThickness`, `columnUtilisation`, `minPanelThickness`)
- **Guard:** `tests/unit/sim-column.test.mjs` (the advice for a post that buckles; "0432")

## Context

Decision 0409 reads a post in both upright planes and takes the whole result of the worse, its minimum thickness with it. Decision 0400 makes that advice read the column rule at each thickness, growing the column's thickness across its plane. In the plane across the post's own, that thickness is the post's other side, not the board's thickness. Both were made on 2 Dec 2026 on separate branches; together, invented, spruce C16:

- A post 40 wide in its plane, 22 thick, 1500 high, 120 kg on its top. It buckles about its 22 mm side in either plane by the same rule, so which plane is the worse is decided by rounding. Where it was the plane across its own, the advice grew the 40 mm side and said 86 mm, where 85 mm passes at 24 % with 20 % more load; its own plane advises 35 mm.
- Two posts 40 along a rail and 60 across it, 1500 high, the rail screwed to their broad faces with 600 kg on it. The rail's load acts off the posts' axis in the plane across their own, and they buckle there. Growing the 40 mm side with the moment held as it is, the advice said 47 mm, at which the post reads 80 % with 20 % more load, over the 76.9 % (1 / 1.3) where a warning begins: the face the rail is screwed to moves out as the post grows, and the lever of its load with it.

## Decision

- **The minimum thickness of a post read in several planes is the board's own thickness at which every plane it is rated in passes** with 20 % more load: the thickest any of those planes asks for; none where none asks; "thicker does not help" where one says so. Its rating, numbers and field stay those of the worse plane (decision 0409).
- **In the plane across its own, the board's thickness is the post's width in that plane** (`ColumnCheck.widthIsThickness`). The column rule (decision 0400) reads that width at each thickness, with the compression and the slenderness in that plane falling with it and the size across unchanged; the moment in that plane grows with the width, as the lever of a load on the face the post grows toward does (a rail or a block fixed to it), so its bending stress falls with the width, not its square. That plane's stress and sag are taken to fall with the thickness, as in the post's own plane; they fall at least as fast.
- **In its own plane nothing changes:** the thickness across it grows, and the moment in it stays.

## Consequences

- Only the minimum thickness of posts changes; no rating and no utilisation does. The first post is advised 35 mm (it read 86); with 20 % more load it reads 75.3 % at 35 mm and 81.9 % at 34 mm, against the 76.9 % where a warning begins. The post with the rail on its broad face is advised 49 mm: 74.2 % at 49 mm, 77.1 % at 48 mm.
- An advice that passes the post's other side makes that side its thickness: its own plane turns, and with it what braces it against buckling (decision 0165). The advice cannot foresee that, and a check at that thickness may read otherwise (invented: a post 58 × 60 with 1200 kg on the rail, advised 73 mm, reads 82 % there with 20 % more load, as the rail no longer braces it).
- Not built: the moment a block brings about the face it is fixed to (decision 0313) grows with the width in the advice as well, which overstates it; a load on the post's top off its axis keeps its place as the post grows, and its lever may grow or shrink with the side the post grows to, which the advice cannot know: it takes it to grow with the width.
