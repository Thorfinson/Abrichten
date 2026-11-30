# 0288. Framing leaves room for what lies over the canvas

- **Status:** Accepted, 2026-11-30
- **Code:** `components/layout/layoutRules.ts` (`fitInsets`), `components/CameraController.tsx` (`viewInsets`, `fit3d`, `frameNow`); the overlays mark themselves `data-canvas-inset` (`ContextHUD`, `StaticLegend`, the floating `FloatingPropertiesCard`)
- **Guard:** `tests/unit/fit-insets.test.mjs`, `tests/e2e/228-framing-insets.spec.ts`, `tests/e2e/218-view-framing.spec.ts`

## Context

F, a project load and a view's first showing (decision 0278) fitted the model to the whole canvas less a fixed margin (72 px across, 48 px up and down; in 3D none). The tool strip, the HUD and the properties card then covered the model's edges, and labels that ran past the model were cut (UI review 2026-11-29, 2.3).

## Decision

- **An inset per side, measured when framing:** every overlay that lies over the view — the tool strip, the HUD, the statics legend, the floating card, the assembly timeline, the right column laid over the canvas — takes the side of the view where clearing it costs the least of the view (the tool strip the left, the HUD row the bottom, the card the right), 8 px beyond its edge; every side keeps at least 16 px. Each axis keeps at least half the view: past that, its two insets shrink in proportion.
- **The model fits what the insets leave and lies in its middle**, in every view: a 2D view's zoom fits the free part and its target moves across the view; in 3D the camera stands farther by what the insets take of the view's height (or width, when narrower) and the orbit target moves across the view, so the model's middle is the free part's middle.
- **For every framing:** F, a load, a view's first showing, a row of the statics view.

## Consequences

- After F nothing over the canvas covers the model's edge; with a part selected the model stays left of its card.
- The orbit target is no longer exactly the model's middle when the overlays are uneven; the right drag turns round the part under the pointer anyway (decision 0256).
- In 3D the model is framed a little smaller than before (about an eighth at 1280 × 720).
