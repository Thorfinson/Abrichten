# 0220. A part may say that it carries nothing, and the statics never takes it as a support

- **Status:** Accepted, 2026-11-29
- **Code:** `Board.carriesNothing`; `services/static-sim.ts` (`findSupports`, `applyJoints`, `reportBareContacts`, `takesPayload`, `stabilityParts`, `BoardStatic.onIdle`); `utils/carriesNothing.ts` (`idleNotes`, `facingGuesses`); the card's `PartModellingFields`; `utils/findings.ts`
- **Guard:** `tests/unit/carries-nothing.test.mjs`, `tests/e2e/160-model-truth.spec.ts`

## Context

Any part whose top lay under another within reach was a support. A plinth facing under the front edge of a bottom, a cladding strip or a cover therefore carried a share of the load in the statics: the parts that really carry were computed with less than they get, the facing took payload, and a facing that stands on the floor in front of the piece widened its standing ground against tipping. Each of these is a wrong OK. Nothing in the model could say otherwise.

## Decision

- **A mark on the part.** `Board.carriesNothing`: yes, no, or not said. Not said and "no" are the old reading (the part carries what rests on it), so files without the field compute as before.
- **Marked, the part is never a support.** Nothing rests on it and no end is held by it; a joint between it and another part never makes it the carrier, and it gives no other part its place in the piece. The part that lies on it says so (`BoardStatic.onIdle`: "lies on …, which carries nothing and is not counted"), and must be carried by something else, or it is unsupported as any part without a support.
- **Its own weight still needs its way to the floor.** The marked part is computed like any other: it stands on the floor, rests on a part that carries, or hangs on a joint that holds; with none of these it is unsupported.
- **No payload, no standing ground.** The payload per shelf is not put on it (its own Payload field and placed loads stay what the person entered), and it does not count as standing ground in the stability check: the tipping edge is where the carrying parts stand. Its weight still belongs to its piece.
- **A guess is a question, never applied.** A part of the roles plinth or visible, at most 12 mm thick, that says neither yes nor no and that the statics hands load to, is listed as "not known: does it really carry?". Either answer on the part ends the question. A back is not guessed at: it braces, and its edge under a top is the carcass's own matter.

## Consequences

- The mark is design data: it changes no workshop output and is not part of a release's fingerprint.
- An older build keeps the field unread and counts the part as a support.
- Not built: the mark per face or per direction (a facing that carries sideways but not downward), and a part that carries only its own kind (a cladding carrying another cladding strip is said as not counted, too).
