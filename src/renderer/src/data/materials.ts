import type { Material, MaterialCategory, StockForm } from '../types/furniture'

// eModul = mean bending modulus in N/mm². Solid wood: along the grain, E0,mean of the EN 338 class its strength is taken
// from, so that stiffness and strength are of one source (decision 0399); panels: the EN minimum for the usual 13–20 mm board.
// bendingStrength = characteristic bending strength f_m,k in N/mm² (5 % fractile, what a
// real board with knots and scatter reaches), not the clear-wood laboratory mean.
// compressiveStrength = f_c,0,k along the grain / the material's compressive strength.
// eModulAcross, bendingStrengthAcross = the same across the grain (the face grain of a plywood, the minor axis of an
// OSB), given only where a public source gives them, and named next to them (decision 0060). Without them solid wood
// takes the fixed EN 338 ratios across (services/static-fe) and every other material is the same in every direction.
export const materials: Material[] = [
  // Massivholz
  {
    id: 'buche',
    name: 'Buche',
    nameEn: 'Beech',
    category: 'solid_wood',
    density: 720,
    eModul: 12000,     // EN 338 D35 E0,mean, the class the strength is taken from (clear beech is stiffer: 14000, DIN 68364)
    bendingStrength: 35,     // EN 338 D35 (graded beech: D30–D40 by grade, EN 1912)
    compressiveStrength: 25, // EN 338:2009 D35
    defaultThickness: [18, 20, 25, 30, 40, 50],
    color: '#D4A574',
    grain: true
  },
  {
    id: 'eiche',
    name: 'Eiche',
    nameEn: 'Oak',
    category: 'solid_wood',
    density: 670,
    eModul: 11000,     // EN 338 D30 E0,mean, the class the strength is taken from (clear oak: 12000, DIN 68364)
    bendingStrength: 30,     // EN 338 D30 (oak, EN 1912)
    compressiveStrength: 23, // EN 338:2009 D30
    defaultThickness: [18, 20, 25, 30, 40, 50],
    color: '#B8860B',
    grain: true
  },
  {
    id: 'fichte',
    name: 'Fichte',
    nameEn: 'Spruce',
    category: 'solid_wood',
    density: 420,      // EN 338 C24 ρ_mean, the class the stiffness and strength below are taken from
    eModul: 11000,     // EN 338 C24 E0,mean (= DIN 68364 clear spruce)
    bendingStrength: 24,     // EN 338 C24
    compressiveStrength: 21, // EN 338 C24
    defaultThickness: [18, 20, 24, 30, 40],
    color: '#F5DEB3',
    grain: true
  },
  {
    id: 'birke',
    name: 'Birke',
    nameEn: 'Birch',
    category: 'solid_wood',
    density: 650,
    eModul: 12000,     // EN 338 D35 E0,mean, the class the strength is taken from (clear birch: 15000)
    bendingStrength: 35,     // not graded in EN 1912; EN 338 D35 assumed
    compressiveStrength: 25, // EN 338:2009 D35
    defaultThickness: [18, 20, 25, 30, 40],
    color: '#FAEBD7',
    grain: true
  },
  {
    id: 'kiefer',
    name: 'Kiefer',
    nameEn: 'Pine',
    category: 'solid_wood',
    density: 520,
    eModul: 11000,     // EN 338 C24 E0,mean, the class the strength is taken from (clear pine: 12000, DIN 68364)
    bendingStrength: 24,     // EN 338 C24
    compressiveStrength: 21, // EN 338 C24
    defaultThickness: [18, 20, 24, 30, 40],
    color: '#DEB887',
    grain: true
  },
  // Plattenwerkstoffe
  {
    id: 'mdf',
    name: 'MDF',
    nameEn: 'MDF',
    category: 'panel',
    density: 750,
    eModul: 2200,      // EN 622-5 MDF, >12–19 mm
    bendingStrength: 20, // EN 622-5 MDF, >12–19 mm
    kmod: 0.2, kdef: 2.25, // EN 1995-1-1 MDF.LA
    defaultThickness: [3, 6, 9, 12, 16, 19, 22, 25],
    color: '#C4A882',
    grain: false
  },
  {
    id: 'spanplatte',
    name: 'Spanplatte',
    nameEn: 'Chipboard',
    category: 'panel',
    density: 680,
    eModul: 1600,      // EN 312 P2 (furniture), >13–20 mm
    bendingStrength: 11, // EN 312 P2, >13–20 mm
    kmod: 0.3, kdef: 2.25, // EN 1995-1-1 P4/P5 (P2 is not listed)
    defaultThickness: [8, 10, 13, 16, 19, 22, 25],
    color: '#C8B896',
    grain: false
  },
  {
    id: 'hdf',
    name: 'HDF (Hartfaser)',
    nameEn: 'HDF (Hardboard)',
    category: 'panel',
    density: 850,
    eModul: 2700,      // EN 622-5, >4–6 mm
    bendingStrength: 23, // EN 622-5, >4–6 mm
    kmod: 0.2, kdef: 2.25, // EN 1995-1-1 MDF.LA: the strength is that of a dry-process board of EN 622-5, not of hardboard (HB.LA 0.3)
    defaultThickness: [3, 4, 5, 6, 8],
    color: '#B89F7A',
    grain: false
  },
  {
    id: 'multiplex-birke',
    name: 'Multiplex Birke',
    nameEn: 'Birch Plywood',
    category: 'panel',
    density: 700,
    eModul: 10000,
    bendingStrength: 40, // birch plywood 15–21 mm along the face grain (Handbook of Finnish Plywood)
    // across the face grain: declaration of performance UPM007CPR (UPM Plywood, structural birch plywood, EN 13986,
    // issue of 2026-01-01), 18 mm, 13 plies: E_m 7452 and f_m 34.1 N/mm² (along: 10048 and 40.2, as above). They change
    // with the thickness: 12 mm 6781 / 33.2, 24 mm 7783 / 34.4, but 6.5 mm (5 plies) only 4270 / 18.5
    eModulAcross: 7452,
    bendingStrengthAcross: 34.1,
    kmod: 0.6, kdef: 0.8, // EN 1995-1-1 plywood
    defaultThickness: [4, 6, 9, 12, 15, 18, 21, 24, 27, 30],
    color: '#E8D5B7',
    grain: true
  },
  {
    id: 'osb',
    name: 'OSB',
    nameEn: 'OSB',
    category: 'panel',
    density: 620,
    // EN 12369-1 OSB/3, >10 to <18 mm, as declared in West Fraser's declaration of performance UKOSB3DoPv1
    // (SterlingOSB zero, OSB/3): mean E_m 4930 along the major axis, 1980 along the minor one; characteristic f_m
    // 16.4 and 8.2 N/mm² (18–25 mm: 14.8 and 7.4). The values of EN 300 used before (3500, 20) are minimum test
    // values, which the declarations say are no characteristic values for design.
    eModul: 4930,
    bendingStrength: 16.4,
    eModulAcross: 1980,
    bendingStrengthAcross: 8.2,
    kmod: 0.4, kdef: 1.5, // EN 1995-1-1 OSB/3
    defaultThickness: [9, 12, 15, 18, 22, 25],
    color: '#C9B48C',
    grain: true          // its major axis is its grain: the structural check uses the part's direction
  },
  // Furniersperrholz
  {
    id: 'eiche-furniert',
    name: 'Eiche furniert',
    nameEn: 'Oak Veneer Plywood',
    category: 'panel',
    density: 700,
    eModul: 9000,
    bendingStrength: 30, // EN 636 bending class F30 assumed
    kmod: 0.6, kdef: 0.8, // EN 1995-1-1 plywood
    defaultThickness: [12, 15, 18, 21, 25],
    color: '#B8860B',
    grain: true
  },
  {
    id: 'buche-furniert',
    name: 'Buche furniert',
    nameEn: 'Beech Veneer Plywood',
    category: 'panel',
    density: 710,
    eModul: 10000,
    bendingStrength: 30, // EN 636 bending class F30 assumed
    kmod: 0.6, kdef: 0.8, // EN 1995-1-1 plywood
    defaultThickness: [12, 15, 18, 21, 25],
    color: '#D4A574',
    grain: true
  },
  {
    id: 'mdf-lackiert',
    name: 'MDF lackiert',
    nameEn: 'Lacquered MDF',
    category: 'panel',
    density: 760,
    eModul: 2200,      // same board as MDF (EN 622-5, >12–19 mm)
    bendingStrength: 20, // EN 622-5 MDF, >12–19 mm
    kmod: 0.2, kdef: 2.25, // EN 1995-1-1 MDF.LA
    defaultThickness: [12, 16, 19, 22, 25],
    color: '#F0F0F0',
    grain: false
  },
  {
    id: 'hpl-kompakt',
    name: 'HPL Kompaktplatte',
    nameEn: 'HPL Compact Laminate',
    category: 'panel',
    density: 1380,
    eModul: 9000,      // EN 438-4 compact (CGS), flexural modulus minimum
    bendingStrength: 80, // EN 438-4 compact (CGS), flexural strength minimum
    kmod: 0.6, kdef: 0.8, // not in EN 1995; assumed like plywood
    defaultThickness: [6, 8, 10, 12, 13, 20],
    color: '#E8E0D8',
    grain: false
  },
  // Glas
  {
    id: 'floatglas',
    name: 'Floatglas',
    nameEn: 'Float Glass',
    category: 'glass',
    density: 2500,
    eModul: 70000,
    bendingStrength: 45, // EN 572-1 f_g,k
    kmod: 0.25, kdef: 0, // DIN 18008-1, permanent load
    compressiveStrength: 800,
    defaultThickness: [4, 6, 8, 10, 12],
    color: '#C8E8E8',
    grain: false
  },
  {
    id: 'esg',
    name: 'ESG (Einscheiben-Sicherheitsglas)',
    nameEn: 'Tempered Safety Glass',
    category: 'glass',
    density: 2500,
    eModul: 70000,
    bendingStrength: 120, // EN 12150-1 f_b,k (thermally toughened)
    compressiveStrength: 800,
    defaultThickness: [4, 6, 8, 10, 12, 15, 19],
    color: '#B0D8D8',
    grain: false
  },
  // Metall (strength = yield strength)
  {
    id: 'aluminium',
    name: 'Aluminium',
    nameEn: 'Aluminium',
    category: 'metal',
    density: 2700,
    eModul: 70000,
    bendingStrength: 150, // EN 755-2 EN AW-6060 T66, R_p0.2 for 3–25 mm
    compressiveStrength: 150,
    defaultThickness: [1, 1.5, 2, 3, 4, 5, 6, 8, 10],
    color: '#C0C0C8',
    grain: false
  },
  {
    id: 'stahl',
    name: 'Stahl',
    nameEn: 'Steel',
    category: 'metal',
    density: 7850,
    eModul: 210000,
    bendingStrength: 235, // EN 10025-2 S235, f_y
    compressiveStrength: 235,
    defaultThickness: [1, 1.5, 2, 3, 4, 5, 6, 8, 10],
    color: '#888890',
    grain: false
  },
  // Stein (flexural strength per EN 12372; natural stone scatters widely)
  {
    id: 'schiefer',
    name: 'Schiefer',
    nameEn: 'Slate',
    category: 'stone',
    density: 2750,
    eModul: 20000,
    bendingStrength: 40, // slate slabs typically 30–60
    compressiveStrength: 100,
    defaultThickness: [20, 30, 40],
    color: '#708090',
    grain: false
  },
  {
    id: 'granit',
    name: 'Granit',
    nameEn: 'Granite',
    category: 'stone',
    density: 2650,
    eModul: 50000,
    bendingStrength: 15, // granite typically 10–20
    compressiveStrength: 160,
    defaultThickness: [20, 30, 40],
    color: '#808080',
    grain: false
  },
  {
    id: 'marmor',
    name: 'Marmor',
    nameEn: 'Marble',
    category: 'stone',
    density: 2700,
    eModul: 30000,
    bendingStrength: 10, // marble typically 8–15
    compressiveStrength: 80,
    defaultThickness: [20, 30],
    color: '#F5F5F5',
    grain: false
  },
  {
    id: 'keramik',
    name: 'Keramik (Neolith)',
    nameEn: 'Ceramic (Neolith)',
    category: 'stone',
    density: 2400,
    eModul: 70000,
    bendingStrength: 45, // EN ISO 10545-4, sintered stone typically 45–55 (ISO 13006 BIa: ≥ 35)
    compressiveStrength: 400,
    defaultThickness: [6, 12, 20],
    color: '#E0E0E0',
    grain: false
  }
]

