# 0400. A standing part buckles as a column of EN 1995-1-1, together with its bending

- **Status:** Accepted, 2026-12-02
- **Code:** `services/static-calc.ts` (`ColumnCheck`, `columnFactor`, `columnUtilisation`, `minPanelThickness`), `services/static-fe.ts` (`solveStandingWith`, `FeOutcome.column`), `data/materials.ts` (`columnCurve`), `services/static-sim.ts` (`fromFe` hands `fe.column` to the advice)
- **Guard:** `tests/unit/sim-column.test.mjs`

## Context

Every standing part was checked for buckling as the Euler load of a perfect column with the mean modulus after creep, N / N_cr, and the larger of that and its stress was its utilisation. A real timber column is not straight and not homogeneous: EN 1995-1-1 6.3.2 reduces its compressive strength by k_c, from its relative slenderness with the 5 % modulus E_0,05 and an imperfection β_c = 0.2 for solid timber, and adds the bending of a load off its axis. A post 35 × 55 of C16, 850 mm high, with 150 kg read 11.0 % where the rule gives 19.9 %; loaded 13.75 mm off its axis it read 12.5 % against 18.9 % (an audit of 2 Dec 2026). The app takes strengths × k_mod with no partial factors (the guide's "Limits"); the rule is taken in the same convention.

## Decision

- **A standing part is checked as a column of EN 1995-1-1 6.3.2** over its longest unbraced stretch, under all the load it carries, as before (`columnUtilisation`): λ_rel = λ / π · √(f_c,k / E_0,05), k = 0.5 (1 + β_c (λ_rel − 0.3) + λ_rel²), k_c = 1 / (k + √(k² − λ_rel²)); f_c,k without k_mod, E_0,05 without creep, as the standard takes them; the stress against k_c · k_mod · f_c,k.
- **With its bending** (6.23, 6.24): where a part narrower than it is high takes a load off its axis, the moment in its plane over the stretch (by statics from the forces on it) and the moment blocks fixed to its side bring act with the compression: across its thickness σ_c / (k_c,z f_c) + k_m σ_m / f_m, in its plane σ_c / (k_c,y f_c) + σ_m / f_m, the larger counts; a way whose λ_rel is no more than 0.3 does not buckle, and its term is (σ_c / f_c)². The slenderness across is from the radius of gyration √(I / A): parts screwed beside each other buckle each about its own middle.
- **The curve of each material** (`columnCurve`): solid wood E_0,05 of its class of EN 338 (else 0.67 E_0,mean), β_c 0.2, k_m 0.7; wood-based panels, for which EN 1995-1-1 has no column rule, the curve of solid timber with E_0,05 0.8 of the mean (EN 12369-2; below the 0.85 of EN 12369-1), k_m 1; metal the curve c of EN 1993-1-1 (α 0.49) from λ_rel 0, below class B of EN 1999-1-1 for aluminium too; stone and glass, for which no standard gives a column rule, the curve d (α 0.76) from 0. These are the safe side where no source is named, and recorded as such.
- **The minimum-thickness advice reads the same rule at each thickness** (`FeOutcome.column`, `minPanelThickness`), where it took buckling to fall with the cube of the thickness.

## Consequences

- Reads worse: every part whose buckling governs, by 1.3 to 1.9 times in the range of furniture posts and panels; a post with a load off its axis by its bending on top.
- On the published example no part moves by more than a tenth: its posts are lightly loaded.
- Still not computed: loads across a standing part (only what its plane and its blocks bring); a hole does not reduce the width taken for buckling; a stretch is pinned at both ends, never clamped.
