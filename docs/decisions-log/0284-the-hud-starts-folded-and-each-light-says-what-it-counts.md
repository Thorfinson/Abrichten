# 0284. The HUD starts folded, and each light says what it counts

- **Status:** Accepted, 2026-11-30. Supersedes [0084](0084-the-statics-light-counts-with-the-overlay-off.md) and [0250](0250-the-views-draw-the-key-dimensions-not-within-their-limits-with-short-labels.md) in part: a light shows what it cannot decide as "N offen" in the unknown colour, not as "?N".
- **Code:** `components/overlays/ContextHUD.tsx`, `components/overlays/LightCounts.tsx`, `components/overlays/hudLight.ts` (`LIGHT_COUNT`, `LIGHT_UNIT`, `NEUTRAL_COUNT`, `UNKNOWN_COUNT`, `lightClass`), `components/findings/FindingsHudPill.tsx`, `components/overlays/RoomHudPill.tsx`, `components/overlays/KeyDimsHudPill.tsx`, `components/layout/layoutRules.ts` (`hudExpanded`), `store/useUIStore.ts` (`hudCollapsed` folded until a choice is made)
- **Guard:** `tests/unit/canvas-chrome.test.mjs`, `tests/e2e/224-hud-folded-counts.spec.ts`

## Context

The HUD lay open in every single view: a row of lights and five shortcut lines, about 640 × 150 px over the model's lower-left corner. Its lights said "BEFUNDE 316 ?366" and "STATIK 12 ?96": counts without a unit — the findings light counts findings, the statics light parts —, and the part that is not known as a bare "?N" whose meaning only a tooltip gave. At 1024 px the row broke a light in two ("?" over "366"). The joints light's count looked like the others, though it is no alarm (UI review 2026-11-29, 2.3 and 3.1).

## Decision

- **Folded until unfolded.** The HUD starts folded to its row of lights. The shortcut lines show while the project is empty (they say how to start, beside the empty project's hint) and when the person unfolds them; that choice is remembered as before. In the quad layout and on a canvas narrower than 1200 px they show only while the person peeks. Folding them in an empty project is no choice to remember.
- **Each light says what it counts.** Where the label does not name what is counted, the count has its unit: "Statik 12 Teile". The findings light counts findings ("Befunde 316"), the collision light collisions, the room light findings against the room, the key dimensions light those out of their limits.
- **What a light cannot decide is worded:** "· 96 offen", in the unknown colour (violet, decision 0181), never "?96". Its tooltip says what "offen" is there (not checked or unsure, a value open, not checked).
- **A count that is no alarm stays neutral:** the joints count is in the light's own grey.
- **A light never breaks inside itself.** The row of lights wraps between lights when the canvas is narrow.
- The shortcut lines' words moved from the component into the language files (`layout.hud.keys`).

## Consequences

- The first picture of the published example shows one row of lights at the bottom left, no shortcut list over the model.
- "offen" stands for "not decided" in every light; the list of findings keeps its own finer words (not known, not checked).
- The design module's light keeps its look (its own file, `design/DesignHudPill.tsx`); it shows no "?N".
