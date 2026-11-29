import type { AttachedHardware, Board, Project } from '../types/furniture'
import { assemblyCounts } from './activeParts'
import { getMaterialById, materials } from '../data/materials'
import { hardwareById, hardwareItems } from '../data/hardware'
import { MAX_QUANTITY } from './validateProject'

/**
 * Replace before delete (decision 0156): what uses a material or a hardware item — every part in every assembly,
 * ticked or not, and the project's own data kept by its id (a material's price, stock forms and grade; a hardware item's
 * bridged gap) — and the one rule for moving them to another item. Deleting an item that is in use offers this first and
 * is refused otherwise (services/confirmRemoval askRemoval): a part is never left with a material that is gone, so it
 * never weighs 0 kg in the statics (S23). A built-in item with the same id takes over after the delete, so then nothing
 * is left without one.
 */

export interface ItemUsers {
  /** every part that uses it, with its assembly and whether that counts */
  parts: { id: string; assemblyId: string; counts: boolean }[]
  /** hardware: the pieces on those parts */
  pieces: number
  /** the project's data kept by the item's id */
  price: boolean
  stock: boolean
  grade: boolean
  bridges: boolean
  /** a built-in item with the same id takes over when the project's own one is deleted: nothing is left without one */
  builtInTakesOver: boolean
}

/** What uses the material `id` */
export function materialUsers(project: Project, id: string): ItemUsers {
  const parts = project.assemblies.flatMap((a) => a.boards.filter((b) => b.materialId === id).map((b) => ({ id: b.id, assemblyId: a.id, counts: assemblyCounts(a) })))
  return {
    parts, pieces: 0, price: project.materialPrices?.[id] !== undefined, stock: !!project.materialStock?.[id], grade: !!project.materialGrades?.[id], bridges: false,
    builtInTakesOver: materials.some((m) => m.id === id)
  }
}

/** What uses the hardware item `id` */
export function hardwareUsers(project: Project, id: string): ItemUsers {
  const parts = project.assemblies.flatMap((a) => a.boards.filter((b) => b.hardware?.some((h) => h.hardwareId === id)).map((b) => ({ id: b.id, assemblyId: a.id, counts: assemblyCounts(a) })))
  const pieces = project.assemblies.flatMap((a) => a.boards).flatMap((b) => b.hardware ?? []).filter((h) => h.hardwareId === id).reduce((s, h) => s + h.quantity, 0)
  return { parts, pieces, price: false, stock: false, grade: false, bridges: !!project.hardwareBridges?.[id], builtInTakesOver: hardwareItems.some((h) => h.id === id) }
}

/** Whether deleting the item leaves something without it, so it needs a replacement first */
export const needsReplacement = (u: ItemUsers): boolean => u.parts.length > 0 && !u.builtInTakesOver

const dropKey = <T extends Record<string, unknown>>(map: T | undefined, key: string): T | undefined => {
  if (!map || !(key in map)) return map
  const { [key]: _gone, ...rest } = map
  return Object.keys(rest).length ? rest as T : undefined
}

/**
 * The project with every part of material `fromId` made of `toId` (its colour the new material's, as the card sets it),
 * and with `remove` the project's own material `fromId` deleted with its price, stock forms and grade. The same project
 * when `toId` is not a material, is the same, or nothing changes.
 */
export function withMaterialReplaced(project: Project, fromId: string, toId: string, remove: boolean): Project {
  const to = getMaterialById(toId, project.customMaterials?.filter((m) => !(remove && m.id === fromId)))
  if (!to || fromId === toId) return project
  let changed = false
  const assemblies = project.assemblies.map((a) => {
    if (!a.boards.some((b) => b.materialId === fromId)) return a
    changed = true
    return { ...a, boards: a.boards.map((b): Board => (b.materialId === fromId ? { ...b, materialId: to.id, color: to.color } : b)) }
  })
  const own = project.customMaterials?.some((m) => m.id === fromId) ?? false
  if (!remove || !own) return changed ? { ...project, assemblies } : project
  // the project's own material goes, and what the project keeps by its id with it — unless a built-in one takes over
  const builtIn = materials.some((m) => m.id === fromId)
  const customMaterials = project.customMaterials!.filter((m) => m.id !== fromId)
  return {
    ...project, assemblies, customMaterials,
    ...(builtIn ? {} : {
      materialPrices: dropKey(project.materialPrices, fromId), materialStock: dropKey(project.materialStock, fromId), materialGrades: dropKey(project.materialGrades, fromId)
    })
  }
}

/**
 * The project with hardware item `fromId` replaced by `toId` on every part (a part that has both: one entry, the pieces
 * added up to at most MAX_QUANTITY, the edge of the one it had), or taken off every part (`toId` null); with `remove` the
 * project's own item deleted with its bridged gap. The same project when `toId` names no item or nothing changes.
 */
export function withHardwareReplaced(project: Project, fromId: string, toId: string | null, remove: boolean): Project {
  if (toId !== null && (toId === fromId || !hardwareById(toId, project.customHardware?.filter((h) => !(remove && h.id === fromId))))) return project
  let changed = false
  const assemblies = project.assemblies.map((a) => {
    if (!a.boards.some((b) => b.hardware?.some((h) => h.hardwareId === fromId))) return a
    changed = true
    return {
      ...a, boards: a.boards.map((b): Board => {
        const list = b.hardware ?? []
        const old = list.filter((h) => h.hardwareId === fromId)
        if (!old.length) return b
        const rest = list.filter((h) => h.hardwareId !== fromId)
        if (toId === null) return { ...b, hardware: rest.length ? rest : undefined }
        const pieces = old.reduce((s, h) => s + h.quantity, 0)
        const there = rest.find((h) => h.hardwareId === toId)
        const merged: AttachedHardware = there
          ? { ...there, quantity: Math.min(MAX_QUANTITY, there.quantity + pieces) }
          : { ...old[0], hardwareId: toId, quantity: Math.min(MAX_QUANTITY, pieces) }
        return { ...b, hardware: there ? rest.map((h) => (h === there ? merged : h)) : [...rest, merged] }
      })
    }
  })
  const own = project.customHardware?.some((h) => h.id === fromId) ?? false
  if (!remove || !own) return changed ? { ...project, assemblies } : project
  const builtIn = hardwareItems.some((h) => h.id === fromId)
  return {
    ...project, assemblies, customHardware: project.customHardware!.filter((h) => h.id !== fromId),
    ...(builtIn ? {} : { hardwareBridges: dropKey(project.hardwareBridges, fromId) })
  }
}
