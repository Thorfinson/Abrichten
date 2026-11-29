# 0152. Same function, same material is a finding; an exception gives its reason

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/sameMaterial.ts` (`sameMaterialFindings`, `openFindings`), `Board.materialReason`, the store's `setMaterialReason`; `components/modelling/SameMaterialDialog.tsx`, the card's `PartModellingFields`
- **Guard:** `tests/unit/same-material.test.mjs`, `tests/e2e/122-material-checks.spec.ts`

## Context

The fork's design principle, agreed in its requirement notes: parts with the same function and the same demands get the same material, and parts seen together that look alike do too, unless construction or function argue otherwise. The app could group parts by role and by material but compared nothing, so a side panel left in the wrong material went unseen until it was cut.

## Decision

- **Groups.** Compared are the sawn parts that count and have a role. A group is either the parts of one role that lie the same way (thickness along the same room axis) and are about one size (each face side within 10 %, at least 20 mm, of the group's largest), or the visible parts whose outer faces lie in one plane (fronts in one line), whatever their size.
- **A finding.** In a group, the material and thickness most of its parts have is the reference; each part that differs is a finding, saying whether its material, its thickness or both differ. A group with no majority is a finding naming all its parts.
- **An exception gives its reason.** A part records why it differs (`Board.materialReason`, one line); a finding whose every differing part gives a reason is accepted with it, never silently dropped. The reason is typed in the check's dialog or in the card.
- **A check, not a change.** Nothing here changes a material; parts without a role are not compared, and the result says how many.

## Consequences

- The findings are a function the window's findings list and the AI context can read (`sameMaterialFindings`); this record does not decide where else they show.
- Not compared: what a part faces (heat, water) and how materials age — the second step of the backlog's "surface finish, exposure and ageing".
