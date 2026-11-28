# 0002. Boards are rated against long-term characteristic strength

- **Status:** Accepted, 2026-11-02 (characteristic values 2026-11-01, permanent load 2026-11-02)
- **Code:** `data/materials.ts` (`permanentMaterial`), `services/static-calc.ts`

## Context

The structural check used clear-wood strengths (spruce 80 N/mm²) and short-term behaviour. A shelf that would sag over the years, or a particleboard shelf that would fail under a permanent load, read as fine. The minimum thickness was also about 2.3 × too small, because the 12 of I = b·h³/12 was missing.

## Decision

- Strengths and stiffnesses are characteristic values per EN 338, EN 312, EN 622-5, EN 300 and EN 438 (spruce C24: 24 N/mm²).
- Every load is taken as permanent (EN 1995-1-1, service class 1). Strengths are reduced by the material's k_mod (solid timber 0.6, particleboard 0.3, MDF 0.2 …), and deflection includes creep, × (1 + k_def).
- Solid wood bent across its grain uses E/30. The 20 % margin is applied to the load.

## Consequences

- The check is stricter than before. 100 % means the board breaks in the long run, not on the first day.
- There is no separate short-term load case.
- See [the statics guide](../user/statics.md) for what is and is not modelled.
