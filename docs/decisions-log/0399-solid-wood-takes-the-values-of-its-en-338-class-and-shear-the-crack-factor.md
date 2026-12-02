# 0399. Solid wood takes the values of its EN 338 class across the grain and in shear, shear with the crack factor

- **Status:** Accepted, 2026-12-02
- **Code:** `data/materials.ts` (`StrengthClass` with `tensionAcross`, `compressionAcross`, `shearStrength`, `eModul05`; `strengthClassOf`, `LongTermMaterial.longTerm`, `timberValues`, `CRACK_FACTOR`, the catalogue's solid woods and HDF), `services/static-fe.ts` (`inPlane`), `services/static-layers.ts` (`bearingStrength`)
- **Guard:** `tests/unit/sim-timber-values.test.mjs`

## Context

The structural check derived three values of solid wood by fixed ratios to its strengths, taken from C24: tension across the grain f_m / 60, compression across the grain 0.12 of the compression along it, and shear f_m / 6. For C24 they are the table's; below it they are on the safe side, above it and for hardwood too generous: C40 had a shear strength of 6.67 where EN 338:2009 gives 4.0, D70 11.7 against 5.0, and tension across of 0.67 and 1.17 against 0.4 and 0.6. Shear had no crack factor: EN 1995-1-1 6.1.7(2), as amended by A1:2008, holds shear against k_cr · f_v,k with k_cr = 0.67 for solid timber; C16 read 24 % and C24 49 % too favourably where shear governs (spans under about 450 mm for a batten on edge). Four catalogue woods took the strength of a class and the stiffness of clear wood: beech and birch D35 with 14000 and 15000, oak D30 with 12000, pine C24 with 12000, where the classes have 12000, 12000, 11000 and 11000. HDF took the strength of a dry-process board of EN 622-5 and the k_mod of hardboard (wet process) (an audit of 2 Dec 2026).

## Decision

- **The class of EN 338 holds the values.** Each class of the table (EN 338:2009 Table 1) carries f_t,90,k, f_c,90,k, f_v,k and E_0,05 beside its bending and compressive strength, modulus and density. A solid wood is of a class where its bending strength, compressive strength along the grain and mean modulus are those of the class (`strengthClassOf`): a grade gives a material exactly these, and the catalogue's solid woods are taken from a class. `permanentMaterial` keeps the class and the factors it applied on the long-term material (`longTerm`), made each time from the material and never read from a file.
- **The check computes with them** (`timberValues`): across the grain in tension and compression and in shear, × k_mod. Shear is held against k_cr · f_v,k, k_cr = 0.67, in a member's sections, in a block's shear (services/static-bracket, through `standingStrengths`), and in the in-plane shear of a part's grid. A material's own bending strength across the grain, where it gives one, still counts in place of f_t,90.
- **Where the class is not known** (a project's own solid wood with other values), the safe side of the table: f_v,k = min(f_m,k / 6, 4.0), f_t,90,k = min(f_m,k / 60, 0.4), f_c,90,k = 0.11 · f_c,0,k (the lowest share of any class, C40), E_0,05 = 0.67 · E_0,mean.
- **The catalogue's solid woods take the modulus of the class whose strength they take**: beech and birch 12000 (D35), oak 11000 (D30), pine 11000 (C24); spruce is C24 as before. Their densities stay the woods' own: a heavier own weight is on the safe side.
- **HDF takes the k_mod of MDF.LA** (0.2, EN 1995-1-1 Table 3.1): its strength is that of a dry-process board of EN 622-5.

## Consequences

- Reads worse: beech, oak, birch and pine parts sag 9–25 % more; HDF parts are held against two thirds of the strength they had; solid wood governed by shear (short, deep members, blocks in shear) reads up to 1.5 times what it read; timber of classes above C24 and hardwood reads higher across the grain and in shear.
- Reads better: timber of the classes below C24 (C14 to C22, D18) across the grain, where the ratios were below the table; on the published example (C16) parts read from their grid, whose highest value is across the grain, fall by up to a third.
- Not changed: the stiffness across the grain is E / 30 for every class (EN 338 gives E / 15 for hardwood: hardwood across its grain is computed softer than it is, on the safe side for its sag). Wood-based panels keep their in-plane shear held by the principal stress against the bending strength; EN 12369 gives panel shear values the catalogue does not carry ([known defects](../known-defects.md) S62).