/**
 * Load duration: the load simulation takes every load as permanent (EN 1995-1-1, service
 * class 1, indoors). k_mod scales the strength (Table 3.1, permanent action) and k_def the
 * creep: the final deflection is (1 + k_def) × the instant one (2.3.2.2, Table 3.2). Per
 * category unless a material sets its own: solid timber 0.6 / 0.6, other panels as
 * particleboard P4/P5; glass, stone and metal keep their strength and do not creep
 * (float glass sets k_mod 0.25, DIN 18008-1).
 */
const PERMANENT: Record<MaterialCategory, { kmod: number; kdef: number }> = {
  solid_wood: { kmod: 0.6, kdef: 0.6 },
  panel: { kmod: 0.3, kdef: 2.25 },
  stone: { kmod: 1, kdef: 0 },
  glass: { kmod: 1, kdef: 0 },
  metal: { kmod: 1, kdef: 0 }
}

/**
 * What permanentMaterial applied to a material, kept on the material it returns (LongTermMaterial.longTerm), so that the
 * check can derive what the material does not state: k_mod and k_def, and the class of EN 338 it is (strengthClassOf).
 * It is made each time from the material and never read from a file.
 */
export interface LongTermFactors { kmod: number; kdef: number; strengthClass?: string }
export type LongTermMaterial = Material & { longTerm?: LongTermFactors }

