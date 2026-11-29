# 0251. The properties card shows the fields that are set; the rest wait under "+ N more"

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/cardFields.ts` (`CARD_FIELDS`, `fieldIsSet`, `fieldWaits`, `waitingFields`, `askedFields`, `cardFieldFacts`), `components/overlays/CardField.tsx` (`CardField`, `MoreFields`), `components/overlays/FloatingPropertiesCard.tsx`, `PartFrontFields.tsx`, `PartFinishField.tsx`, `components/modelling/PartModellingFields.tsx`
- **Guard:** `tests/unit/card-fields.test.mjs` (every field the card draws is on the list, every field on the list is drawn), `tests/e2e/190-calm-interface.spec.ts` (every control of the card lies in a field of the list)

## Context

Each wave added fields to the card's "Material" section: where a part comes from, its finish and its role's, what it compensates, whether it carries, which piece it is one with, its sizes measured after machining, why its material differs. They showed whatever their value, so a plain batten showed a long column of "not given", "compensates nothing", "a part of its own", and the card did not say how to make it shorter.

## Decision

- **One list of the card's fields,** `CARD_FIELDS`, says for each how it shows: always; when set; or by a condition of its own. For a field that shows when set it names its default.
- **A field that is set shows. A field at its default waits under "+ N more fields"** at the end of its section; one click opens them in every section, "− only fields that are set" folds them again, remembered per viewer like the sections. The fold only hides: what a field does, and what the part is, does not change.
- **The defaults:** the part's front and its assembly's: none stated, it faces as its assembly or parent does; grain direction: none, on a material without grain; sheet thickness: the smallest size; where it comes from: not said; its own finish: none; its role's finish: none (only a part with a role has the field); compensation: none; carries: not said; one piece with: a part of its own; measured after machining: nothing measured; reason for another material: none; band thickness: none, on a part without banded edges.
- **A field a check asks about shows as if it were set:** grain direction on a material with grain (without one the statics cannot rate the part); the band thickness of a part with a banded edge (the cut list says it is missing); compensation when a key dimension names the part as the one that takes up a deviation, or a finding about its compensation needs attention; carries when the statics asks whether a facing really carries; one piece with on the main plate of a piece; measured sizes when a size of the part lies in a tolerance chain; the reason for another material when a "same function, same material" finding names the part. A finding asks only while it needs attention; an accepted one asks for nothing.
- **Always shown:** name, sizes, position, rotation, material, part role (it decides the role's finish, "same function, same material" and the colour by role, and a part without one is said as not compared), edge banding, cut-outs, machining. **Their own conditions, as before:** weight and payload in statics mode, installation for an appliance or a part that states it, joints when there are any, building group when there is more than one.
- **A field once shown stays while the part is selected:** set back to its default, it does not vanish under the pointer.
- What the checks say about a part — open cut edges, glue on a face that takes none, the key dimensions it compensates, a piece's section and its problems, which of its sizes must be held — is said whatever is shown.

## Consequences

- A plain batten shows its material, grain and role, and "+ 8 more fields"; a part with an origin, a finish or a compensation shows those.
- A new field of the card goes on the list with its rule; the unit test fails for a field drawn without it, the end-to-end test for a control outside a field.
- Not built: the order of the sections by what the selection needs, and a hint next to what it belongs to (backlog "A calm interface", the hierarchy of the forms).
