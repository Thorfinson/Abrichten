import type { Assembly, BoardRole, CustomHardwareItem, Project } from '../types/furniture'
import { materials } from '../data/materials'
import { hardwareItems } from '../data/hardware'

// What deleting a project material or hardware item
// would leave behind. Counted in every assembly, ticked or not: an unticked design variant still
// points at it and is ticked again later. A built-in item with the same id takes over after the
// delete, so then no board is left without one.

/** Boards that would be left without a material if the project's own material `id` were deleted. */
export function boardsLeftWithoutMaterial(project: Pick<Project, 'assemblies'>, id: string): number {
  if (materials.some((m) => m.id === id)) return 0
  return project.assemblies.reduce((n, a) => n + a.boards.filter((b) => b.materialId === id).length, 0)
}

/** Boards that would be left with an unknown hardware item if the project's own item `id` were deleted. */
export function boardsLeftWithoutHardware(project: Pick<Project, 'assemblies'>, id: string): number {
  if (hardwareItems.some((h) => h.id === id)) return 0
  return project.assemblies.reduce((n, a) => n + a.boards.filter((b) => b.hardware?.some((x) => x.hardwareId === id)).length, 0)
}

export interface HardwareCostRow {
  hardwareId: string
  role?: BoardRole
  name: string
  qty: number
  unitPrice: number
  cost: number
  /** No such item, neither built-in nor in the project (deleted, or an older file): shown, priced 0 */
  missing: boolean
}

/**
 * Hardware cost of the given (counting) assemblies, one row per item (and per part role with `byRole`).
 * An unknown item is not left out: it stays a row under its raw id, with its quantity and no price,
 * marked missing, so the list says what is not priced instead of being silently short.
 */
export function hardwareCostRows(
  assemblies: Assembly[],
  customHardware: CustomHardwareItem[] | undefined,
  { byRole, lang }: { byRole: boolean; lang: 'de' | 'en' }
): HardwareCostRow[] {
  const rows = new Map<string, HardwareCostRow>()
  for (const assembly of assemblies) {
    for (const board of assembly.boards) {
      for (const attached of board.hardware ?? []) {
        const hw = hardwareItems.find((h) => h.id === attached.hardwareId)
          ?? customHardware?.find((h) => h.id === attached.hardwareId)   // project-defined hardware counts too
        const role = byRole ? board.role : undefined
        const key = byRole ? `${role ?? ''}|${attached.hardwareId}` : attached.hardwareId
        const unitPrice = hw?.unitPrice ?? 0
        const prev = rows.get(key) ?? {
          hardwareId: attached.hardwareId, role, name: hw ? (lang === 'de' ? hw.name : hw.nameEn) : attached.hardwareId,
          qty: 0, unitPrice, cost: 0, missing: !hw
        }
        rows.set(key, { ...prev, qty: prev.qty + attached.quantity, cost: prev.cost + attached.quantity * unitPrice })
      }
    }
  }
  return [...rows.values()]
}
