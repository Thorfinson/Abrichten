# 0060. A material may give its stiffness and strength across the grain, and the check uses them for every category

- **Status:** Accepted, 2026-11-28
- **Code:** `data/materials.ts` (`grainDependent`, `permanentMaterial`, `cleanMaterialValues`, the catalogue), fields `Material.eModulAcross` and `Material.bendingStrengthAcross` (`types/furniture.ts`), `services/static-fe.ts` (`inPlane`, `utilisationAt`, `plateRigidity`)
- **Guard:** `tests/unit/sim-grain.test.mjs`

## Context

The structural check already treated solid wood with a grain direction as orthotropic: E/30 and f/60 across the grain, the same ratios for every species. Every other material was solved as the same in every direction, even when the part had a grain direction set. Birch plywood is stiffer along its face grain than across it, but by about a third, not thirty times; an OSB is about two and a half times stiffer along its major axis. So turning a plywood or OSB part by 90° changed nothing in the check, and the check could not be told the real values.

## Decision

- A material may give `eModulAcross` (mean bending modulus across the grain) and `bendingStrengthAcross` (characteristic bending strength across the grain), next to `eModul` and `bendingStrength`, which are the values along it. For a plywood "along" is along the face grain, for an OSB along the major axis.
- A material is direction-dependent (`grainDependent`) when it is solid wood, or when it gives a value across that differs from the one along. Only then does the check use a part's grain direction.
- A material with one value is computed exactly as before: solid wood with the fixed EN 338 ratios (E/30, f/60, G = E/16, f_v = f/6, ν = 0.4, in its plane 0.12 of the compressive strength across), every other material isotropic. A material that gives the same value across as along is that isotropic material.
- Solid wood that gives its own values across uses them instead of the ratios, and keeps its shear rules.
- Any other direction-dependent material is orthotropic with its two moduli, its category's Poisson's ratio along the grain (the minor one in proportion to the moduli), G = √(E·E_across) / (2(1 + ν)) (Huber's approximation, which is the isotropic G when both are the same), and a compressive strength across in the ratio of the bending strengths. Its utilisation is the larger principal stress of its stresses scaled to the strength along the grain (σ across by f/f_across in its sense, τ by √(f/f_across)): each direction is held against its own strength, and with the same strength both ways it is the isotropic rule. Solid wood keeps its quadratic interaction (Norris).
- Under permanent load both values are reduced as the values along: E by 1 + k_def, f by k_mod.
- In a file a value across that is no positive number is dropped and reported; the material then has one value that way.
- Built-in materials get values across only where a public source gives them, named next to them in `data/materials.ts`:
  - **Birch plywood** (Multiplex Birke): across the face grain E 7452 and f 34.1 N/mm², from UPM Plywood's declaration of performance UPM007CPR (structural birch plywood, EN 13986, issue of 1 January 2026), 18 mm, 13 plies. Along, the catalogue keeps 10000 and 40, which the same declaration confirms for 18 mm (10048, 40.2). The fork's figures for 24 mm (9717 / 7783) match the same declaration.
  - **OSB**: EN 12369-1 values for OSB/3 >10 to <18 mm, as declared in West Fraser's declaration of performance UKOSB3DoPv1: E 4930 / 1980, f 16.4 / 8.2 N/mm² along / across the major axis. The EN 300 values used before (3500 and 20 along) are minimum test values, which the manufacturers' declarations say are no characteristic values for design (Kronospan's DoP 0522-2009 says so in a footnote); they did not follow decision 0002 (characteristic strength, mean stiffness). OSB is marked as having a grain (its major axis).
  - **Veneered oak and beech plywood**, MDF, chipboard, HDF, HPL: no source found that gives values across; they keep one value. The film-faced plywood figures the fork named (Riga Form, 24 mm) were not checked, and no built-in material uses them.

## Consequences

- Old files and their project materials have no values across and compute as before (`tests/unit/sim-grain.test.mjs` pins the solid-wood numbers to the last digit).
- Every plywood and OSB part now depends on its grain direction: turned by 90°, its numbers change. A part of such a material without a direction is computed both ways ([decision 0061](0061-no-direction-is-computed-both-ways.md)).
- OSB parts get other numbers than before: stiffer (4930 against 3500) and weaker (16.4 against 20) along the major axis, and much weaker across.
- One value per material: the values of a plywood change with its thickness and ply count (UPM007CPR: across 4270 / 18.5 at 6.5 mm with 5 plies, 6781 / 33.2 at 12 mm, 7783 / 34.4 at 24 mm). The catalogue takes 18 mm; a thin back of birch plywood is computed too stiff and too strong across. A project material can carry the values of its own thickness.
- An older build ignores the two fields, keeps them in the file (unknown fields are kept, [decision 0017](0017-unknown-fields-are-kept-and-named.md)) and computes the material as before.
