# 0229. An appliance's fixing sides ask for joints, and the app adds them without inventing screws

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/installation.ts` (`installationCheck` with the joints, `FixingCheck.jointId`, `unjoinedFixings`, `fixingJoints`); the card's `ApplianceInstallationFields`; `utils/findings.ts`
- **Guard:** `tests/unit/appliance-installation.test.mjs`, `tests/e2e/162-finish-faces-and-fixings.spec.ts`

## Context

An appliance states the sides it is fixed on ([decision 0137](0137-an-appliance-states-its-installation.md)). The check was met as soon as a part lay on that side to fix into. Whether the appliance is in fact joined to that part was asked nowhere — and only a joint puts the fixing into the assembly steps, the drilling list and the order list. The joints had to be drawn one by one, from the manual, beside requirements that already said where they belong.

## Decision

- **A fixing side says whether its joint is there.** `installationCheck` is handed the joints that count and names, per fixing side with a part to fix into, the joint between the appliance and that part (`FixingCheck.jointId`). A fixing side with its part and no joint is a warning in the list of findings and is said in the appliance's card: the fixing is in no list.
- **The missing joints are added in one step.** `fixingJoints` gives, per such side, a screwed joint from the appliance to the part, placed where they meet, with the fixing's note or else the source of the requirements. The card adds them through the store's `addJoints`, as one undo step; a script reads `fixingJoints` and calls the same action. One joint per part, also when two fixing sides meet the same part.
- **No screws are invented.** The generated joint has no fasteners and no direction. The manual's screws are entered at the joint; until then the drilling list and the statics say that the joint has none. The app has no maker's data, and a hole pattern it made up would be a number in a workshop document that nobody checked.

## Consequences

- An appliance whose fixing sides were met before now has a warning until its joints are in the model.
- A generated joint between an appliance and a part up to 2 mm away is a joint across air until the model says what bridges it; the statics says so, as for any joint.
- Not built: the screws stated with the fixing side (diameter, length, number, the hole pattern) so that the joint comes complete; the room's walls as sides of the niche; gaps, connection zones and fixing sides at the assembly step and in the workshop documents.
