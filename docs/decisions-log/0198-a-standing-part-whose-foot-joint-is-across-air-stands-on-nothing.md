# 0198. A standing part whose foot joint goes across air stands on nothing

- **Status:** Accepted, 2026-11-29. Adds to [0164](0164-a-broken-load-path-names-its-chain-and-why.md) (a part without support says why) and to [0006](0006-air-counts-only-when-explained.md) (a joint across air connects nothing).
- **Code:** `services/static-sim.ts` (`footInAir`, read in `simulateOnce`; `UnsupportedWhy` `footInAir`), the words `sim.unsupportedWhy.footInAir`
- **Guard:** `tests/unit/sim-spec10.test.mjs` ("S49")

## Context

A joint across air that nothing explains connects nothing and is reported ("screw across 20 mm of air"). The part itself was then computed with what else holds it. A post that ended above its sill, after the sill was moved or the post cut short, has other joints: the rail screwed to its side, the top screwed on it. So it was read as hung on the rail and the top, carried its own weight of a kilogram, and was rated "ok" with the note about the air beside it. What it should carry lost its support, and only that showed, elsewhere: the top as a cantilever from the next post ([S49](../known-defects.md)).

## Decision

- **A standing part with air under its foot joint, and nothing else at its foot, is "no adequate support".** Standing: its height is its largest size (a post, a side panel). Air under its foot joint: one of its joints goes across air nothing explains to a part that lies under it. Nothing else at its foot: it does not stand on the floor, rests on nothing, and no joint or held end of its reaches down to within 5 mm of its lower end.
- **It says why** (`BoardStatic.unsupported` `footInAir`): "… stands on nothing: the joint at its foot goes across air, and only its other joints hold it". The note about the air stays, on both parts.
- **Only where the model says the part was meant to stand there.** A part that hangs on purpose (a panel screwed to posts that ends above the floor, a wall cabinet's side) has no joint across air to a part under it and is left as it is; so is a part whose joints to what stands beside it reach down to its foot.

## Consequences

- The post reads "no adequate support" at its place, counts among the parts without support, and makes the stability of its piece "uncertain". The parts it should have carried still show what follows (the cantilever).
- **The rest of the run is as before:** the post still hangs on the rail and the top in the calculation, with its own weight; the load balance counts that weight as arrived. Its status says what is wrong; the numbers of the parts around it are those of a structure without that post.
- **Not built:** the general rule of [spec 10](../specs/10-bracing-joints-loads.md), a standing part whose load path does not reach the floor through a part under it, where no joint across air marks the place: a post that simply ends in the air with no joint below still hangs on its other joints and reads "ok".
