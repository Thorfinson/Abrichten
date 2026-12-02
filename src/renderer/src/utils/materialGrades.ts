import type { Material, MaterialGrade, Project } from '../types/furniture'
import { getMaterialById, materials, strengthClassById, UNKNOWN_GRADE } from '../data/materials'
import { cleanName } from './validateProject'

/**
 * The grade of a material (decision 0154): a timber strength class of EN 338 (data/materials STRENGTH_CLASSES) with
 * the source of the grading, stored in the project per material id (Project.materialGrades), for catalogue and project
 * solid wood alike. The statics computes a graded material with its class's values; "unknown" (old or ungraded stock)
 * has no strength, so its parts are not checked — never a silent C24. Only solid wood is graded here: on any other
 * category a grade is kept but not applied, and the materials panel says so. The one place these rules live.
 */

/** A grade the app can apply: a known class or "unknown" */
export const isGradeClass = (v: unknown): v is string => typeof v === 'string' && (v === UNKNOWN_GRADE || strengthClassById(v) !== undefined)

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** One grade from a file or the store: a known class (else the grade is dropped), a source of one line. Unknown fields stay. */
export function cleanMaterialGrade(v: unknown): MaterialGrade | undefined {
  if (!isRecord(v) || !isGradeClass(v.strengthClass)) return undefined
  const { strengthClass, source, ...rest } = v
  const words = cleanName(source, '')
  return { ...rest, strengthClass, ...(words ? { source: words } : {}) }
}

/** Project.materialGrades from a file: per material id a usable grade; none: dropped */
export function cleanMaterialGrades(v: unknown): Project['materialGrades'] {
  if (!isRecord(v)) return undefined
  const out: Record<string, MaterialGrade> = {}
  for (const [id, g] of Object.entries(v)) {
    const clean = id ? cleanMaterialGrade(g) : undefined
    if (clean) out[id] = clean
  }
  return Object.keys(out).length ? out : undefined
}

/** Whether a grade applies to the material: solid wood only (the strength classes are timber classes) */
export const gradeApplies = (m: Pick<Material, 'category'> | undefined): boolean => m?.category === 'solid_wood'

/**
 * The material as its grade says: the class's bending and compressive strength, modulus and density; "unknown": no
 * bending strength (missingValues names it, so a part of it is not checked) and no compressive strength. A material a
 * grade does not apply to, or no grade: the material as it is.
 */
export function gradedMaterial(m: Material, grade: MaterialGrade | undefined): Material {
  if (!grade || !gradeApplies(m)) return m
  if (grade.strengthClass === UNKNOWN_GRADE) return { ...m, bendingStrength: 0, compressiveStrength: undefined, bendingStrengthAcross: undefined }
  const c = strengthClassById(grade.strengthClass)
  if (!c) return m
  // across the grain the statics keeps its fixed EN 338 ratios (services/static-fe), from the class's values along it
  return { ...m, bendingStrength: c.bendingStrength, compressiveStrength: c.compressiveStrength, eModul: c.eModul, density: c.density,
    eModulAcross: undefined, bendingStrengthAcross: undefined }
}

const memo = new WeakMap<object, Map<Material[] | undefined, Material[] | undefined>>()

/**
 * The project's own materials as the statics reads them (utils/activeParts staticInputs): with every graded material as
 * its grade says, a graded catalogue material as a project material of the same id in front (getMaterialById looks
 * at the project's first). The same list, unchanged, without grades; the same list for the same inputs (memoised, so
 * a store selector may call it).
 */
export function gradedMaterials(project: Pick<Project, 'customMaterials' | 'materialGrades'>): Material[] | undefined {
  const grades = project.materialGrades
  if (!grades || Object.keys(grades).length === 0) return project.customMaterials
  let byList = memo.get(grades)
  if (!byList) { byList = new Map(); memo.set(grades, byList) }
  if (byList.has(project.customMaterials)) return byList.get(project.customMaterials)
  const own = project.customMaterials ?? []
  const graded: Material[] = []
  for (const [id, g] of Object.entries(grades)) {
    const m = getMaterialById(id, own)
    if (m && gradeApplies(m)) graded.push(gradedMaterial(m, g))
  }
  const ids = new Set(graded.map((m) => m.id))
  const out = graded.length ? [...graded, ...own.filter((m) => !ids.has(m.id))] : project.customMaterials
  byList.set(project.customMaterials, out)
  return out
}

/** The catalogue and project solid woods a grade can be given to, in list order */
export function gradableMaterials(customMaterials?: Material[]): Material[] {
  return [...(customMaterials ?? []), ...materials.filter((m) => !customMaterials?.some((c) => c.id === m.id))].filter(gradeApplies)
}

type T = (key: string, values?: Record<string, unknown>) => string

/**
 * A grade in words: "C16 (visuell sortiert, Händler)", "Festigkeitsklasse unbekannt". `source`: who graded it, as the
 * reader's language says it (spec 13: the project's text `materialGrades.<id>.source` through the resolver — the
 * window's, or a print's); without it the source as the file holds it.
 */
export function gradeText(g: MaterialGrade | undefined, t: T, source?: string): string {
  if (!g) return ''
  const cls = g.strengthClass === UNKNOWN_GRADE ? t('modelling.grade.unknown') : g.strengthClass
  // text-ok: the field as written, for a caller that names no language (the order list passes its print's)
  const said = source ?? g.source
  return said ? `${cls} (${said})` : cls
}
