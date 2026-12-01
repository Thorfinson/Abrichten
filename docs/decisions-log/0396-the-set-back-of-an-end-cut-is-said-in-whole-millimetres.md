# 0396. The set-back of an end cut is said in whole millimetres; one that rounds to 0 says "under 1"

- **Status:** Accepted, 2026-12-01
- **Code:** `utils/endCutText.ts` (`setBackText`, `describeEndCut`), the texts `endCut.backUnderOne`, `endCut.line.one`, `endCut.line.two` in `i18n/de.json` and `i18n/en.json`
- **Guard:** `tests/unit/end-cuts-outputs.test.mjs`, `tests/e2e/314-end-cuts-panel.spec.ts`

## Context

A part's end cuts are written in the workshop's words in one place, for the cut list, the shop drawing and the DXF ([decisions 0379](0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md), [0380](0380-what-follows-the-body-of-a-part-with-cut-ends-and-what-still-reads-its-box.md)). A line names the angle, the long point, the length over the long point, the ridge of two cuts, and how far the short side lies back: "… short side 46.2 back …".

The first four are stated on the part. The set-back is not: it is the section times the tangent of the angle, said so that the cut can be found on the workpiece without a protractor. It was written with one decimal like the stated values, and the repository's owner read "46.2" as a size he was asked to hold. Nobody saws or marks a tenth of a millimetre.

## Decision

- **The set-back is said in whole millimetres,** rounded to the nearest: "short side 46 back", "(43 back)". One function writes it, `setBackText`, for a single cut and for each of two cuts that meet in a ridge.
- **Only this derived number changes.** The angle, the ridge and the length over the long point are stated values and are written as before, as they were typed: "37.6°", "ridge 12.5", "length 851.1".
- **A set-back that rounds to 0 says "under 1"** ("unter 1"): "short side under 1 back". A flat angle on a thin section — 0.5° across 40 mm is 0.35 mm — is still a cut, and "0 back" would read as a square end. From 0.5 mm on it is "1".
- **The geometry is unchanged.** The body of the part, its drawings, the DXF outline and the collision check take the exact plane of the cut (`utils/endCuts.ts`, `utils/partBody.ts`); only the words round.

## Consequences

- **Documents that changed, by this number only:** the machining column of the cut list (screen, print, CSV), the workshop binder's cut list section, the part's machining lines on the shop drawings and the lines below a part in the DXF say the set-back without a decimal. A project without end cuts gives every document as before.
- The rounded number is for finding the cut, not for setting the saw: the angle is what is set. A set-back of 46.21 mm said as "46" is off by less than the width of a pencil line.
- Not changed: the convention's worked examples in the [file format page](../dev/file-format.md#end-cut) and in decision 0379 keep their decimals; they describe the plane, not the words.
