# 0085. A release also holds the key dimensions and the wall fixings; a printed plan set does not void it

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/release.ts` (`RELEASE_GROUPS` with `wallFixings`, `releaseSnapshot` with `data.keyDimensions`, `releaseChanges`), `utils/releaseText.ts` (`releaseChangeText`)
- **Guard:** `tests/unit/release-gate.test.mjs` (what voids a release and what does not)

## Context

The release of the workshop outputs ([decision 0080](0080-outputs-are-a-draft-until-released.md)) keeps a fingerprint of what the outputs read of the parts that count. Three later features put more into the outputs: key dimensions ([decision 0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) are drawn as toleranced dimensions on the shop drawings and the plan set and checked at their assembly step in the workshop binder; fastener positions stated per joint ([decision 0101](0101-fastener-places-stated-per-joint.md)) move drillings; wall fixings ([decision 0091](0091-a-wall-carries-only-through-a-wall-fixing.md)) are listed with their step in the binder's assembly instruction. A fourth, the change list of the printed plan sets ([decision 0103](0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)), is written every time a plan set or a binder with it is printed.

## Decision

The rule stays: an output that changes with a field voids the release when the field changes. Where it was not clear, the conservative side was taken.

- **Key dimensions void it.** They are design data shown on released outputs. The project's key dimensions are one hash in the release's data (`data.keyDimensions`), named "Schlüsselmaße" / "key dimensions" when they change.
- **Wall fixings void it.** They are design data (the lock applies) printed in the binder. They are a group of the part (`wallFixings`), named "Wandbefestigung" / "wall fixings" when they change.
- **Fastener positions and machining void it**, as they did: a fastener's positions are part of the joint's fasteners, which the joint's hash holds; a part's machining steps are their own group, and a groove a joint asks for follows from the joint and the parts' sizes and places, all of them held.
- **A printed plan set does not void it.** `Project.planSets` records which sets were printed and what the parts were then; recording one changes no part, drilling or dimension. If it voided the release, printing the plan set of a released design (on its own or in the binder, which records it first) would void the release before the sheets were drawn, and no plan set could ever be printed as released. The revision line a sheet carries is its own number, not something the workshop cuts.
- **Old releases stay valid where nothing new is there.** The new hash and group are kept only when there is something in them: a project without key dimensions and wall fixings gives the same fingerprint as before, so a release made before them still holds.

## Consequences

- Adding, changing or removing a key dimension or a wall fixing after a release makes every output a draft again and names what changed; undoing it makes the release hold again.
- Printing a plan set or the binder after a release keeps the release; the binder's cover and the plan set's sheets say "released" with the fingerprint.
- What still does not void a release is the list of decision 0080 (payloads, prices, the room, the assembly plan, colours) and the plan set record.