/** The material under permanent load: strengths × k_mod, stiffness ÷ (1 + k_def) (the final deflection), across the grain too. */
export function permanentMaterial(m: Material): LongTermMaterial {
  // the same bounds as on loading (cleanMaterialValues), for materials handed in by a script: no NaN, no infinite stiffness
  const own = cleanMaterialValues(m as unknown as Record<string, unknown>)
  const kmod = own.kmod ?? PERMANENT[m.category].kmod, kdef = own.kdef ?? PERMANENT[m.category].kdef
  const cls = strengthClassOf(m)
  return {
    ...m,
    eModul: m.eModul / (1 + kdef),
    bendingStrength: m.bendingStrength * kmod,
    compressiveStrength: m.compressiveStrength === undefined ? undefined : m.compressiveStrength * kmod,
    // a value across that is no positive number is not given (as on loading): the material is then the same both ways
    eModulAcross: own.eModulAcross === undefined ? undefined : own.eModulAcross / (1 + kdef),
    bendingStrengthAcross: own.bendingStrengthAcross === undefined ? undefined : own.bendingStrengthAcross * kmod,
    longTerm: { kmod, kdef, ...(cls ? { strengthClass: cls.id } : {}) }
  }
}

/** The factors a long-term material was made with; a material handed in as it is (a test, a script): 1 and 0 */
export const longTermFactors = (m: Material): LongTermFactors => (m as LongTermMaterial).longTerm ?? { kmod: 1, kdef: 0 }

