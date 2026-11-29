# 0227. The layers of one build-up are not compared by "same function, same material"

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/sameMaterial.ts` (`sameMaterialFindings`, `layersOf`, `SameMaterialResult.layered`, `LAYER_SHARE`, `LAYER_TOUCH_MM`); `components/modelling/SameMaterialDialog.tsx`
- **Guard:** `tests/unit/same-material.test.mjs`

## Context

"Same function, same material" ([decision 0152](0152-same-function-same-material-is-a-finding-an-exception-gives-its-reason.md)) groups the parts of one role that lie the same way and are about the same size, and reports those whose material or thickness differs. A build-up — a carrier board, a separating layer and a covering laid flat on each other — is exactly such a group, and its layers differ on purpose. The rule raised a finding between them, and the only way out was a reason typed on every layer.

## Decision

- **Layers are left out.** Two parts are layers of one build-up when they have the same role, are square to the room with their thickness along the same axis, their faces touch (within 0.5 mm), and the area both cover is at least 90 % of the larger one's face. A part that is a layer is in no group, neither "same size" nor "seen together".
- **Said, not silent.** The result names the parts left out for this reason (`layered`), and the dialog says how many and which, as it does for parts without a role.
- **Geometry decides, not a mark.** No field is added: what lies face on face over nearly its whole area is a build-up. A small block glued flat onto a panel is no layer (it covers little of the panel), nor are parts of the same size a few millimetres apart, nor parts of different roles.

## Consequences

- A finding between the layers of a build-up is gone, and with it the reasons typed only to silence it; a reason already recorded stays on the part and is not shown as an accepted exception any more.
- Two build-ups of the same kind are not compared layer by layer: a carrier of another material in the second one is not found. That would need the layers matched by their place in the stack.
- A part beside a build-up is compared with the other parts beside it, as before.
