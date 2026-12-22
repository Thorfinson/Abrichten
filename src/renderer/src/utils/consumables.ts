import type { Board, ConsumableSettings, FastenerType, Joint, MaterialCategory, Project, SurfaceFinishKind } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { activeAssemblies, countingJoints } from './activeParts'
import { boardFace } from './boardFace'
import { isSawn } from './cuttingDims'
import { boardBox } from './snap'
import { squareToRoom } from './machiningFace'
import { onePartOf, withinOnePart } from './supplyUnits'
import { finishOf, GLUED_JOINTS } from './surfaceFinish'
import type { RoomAxis } from './cutoutPlace'

/**
 * Consumables estimated from the model for the order list (decision 0155): wood glue by the area of the glued joints
 * that count whose two parts are both wood-based (WOOD_BASED) — a glued joint of stone, tile, glass or metal takes
 * another adhesive, which is not estimated and named as not in the list (gluedOtherwise) —, oil, wax, lacquer, paint and sealer by the area of the finished parts and the coats, edge sealant by the
 * sealed edges, silicone by the length of the bed joints, and screws and nails by the box. Every rate is a guide value
 * unless the project states its own (Project.consumables); each line says what it is estimated from and whether a guide
 * value was used, and none carries a price. An estimate, never an exact need: waste, a second glue face, a primer or a
 * bead along the wall are not in the model.
 */

/** The guide values (decision 0155): PVAc wood glue spread on one face about 150 g/m²; an oil or lacquer about 50 ml per
 *  m² and coat, two coats; a bead of silicone of about 5 mm about 20 ml per m; screws in boxes of 200. Said as guide values. */
export const CONSUMABLE_GUIDE: Required<ConsumableSettings> = Object.freeze({
  glueKgPerSqm: 0.15, finishLPerSqm: 0.05, finishCoats: 2, beadMlPerM: 20, piecesPerBox: 200
})
/** Bounds of each setting */
export const CONSUMABLE_BOUNDS: Readonly<Record<keyof ConsumableSettings, readonly [number, number]>> = Object.freeze({
  glueKgPerSqm: [0.001, 10], finishLPerSqm: [0.001, 10], finishCoats: [1, 20], beadMlPerM: [0.1, 1000], piecesPerBox: [1, 100_000]
})
/** A silicone or sealant cartridge, ml */
export const CARTRIDGE_ML = 310
/** The fasteners bought by the box */
export const BOXED: ReadonlySet<FastenerType> = new Set<FastenerType>(['wood_screw', 'confirmat', 'pocket_screw', 'nail'])
/** The finishes that are bought and applied (a film face, melamine or a raw part need nothing) */
export const APPLIED_FINISHES: readonly SurfaceFinishKind[] = ['oiled', 'waxed', 'lacquered', 'painted', 'sealed']

/** The materials wood glue holds on: solid wood and wood-based panels. Stone, glass and metal take an adhesive of their own. */
export const WOOD_BASED: ReadonlySet<MaterialCategory> = new Set<MaterialCategory>(['solid_wood', 'panel'])

type GlueProject = Pick<Project, 'assemblies'> & Partial<Pick<Project, 'customMaterials' | 'materialStock'>>

/** The glued joints that count with both their parts, and whether wood glue holds them: both parts wood-based. A
 *  material that is not known is not known to be wood: no wood glue is counted for it. Between the plates that
 *  are one part to order nothing is glued (utils/supplyUnits withinOnePart); those of a piece that is sawn plate by plate are. */
function gluedJoints(project: GlueProject): { joint: Joint; a: Board; b: Board; wood: boolean }[] {
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  const wood = (b: Board): boolean => { const m = getMaterialById(b.materialId, project.customMaterials); return !!m && WOOD_BASED.has(m.category) }
  const one = onePartOf(project)
  return countingJoints(project.assemblies).flatMap((joint) => {
    if (!GLUED_JOINTS.has(joint.type)) return []
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    return a && b && !withinOnePart(joint, one) ? [{ joint, a, b, wood: wood(a) && wood(b) }] : []
  })
}

/** How many glued joints that count are bonded otherwise than with wood glue (a part of stone, tile, glass or metal,
 *  or of a material not known): their adhesive is not estimated, and the order list names it as not in the list */
export const gluedOtherwise = (project: GlueProject): number => gluedJoints(project).filter((j) => !j.wood).length

export type ConsumableKind = 'glue' | 'finish' | 'edgeSealant' | 'silicone'
export type ConsumableUnit = 'kg' | 'l' | 'cartridge'

