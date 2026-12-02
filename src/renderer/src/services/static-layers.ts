/*
 * The layers of a build-up (decision 0306): a stone top on a bed on cork on a fibre cement board screwed to battens.
 *  - A layer of a layer bends with the board that spans: the stiffness of every layer lying on a board, and on what lies on
 *    it, goes into that board's plate (flattenLayers), so the board that bends carries the stone's stiffness, and the stone
 *    and every board between take their share of its curvature (services/static-fe layerField).
 *  - A part that lies on the parts below over its whole face (BEDDED_SHARE of it) is pressed, not bent: on rigid supports
 *    under all of it a load goes straight through it, and the bending its own plate model reads there is the grid's, not
 *    the part's (a few newtons near the corner of 3 mm of cork read as its whole bending strength). It is rated by the
 *    pressure on its face against its compressive strength (bearingResult); where it bends with a board under it as a
 *    layer, that bending is rated as before.
 */
import type { EnteringLoad, Rect, StaticBox, StaticField } from './static-fe'
import type { BoardStatic } from './static-sim'
import type { Material } from '../types/furniture'
import { rateMember } from './static-calc'
import { timberValues } from '../data/materials'

/** A part that lies on the parts below over this share of its face (its cutouts left out) is bedded: pressed, not bent */
export const BEDDED_SHARE = 0.95
const TOL = 0.5

const area = (r: Rect): number => Math.max(0, r.x1 - r.x0) * Math.max(0, r.z1 - r.z0)
const clip = (r: Rect, b: Rect | StaticBox): Rect | null => {
  const out = { x0: Math.max(r.x0, b.x0), x1: Math.min(r.x1, b.x1), z0: Math.max(r.z0, b.z0), z1: Math.min(r.z1, b.z1) }
  return out.x1 > out.x0 && out.z1 > out.z0 ? out : null
}

/** The area of what `cover` covers of `within`, less what `holes` take out (exact: over the grid of all their edges) */
export function coveredArea(within: Rect, cover: Rect[], holes: Rect[] = []): number {
  const parts = cover.flatMap((r) => { const c = clip(r, within); return c ? [c] : [] })
  if (!parts.length) return 0
  const xs = [...new Set([within.x0, within.x1, ...parts.flatMap((r) => [r.x0, r.x1]), ...holes.flatMap((r) => [r.x0, r.x1])])].filter((x) => x >= within.x0 && x <= within.x1).sort((p, q) => p - q)
  const zs = [...new Set([within.z0, within.z1, ...parts.flatMap((r) => [r.z0, r.z1]), ...holes.flatMap((r) => [r.z0, r.z1])])].filter((z) => z >= within.z0 && z <= within.z1).sort((p, q) => p - q)
  const inside = (r: Rect, x: number, z: number): boolean => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1
  let sum = 0
  for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < zs.length; k++) {
    const x = (xs[i] + xs[i + 1]) / 2, z = (zs[k] + zs[k + 1]) / 2
    if (parts.some((r) => inside(r, x, z)) && !holes.some((r) => inside(r, x, z))) sum += (xs[i + 1] - xs[i]) * (zs[k + 1] - zs[k])
  }
  return sum
}

/** What flattenLayers reads and changes of a part (services/static-sim Member) */
interface LayerHost { index: number; box: StaticBox; layers: { index: number; rect: Rect }[] }

/**
 * A layer of a layer bends with the board under both (decision 0306, S43): the layers lying on a part that is itself a
 * layer of a board go to that board, over what of them lies over it, down to the board that is no layer. Before, only the
 * board directly under a stone top had its stiffness; a board spanning under a thin layer under the stone bent alone.
 */