/**
 * The crack factor of EN 1995-1-1 6.1.7(2) (as amended by A1:2008) for solid timber: shear is held against k_cr · f_v,k,
 * the cracks a timber has in service taking part of its width (decision 0399). Glued laminated timber has the same; the app
 * has none in its catalogue, and other wood-based products have 1.
 */
export const CRACK_FACTOR = 0.67

/**
 * Where the class of a solid wood is not known (a project's own values, decision 0399): the safe side of EN 338:2009 for
 * every class with that bending strength. f_v,k at most the 4.0 of every class from C24 and D24 up, and f_m,k / 6 below;
 * f_t,90,k at most the 0.4 of every softwood class, f_m,k / 60 below; f_c,90,k 0.11 of f_c,0,k, the lowest share of any
 * class (C40: 2.9 / 26); E_0,05 0.67 of E_0,mean, the lowest share (softwood; hardwood 0.84).
 */
const UNGRADED = { shearOfBending: 1 / 6, shearAtMost: 4.0, tensionOfBending: 1 / 60, tensionAtMost: 0.4, compressionOfCompression: 0.11, e05OfMean: 0.67 }

/**
 * How a material buckles as a column (decision 0400): the 5 % modulus as a share of its mean modulus, the curve's
 * imperfection factor and the relative slenderness from which it reduces (k_c of EN 1995-1-1 6.3.2, χ of EN 1993-1-1
 * 6.3.1.2: the same form), and k_m for bending about its other axis (EN 1995-1-1 6.1.6(2)).
 *  - solid wood: E_0,05 of its class (EN 338), else 0.67 of E_0,mean; β_c 0.2 from λ_rel 0.3 (6.3.2); k_m 0.7;
 *  - wood-based panels: EN 1995-1-1 has no column rule for them; the curve of solid timber, E_0,05 0.8 of the mean (EN
 *    12369-2 for plywood, below the 0.85 of EN 12369-1 for OSB, particleboard and fibreboard); k_m 1;
 *  - metal: the curve c of EN 1993-1-1 (α 0.49, solid sections) taken from λ_rel 0, so it lies below class B of EN 1999-1-1
 *    for aluminium as well; its modulus is no fractile; k_m 1;
 *  - stone and glass: no standard gives a column curve for them; the curve d of EN 1993-1-1 (α 0.76) from λ_rel 0, the
 *    most severe there is; k_m 1.
 */
