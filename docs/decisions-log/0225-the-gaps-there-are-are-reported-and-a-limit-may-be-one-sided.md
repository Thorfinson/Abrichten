# 0225. The gaps there are are reported, and a limit may be on one side only

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/gapReport.ts` (`gapReport`, `oddGaps`, `keyDimensionOfGap`); `utils/limits.ts` (`toleranceLimits`); `utils/keyDims.ts` (`toleranceText`, `validateKeyDimension`); `KeyDimension.limit`; the key dimension panel
- **Guard:** `tests/unit/gap-report.test.mjs`, `tests/e2e/161-gaps-chains-measured.spec.ts`

## Context

A gap — a reveal between two fronts, the joint between a front and an end panel — could be named by a key dimension between its two faces ([decision 0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) and was then checked. Two things were missing:

- **No report listed the gaps there are.** A reveal that is half a millimetre off was found by eye or by a script outside the app with places written into it.
- **A key dimension always had two limits.** "At least 3" could not be said: with one limit given it read "limits not given", and a large upper limit typed in its place is a number nobody decided.

## Decision

- **A report, not a check.** `gapReport` lists every pair of parts that count whose faces face each other: square to the room, apart by more than a touch (0.05 mm) and at most 10 mm (the caller may say another largest gap), and covering an area of more than 1 mm both ways. Each gap names its two faces as a key dimension does, its size, how far the faces face each other, the parts that lie in it, and the key dimension that names it, if any. The app judges no gap: it does not know which is meant.
- **The sizes there are.** The report counts the gaps of each size, the most frequent first, and names the gaps that differ from it (`oddGaps`): a size that occurs once beside one that occurs twelve times is what the eye would find. Differing is shown, never a finding.
- **Scope.** The parts of the roles asked for (the window starts with the visible parts and offers all). A part turned at an angle is named as not measured, never left out silently. An unticked assembly has no gaps.
- **A gap becomes a rule as a key dimension.** The panel takes a gap over as a draft: its two faces, its size as the target, no limits. The limits are the designer's to give.
- **A limit on one side only** (`KeyDimension.limit`): `atLeast` — not smaller than target − minus, open above; `atMost` — not larger than target + plus, open below; the side it states takes 0 when not given. It is read in `toleranceLimits`, the one place limits are made ([decision 0222](0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md)), and written as a niche's open range is: "≥ 3". Without the word nothing changes: both limits, or "limits not given".

## Consequences

- An older build keeps `limit` unread and judges both sides, or says "limits not given": stricter, never a wrong OK.
- The report is worked out only while it is shown; it compares every pair of parts in its scope.
- Not built: a gap along a part turned at an angle; a gap between a part and the room (the room check measures those, [decision 0041](0041-room-values-open-and-within-tolerance.md)); the report in a workshop document or for a script.
