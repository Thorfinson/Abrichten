# 0162. Each support says how its capacity is known: proven, exceeded, assumed or not known

- **Status:** Accepted, 2026-11-29. Adds to [0014](0014-one-report-per-contact.md) (one report per contact) and [0026](0026-load-path-and-contacts-per-board.md).
- **Code:** `services/static-sim.ts` (`carriedByOf`, `BoardStatic.carriedBy`, `CarriedBy`, `ProofStatus`), the words `services/contactText.ts` (`carriedByLines`), shown at level 3 of the statics summary (`components/panels/StaticSummaryPanel.tsx`, "How each support is known") and in the AI context (`services/chat.ts`, only what is not known or exceeded)
- **Guard:** `tests/unit/sim-proof.test.mjs`

## Context

The contact reports said which contacts carry nothing the app can prove, in five classes. The contacts that do carry said nothing about how well that is known: a shelf on catalogue pins compared with their capacity, a shelf on the project's own pins with no capacity, a shelf screwed between sides and a box resting on a bottom all read the same, "carried". The review of the contact reports asked for a proof status per contact ([backlog](../specs/backlog.md), "Contact reports with a proof status").

## Decision

- **Every support a part hands load to has an entry** (`BoardStatic.carriedBy`): the part (or the floor, a wall), what presses there in kg, how it holds there (standing on the floor, resting, its end held, a joint, a groove alone, shelf pins, a runner pair, wall fixings; the strongest where several meet), and a proof status:
  - **proven**: compared with a capacity entered for it and within it: catalogue shelf pins (the most loaded pin against one pin's capacity), a runner pair (what reaches it against quantity × capacity), wall fixings (what they carry against pieces × capacity);
  - **exceeded**: compared and over it; the part is critical, as before;
  - **assumed**: counted as carrying without a capacity to compare: the floor (taken as rigid), a resting contact (the pressure across it is not checked), a joint or a groove (its strength is not checked);
  - **not known**: a fitting whose capacity is what carries, without one entered (the project's own shelf pins, a runner pair or a wall fixing without a capacity).
- **Only a fitting with a capacity is ever proven.** The app checks parts, not connections; no joint, no contact and no floor is called proven.
- A contact report (decision 0014) is a contact that carries nothing the app can prove; it has no proof status of its own.

## Consequences

- Level 3 lists each support with its status; the AI context names those not known or exceeded. A pull in a joint is not a support here; it stays in `BoardStatic.pulls`.
- The backlog's fuller form (function, load transfer, keys per load state, states such as a drawer open) is not built; the proof status is its first part.
