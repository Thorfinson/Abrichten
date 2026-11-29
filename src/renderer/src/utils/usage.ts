import type { Assembly, BoardRole, CustomHardwareItem, FastenerMaterial, FastenerType, HeadType, Joint, Project } from '../types/furniture'
import { materials } from '../data/materials'
import { hardwareById, hardwareItems, hardwarePrice } from '../data/hardware'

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

/** Fasteners whose head matters when they are bought; the others' head type is left out. */
const HEADED: ReadonlySet<FastenerType> = new Set(['wood_screw', 'confirmat', 'pocket_screw'])
/** Fasteners made of metal; a wooden dowel or biscuit has no fastener material to buy. */
const METAL: ReadonlySet<FastenerType> = new Set(['wood_screw', 'confirmat', 'pocket_screw', 'angle_bracket', 'joist_hanger', 'nail'])

export interface FastenerRow {
  type: FastenerType
  diameter: number
  length: number
  /** Only for screws (HEADED) */
  headType?: HeadType
  /** Only for metal fasteners (METAL) */
  material?: FastenerMaterial
  qty: number
}

/**
 * The fasteners of these joints summed the way they are bought: per type, size, head (screws) and
 * material (metal ones). Stainless and plain steel screws of one size, or countersunk and pan heads,
 * are two rows, not one. Sorted by type, diameter, length, head and material.
 */
export function fastenerSummary(joints: Pick<Joint, 'fasteners'>[]): FastenerRow[] {
  const rows = new Map<string, FastenerRow>()
  for (const j of joints) for (const f of j.fasteners) {
    const headType = HEADED.has(f.type) ? f.headType : undefined
    const material = METAL.has(f.type) ? f.material : undefined
    const key = `${f.type}|${f.diameter}|${f.length}|${headType ?? ''}|${material ?? ''}`
    const prev = rows.get(key)
    rows.set(key, { type: f.type, diameter: f.diameter, length: f.length, headType, material, qty: (prev?.qty ?? 0) + f.quantity })
  }
  return [...rows.values()].sort((p, q) => p.type.localeCompare(q.type) || p.diameter - q.diameter || p.length - q.length ||
    (p.headType ?? '').localeCompare(q.headType ?? '') || (p.material ?? '').localeCompare(q.material ?? ''))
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
  /** No price: the item is missing, or it has none (data/hardware hardwarePrice; a 0 counts as none). Its cost is 0
   *  and the cost list says the total is incomplete (decision 0272) */
  noPrice: boolean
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
        // the project's own item first, then the catalogue: the same item as the gap rule reads
        const hw = hardwareById(attached.hardwareId, customHardware)
        const role = byRole ? board.role : undefined
        const key = byRole ? `${role ?? ''}|${attached.hardwareId}` : attached.hardwareId
        const price = hardwarePrice(hw)
        const unitPrice = price ?? 0
        const prev = rows.get(key) ?? {
          hardwareId: attached.hardwareId, role, name: hw ? (lang === 'de' ? hw.name : hw.nameEn) : attached.hardwareId,
          qty: 0, unitPrice, cost: 0, missing: !hw, noPrice: price === undefined
        }
        rows.set(key, { ...prev, qty: prev.qty + attached.quantity, cost: prev.cost + attached.quantity * unitPrice })
      }
    }
  }
  return [...rows.values()]
}
