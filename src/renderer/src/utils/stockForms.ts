import {
  PART_ORIGINS, STOCK_KINDS, STOCK_ON_HAND_KINDS, type Board, type Material, type PartOrigin, type Project, type StockForm, type StockKind, type StockOnHand
} from '../types/furniture'
import { DEFAULT_STOCK, getMaterialById } from '../data/materials'
import { cleanName } from './validateProject'

/**
 * How a part is supplied (decisions 0134, 0135): from its origin (Board.origin) and the stock forms of its material
 * (Project.materialStock, else by category, data/materials DEFAULT_STOCK). The one rule the sheet layout (only sheet
 * material, at its own sizes), the bar plan (only bar material, at its own lengths) and the order list (sheets, bars,
 * pieces, m², a cut order per supplier, parts after a site survey, stock on hand, items bought ready) read.
 */

/** A bar part is at most this wide (mm): a batten, a rail, a profile; wider parts of a bar-only material are still bars */
export const BAR_MAX_WIDTH_MM = 100
/** Solid wood thinner than this is a board (a drawer front), cut from a (glued) sheet when the material is sold both ways */
export const BAR_MIN_THICKNESS_MM = 20

export type Supply =
  /** bought ready, not sawn: an appliance placeholder, a bought part, origin "ready" */
  | { kind: 'ready' }
  /** made to measure after a site survey: listed with its planned size, ordered later */
  | { kind: 'survey' }
  /** cut by the supplier to its finished size; `fromStock`: the part's material is on hand (origin "stock"), so
   *  nothing of it is ordered: only the cutting is still to be done */
  | { kind: 'supplierCut'; supplier?: string; fromStock?: boolean; oneOff?: boolean }
  /** from a sheet, a bar, by the piece or by the m², bought or from stock on hand; `oneOff`: its form says the
   *  material cannot be bought again (StockForm.oneOff) */
  | { kind: 'sheet' | 'bar' | 'piece' | 'area'; form: StockForm; fromStock: boolean; oneOff?: boolean }

/** What a part is for this rule: its material, role, origin and its cut section (utils/cuttingDims) */
export interface SupplyPart {
  materialId: string
  role?: Board['role']
  origin?: PartOrigin
  /** the cut size's shorter face side and the sheet thickness, mm */
  width: number
  thickness: number
}

/** The stock forms of a material: as the project states them, else by its category; an unknown material as sheets */
export function stockFormsOf(materialId: string, material: Material | undefined, stock?: Project['materialStock']): readonly StockForm[] {
  const own = stock?.[materialId]
  if (own?.length) return own
  return material ? DEFAULT_STOCK[material.category] ?? [{ kind: 'sheet' }] : [{ kind: 'sheet' }]
}

/** Whether the project states the forms itself (the outputs say so: a size of its own, a supplier) */
export const statesStock = (materialId: string, stock?: Project['materialStock']): boolean => !!stock?.[materialId]?.length

const find = (forms: readonly StockForm[], kind: StockKind): StockForm | undefined => forms.find((f) => f.kind === kind)

/**
 * How one part is supplied. Not sawn (an appliance, a bought part, origin "ready") → ready; origin "survey" → survey;
 * origin "supplier", or a material cut by the supplier → its cut order. Else by the material's forms: on bars when it
 * comes as bars and the part is a bar (up to BAR_MAX_WIDTH_MM wide; solid wood also at least BAR_MIN_THICKNESS_MM thick,
 * as before) or the material has no sheets; from sheets when it comes as sheets; else by the piece or by the m².
 * Origin "stock": from stock on hand, not ordered — also of a material the supplier cuts (a slab, a pane or a profile
 * on hand): it stays a cut to the finished size, marked as from stock.
 */
export function partSupply(p: SupplyPart, material: Material | undefined, stock?: Project['materialStock']): Supply {
  if (p.role === 'appliance' || p.role === 'bought' || p.origin === 'ready') return { kind: 'ready' }
  if (p.origin === 'survey') return { kind: 'survey' }
  const forms = stockFormsOf(p.materialId, material, stock)
  const cut = find(forms, 'supplierCut')
  // cannot be bought again (decision 0204): said by the form the part is supplied in, for a supplier's cut by any form
  const one = (f: StockForm | undefined): { oneOff?: boolean } => (f?.oneOff ? { oneOff: true } : {})
  const anyOne = forms.some((f) => f.oneOff) ? { oneOff: true } : {}
  if (p.origin === 'supplier') return { kind: 'supplierCut', ...(supplierOf(forms) ? { supplier: supplierOf(forms) } : {}), ...anyOne }
  const fromStock = p.origin === 'stock'
  const bar = find(forms, 'bar'), sheet = find(forms, 'sheet')
  const barShaped = p.width <= BAR_MAX_WIDTH_MM && (material?.category !== 'solid_wood' || p.thickness >= BAR_MIN_THICKNESS_MM)
  if (bar && (barShaped || !sheet)) return { kind: 'bar', form: bar, fromStock, ...one(bar) }
  if (sheet) return { kind: 'sheet', form: sheet, fromStock, ...one(sheet) }
  const piece = find(forms, 'piece'), area = find(forms, 'area')
  if (piece) return { kind: 'piece', form: piece, fromStock, ...one(piece) }
  if (area) return { kind: 'area', form: area, fromStock, ...one(area) }
  return { kind: 'supplierCut', ...(cut?.supplier ? { supplier: cut.supplier } : {}), ...(fromStock ? { fromStock: true } : {}), ...anyOne }
}

/** The supplier a material's forms name: the cut form's, else the first named */
const supplierOf = (forms: readonly StockForm[]): string | undefined => find(forms, 'supplierCut')?.supplier ?? forms.find((f) => f.supplier)?.supplier

