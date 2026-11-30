import type { Project, WorkshopSettings } from '../types/furniture'
import type { BarSettings } from './barCutting'
import type { NestingSettings } from './nestingDocument'
import { formatNumber } from './units'

/**
 * The workshop's settings (decision 0265): the sheet the sheet layout lays the parts out on (size, kerf, rotation,
 * grain) and the stock bars of the bar plan (length, kerf, trim at each end). One set, kept in the project
 * (Project.workshopSettings), edited where each half is read — the sheet in the sheet layout, the bars in the bar plan
 * (decision 0383) — and read by every output that lays out sheets or bars: the sheet layout, the bar plan, the order
 * list, the workshop binder and a script's documents
 * (utils/documentSet). A project without them takes the start values, so an older file lays out as before. A material's
 * own sheet size or bar length (Project.materialStock, decision 0134) still comes first.
 */

/** The start values: what every panel started with before the settings were kept in the project. The one place of
 *  them: the bar plan's DEFAULT_BAR_SETTINGS and the order list's DEFAULT_ORDER_SETTINGS are made from them. */
export const WORKSHOP_DEFAULTS: Readonly<Required<WorkshopSettings>> = Object.freeze({
  sheetWidthMm: 2800, sheetHeightMm: 2070, sheetKerfMm: 3, allowRotation: false, sheetGrain: 'width',
  barStockMm: 4000, barKerfMm: 5, barTrimMm: 10
})

/** The number fields, with their bounds in mm (`above`: the lower bound itself is not allowed) */
export const WORKSHOP_NUMBERS = ['sheetWidthMm', 'sheetHeightMm', 'sheetKerfMm', 'barStockMm', 'barKerfMm', 'barTrimMm'] as const
export type WorkshopNumber = (typeof WORKSHOP_NUMBERS)[number]
export const WORKSHOP_BOUNDS: Readonly<Record<WorkshopNumber, { min: number; max: number; above?: boolean }>> = Object.freeze({
  sheetWidthMm: { min: 0, max: 10_000, above: true },
  sheetHeightMm: { min: 0, max: 10_000, above: true },
  sheetKerfMm: { min: 0, max: 20 },
  barStockMm: { min: 0, max: 20_000, above: true },
  barKerfMm: { min: 0, max: 20 },
  barTrimMm: { min: 0, max: 500 }
})

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A number within the bounds of its field */
export function workshopNumberOk(key: WorkshopNumber, v: unknown): v is number {
  const b = WORKSHOP_BOUNDS[key]
  return typeof v === 'number' && Number.isFinite(v) && (b.above ? v > b.min : v >= b.min) && v <= b.max
}

/**
 * The settings from a file, a script or the store: each value of the right kind and within its bounds, else that one is
 * dropped (the load report says so); none left: the whole is dropped. Unknown fields stay.
 */
export function cleanWorkshopSettings(v: unknown): WorkshopSettings | undefined {
  if (!isRecord(v)) return undefined
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v)) {
    if ((WORKSHOP_NUMBERS as readonly string[]).includes(k)) { if (workshopNumberOk(k as WorkshopNumber, x)) out[k] = x }
    else if (k === 'allowRotation') { if (typeof x === 'boolean') out[k] = x }
    else if (k === 'sheetGrain') { if (x === 'width' || x === 'height') out[k] = x }
    else out[k] = x
  }
  return Object.keys(out).length ? out as WorkshopSettings : undefined
}

/** Every setting, a missing one at its start value */
export const resolvedWorkshop = (s: WorkshopSettings | undefined): Required<WorkshopSettings> => {
  const clean = cleanWorkshopSettings(s) ?? {}
  return {
    sheetWidthMm: clean.sheetWidthMm ?? WORKSHOP_DEFAULTS.sheetWidthMm, sheetHeightMm: clean.sheetHeightMm ?? WORKSHOP_DEFAULTS.sheetHeightMm,
    sheetKerfMm: clean.sheetKerfMm ?? WORKSHOP_DEFAULTS.sheetKerfMm, allowRotation: clean.allowRotation ?? WORKSHOP_DEFAULTS.allowRotation,
    sheetGrain: clean.sheetGrain ?? WORKSHOP_DEFAULTS.sheetGrain, barStockMm: clean.barStockMm ?? WORKSHOP_DEFAULTS.barStockMm,
    barKerfMm: clean.barKerfMm ?? WORKSHOP_DEFAULTS.barKerfMm, barTrimMm: clean.barTrimMm ?? WORKSHOP_DEFAULTS.barTrimMm
  }
}

/** What the store keeps: the settings cleaned, with every value at its start value left out (absent is the start value),
 *  unknown fields kept; nothing left: none */
export function storedWorkshopSettings(s: WorkshopSettings | null | undefined): WorkshopSettings | undefined {
  const clean = cleanWorkshopSettings(s)
  if (!clean) return undefined
  const out = Object.fromEntries(Object.entries(clean).filter(([k, v]) => !(k in WORKSHOP_DEFAULTS) || WORKSHOP_DEFAULTS[k as keyof WorkshopSettings] !== v))
  return Object.keys(out).length ? out as WorkshopSettings : undefined
}

/** The settings of a project differ from the start values in something an output reads (what a release then holds) */
export function workshopDiffers(s: WorkshopSettings | undefined): boolean {
  const r = resolvedWorkshop(s)
  return (Object.keys(WORKSHOP_DEFAULTS) as (keyof WorkshopSettings)[]).some((k) => r[k] !== WORKSHOP_DEFAULTS[k])
}

/** The sheet layout's and the bar plan's settings of a project, as their builders take them */
export function workshopOf(project: Partial<Pick<Project, 'workshopSettings'>>): { sheet: Required<NestingSettings>; bars: BarSettings } {
  const r = resolvedWorkshop(project.workshopSettings)
  return {
    sheet: { widthMm: r.sheetWidthMm, heightMm: r.sheetHeightMm, kerfMm: r.sheetKerfMm, allowRotation: r.allowRotation, grain: r.sheetGrain },
    bars: { stockMm: r.barStockMm, kerfMm: r.barKerfMm, trimMm: r.barTrimMm }
  }
}

type T = (key: string, options?: Record<string, unknown>) => string

/** "Platte 2800 × 2070 mm · Schnittfuge 3 mm" (with "90° drehbar" and the grain along the height when set) */
export function sheetSummary(s: WorkshopSettings | undefined, t: T, lang: string): string {
  const r = resolvedWorkshop(s)
  const n = (mm: number): string => formatNumber(mm, 'mm', lang)
  return [t('workshop.summary.sheet', { w: n(r.sheetWidthMm), h: n(r.sheetHeightMm) }), t('workshop.summary.kerf', { kerf: n(r.sheetKerfMm) }),
    ...(r.allowRotation ? [t('workshop.summary.rotation')] : []), ...(r.sheetGrain === 'height' ? [t('workshop.summary.grainHeight')] : [])].join(' · ')
}

/** "Stange 4000 mm · Schnittfuge 5 mm · je Ende 10 mm" */
export function barSummary(s: WorkshopSettings | undefined, t: T, lang: string): string {
  const r = resolvedWorkshop(s)
  const n = (mm: number): string => formatNumber(mm, 'mm', lang)
  return [t('workshop.summary.bar', { len: n(r.barStockMm) }), t('workshop.summary.kerf', { kerf: n(r.barKerfMm) }), t('workshop.summary.trim', { trim: n(r.barTrimMm) })].join(' · ')
}