export interface ColumnCurve { e05Share: number; beta: number; lambda0: number; km: number }
export function columnCurve(m: Material): ColumnCurve {
  switch (m.category) {
    case 'solid_wood': {
      const { strengthClass } = longTermFactors(m)
      const cls = strengthClass ? strengthClassById(strengthClass) : undefined
      return { e05Share: cls ? cls.eModul05 / cls.eModul : UNGRADED.e05OfMean, beta: 0.2, lambda0: 0.3, km: 0.7 }
    }
    case 'panel': return { e05Share: 0.8, beta: 0.2, lambda0: 0.3, km: 1 }
    case 'metal': return { e05Share: 1, beta: 0.49, lambda0: 0, km: 1 }
    default: return { e05Share: 1, beta: 0.76, lambda0: 0, km: 1 }
  }
}

/** What the check needs of a solid wood beyond its stated values, under permanent load (× k_mod), N/mm² */
export interface TimberValues {
  /** Shear along the grain, with the crack factor: k_cr · k_mod · f_v,k */
  shear: number
  /** Tension and compression across the grain: k_mod · f_t,90,k, k_mod · f_c,90,k */
  tensionAcross: number
  compressionAcross: number
}

/**
 * A solid wood's shear and cross-grain strengths under permanent load (decision 0399): those of its class of EN 338 where
 * it is one (strengthClassOf, kept on the long-term material), the safe side of the table where its class is not known
 * (UNGRADED). The material handed in is the long-term one (permanentMaterial): its strengths are × k_mod already.
 */
