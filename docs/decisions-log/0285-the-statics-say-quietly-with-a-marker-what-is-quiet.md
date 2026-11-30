# 0285. On the model the statics label what fails and mark what is quiet; the legend starts folded to its answer

- **Status:** Accepted, 2026-11-30. Supersedes [0082](0082-the-statics-view-has-three-levels.md) in part: a quiet state is a marker on the part, no longer a label; what fails keeps its label, and a part without support has one too.
- **Code:** `utils/staticMarks.ts` (`staticLabel`, `isLoudLabel`, `markKind`, `quietState`, `labelRank`), `components/overlays/StaticOverlay3D.tsx` (`StaticMarks`), `components/layout/layoutRules.ts` (`placeLabels`, as decision 0250 introduced it), `components/overlays/StaticLegend.tsx`, `store/useUIStore.ts` (`staticLegendCollapsed` folded until a choice is made)
- **Guard:** `tests/unit/static-marks.test.mjs`, `tests/e2e/225-statics-calm.spec.ts`, `tests/e2e/87-statics-levels.spec.ts`, `tests/e2e/29-static-heatmap.spec.ts`

## Context

Decision 0082 made only what fails loud, and said the rest quietly: "a quiet label still says a warning or a doubt, so nothing is hidden". On the published example that was about forty labels over the kitchen, most of them quiet ("unsicher: elastisches Bett", "Kontakt: Einstufung unbekannt", "unsicher: hängt von der Rechenfolge ab"), covering the model and each other. A part without support had no label unless selected, so the loudest state was the one not said. The legend lay unfolded over the model, about 420 × 400 px, its head a run-on list: "2 kritisch · 1 Warnung · 6 ohne Auflager · 69 nicht geprüft · 45 unsicher · …" (UI review 2026-11-29, 2.2).

## Decision

- **Loud: a label.** What fails keeps its label as 0082 says — it breaks or bends too far, it has no support (now also when not selected: "Kein ausreichendes Auflager"), a shelf pin or a wall fixing carries more than it holds, its load does not reach the floor, a joint crosses air, a contact is a real problem —, and so do the part selected and the parts on the load path the statics view shows. A label names what fails — the rating and the note that fails (a joint across air, the load path, a problem contact) — and counts what is quiet about the same part as "(+N)": "Kein ausreichendes Auflager (+2)"; its tooltip has the whole text. The selected part and the load path say it all, as before.
- **Quiet: a marker.** A warning, a doubt in the numbers (unsure: an elastic bed, the order of the calculation …), a contact whose class is not known, that moves or whose strength is not proven, is a small dot on the part in its state's colour (decision 0181): a warning amber, every doubt the unknown violet. The pointer on it opens its text — the same text a label would have had — above it; a click selects the part, which then has its label. The text stays in the statics view and the list of findings.
- **One mark per part.** A part has a label or a marker, never both, never two.
- **Labels give way.** In one layer over the view, the labels take their places in a fixed order — the selected part, the load path, then what fails worst (critical by utilisation, no support, the load path broken, an overloaded fixing), the id between equals — each centred above its hot spot and kept inside the view; one that would cover a label placed before it moves a row up or down, or gives way to a marker in its colour, whose text opens on hover. Nothing is lost. The placement is the key dimensions' (`layoutRules` `labelAnchor`/`placeLabels`, decision 0250); the layer places again only when the camera, the view or the marks change.
- **The ring at the maximum** stands only under a label.
- **The legend** sits in the canvas' bottom bar (decision 0286) and starts folded to its head, a choice that is remembered. Its head is a short sentence — "Statik-Simulation: hält nicht" (or not sure, holds near its limits, holds by this calculation, nothing computed; never green) — and one chip per count in its state's colour: critical, without support, load path broken, warning, unsure, not checked, contacts (the contacts by class in the chip's tooltip). Unfolded, its body scrolls within the canvas; the outside load's fields stand above it.

## Consequences

- The example's statics view shows its dozen failing parts by label and the rest as dots; the model stays visible.
- A label that gives way leaves its marker, so a dense corner shows every part that says something.
- Each view still places its marks once: in the quad layout only the 3D quadrant draws them (S30).
- Not built: giving way between the statics labels and the other labels of the view (key dimensions, the room's open values).
