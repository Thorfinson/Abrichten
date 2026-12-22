import type { Board, BoardRole, Material, PartOrigin, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { cuttingDims, isSawn } from './cuttingDims'
import type { Profile } from './pieces'
import { boardSupply, partSupply } from './stockForms'
import type { SupplyUnit } from './supplyUnits'
import { WORKSHOP_DEFAULTS } from './workshopSettings'

/**
 * Cut plan for bar stock (battens, rails, square timber, profiles): the parts of one material and
 * cross-section are packed onto stock lengths, longest first (first fit decreasing).
 * Which parts are bar stock is the rule of utils/stockForms partSupply (decision 0134): solid wood up to
 * BAR_MAX_WIDTH_MM wide and at least BAR_MIN_THICKNESS_MM thick by default (thinner solid wood is a board,
 * a drawer front, cut from a panel), and any material whose stock forms name bars (an aluminium profile),
 * on its own bar length when it states one.
 * ponytail: first fit decreasing, within a bar or so of the optimum for furniture cut
 * lists; an exact bin packing only pays off for long runs of one length.
 */
export { BAR_MAX_WIDTH_MM, BAR_MIN_THICKNESS_MM } from './stockForms'

export interface BarSettings {
  /** Length of one stock bar (mm) */
  stockMm: number
  /** Saw cut between two pieces (mm) */
  kerfMm: number
  /** Cut off at each end of a bar before use: split, not square (mm) */
  trimMm: number
}

/** The start values of the workshop settings (utils/workshopSettings, decision 0265); a project's own are workshopOf(project).bars */
export const DEFAULT_BAR_SETTINGS: BarSettings = { stockMm: WORKSHOP_DEFAULTS.barStockMm, kerfMm: WORKSHOP_DEFAULTS.barKerfMm, trimMm: WORKSHOP_DEFAULTS.barTrimMm }

/** One part to cut, with its cutting dimensions (utils/cuttingDims). */
export interface BarPart {
  /** The part's id, where the caller follows a piece back to its part (the order list's line state) */
  id?: string
  /** Every part the piece stands for, when it is more than one: a profile drawn as several plates (utils/supplyUnits,
   *  decision 0472), `id` first */
  ids?: string[]
  name: string
  /** Part label(s), "Unterbau 12" (utils/partLabel); shown in front of the name */
  labels?: string[]
  materialId: string
  length: number
  width: number
  thickness: number
  /** A profile (an angle, a channel): its shape and wall. Then `width` and `thickness` are the two sizes of its section */
  profile?: Profile
  /** Its role and origin (Board.role, Board.origin): a part bought ready, cut by the supplier or after a survey is no bar part */
  role?: BoardRole
  origin?: PartOrigin
  /** What its length is when it is not the length between two square ends: "Spitzmaß" for a part whose ends are sawn
   *  at an angle (decision 0379), said with its name in the plan. The piece takes its whole length of the bar. */
  lengthNote?: string
}

export interface Bar {
  pieces: BarPart[]
  /** Left over after the last piece, from the trimmed end (mm): after the cut that frees the last
   *  piece, so one kerf less than the gap; 0 when the last piece ends at the trimmed end or the gap
   *  is no wider than a cut */
  restMm: number
}

export interface BarGroup {
  materialId: string
  width: number
  thickness: number
  /** The bars are a profile of this shape and wall (decision 0472); missing: a plain section */
  profile?: Profile
  /** The length of its stock bars, mm: the material's own (Project.materialStock) or the plan's */
  stockMm: number
  /** Parts from stock on hand (Board.origin 'stock'): planned apart, not ordered */
  fromStock: boolean
  /** All parts of this section, the ones longer than a bar included */
  count: number
  totalMm: number
  bars: Bar[]
  /** Longer than a bar after trimming: to be joined or bought as a longer bar */
  tooLong: BarPart[]
  /** The planing allowance of the material's bar form (StockForm.allowanceMm, decision 0202): the bar is bought this
   *  much wider and thicker than `width` × `thickness`; 0: bought at the finished section */
  allowanceMm: number
  /** The allowance in length per piece (StockForm.lengthAllowanceMm): each piece takes this much more of its bar */
  lengthAllowanceMm: number
  /** The material's bar form says it cannot be bought again (StockForm.oneOff, decision 0204) */
  oneOff: boolean
}

/** The section a bar group is bought at: the finished one and its planing allowance */
export const rawSection = (g: Pick<BarGroup, 'width' | 'thickness' | 'allowanceMm'>): { width: number; thickness: number } =>
  ({ width: g.width + g.allowanceMm, thickness: g.thickness + g.allowanceMm })

/** A part is cut from bar stock (utils/stockForms partSupply); `material` its material, `stock` the project's forms. */
export function isBarStock(p: Pick<BarPart, 'width' | 'thickness'> & Partial<Pick<BarPart, 'materialId' | 'role' | 'origin'>>, material: Material | undefined, stock?: Project['materialStock']): boolean {
  return partSupply({ materialId: p.materialId ?? material?.id ?? '', role: p.role, origin: p.origin, width: p.width, thickness: p.thickness }, material, stock).kind === 'bar'
}

/** A board that is cut from bar stock (the bar plan), not from a sheet. */
export function isBarPart(board: Board, customMaterials?: Material[], stock?: Project['materialStock']): boolean {
  return isSawn(board) && boardSupply(board, cuttingDims(board), customMaterials, stock).kind === 'bar'
}

/** What a unit of supply (utils/supplyUnits) is on a bar: a part at its cut size, or a profile at its section */
export const barPartOf = (u: SupplyUnit): BarPart => ({
  // text-ok: the name the pieces are packed by, as the file holds it (part-name-ok: a list adds the label)
  id: u.board.id, ...(u.ids.length > 1 ? { ids: u.ids } : {}), name: u.board.name, materialId: u.board.materialId, role: u.board.role, origin: u.board.origin,
  length: u.length, width: u.width, thickness: u.thickness, ...(u.profile ? { profile: u.profile } : {})
})

/** The parts a piece on a bar stands for, by id */
export const barPieceIds = (p: Pick<BarPart, 'id' | 'ids'>): string[] => p.ids ?? (p.id ? [p.id] : [])

/** The section of a bar group as its lines are keyed by: "45:45", "20:10:L2" for an angle of 2 mm wall. The one key of
 *  the bar plan's groups in the order list, the cross-check and the impact report */
export const barSectionKey = (g: Pick<BarPart, 'width' | 'thickness' | 'profile'>): string =>
  `${g.width}:${g.thickness}${g.profile ? `:${g.profile.shape}${g.profile.wallMm}` : ''}`

const round1 = (v: number): number => Math.round(v * 10) / 10

/** The bar stock among `parts`, per material and section (and from stock on hand apart), packed onto bars of the
 *  material's own length (Project.materialStock, `stock`) or `settings.stockMm`. */
export function planBars(parts: BarPart[], settings: BarSettings, customMaterials?: Material[], stock?: Project['materialStock']): BarGroup[] {
  const groups = new Map<string, { list: BarPart[]; stockMm: number; fromStock: boolean; allowanceMm: number; lengthAllowanceMm: number; oneOff: boolean }>()
  for (const p of parts) {
    const material = getMaterialById(p.materialId, customMaterials)
    const supply = partSupply({ materialId: p.materialId, role: p.role, origin: p.origin, width: p.width, thickness: p.thickness }, material, stock)
    if (supply.kind !== 'bar') continue
    const key = `${p.materialId}|${barSectionKey(p)}${supply.fromStock ? '|stock' : ''}`
    const g = groups.get(key) ?? { list: [], stockMm: supply.form.lengthMm ?? settings.stockMm, fromStock: supply.fromStock,
      allowanceMm: supply.form.allowanceMm ?? 0, lengthAllowanceMm: supply.form.lengthAllowanceMm ?? 0, oneOff: !!supply.form.oneOff }
    g.list.push(p)
    groups.set(key, g)
  }
  return [...groups.values()].map(({ list, stockMm, fromStock, allowanceMm, lengthAllowanceMm, oneOff }) => {
    const usable = stockMm - 2 * settings.trimMm
    // each piece is cut from the bar with its allowance in length, and trimmed to length after planing
    const cut = (p: BarPart): number => p.length + lengthAllowanceMm
    const sorted = [...list].sort((a, b) => b.length - a.length || a.name.localeCompare(b.name)) // part-name-ok: sort key
    const bars: { pieces: BarPart[]; used: number }[] = []
    const tooLong: BarPart[] = []
    for (const p of sorted) {
      if (cut(p) > usable) { tooLong.push(p); continue }
      const bar = bars.find((b) => b.used + settings.kerfMm + cut(p) <= usable)
      if (bar) { bar.pieces.push(p); bar.used += settings.kerfMm + cut(p) } else bars.push({ pieces: [p], used: cut(p) })
    }
    return {
      materialId: list[0].materialId,
      width: list[0].width,
      thickness: list[0].thickness,
      ...(list[0].profile ? { profile: list[0].profile } : {}),
      stockMm,
      fromStock,
      count: list.length,
      totalMm: list.reduce((s, p) => s + p.length, 0),
      bars: bars.map((b) => ({ pieces: b.pieces, restMm: round1(Math.max(0, usable - b.used - settings.kerfMm)) })),
      tooLong,
      allowanceMm,
      lengthAllowanceMm,
      oneOff
    }
  }).sort((a, b) => a.materialId.localeCompare(b.materialId) || b.width - a.width || b.thickness - a.thickness || (a.profile?.wallMm ?? 0) - (b.profile?.wallMm ?? 0) || barSectionKey(a).localeCompare(barSectionKey(b)))
}