export function timberValues(m: Material): TimberValues {
  const { kmod, strengthClass } = longTermFactors(m)
  const cls = strengthClass ? strengthClassById(strengthClass) : undefined
  if (cls) return { shear: CRACK_FACTOR * kmod * cls.shearStrength, tensionAcross: kmod * cls.tensionAcross, compressionAcross: kmod * cls.compressionAcross }
  const fm = m.bendingStrength / kmod, fc = (m.compressiveStrength ?? m.bendingStrength) / kmod
  return {
    shear: CRACK_FACTOR * kmod * Math.min(fm * UNGRADED.shearOfBending, UNGRADED.shearAtMost),
    tensionAcross: kmod * Math.min(fm * UNGRADED.tensionOfBending, UNGRADED.tensionAtMost),
    compressionAcross: kmod * fc * UNGRADED.compressionOfCompression
  }
}

/**
 * Whether the structural check computes a material differently along and across its grain: solid wood always (the
 * fixed EN 338 ratios, or its own values across), any other material when it gives a value across the grain that
 * differs from the one along (a plywood, an OSB). The one rule: the statics (services/static-fe inPlane) and the
 * grain requirement of the outputs (utils/grainUse) ask it. A material with one value is the same in every direction,
 * as before.
 */
export function grainDependent(m: Pick<Material, 'category' | 'eModul' | 'bendingStrength' | 'eModulAcross' | 'bendingStrengthAcross'>): boolean {
  if (m.category === 'solid_wood') return true
  const differs = (across: number | undefined, along: number): boolean => positive(across) && across !== along
  return differs(m.eModulAcross, m.eModul) || differs(m.bendingStrengthAcross, m.bendingStrength)
}

/**
 * Material safety factor γ_M by category: wood and wood-based panels 1.3 (EN 1995-1-1,
 * solid timber / particleboard), stone and glass 2.0 (brittle, wide scatter), metal 1.1
 * (EN 1993-1-1 γ_M0 = 1.0, rounded up). A board is flagged once it uses 1/γ_M of its strength.
 */
export const GAMMA_M: Record<MaterialCategory, number> = {
  solid_wood: 1.3,
  panel: 1.3,
  stone: 2.0,
  glass: 2.0,
  metal: 1.1
}

/** Largest k_mod under permanent load the check accepts (EN 1995-1-1 Table 3.1: at most 1, glass and metal 1). */
const MAX_KMOD = 1
/** Largest creep factor k_def the check accepts (EN 1995-1-1 Table 3.2 tops out at 2.25; room for odd materials). */
const MAX_KDEF = 10

const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/**
 * The structural values of a project material read from a file (utils/validateProject): what is usable stays as it
 * is, nothing is filled in with a stand-in. A density, E-modulus or bending strength that is missing or no positive
 * number becomes 0, which means "not given": a board of that material is not checked (missingValues), never
 * computed with 750 / 10000 / 80 as before. A k_mod outside 0 < k_mod ≤ 1 or a k_def outside 0 ≤ k_def ≤ 10 (the text
 * "0,6", −1) is dropped, so the category's value applies; the load report says it was removed. A value across the grain
 * (eModulAcross, bendingStrengthAcross) that is no positive number is dropped too (reported): the material then has one
 * value that way, as an older file.
 */
export function cleanMaterialValues(m: Record<string, unknown>): Pick<Material, 'density' | 'eModul' | 'bendingStrength' | 'compressiveStrength' | 'eModulAcross' | 'bendingStrengthAcross' | 'kmod' | 'kdef'> {
  const kmod = positive(m.kmod) && m.kmod <= MAX_KMOD ? m.kmod : undefined
  const kdef = typeof m.kdef === 'number' && Number.isFinite(m.kdef) && m.kdef >= 0 && m.kdef <= MAX_KDEF ? m.kdef : undefined
  return {
    density: positive(m.density) ? m.density : 0,
    eModul: positive(m.eModul) ? m.eModul : 0,
    bendingStrength: positive(m.bendingStrength) ? m.bendingStrength : 0,
    compressiveStrength: positive(m.compressiveStrength) ? m.compressiveStrength : undefined,
    eModulAcross: positive(m.eModulAcross) ? m.eModulAcross : undefined,
    bendingStrengthAcross: positive(m.bendingStrengthAcross) ? m.bendingStrengthAcross : undefined,
    kmod,
    kdef
  }
}

