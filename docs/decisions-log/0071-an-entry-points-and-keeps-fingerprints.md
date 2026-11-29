# 0071. An entry points into the model by id and keeps fingerprints, never values

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designRefs.ts` (`modelIndex`, `resolveLink`, `fingerprints`, `changedAspects`, `partFieldValue`), `design/designModel.ts` (`link`, `confirm`), `design/designChecks.ts` (`designReport`)
- **Guard:** `tests/unit/design-entries.test.mjs`, `tests/e2e/81-design-writes.spec.ts`

## Context

A reason that copies a value ("shelf 19 mm, because …") goes stale the moment the part changes, and nothing can tell. An entry must show what it is about as the model has it now, and must notice when that changed since someone looked, without holding the numbers itself.

## Decision

- **Pointers by id.** An entry points at a part, a joint, a cutout or a room element by its id, wherever it is stored and whether its assembly is ticked or not; a pointer at one field of a part (width, height, depth, thickness, material, role, grain, x, y, z) reads that field. What an entry shows of the model is read from the model, every time.
- **Fingerprints, not values.** When a pointer is written, and when an entry is checked against the model (`confirm`), the pointer keeps a fingerprint per aspect of its object: a 53-bit hash of the aspect's canonical JSON, 14 hex digits, which tells a change and holds no number. A part has six aspects: size (the three dimensions and the thickness axis), position (position and rotation), material (material and grain), role, joints (every joint touching it, with type, parts and fasteners; the stored joint position is read nowhere and left out), machining (machining steps, cutouts and edge banding). A field pointer has one aspect, its field. A joint, a cutout and a room element have one, `self` (a room element without its name and note).
- **To check, with what changed.** An aspect whose fingerprint differs from the model's now makes the entry "to check" (outdated), naming the object and the aspects. A name or a part number is no change. An aspect this build does not know is not compared.
- **A missing id is reported, never dropped.** A pointer whose object is gone stays in the file and makes the entry "to check" and "pointing at a missing id"; checking the entry again does not confirm it away. Removing the pointer on purpose (`unlink`) is how it is dealt with. A cutout id that several parts use cannot be told and counts as missing.
- **Written against the model as it is.** A new pointer must point at something that is there; its fingerprints are taken then. A script cannot give fingerprints. The window checks against its own model (which may hold unsaved changes); the script against the project file.

## Consequences

- An entry never checked against the model stays "unchecked" until someone confirms it; one written by a script is fingerprinted at once, so a later change shows.
- A part that is duplicated gets a new id; the entries stay with the original. A part split by a script that replaces it is reported as missing.
- A drag that changes a size by a rounding error makes the entry to check; checking it again clears it.
