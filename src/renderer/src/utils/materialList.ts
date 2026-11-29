import type { Material, Project } from '../types/furniture'
import { UNKNOWN_GRADE } from '../data/materials'
import { gradeApplies } from './materialGrades'
import { statesStock } from './stockForms'

/**
 * The order of the materials panel: what the project uses and what is open first, the rest of the catalogue folded
 * ("22 weitere Standard-Materialien"), so the one material that leaves parts unchecked is not lost among 26 lines.
 */
export interface MaterialEntry {
  material: Material
  /** The project's own material (it overrides a catalogue material with the same id, as data/materials getMaterialById) */
  custom: boolean
  /** A part of the project is made of it (any assembly, counting or not: a variant still points at it) */
  used: boolean
  /** Its strength is not known: its grade is "unknown", so its parts are not checked (decision 0154) */
  open: boolean
  /** The project states something of it: how it is bought, or its grade (the panel then shows those lines) */
  stated: boolean
}

export interface MaterialList {
  /** Shown: the open ones first, then those in use, then the project's own and those the project states something of
   *  (a form it is bought in, a grade) that nothing uses yet */
  shown: MaterialEntry[]
  /** Folded: the catalogue's materials that nothing uses and the project says nothing of, in the catalogue's order */
  more: MaterialEntry[]
}

export function materialList(project: Pick<Project, 'assemblies' | 'customMaterials' | 'materialGrades' | 'materialStock'>, catalogue: readonly Material[]): MaterialList {
  const custom = project.customMaterials ?? []
  const ownIds = new Set(custom.map((m) => m.id))
  const usedIds = new Set(project.assemblies.flatMap((a) => a.boards.map((b) => b.materialId)))
  const entry = (material: Material, own: boolean): MaterialEntry => {
    const grade = project.materialGrades?.[material.id]
    return {
      material, custom: own, used: usedIds.has(material.id),
      open: gradeApplies(material) && grade?.strengthClass === UNKNOWN_GRADE,
      stated: statesStock(material.id, project.materialStock) || (gradeApplies(material) && !!grade)
    }
  }
  const all = [...custom.map((m) => entry(m, true)), ...catalogue.filter((m) => !ownIds.has(m.id)).map((m) => entry(m, false))]
  const rank = (e: MaterialEntry): number => (e.open ? 0 : e.used ? 1 : e.custom || e.stated ? 2 : 3)
  // a stable sort: within a rank the project's own first, then the catalogue's order
  const shown = all.filter((e) => rank(e) < 3).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map(({ e }) => e)
  return { shown, more: all.filter((e) => rank(e) === 3) }
}
