# 0329. The release state is said once per view; the release card is neutral for a draft and warns when a release no longer holds

- **Status:** Accepted, 2026-11-30
- **Code:** `components/manufacturing/OutputFrame.tsx` (`OutputReleaseMark`), `components/manufacturing/ManufacturingWorkspace.tsx` (`ManufacturingBand`, the release card and the outputs' counts of `ManufacturingColumn`, `releaseCardState`), the workshop outputs' panels in `components/panels/`
- **Guard:** `tests/unit/release-once.test.mjs`, `tests/e2e/270-release-once-and-cross-checks.spec.ts`, `tests/e2e/260-workshop-settings-in-manufacturing.spec.ts`

## Context

Every workshop output carries the release state ([decision 0080](0080-outputs-are-a-draft-until-released.md)), and every place that showed an output added its own mark. With the workshop binder open in the manufacturing workspace, "Entwurf – nicht freigegeben" stood four times on one screen: in the dialog's band, in the box on top of the previewed page, on the cover and in the section head — and twice more behind the dialog, in the workspace's band and in the release card. The release card was framed in the critical red for a project that had simply never been released, and nearly every output of the column carried an amber chip "N zu prüfen", so the chip said nothing (UI review 2026-11-30, finding 11 and pattern 4).

The outputs now dock in the workspace ([decision 0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md)), right below its band.

## Decision

- **Docked, an output has no band of its own.** In the manufacturing workspace the workspace's band stands right above the pane and says the release state, with the way to the release gate ("Zur Freigabe …" / "Release gate …" in the band). The band inside the output (`ReleaseMark`) is left out there (`OutputReleaseMark`).
- **In a dialog the band stays.** In the design and assembly workspaces an output's dialog keeps its band with its button to the release gate: it is the only place that says the state there.
- **The preview is the paper.** The preview of a printed page (the binder, the shop drawings, the plan set) keeps every mark the paper carries (decisions 0080, [0104](0104-one-binder-and-one-release-function-for-every-workshop-document.md)): on top, in the title, in every section head and title block. Nothing is taken from a print, a CSV, a DXF or an SVG.
- **The release card has three states,** in the colours of the one palette ([decision 0181](0181-one-colour-per-state.md), `STATE_CLASSES`):
  - *never released:* neutral. The frame is the chrome's, and the words say it: "Entwurf – nicht freigegeben". Nothing has gone wrong; releasing has not happened yet.
  - *a release that no longer holds:* the warning state (amber), with the time of the release and what changed since. This is what the person has to look at: paper printed under that release is no longer what the project says.
  - *released, and the release holds:* the released green, as before.
- **The draft's red stays where one cuts from.** Decision 0181 gives a draft the critical red because it means "do not cut from it as it is". That holds on every output: its dialog's band, its printed mark, its title block, and the hub's line. The card is no output; it is the gate's place in the workspace, and it says what happened and what to do. Chosen over a red card for a release that no longer holds: red on the card would repeat what every output already says, and would say nothing about why.
- **A count is a number with its state's dot.** An output of the column that has findings shows how many, with a dot in the colour of the worst of them, in the column's quiet grey; "N zu prüfen" is its tooltip and its text for a screen reader. No chip.

## Consequences

- With the binder docked the release state stands once on the window's own chrome above the pane (the workspace's band), and in words on the release card; the previewed paper keeps its marks. Before, the dialog added a fourth mark to the paper's three.
- What changed since a release is said in the release card, no longer in a band inside each output of this workspace; an output opened in the design workspace still says it in its band.
- Not changed: the release gate's own banner ([decision 0273](0273-the-release-gate-shows-what-the-checks-report-now.md)), the hub's line ([decision 0281](0281-the-panel-hub-names-each-panel-as-its-dialog-does.md)), the state's colours on paper.