export interface Consumable {
  kind: ConsumableKind
  /** a finish: which */
  finish?: SurfaceFinishKind
  /** what it is estimated from: m² of glued contact or finished surface, m of sealed edge or bead */
  basis: number
  basisUnit: 'sqm' | 'm'
  /** how many joints or parts it is estimated from */
  count: number
  /** the need before rounding up, in `unit` */
  amount: number
  unit: ConsumableUnit
  /** the rate taken, per basis unit (kg/m², l/m² per coat, ml/m), and the coats of a finish */
  rate: number
  coats?: number
  /** a guide value was taken (the project states none of its own) */
  guide: boolean
  /** joints whose glued area cannot be told (a part turned at an angle, parts that do not touch) */
  notEstimated?: number
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Project.consumables from a file or the store: each value a number within its bounds, else dropped; none: dropped. Unknown fields stay. */
export function cleanConsumables(v: unknown): ConsumableSettings | undefined {
  if (!isRecord(v)) return undefined
  const out: Record<string, unknown> = { ...v }
  for (const [key, [lo, hi]] of Object.entries(CONSUMABLE_BOUNDS)) {
    const x = v[key]
    if (!(typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi)) delete out[key]
  }
  if (typeof out.finishCoats === 'number') out.finishCoats = Math.round(out.finishCoats)
  if (typeof out.piecesPerBox === 'number') out.piecesPerBox = Math.round(out.piecesPerBox)
  return Object.keys(out).length ? out as ConsumableSettings : undefined
}

/** The settings as used: the project's own, else the guide value, with which ones are guide values */
export function consumableRates(project: Pick<Project, 'consumables'>): { rates: Required<ConsumableSettings>; guide: Record<keyof ConsumableSettings, boolean> } {
  const own = project.consumables ?? {}
  const keys = Object.keys(CONSUMABLE_GUIDE) as (keyof ConsumableSettings)[]
  const rates = Object.fromEntries(keys.map((k) => [k, own[k] ?? CONSUMABLE_GUIDE[k]])) as Required<ConsumableSettings>
  const guide = Object.fromEntries(keys.map((k) => [k, own[k] === undefined])) as Record<keyof ConsumableSettings, boolean>
  return { rates, guide }
}

const AXES: RoomAxis[] = ['x', 'y', 'z']

/** The area two parts touch on, m², or null when it cannot be told (turned at an angle, not touching) */
function contactAreaSqm(a: Parameters<typeof boardBox>[0], b: Parameters<typeof boardBox>[0]): number | null {
  if (!squareToRoom(a) || !squareToRoom(b)) return null
  const A = boardBox(a), B = boardBox(b)
  const o = AXES.map((k) => Math.min(A.max[k], B.max[k]) - Math.max(A.min[k], B.min[k]))
  const normal = o.indexOf(Math.min(...o))
  if (o[normal] < -0.5) return null
  const sides = o.filter((_, i) => i !== normal)
  if (sides.some((s) => s <= 0.5)) return null
  return (sides[0] * sides[1]) / 1e6
}

const up = (v: number, step: number): number => Math.ceil(v / step - 1e-9) * step
const round = (v: number, digits = 4): number => Math.round(v * 10 ** digits) / 10 ** digits

/** The consumables of the parts and joints that count, estimated (see above); none: an empty list */
export function consumables(project: Pick<Project, 'assemblies' | 'roleFinishes' | 'consumables'> & Partial<Pick<Project, 'customMaterials' | 'materialStock'>>): Consumable[] {
  const { rates, guide } = consumableRates(project)
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b) => [b.id, b]))
  const joints = countingJoints(project.assemblies)
  const out: Consumable[] = []

  // wood glue: the contact area of every glued joint of two wood-based parts (one face spread); what is bonded
  // otherwise takes no wood glue and is not counted here (gluedOtherwise)
  let glued = 0, gluedCount = 0, gluedUnknown = 0
  for (const { a, b, wood } of gluedJoints(project)) {
    if (!wood) continue
    const area = contactAreaSqm(a, b)
    if (area === null) { gluedUnknown++; continue }
    glued += area
    gluedCount++
  }
  if (gluedCount > 0 || gluedUnknown > 0) {
    const amount = glued * rates.glueKgPerSqm
    out.push({ kind: 'glue', basis: round(glued), basisUnit: 'sqm', count: gluedCount, amount: round(amount), unit: 'kg', rate: rates.glueKgPerSqm, guide: guide.glueKgPerSqm,
      ...(gluedUnknown ? { notEstimated: gluedUnknown } : {}) })
  }

  // finishes applied: both faces and the edges of every sawn part with that finish, its own or its role's
  const finished = new Map<SurfaceFinishKind, { area: number; count: number }>()
  let edges = 0, edgeArea = 0, edgeCount = 0
  for (const b of boards.values()) {
    if (!isSawn(b)) continue
    const f = finishOf(b, project.roleFinishes)
    if (!f) continue
    const face = boardFace(b)
    const faces = (2 * face.u * face.v) / 1e6, rim = (2 * face.thickness * (face.u + face.v)) / 1e6
    if (APPLIED_FINISHES.includes(f.kind)) {
      const e = finished.get(f.kind) ?? { area: 0, count: 0 }
      finished.set(f.kind, { area: e.area + faces + rim, count: e.count + 1 })
    } else if (f.sealedEdges) {
      // the faces come finished (a film face, melamine): only the cut edges are sealed
      edges += (2 * (face.u + face.v)) / 1000
      edgeArea += rim
      edgeCount++
    }
  }
  for (const kind of APPLIED_FINISHES) {
    const e = finished.get(kind)
    if (!e) continue
    out.push({ kind: 'finish', finish: kind, basis: round(e.area), basisUnit: 'sqm', count: e.count, amount: round(e.area * rates.finishLPerSqm * rates.finishCoats),
      unit: 'l', rate: rates.finishLPerSqm, coats: rates.finishCoats, guide: guide.finishLPerSqm || guide.finishCoats })
  }
  if (edgeCount > 0) {
    out.push({ kind: 'edgeSealant', basis: round(edges), basisUnit: 'm', count: edgeCount, amount: round(edgeArea * rates.finishLPerSqm * rates.finishCoats),
      unit: 'l', rate: rates.finishLPerSqm, coats: rates.finishCoats, guide: guide.finishLPerSqm || guide.finishCoats })
  }

  // silicone: a bead along every elastic bed (a stone top on a silicone bed), as long as the contact runs
  let bead = 0, beds = 0, bedsUnknown = 0
  for (const j of joints) {
    if (j.type !== 'bed') continue
    const a = boards.get(j.boardA), b = boards.get(j.boardB)
    if (!a || !b) continue
    if (!squareToRoom(a) || !squareToRoom(b)) { bedsUnknown++; continue }
    const A = boardBox(a), B = boardBox(b)
    const o = AXES.map((k) => Math.min(A.max[k], B.max[k]) - Math.max(A.min[k], B.min[k]))
    const normal = o.indexOf(Math.min(...o))
    const along = Math.max(...o.filter((_, i) => i !== normal))
    if (o[normal] < -0.5 || along <= 0.5) { bedsUnknown++; continue }
    bead += along / 1000
    beds++
  }
  if (beds > 0 || bedsUnknown > 0) {
    out.push({ kind: 'silicone', basis: round(bead), basisUnit: 'm', count: beds, amount: round((bead * rates.beadMlPerM) / CARTRIDGE_ML), unit: 'cartridge',
      rate: rates.beadMlPerM, guide: guide.beadMlPerM, ...(bedsUnknown ? { notEstimated: bedsUnknown } : {}) })
  }
  return out
}

