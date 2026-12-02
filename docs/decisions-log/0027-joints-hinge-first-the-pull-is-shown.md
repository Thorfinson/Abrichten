# 0027. Fastened joints hold as hinges first, and their pull is handed on

- **Status:** Accepted. Superseded in part by [0405](0405-a-part-held-by-a-couple-in-one-joint-is-a-cantilever-and-its-pull-is-shown.md): a part held by a couple in one joint is unsure as a cantilever whatever mode held it, the couple's pull is shown, and a joint says what it carries net.
- **Code:** `services/static-fe.ts` (`JointMode`), `services/static-sim.ts` (`fromFe`, `BoardStatic.pulls`)
- **Guard:** `tests/unit/sim-joints.test.mjs`

## Context

A board its joints held both ways handed down only what pushed, scaled to its load. Under a screwed overhang the rail got less than the lever law gives, and the pull in the screws at the other rail was shown nowhere. The fastened mode let a 40 mm rail clamp the plank inside its own width, with a pull several times the load. A shelf screwed at one end to a free-standing side read all ok: the cantilever's moment went nowhere, and the side was taken as held by the carcass without a word.

## Decision

- A fastened joint first holds by its row of fasteners alone, as a hinge (`fastened`); the region also pushes only where the rows leave the board free to turn (`fastenedArea`); a clamp (`clamped`) is the last mode. Fastener strength is not checked, so no clamping couple is assumed where a hinge will do.
- Reactions are handed on signed: the rail under the overhang gets the lever-law load and the far rail the pull, which the board shows (`pulls`).
- A standing board that stands only because its base is taken as held by the carcass is unsure ("tipping not checked"). A board held only as a clamped cantilever is unsure ("hangs as a cantilever"), and the board it hangs on too ("carries a cantilever").

## Consequences

- Boards screwed down against tipping hand their supports the real split. Tipping and anchoring stay unchecked, but they are named.
