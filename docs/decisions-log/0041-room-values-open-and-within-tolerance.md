# 0041. A room value says how it is known; an open value answers "unknown", a tolerance answers "within the tolerance"

- **Status:** Accepted
- **Code:** `types/furniture.ts` (`RoomValue`, `ROOM_VALUE_STATUSES`, `ROOM_VALUE_LIVES`), `utils/roomModel.ts` (`cleanRoomValue`, `valueOf`, `withHistory`), `utils/roomChecks.ts` (`roomReport`, `against`, `wallGaps`)
- **Guard:** `tests/unit/room-model.test.mjs`, `tests/unit/room-checks.test.mjs` ("one room value left open", "a tolerance is a third answer")

## Context

Measurements of a room come with different certainty: some are measured on site, some read from a photo, some estimated, some not taken yet. A check that took a missing value as 0, or left it out, would report a socket that may stand out 30 mm into a back panel as clear. A tolerance raises a second question that spec 07 left open: report the worst case, or say "within the tolerance" as a third state?

## Decision

- **Every room value carries its status**: measured, from a photo, estimated, computed, assumed, or open. An open value has no number in the file. A value without a known status, or with an unusable number, is read as open, and the load report says so; the number is not used. Each value may name its `source`.
- **Its life is a separate field**: valid (missing), to check, or superseded. A superseded value is kept in the file but used as open.
- **History.** When a value is replaced (its number, status or side changes) through the store, the value it replaces moves into its `history`, with its source and reason, oldest first; the new value's `reason` says why. A history that comes with the new value (an outside tool that keeps its own) is taken as it is. Historic values are never used by a check.
- **Unknown is not ok.** A check that needs an open value answers "unknown" and names the open values. Before that, the values that are known decide what they can: an element is a span per axis whose known side may already keep a part off it (a part far to the left of a socket whose depth is open is clear of it).
- **A tolerance is a third answer.** An element's `tolerance` (± mm, a plain number, missing = exact) grows its box on every side. A part that reaches into the stated box is a conflict; one that reaches only into the grown box is "within the tolerance": not clear, shown in amber, counted with the findings. A gap smaller than the wall's tolerance is said to be closer than the tolerance.

## Consequences

- A room written with only some values measured shows unknown answers until the rest is entered; the HUD counts them apart from the findings ("?2").
- The worst case is not computed as a number: a part within the tolerance is named, the reader decides.
- What a corrected value makes uncertain elsewhere (parts placed from it, cutouts cut for it) is not followed yet: no part is bound to a room value (spec 07, further requirements).