/** The values the structural check needs from a material, in the order they are named. */
export const STATIC_VALUES = ['density', 'eModul', 'bendingStrength'] as const
export type StaticValue = (typeof STATIC_VALUES)[number]

/**
 * The values of a material the structural check needs but that are not given (missing, 0 or not a positive
 * number). A board of such a material is not checked, never computed with a stand-in value.
 */
export function missingValues(m: Pick<Material, StaticValue>): StaticValue[] {
  return STATIC_VALUES.filter((k) => !(typeof m[k] === 'number' && Number.isFinite(m[k]) && m[k] > 0))
}

/**
 * How a material of a category is bought when the project says nothing (decision 0134, Project.materialStock): solid
 * wood as bars for battens and as (glued) sheets for the rest, panels as sheets — both as before; stone, glass and
 * metal cut by the supplier to the finished size, never laid out as sheets. Sizes come from the panels then.
 */
export const DEFAULT_STOCK: Record<MaterialCategory, readonly StockForm[]> = {
  solid_wood: [{ kind: 'bar' }, { kind: 'sheet' }],
  panel: [{ kind: 'sheet' }],
  stone: [{ kind: 'supplierCut' }],
  glass: [{ kind: 'supplierCut' }],
  metal: [{ kind: 'supplierCut' }]
}

/**
 * The timber strength classes of EN 338:2009, Table 1 (decision 0154): characteristic bending strength f_m,k, compressive
 * strength along the grain f_c,0,k, the mean modulus along the grain E_0,mean (N/mm²) and the mean density ρ_mean
 * (kg/m³). C: softwood, D: hardwood. The same edition the catalogue's solid wood is taken from (spruce = C24, beech = D35).
 * A material graded with a class (Project.materialGrades) is computed with these values (utils/materialGrades); the
 * class "unknown" has none, so its parts are not checked.
 */
