# 0124. A part nothing holds says what is missing: the parts it only touches, and the fittings the statics reads no connection from

- **Status:** Accepted, 2026-11-29
- **Code:** `services/static-sim.ts` (`reportBareContacts`, `UnprovenKind` `face`, `fittingsNotRead`, `BoardStatic.fittingsNotRead`), `data/hardware.ts` (`readByStatics`), words `services/contactText.ts` (`fittingsText`), shown in `components/panels/StaticSummaryPanel.tsx` and the AI context
- **Guard:** `tests/unit/sim-unsupported.test.mjs`

## Context

On a large real model many parts were "unsupported", which made the stability results of their pieces uncertain. Rebuilt with invented parts of the same construction, the generic causes were: drawers on runners (a runner was no support, now decision 0121), screws through a third part (a joint "across air", now decision 0123), and parts hung by something the model does not have as a joint: an end panel on push-on fittings entered only as hardware, a cladding with no joint to its posts, an angle screwed into the part it carries but not into the post. Those are truly unsupported in the model, but they said nothing: no contact report (a standing panel has no end contacts), no note. "Unsupported" alone does not tell what to enter.

## Decision

- **A part with no support of any kind** (once the joints are applied) reports every part it touches face to face or along a face, with no joint drawn between them and neither resting on the other, as an unproven contact of kind `face`: "touches face to face or at an edge, and no joint is drawn between them: nothing connects them". The contact report then says whether a connection there would carry it and what fits (bracket, screw, dowel), as for every contact (decision 0014). A contact at one edge line or point only, and a non-metal part thinner than 10 mm (a back panel), are left out, as for end contacts.
- **Fittings not read.** Such a part names its fittings that the statics reads no connection from (`BoardStatic.fittingsNotRead`): every category but shelf pins, runners (decision 0121) and handles (`readByStatics`), so hinges, cam connectors and the project's own fittings of another kind. The note says to draw the joint they make, with its fastener.
- **No rule is loosened.** A part is carried only by what the model has: a joint that holds, a contact it rests on, shelf pins, a runner pair, a wall fixing. A fitting is not taken as a joint by guess.

## Consequences

- An unsupported part says what is missing; where the model has the connection (a butt joint with flat connectors for a push-on fitting, nails for a cladding), it is carried.
- A push-on fitting has no joint type of its own: entered as a butt joint with flat connectors it holds both ways, which is more than a fitting that lifts off does. Such a type would be a new decision.
- The contact list of a model with many such parts gets longer; the reports are one per pair and are counted by class as before.