export function flattenLayers(members: LayerHost[]): void {
  const hostOf = new Map<number, number>()
  for (const g of members) for (const l of g.layers) hostOf.set(l.index, g.index)
  // from the bottom: a part whose host is no layer takes the layers of its layers, then theirs
  const bottom = (i: number): number => { let h = i, guard = 0; while (hostOf.has(h) && guard++ < members.length) h = hostOf.get(h)!; return h }
  const moved = new Map<number, { index: number; rect: Rect }[]>()
  for (const g of members) {
    if (!hostOf.has(g.index)) continue
    const to = members[bottom(g.index)]
    for (const l of g.layers) {
      const rect = clip(l.rect, to.box)
      if (rect) moved.set(to.index, [...(moved.get(to.index) ?? []), { index: l.index, rect }])
    }
  }
  for (const g of members) if (hostOf.has(g.index)) g.layers = []
  for (const [i, layers] of moved) members[i].layers = [...members[i].layers, ...layers]
}

/**
 * The parts a lying part lies on over its whole face (BEDDED_SHARE of it, its own cutouts and those of the parts under it
 * left out), or null: its resting contacts and the joints at its underside. `cutsOf`: the cutouts of a part under it.
 */
export function beddedOn(
  box: StaticBox, supports: { kind: string; by: number; rect: Rect; y0: number; y1: number; pins?: unknown }[],
  ownCuts: Rect[], cutsOf: (by: number) => Rect[]
): number[] | null {
  const under = supports.filter((s) => s.by >= 0 && !s.pins && (s.kind === 'below' || (s.kind === 'joint' && Math.abs(s.y0 - box.y0) <= TOL && Math.abs(s.y1 - box.y0) <= TOL)))
  if (!under.length) return null
  const face = { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1 }
  const whole = coveredArea(face, [face], ownCuts)
  if (!(whole > 0)) return null
  // what each part under it covers, less its own holes
  const covered = coveredArea(face, under.map((s) => s.rect), [...ownCuts, ...under.flatMap((s) => cutsOf(s.by))])
  return covered >= BEDDED_SHARE * whole ? [...new Set(under.map((s) => s.by))].sort((p, q) => p - q) : null
}

/**
 * The compressive strength a part pressed on its face is held against, long-term: across the grain for solid wood, that of
 * its class of EN 338 or the safe side of the table (data/materials timberValues, decision 0399), as in services/static-fe
 */
export function bearingStrength(m: { category: string; compressiveStrength?: number }): number | undefined {
  const fc = m.compressiveStrength
  if (!(typeof fc === 'number' && fc > 0)) return undefined
  const wood = m as Partial<Material> & { compressiveStrength: number }
  return m.category === 'solid_wood' ? timberValues({ ...wood, bendingStrength: wood.bendingStrength ?? fc } as Material).compressionAcross : fc
}

/**
 * A bedded part's result (decision 0306): its own plate rating replaced by the pressure on its face. Per node, the pressure
 * of each part resting on it over the region it rests in (all it hands there over that region's area), of what is placed
 * on it over its patch, and of its own weight and payload over its face; against `strength` (bearingStrength; missing: the
 * pressure is not checked, the part "not checked"). Its sag stays its plate's (it follows what it lies on). `on`: the ids
 * of the parts it lies on.
 */