export interface StrengthClass {
  id: string
  bendingStrength: number
  compressiveStrength: number
  eModul: number
  density: number
  /**
   * The values of the same table the check needs beyond those four (decision 0399): tension and compression across the
   * grain f_t,90,k and f_c,90,k, shear f_v,k, and the 5 % modulus E_0,05 (N/mm²). A material of the class is computed with
   * them (timberValues), not with fixed ratios to its bending strength, which were too generous above C24 and for hardwood.
   */
  tensionAcross: number
  compressionAcross: number
  shearStrength: number
  eModul05: number
}
export const STRENGTH_CLASSES: readonly StrengthClass[] = Object.freeze([
  { id: 'C14', bendingStrength: 14, compressiveStrength: 16, eModul: 7000, density: 350, tensionAcross: 0.4, compressionAcross: 2.0, shearStrength: 3.0, eModul05: 4700 },
  { id: 'C16', bendingStrength: 16, compressiveStrength: 17, eModul: 8000, density: 370, tensionAcross: 0.4, compressionAcross: 2.2, shearStrength: 3.2, eModul05: 5400 },
  { id: 'C18', bendingStrength: 18, compressiveStrength: 18, eModul: 9000, density: 380, tensionAcross: 0.4, compressionAcross: 2.2, shearStrength: 3.4, eModul05: 6000 },
  { id: 'C20', bendingStrength: 20, compressiveStrength: 19, eModul: 9500, density: 390, tensionAcross: 0.4, compressionAcross: 2.3, shearStrength: 3.6, eModul05: 6400 },
  { id: 'C22', bendingStrength: 22, compressiveStrength: 20, eModul: 10000, density: 410, tensionAcross: 0.4, compressionAcross: 2.4, shearStrength: 3.8, eModul05: 6700 },
  { id: 'C24', bendingStrength: 24, compressiveStrength: 21, eModul: 11000, density: 420, tensionAcross: 0.4, compressionAcross: 2.5, shearStrength: 4.0, eModul05: 7400 },
  { id: 'C27', bendingStrength: 27, compressiveStrength: 22, eModul: 11500, density: 450, tensionAcross: 0.4, compressionAcross: 2.6, shearStrength: 4.0, eModul05: 7700 },
  { id: 'C30', bendingStrength: 30, compressiveStrength: 23, eModul: 12000, density: 460, tensionAcross: 0.4, compressionAcross: 2.7, shearStrength: 4.0, eModul05: 8000 },
  { id: 'C35', bendingStrength: 35, compressiveStrength: 25, eModul: 13000, density: 480, tensionAcross: 0.4, compressionAcross: 2.8, shearStrength: 4.0, eModul05: 8700 },
  { id: 'C40', bendingStrength: 40, compressiveStrength: 26, eModul: 14000, density: 500, tensionAcross: 0.4, compressionAcross: 2.9, shearStrength: 4.0, eModul05: 9400 },
  { id: 'D18', bendingStrength: 18, compressiveStrength: 18, eModul: 9500, density: 570, tensionAcross: 0.6, compressionAcross: 7.5, shearStrength: 3.4, eModul05: 8000 },
  { id: 'D24', bendingStrength: 24, compressiveStrength: 21, eModul: 10000, density: 580, tensionAcross: 0.6, compressionAcross: 7.8, shearStrength: 4.0, eModul05: 8500 },
  { id: 'D30', bendingStrength: 30, compressiveStrength: 23, eModul: 11000, density: 640, tensionAcross: 0.6, compressionAcross: 8.0, shearStrength: 4.0, eModul05: 9200 },
  { id: 'D35', bendingStrength: 35, compressiveStrength: 25, eModul: 12000, density: 650, tensionAcross: 0.6, compressionAcross: 8.1, shearStrength: 4.0, eModul05: 10100 },
  { id: 'D40', bendingStrength: 40, compressiveStrength: 26, eModul: 13000, density: 660, tensionAcross: 0.6, compressionAcross: 8.3, shearStrength: 4.0, eModul05: 10900 },
  { id: 'D50', bendingStrength: 50, compressiveStrength: 29, eModul: 14000, density: 750, tensionAcross: 0.6, compressionAcross: 9.3, shearStrength: 4.0, eModul05: 11800 },
  { id: 'D60', bendingStrength: 60, compressiveStrength: 32, eModul: 17000, density: 840, tensionAcross: 0.6, compressionAcross: 10.5, shearStrength: 4.5, eModul05: 14300 },
  { id: 'D70', bendingStrength: 70, compressiveStrength: 34, eModul: 20000, density: 1080, tensionAcross: 0.6, compressionAcross: 13.5, shearStrength: 5.0, eModul05: 16800 }
])

/**
 * The class of EN 338 a solid wood is, by its values (decision 0399): the class whose bending strength, compressive
 * strength along the grain and mean modulus are the material's. A grade gives a material exactly these
 * (utils/materialGrades), and the catalogue's solid woods are taken from a class with them; a project's own solid wood
 * with other values is of no known class. No other category has one.
 */
export function strengthClassOf(m: Pick<Material, 'category' | 'bendingStrength' | 'compressiveStrength' | 'eModul'>): StrengthClass | undefined {
  if (m.category !== 'solid_wood') return undefined
  return STRENGTH_CLASSES.find((c) => c.bendingStrength === m.bendingStrength && c.compressiveStrength === m.compressiveStrength && c.eModul === m.eModul)
}
/** The grade of old or ungraded stock: no class, no strength (its parts are not checked) */
export const UNKNOWN_GRADE = 'unknown'
export const strengthClassById = (id: string): StrengthClass | undefined => STRENGTH_CLASSES.find((c) => c.id === id)

export function getMaterialById(id: string, customMaterials?: Material[]): Material | undefined {
  if (customMaterials?.length) {
    const custom = customMaterials.find(m => m.id === id)
    if (custom) return custom
  }
  return materials.find(m => m.id === id)
}

export function getMaterialsByCategory(category: Material['category']): Material[] {
  return materials.filter(m => m.category === category)
}
