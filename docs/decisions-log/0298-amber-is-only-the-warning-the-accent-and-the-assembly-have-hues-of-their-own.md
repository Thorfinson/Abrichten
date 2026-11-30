# 0298. Amber is only the warning; the accent and the assembly workspace have hues of their own

- **Status:** Accepted, 2026-11-30. Extends [0181](0181-one-colour-per-state.md) (one colour per state) to the colours that are no state.
- **Code:** `index.css` (`--color-accent*`, `--color-ws-assembly*`), `components/canvasTheme.ts` (`CANVAS.accent`, `CANVAS.wsAssembly`, `measureDistance`, `measureAngle`, `measureArea`), `components/overlays/jointColors.ts`, `components/views3d/Board3D.tsx`, `components/overlays/SnapIndicator3D.tsx`, `components/views3d/Machining3D.tsx`, `components/views3d/RoomFindings3D.tsx`, `components/views3d/RoomGap3D.tsx`, `components/layout/Switch.tsx`
- **Guard:** `tests/unit/colour-meanings.test.mjs`, `tests/unit/joint-colors.test.mjs`, `tests/unit/state-colors.test.mjs`

## Context

One amber (#f59e0b) was the accent, the assembly workspace's colour and the warning. In the assembly workspace the current step's bar in the step list, the glow on its parts, the two-people mark and real warning badges were the same amber, so the step being looked at read as a step with a warning. The amber also marked a status-bar switch that is on (the panel hub's switches were blue), snapping, a banded edge in the card and the grain line. The measuring tools drew in the unknown violet and the released green exactly, the screw joint in the warning amber, the butt joint in the not-checked slate and the loose joint in the manufacturing cyan; the room's findings and gaps in 3D had Tailwind ambers and reds of their own (UI review 2026-11-29, 7.3).

## Decision

- **Amber is only the warning** (`--color-state-warning`, decision 0181).
- **The accent is the craft's own: a desaturated wood tone, #c8a27c.** It marks what belongs to the craft and is no state — snapping, the grain line, a machining inlay's edge, a formula, a measure in the reference table, the unsaved mark. Being muted, it never reads as the bright warning.
- **The assembly workspace is pink, #f472b6** — its band, its current step in the list and the timeline, the glow on that step's parts, the two-people mark. No state is pink, and it stands at least 25° of hue from every state's colour and 60° from the other workspaces' (design blue, manufacturing cyan). The current step is no warning, so it is not the warning's colour.
- **What is on or chosen is the action blue:** a switch that is on, wherever it stands, and a banded edge in the card.
- **No colour that is no state takes a state's:** the measuring tools draw in fuchsia, light blue and lime; the joint types keep one colour each, none of them a state's (screen, soft or print), a workspace's, the accent or a measuring tool's. The room's findings and gaps in 3D take the warning and the critical colour from the palette, as does a short name given twice (a warning: two parts would print the same label). An applied proposal of the assistant is grey, not green.

## Consequences

- In the assembly workspace a warning on a step is amber and only that; the step being looked at is pink.
- Seven files left the state-colour guard's list of exceptions: the joint colours, the snap indicator, the board body, the machining inlays, the room's findings and gaps in 3D, the assistant.
- Not changed: the axes of the views and the handles (x red, y green, z blue), the heat map's scale, the drilling sources' colours.
