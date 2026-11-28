# 0017. The payload per shelf follows the part role

- **Status:** Accepted
- **Code:** `services/static-sim.ts` (`takesPayload`), `components/overlays/BoardLoadField.tsx`
- **Guard:** `tests/unit/sim-loadpath.test.mjs`

## Context

Every lying board with a free top got the global payload per shelf: rails, battens and a hob placeholder as well as shelves. Loads and warnings came out too high there.

## Decision

- The payload per shelf goes on a lying part with a free top unless its part role holds nothing: substructure, plinth, back, visible part and appliance get none. Carcass (shelves, bottoms, tops), drawer and worktop get it, and so do parts without a role, as before.
- An appliance placeholder never gets it.
- A part's own Payload field overrides either way; the field shows 0 as its placeholder and says why when the role takes none.
- The role decides, never the part's name.

## Consequences

- Old files without roles compute as before. Giving rails and battens the role "Unterkonstruktion" takes the payload off them.