/** What to order of a consumable: glue to the next 0.1 kg, a finish or sealant to the next 0.1 l, whole cartridges */
export const consumableQty = (c: Consumable): number => (c.unit === 'cartridge' ? Math.max(c.amount > 0 ? 1 : 0, up(c.amount, 1)) : round(up(c.amount, 0.1), 1))

/** Screws and nails of one kind and size by the box: `pieces` in boxes of the project's size or the guide value */
export function boxesOf(type: FastenerType, pieces: number, project: Pick<Project, 'consumables'>): { per: number; count: number; guide: boolean } | undefined {
  if (!BOXED.has(type) || pieces <= 0) return undefined
  const { rates, guide } = consumableRates(project)
  return { per: rates.piecesPerBox, count: Math.ceil(pieces / rates.piecesPerBox - 1e-9), guide: guide.piecesPerBox }
}

type T = (key: string, values?: Record<string, unknown>) => string

/** A consumable in words: "Holzleim für 0,82 m² Leimfläche (6 Verbindungen) × 0,15 kg/m² (Richtwert)" */
export function consumableText(c: Consumable, t: T, lang: string): string {
  const n = (v: number, d = 2): string => v.toLocaleString(lang, { maximumFractionDigits: d })
  const what = c.kind === 'finish' ? t(`modelling.consumable.finish_${c.finish}`) : t(`modelling.consumable.${c.kind}`)
  const basis = t(`modelling.consumable.basis_${c.kind}`, { basis: n(c.basis), count: c.count })
  const rate = c.kind === 'glue' ? t('modelling.consumable.rateGlue', { rate: n(c.rate, 3) })
    : c.kind === 'silicone' ? t('modelling.consumable.rateBead', { rate: n(c.rate, 1), cartridge: CARTRIDGE_ML })
      : t('modelling.consumable.rateFinish', { rate: n(c.rate, 3), coats: c.coats ?? 1 })
  return `${what} ${basis} × ${rate}${c.guide ? ` (${t('modelling.consumable.guide')})` : ''}${c.notEstimated ? `; ${t('modelling.consumable.notEstimated', { count: c.notEstimated })}` : ''}`
}