/** The supply of a board, with its cut section (utils/cuttingDims cuttingDims: the shorter face side as sawn) */
export function boardSupply(b: Board, dims: { width: number; thickness: number }, customMaterials?: Material[], stock?: Project['materialStock']): Supply {
  return partSupply({ materialId: b.materialId, role: b.role, origin: b.origin, width: dims.width, thickness: dims.thickness }, getMaterialById(b.materialId, customMaterials), stock)
}

/** The largest stock size a form may give, mm (100 m, as a part's size: utils/validateProject MAX_MM) */
export const MAX_STOCK_MM = 100_000

export const isStockKind = (v: unknown): v is StockKind => STOCK_KINDS.includes(v as StockKind)
export const isPartOrigin = (v: unknown): v is PartOrigin => PART_ORIGINS.includes(v as PartOrigin)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isSize = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_STOCK_MM
/** The largest planing allowance on a section, and in length per piece, mm */
export const MAX_ALLOWANCE_MM = 100
export const MAX_LENGTH_ALLOWANCE_MM = 1000
const isAllowance = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max

/**
 * One stock form as a file or the store gives it: a known kind (else dropped); a length and a width above 0 (only a
 * sheet has a width, only a sheet and a bar a length); a planing allowance (a bar: on the section; a sheet: on the
 * thickness, decision 0205; up to MAX_ALLOWANCE_MM) and an allowance per piece (a bar: in length; a sheet: in length
 * and width; up to MAX_LENGTH_ALLOWANCE_MM), only on a bar and a sheet; a supplier one line; one-off only as true. Unknown fields stay. The
 * one rule for loading and the store (setMaterialStock).
 */
export function cleanStockForm(v: unknown): StockForm[] {
  if (!isRecord(v) || !isStockKind(v.kind)) return []
  const { kind, lengthMm, widthMm, supplier, allowanceMm, lengthAllowanceMm, oneOff, ...rest } = v
  const name = cleanName(supplier, '')
  return [{
    ...rest,
    kind,
    ...((kind === 'sheet' || kind === 'bar') && isSize(lengthMm) ? { lengthMm } : {}),
    ...(kind === 'sheet' && isSize(widthMm) ? { widthMm } : {}),
    ...((kind === 'bar' || kind === 'sheet') && isAllowance(allowanceMm, MAX_ALLOWANCE_MM) ? { allowanceMm } : {}),
    ...((kind === 'bar' || kind === 'sheet') && isAllowance(lengthAllowanceMm, MAX_LENGTH_ALLOWANCE_MM) ? { lengthAllowanceMm } : {}),
    ...(name ? { supplier: name } : {}),
    ...(oneOff === true ? { oneOff: true } : {})
  }]
}

/** Project.materialStock from a file: per material id its usable forms (at most 10); a material without any is dropped */
export function cleanMaterialStock(v: unknown): Project['materialStock'] {
  if (!isRecord(v)) return undefined
  const out: Record<string, StockForm[]> = {}
  for (const [id, forms] of Object.entries(v)) {
    if (!id || !Array.isArray(forms)) continue
    const kept = forms.flatMap(cleanStockForm).slice(0, 10)
    if (kept.length) out[id] = kept
  }
  return Object.keys(out).length ? out : undefined
}

// ── stock on hand as quantities (decision 0203) ─────────────────────────────

/** What a quantity on hand is of: a kind, a material and a thickness (bars: a finished section) */
export type StockId = Omit<StockOnHand, 'qty'>

/** The one name of what a quantity on hand is of: the key of the order list's line it is set against
 *  ("sheet:birke:18", "bar:fichte:45:45", "area:kork:4"), so a quantity and its line cannot drift apart */
export const stockKey = (e: StockId): string =>
  e.kind === 'bar' ? `bar:${e.materialId}:${e.widthMm ?? 0}:${e.thicknessMm}` : `${e.kind}:${e.materialId}:${e.thicknessMm}`

/** The largest quantity on hand a file may state, and how many entries */
export const MAX_ON_HAND = 100_000
export const MAX_ON_HAND_ENTRIES = 200

/**
 * Project.stockOnHand from a file or the store: per entry a known kind, a material id, a thickness above 0, for bars
 * the section's width, and a quantity above 0 — whole for sheets and bars (half a sheet is an offcut: the part cut from
 * it says where it comes from, Board.origin). A second entry for the same thing is dropped: the first holds. Unknown
 * fields stay. The one rule for loading and the store (setStockOnHand).
 */
export function cleanStockOnHand(v: unknown): StockOnHand[] | undefined {
  if (!Array.isArray(v)) return undefined
  const seen = new Set<string>()
  const out: StockOnHand[] = []
  for (const e of v) {
    if (!isRecord(e) || !STOCK_ON_HAND_KINDS.includes(e.kind as StockOnHand['kind'])) continue
    const { kind, materialId, thicknessMm, widthMm, qty, ...rest } = e
    if (typeof materialId !== 'string' || !materialId || !isSize(thicknessMm)) continue
    if (kind === 'bar' && !isSize(widthMm)) continue
    if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0 || qty > MAX_ON_HAND) continue
    if (kind !== 'area' && !Number.isInteger(qty)) continue
    const entry: StockOnHand = { ...rest, kind: kind as StockOnHand['kind'], materialId, thicknessMm, ...(kind === 'bar' ? { widthMm: widthMm as number } : {}), qty }
    if (seen.has(stockKey(entry)) || out.length >= MAX_ON_HAND_ENTRIES) continue
    seen.add(stockKey(entry))
    out.push(entry)
  }
  return out.length ? out : undefined
}
