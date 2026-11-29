# 0197. A fastener whose length or diameter is zero is none in the structural check

- **Status:** Accepted, 2026-11-29. Adds to [0020](0020-a-joint-holds-only-when-it-can.md) (a joint holds only when it can).
- **Code:** `services/static-sim.ts` (`fastenerHolds`, `sizedJoints`, read where the joints enter: `simulateOnce`, `withContacts`)
- **Guard:** `tests/unit/sim-counter.test.mjs` ("1. a screw of length 0 …")

## Context

Since decision 0020 a screw joint holds only with its screw entered, and a butt joint only with a fastener. "Entered" meant: the joint lists a fastener. The file check (`utils/validateProject.ts` `validateFastener`) lets any finite size through, so a file, a script or an import can carry a screw of length 0 or diameter 0. Such a joint held in the check: a shelf read "ok" on screws that are not there. An outside review named the case.

## Decision

- **A fastener whose length or diameter is given as 0 or less is none.** The structural check takes it out of the joint before any rule counts fasteners. A screw joint with only such screws is a screw joint without its screw: it holds nothing and is reported as one ("joint of type screw with no screw entered"); a butt joint with only such a nail presses only.
- **One real fastener is enough,** as before: a joint with a real screw beside one of no size holds by the real one.
- **A size that is not given is not judged.** The trial joints the check adds to classify a contact name a type and no size.
- **The file is not changed.** The fastener stays as entered; loading does not drop it, so nothing is lost and the load report has nothing to say. The check is what does not count it.

## Consequences

- Files with such fasteners compute their joints as not holding, and the statics window says which.
- **Still open:** the drilling list and the order list are not changed and read the fastener as it is entered; the file check could refuse a size of 0, which is a change to loading and belongs with the fasteners' data. How long a screw must be to hold is not judged here: that is the joint capacity of [spec 10](../specs/10-bracing-joints-loads.md).