export function bearingResult(
  r: BoardStatic, received: EnteringLoad[], own: { selfN: number; payloadN: number; placed: { rect: Rect; F: number }[] },
  ownCuts: Rect[], strength: number | undefined, on: string[]
): BoardStatic {
  const f: StaticField = r.field
  const face = { x0: r.box.x0, x1: r.box.x1, z0: r.box.z0, z1: r.box.z1 }
  const faceArea = coveredArea(face, [face], ownCuts)
  const base = faceArea > 0 ? (own.selfN + own.payloadN) / faceArea : 0
  // per part resting on it: what it hands down over the region it rests in, counted once however many pieces
  const byGiver = new Map<string, { F: number; regions: Map<string, Rect> }>()
  for (const l of received) {
    const region = l.contact && area(l.contact) > 0 ? l.contact : l.rect
    const c = clip(region, face)
    if (!c) continue
    const g = byGiver.get(l.from) ?? { F: 0, regions: new Map<string, Rect>() }
    g.F += l.F
    g.regions.set(`${c.x0}|${c.x1}|${c.z0}|${c.z1}`, c)
    byGiver.set(l.from, g)
  }
  const pressures = [...byGiver.values()].flatMap((g) => {
    const rects = [...g.regions.values()]
    const a = coveredArea(face, rects)
    return a > 0 && g.F > 0 ? [{ p: g.F / a, rects }] : []
  })
  const placed = own.placed.flatMap((p) => { const c = clip(p.rect, face); return c && area(c) > 0 ? [{ p: p.F / area(c), rects: [c] }] : [] })
  const na = f.axes[1] === 'z' ? f.a.length : 0
  const u = new Float32Array(f.u.length)
  let pressure = 0, uNode = 0
  const on1 = (rect: Rect, x: number, z: number): boolean => x >= rect.x0 - TOL && x <= rect.x1 + TOL && z >= rect.z0 - TOL && z <= rect.z1 + TOL
  for (let n = 0; n < u.length && na > 0; n++) {
    const x = f.a[n % na], z = f.b[Math.floor(n / na)]
    const p = base + [...pressures, ...placed].reduce((s, q) => s + (q.rects.some((rect) => on1(rect, x, z)) ? q.p : 0), 0)
    if (p > pressure) { pressure = p; uNode = n }
    u[n] = strength ? p / strength : 0
  }
  const point = { x: f.a[uNode % (na || 1)] ?? r.maxAt.x, y: r.box.y1, z: f.b[Math.floor(uNode / (na || 1))] ?? r.maxAt.z }
  const bearing = { pressure, ...(strength ? { strength } : {}), on }
  if (!strength) {
    return { ...r, status: 'notChecked', notChecked: { reason: 'bearing', pressure }, field: { ...f, u }, uMax: 0, maxAt: point, minThicknessMm: null, bearing }
  }
  const uMax = pressure / strength
  const ratio = r.sagMax / r.deflectionCritical
  const status = rateMember(uMax, ratio, r.gammaM, { warning: r.deflectionLimit, critical: r.deflectionCritical })
  return {
    ...r, status, field: { ...f, u }, uMax, governing: 'stress', maxAt: point,
    maxLocal: { a: point.x - r.box.x0, b: point.z - r.box.z0 },
    // a thicker part is pressed as much: thicker does not help
    minThicknessMm: status === 'ok' ? null : Infinity,
    bearing
  }
}

/** What stoneCarriers reads of a part (services/static-sim Member) */
interface StoneMember {
  index: number
  raw: { role?: string }
  body: boolean
  lying: boolean
  box: StaticBox
  material?: { category: string }
  supports: { by: number }[]
}

/** A part whose sag cracks a stone top: a stone part that is no appliance (a ceramic sink does not crack from its supports' sag) */
export const stoneTop = (m: Pick<StoneMember, 'raw' | 'body' | 'material'>): boolean =>
  m.material?.category === 'stone' && m.raw.role !== 'appliance' && !m.body

/**
 * The parts the stone limit goes down to (decision 0308): every part a stone top rests or hangs on, and on down through
 * each part that spans (a board, a batten on edge: lying, or standing at least twice as long as it is high), to the first
 * that stands (a post, a side panel, a partition: standing and at least half as high as it is long), which carries the
 * limit itself and passes it no further: what sags under the stone, at any level of its build-up, cracks it.
 */
export function stoneCarriers(members: StoneMember[]): Set<number> {
  const stands = (m: StoneMember): boolean => !m.lying && m.box.y1 - m.box.y0 >= 0.5 * Math.max(m.box.x1 - m.box.x0, m.box.z1 - m.box.z0)
  const out = new Set<number>()
  const queue = members.filter(stoneTop)
  for (let head = 0; head < queue.length; head++) {
    const m = queue[head]
    if (stands(m) && !stoneTop(m)) continue
    for (const s of m.supports) if (s.by >= 0 && !out.has(s.by)) { out.add(s.by); queue.push(members[s.by]) }
  }
  return out
}
