# 0286. One bar along the bottom of the canvas, and named layers

- **Status:** Accepted, 2026-11-30
- **Code:** `components/layout/CanvasBottomBar.tsx`, `components/layout/layoutRules.ts` (`BAR_INSET_PX`, `TIMELINE_BAND_PX`, `CARD_FLOAT_PX`), `App.tsx` (the canvas area, `data-canvas-area`), `index.css` (`--z-index-scene` … `--z-index-crash`), `components/canvasTheme.ts` (`HTML_Z_RANGE`)
- **Guard:** `tests/unit/canvas-chrome.test.mjs`, `tests/e2e/226-bottom-bar.spec.ts`

## Context

Six overlays were placed in the canvas each on its own, with nine unnamed z-levels (10, 30, 40, 50, 60, 100, 500, 1000). The statics legend sat bottom-centre at the HUD's height: below about 1300–1400 px of canvas — the default window with the parts column open — it lay over the HUD, and switching the statics on could cover the HUD's own fold button; below about 930 px it lay over the properties card's Duplicate/Delete row (UI review 2026-11-29, 7.5; code audit 5).

## Decision

- **One bar** runs along the bottom of the canvas, 12 px from its edges: the HUD at its left, the statics legend beside it, centred in the room left, with a width it never passes and a body that scrolls. Where both do not fit side by side the legend moves to a line above the HUD; neither covers the other.
- **The bar ends left of what lies at the canvas' right edge:** the floating properties card (its width and margin, `CARD_FLOAT_PX`) or the right column laid over the canvas (decision 0287).
- **The assembly timeline keeps its place.** It places itself (`AssemblyTimeline`: 56 px from the bottom, about 46 px high, centred) and its file is the assembly workspace's; in the assembly workspace the bar stands above that band (`TIMELINE_BAND_PX`, 112 px), so the timeline is never covered, whatever the HUD and the legend do.
- **Named layers** in `index.css`, lowest first: scene 20 (the labels in the 3D scene, `HTML_Z_RANGE`), hud 30 (the overlays on the canvas: the bar, the floating card), toast 40, drawer 45 (a column laid over the canvas), modal 50, modal-top 60, palette 500, crash 1000. The overlays changed here use them (`z-hud`, `z-drawer`); the others keep their numbers, which are the same values, until they are next changed.

## Consequences

- At 1024 px, at 1280 px and in the default window the HUD's controls stay reachable with the statics on, and the card's buttons stay free.
- In the assembly workspace the HUD stands above the timeline rather than beside it.
- Not changed here: the tool strip, the save toast and the dialogs keep their numeric z classes (same values as the named layers); the statics view's docked panel is the statics overview's.
