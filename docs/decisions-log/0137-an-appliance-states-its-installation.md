# 0137. An appliance states its installation requirements, and the furniture around it is checked

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/installation.ts` (`installationCheck`, `installationChecks`, `cleanInstallation`), `components/overlays/ApplianceInstallationFields.tsx`
- **Guard:** `tests/unit/appliance-installation.test.mjs`, `tests/e2e/114-finish-and-installation.spec.ts`

## Context

The backlog's "Installation requirements of appliances": an appliance was a placeholder board whose only special handling was its weight. A niche that became too narrow, a ventilation gap closed by a shelf, a back panel over the socket the appliance plugs into, or no side to screw its front frame to went unnoticed until installation.

## Decision

- **Entered per project.** An appliance part may carry its installation requirements (`Board.installation`): the niche's smallest and largest width, height and depth; free gaps per side; connection zones that must stay free; the sides it is fixed on; and where they come from. The app carries no maker's data; the values come from the manual at hand, and the source is named.
- **Checked against the parts that count.** The niche is the clear space between the nearest parts beside, below and above the appliance (overlapping it across), its depth from the part behind to the front faces of the parts beside it; an appliance on the floor with nothing below is measured from the floor level y = 0. A gap is the distance to the nearest part on that side; a connection zone names every part reaching into it; a fixing side needs a part touching the appliance there.
- **Not known is not met.** A niche side without a part in the model is "not known", with why; an appliance turned at an angle is not measured. A gap with nothing on its side is free in the model and says so.
- **In axes of the room.** Sides and zones are in the room's axes, from the appliance's box, as key dimensions are.

## Consequences

- Files without the field behave as before; an older build keeps it unread.
- The checks show in the properties card of the appliance; a script asks `installationChecks`.
- Not modelled: the room's walls as a niche side (the room is never counted, [decision 0042](0042-the-room-is-shown-and-checked-never-counted.md)), requirements that depend on the door swing, a release of them (they are design data the outputs do not print).
