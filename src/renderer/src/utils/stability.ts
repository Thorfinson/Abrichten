import type { WallFixing } from '../types/furniture'
import type { BoardStatic, StaticBox } from '../services/static-sim'

/*
 * Stability at a glance (decision 0092): whether a free-standing piece tips. A piece is what holds together: parts
 * resting on each other, held by joints that hold, down to what stands on the floor. Its footprint is the extent of
 * what stands on the floor; its tipping edges are that extent's four sides (front, back, left, right, in the room's
 * axes: front is the largest z). Its weight acts at its centre of gravity, with every part's weight at the centre of
 * its box, empty (own weights) and loaded (with the payload and placed loads of the statics); the worse counts.
 *
 * Per direction the safety factor is the moment that holds the piece (its weight times the distance of its centre of
 * gravity inside the edge, plus what wall fixings hold against tipping that way, at their height) over the moment that
 * tips it (a vertical load at the piece's furthest point beyond the edge, and a horizontal push at worktop height).
 * Without an outside load nothing tips it, unless its centre of gravity lies outside the edge: then it tips on its own.
 *
 * Honest: a piece with parts that have no support, are not checked or of unknown weight, or are turned at an angle is
 * "uncertain" and never "ok"; a direction held by a wall fixing of unknown capacity is "held", not rated. Not checked:
 * tipping about a diagonal of an irregular footprint, sliding, open doors and drawers, dynamic loads, the floor.
 */

/** The outside load: a person leaning on the piece (values in kg and kg-force, the height in mm above the floor) */
export interface OutsideLoad {
  /** A vertical load at the piece's furthest point in the direction it tips, kg */
  verticalKg: number
  /** A horizontal push in the direction it tips, kg-force */
  horizontalKg: number
  /** The push's height above the floor, mm; the piece's top where it is lower */
  heightMm: number
}

/**
 * The defaults, stated:
 *  - 27.2 kg (60 lb) vertical: the weight of a child that the US safety standard for clothing storage units (16 CFR part
 *    1261, which makes ASTM F2057-23 mandatory) hangs on the door or drawer most likely to tip the unit (CPSC, "Clothing
 *    Storage Units" FAQ; Intertek insight bulletin 1350, 2023). An adult leaning on a worktop is not covered: enter more.
 *  - 4.5 kg-force (10 lbf, 44.5 N) horizontal: the force the same rule applies at the highest handhold.
 *  - 900 mm: a worktop height, an assumption.
 */
export const DEFAULT_OUTSIDE_LOAD: OutsideLoad = { verticalKg: 27.2, horizontalKg: 4.5, heightMm: 900 }

/**
 * A safety factor from this is "ok": EN 1990 (Table A1.2(A), static equilibrium EQU) takes a stabilising permanent action
 * at 0.9 and a destabilising variable action at 1.5, so the moments must keep 1.5 / 0.9 ≈ 1.67 apart. From 1 to here it is
 * "marginal"; below 1 it tips.
 */
export const STABILITY_REQUIRED = 1.5 / 0.9
const G = 9.81
/** Below this a centre of gravity counts as on the edge (float noise of the sums), mm */
const EDGE_EPS_MM = 1e-6

export type TipDirection = 'front' | 'back' | 'left' | 'right'
export const TIP_DIRECTIONS: readonly TipDirection[] = ['front', 'back', 'left', 'right']

/**
 * One direction of a piece:
 *  ok        it stands with the outside load, with the factor STABILITY_REQUIRED or more
 *  marginal  it stands, the factor is between 1 and STABILITY_REQUIRED
 *  tips      it tips with the outside load (factor below 1), or on its own (its centre of gravity outside the edge)
 *  held      a wall fixing whose capacity is not entered holds it this way, and without it the factor is too low: not rated
 *  uncertain it would be ok, but the piece has parts whose weight or support is not known (PieceStability.uncertain)
 */
export type TipStatus = 'ok' | 'marginal' | 'tips' | 'held' | 'uncertain'

export interface TipResult {
  dir: TipDirection
  /** The tipping edge: the footprint's side that way (world x for left and right, z for front and back), mm */
  edgeMm: number
  /** How far the centre of gravity lies inside the edge (negative: outside), the worse of empty and loaded, mm */
  marginMm: number
  /** Resisting over tipping moment with the outside load (Infinity when nothing tips it); of the worse weight case */
  factor: number
  /** The worse weight case was the loaded one (with payload and placed loads) */
  loaded: boolean
  /** What the piece's wall fixings hold against tipping this way: kg-force (pieces × capacity), or not known */
  fixings?: { kgf: number; heightMm: number } | { unknown: true; count: number }
  /** Without an outside load: it stands, tips on its own (its centre of gravity beyond the edge, more than the fixings
   *  hold), or a fixing of unknown capacity holds it */
  alone: 'stands' | 'tips' | 'held'
  status: TipStatus
}

/** Why a piece's stability is uncertain: the parts concerned */
export interface StabilityDoubt {
  reason: 'unsupported' | 'notChecked' | 'weightUnknown' | 'turned' | 'onWall'
  ids: string[]
}

export interface PieceStability {
  /** Its parts, sorted */
  ids: string[]
  /** Own weights, kg; and with payload and placed loads */
  weightKg: number
  loadedKg: number
  /** Centre of gravity, empty and loaded (world mm) */
  centre: { x: number; y: number; z: number }
  centreLoaded: { x: number; y: number; z: number }
  /** What stands on the floor, its extent (world mm) */
  footprint: { x0: number; x1: number; z0: number; z1: number }
  /** Its top, mm above the floor */
  topMm: number
  /** Without an outside load, the worst direction: it stands, tips on its own, or a fixing of unknown capacity holds it */
  alone: 'stands' | 'tips' | 'held'
  directions: TipResult[]
  /** Why the result is uncertain; empty when nothing is known against it */
  uncertain: StabilityDoubt[]
  /** Racking, per vertical plane: braced by a fastened panel or diagonal in that plane, or not checked (never "ok") */
  racking: RackingPlane[]
}

/**
 * Whether a piece is braced against racking in one vertical plane (a first indicator, decision 0094): the front plane
 * (x–y: the piece leaning sideways) and the side plane (z–y: leaning forward or back). Braced: a sheet panel in that plane
 * (its thickness across it) that spans at least half the piece's width and height there and is held by joints that hold
 * to two other parts or more, or a diagonal (a part turned at an angle in that plane) held so. Its strength, its fastening
 * and the stiffness of the frame are not checked. Otherwise: not checked, never "ok".
 */
export interface RackingPlane {
  plane: 'front' | 'side'
  status: 'braced' | 'notChecked'
  /** The panels and diagonals that brace it */
  by: string[]
}

export interface StabilityResult {
  pieces: PieceStability[]
  /** Pieces held by the wall alone (no part on the floor): hung, not free-standing; their parts */
  onWall: string[][]
  outsideLoad: OutsideLoad
}

/** What the statics knows of a part, for the stability (services/static-sim builds it) */
export interface StabilityPart {
  id: string
  box: StaticBox
  /** Own weight, kg (0 when not known) */
  ownKg: number
  /** Payload and placed loads on it, kg */
  loadKg: number
  weightKnown: boolean
  /** Stands on the floor: its footprint there */
  floor: { x0: number; x1: number; z0: number; z1: number } | null
  /** Held by a wall fixing that carries it (services/static-sim WALL) */
  onWall: boolean
  turned: boolean
  /** The world axis of its thickness (the plane it lies in is across it); a diagonal: the plane it is turned in */
  thickness: 'x' | 'y' | 'z'
  diagonal?: 'front' | 'side'
  /** The parts a joint of its that holds connects it to */
  heldTo: string[]
  wallFixings: WallFixing[]
}

export interface StabilityInput {
  parts: StabilityPart[]
  /** Pairs of parts that hold together: one rests on the other, or a joint of theirs holds */
  links: [string, string][]
}

/** Every part's group: the pieces, by the links (union–find), each sorted, the pieces in the order of their first id */
function groups(parts: StabilityPart[], links: [string, string][]): string[][] {
  const parent = new Map(parts.map((p) => [p.id, p.id]))
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r }
  for (const [a, b] of links) {
    if (!parent.has(a) || !parent.has(b)) continue
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb)
  }
  const out = new Map<string, string[]>()
  for (const p of parts) out.set(find(p.id), [...(out.get(find(p.id)) ?? []), p.id])
  return [...out.values()].map((g) => g.sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

const touches = (a: StaticBox, b: StaticBox, gap = 5): boolean =>
  a.x0 <= b.x1 + gap && b.x0 <= a.x1 + gap && a.y0 <= b.y1 + gap && b.y0 <= a.y1 + gap && a.z0 <= b.z1 + gap && b.z0 <= a.z1 + gap

/** The world axis and sign a direction tips along: front +z, back −z, right +x, left −x */
const AXIS: Record<TipDirection, { k: 'x' | 'z'; s: 1 | -1 }> = { front: { k: 'z', s: 1 }, back: { k: 'z', s: -1 }, right: { k: 'x', s: 1 }, left: { k: 'x', s: -1 } }
/** The side of a part a wall fixing must be on to hold the piece against tipping that way (the wall opposite) */
const HOLDS_AGAINST: Record<TipDirection, NonNullable<WallFixing['side']>> = { front: 'back', back: 'front', right: 'left', left: 'right' }

/**
 * The stability of every free-standing piece (decision 0092). `results`: the statics' results, for the parts that have
 * no support or are not checked. Pure: the same input gives the same answer.
 */
export function pieceStability(input: StabilityInput, results: Map<string, Pick<BoardStatic, 'status'>>, outsideLoad: OutsideLoad = DEFAULT_OUTSIDE_LOAD): StabilityResult {
  const byId = new Map(input.parts.map((p) => [p.id, p]))
  const all = groups(input.parts, input.links)
  const grounded = all.filter((g) => g.some((id) => byId.get(id)!.floor))
  const hung = all.filter((g) => !grounded.includes(g) && g.some((id) => byId.get(id)!.onWall))
  // a group with nothing under it (a shelf that falls) is counted where it lies: with the first piece it touches
  const floating = all.filter((g) => !grounded.includes(g) && !hung.includes(g))
  const members = grounded.map((g) => [...g])
  const attached = grounded.map(() => [] as string[])
  for (const g of floating) {
    const k = grounded.findIndex((piece) => piece.some((id) => g.some((x) => touches(byId.get(id)!.box, byId.get(x)!.box))))
    if (k >= 0) { members[k].push(...g); attached[k].push(...g) }
  }
  const pieces = members.map((ids, k) => onePiece(ids.sort(), attached[k], byId, results, outsideLoad))
  return { pieces, onWall: hung, outsideLoad }
}

function onePiece(ids: string[], attached: string[], byId: Map<string, StabilityPart>, results: Map<string, Pick<BoardStatic, 'status'>>, load: OutsideLoad): PieceStability {
  const parts = ids.map((id) => byId.get(id)!)
  const centreOf = (withLoad: boolean): { kg: number; c: { x: number; y: number; z: number } } => {
    let kg = 0, x = 0, y = 0, z = 0
    for (const p of parts) {
      const m = p.ownKg + (withLoad ? p.loadKg : 0)
      kg += m
      x += m * (p.box.x0 + p.box.x1) / 2; y += m * (p.box.y0 + p.box.y1) / 2; z += m * (p.box.z0 + p.box.z1) / 2
    }
    return { kg, c: kg > 0 ? { x: x / kg, y: y / kg, z: z / kg } : { x: 0, y: 0, z: 0 } }
  }
  const empty = centreOf(false), loaded = centreOf(true)
  const feet = parts.flatMap((p) => (p.floor ? [p.floor] : []))
  const footprint = {
    x0: Math.min(...feet.map((f) => f.x0)), x1: Math.max(...feet.map((f) => f.x1)),
    z0: Math.min(...feet.map((f) => f.z0)), z1: Math.max(...feet.map((f) => f.z1))
  }
  const extent = {
    x0: Math.min(...parts.map((p) => p.box.x0)), x1: Math.max(...parts.map((p) => p.box.x1)),
    z0: Math.min(...parts.map((p) => p.box.z0)), z1: Math.max(...parts.map((p) => p.box.z1))
  }
  const topMm = Math.max(...parts.map((p) => p.box.y1))
  const uncertain: StabilityDoubt[] = []
  const doubt = (reason: StabilityDoubt['reason'], list: string[]): void => { if (list.length) uncertain.push({ reason, ids: [...new Set(list)].sort() }) }
  doubt('unsupported', [...attached, ...ids.filter((id) => results.get(id)?.status === 'unsupported')])
  doubt('notChecked', ids.filter((id) => results.get(id)?.status === 'notChecked'))
  doubt('weightUnknown', parts.filter((p) => !p.weightKnown).map((p) => p.id))
  doubt('turned', parts.filter((p) => p.turned).map((p) => p.id))
  // a part the wall carries is counted as if its weight stood on the floor
  doubt('onWall', parts.filter((p) => p.onWall).map((p) => p.id))

  const directions = TIP_DIRECTIONS.map((dir): TipResult => {
    const { k, s } = AXIS[dir]
    const edge = s > 0 ? footprint[`${k}1`] : footprint[`${k}0`]
    const far = s > 0 ? extent[`${k}1`] : extent[`${k}0`]
    // the wall fixings that hold this way: on the side facing the wall opposite the direction it tips
    const holding = parts.flatMap((p) => (p.wallFixings ?? []).filter((f) => (f.side ?? 'back') === HOLDS_AGAINST[dir]).map((f) => ({ f, p })))
    const unknown = holding.filter(({ f }) => f.capacityKg === undefined)
    const known = holding.filter(({ f }) => f.capacityKg !== undefined)
    // the moment of the known fixings about the edge: their pull at their height above the floor
    const fixMoment = known.reduce((sum, { f, p }) => sum + f.quantity * f.capacityKg! * G * Math.max(0, p.box.y0 + (f.heightMm ?? p.box.y1 - p.box.y0)), 0)
    const fixKgf = known.reduce((sum, { f }) => sum + f.quantity * f.capacityKg!, 0)
    const fixHeight = fixKgf > 0 ? fixMoment / (fixKgf * G) : 0
    const cases = [{ loaded: false, ...empty }, { loaded: true, ...loaded }].map((w) => {
      const margin = s * (edge - w.c[k])
      const resist = w.kg * G * Math.max(0, margin)
      const beyond = Math.max(0, s * (far - edge))
      const tip = load.verticalKg * G * beyond + load.horizontalKg * G * Math.max(0, Math.min(load.heightMm, topMm))
      // on its own beyond the edge: the weight itself tips it, which only the fixings can hold
      const own = margin < -EDGE_EPS_MM ? w.kg * G * -margin : 0
      const factor = tip + own > 0 ? (resist + fixMoment) / (tip + own) : Infinity
      return { loaded: w.loaded, margin, factor, alone: own > 0 ? fixMoment / own : Infinity }
    })
    const aloneFactor = Math.min(cases[0].alone, cases[1].alone)
    const alone: TipResult['alone'] = aloneFactor >= 1 ? 'stands' : unknown.length ? 'held' : 'tips'
    const worse = cases[0].factor <= cases[1].factor ? cases[0] : cases[1]
    const marginMm = Math.min(cases[0].margin, cases[1].margin)
    let status: TipStatus = worse.factor < 1 ? 'tips' : worse.factor < STABILITY_REQUIRED ? 'marginal' : 'ok'
    if (status !== 'ok' && unknown.length) status = 'held'
    if (status === 'ok' && uncertain.length) status = 'uncertain'
    const fixings: TipResult['fixings'] = unknown.length ? { unknown: true, count: unknown.reduce((n, { f }) => n + f.quantity, 0) }
      : known.length ? { kgf: fixKgf, heightMm: Math.round(fixHeight) } : undefined
    return { dir, edgeMm: edge, marginMm: Math.round(marginMm * 10) / 10, factor: worse.factor, loaded: worse.loaded, ...(fixings ? { fixings } : {}), alone, status }
  })
  const round = (c: { x: number; y: number; z: number }) => ({ x: Math.round(c.x), y: Math.round(c.y), z: Math.round(c.z) })
  return {
    ids, weightKg: Math.round(empty.kg * 10) / 10, loadedKg: Math.round(loaded.kg * 10) / 10,
    centre: round(empty.c), centreLoaded: round(loaded.c), footprint, topMm,
    alone: directions.some((d) => d.alone === 'tips') ? 'tips' : directions.some((d) => d.alone === 'held') ? 'held' : 'stands',
    directions, uncertain, racking: racking(parts)
  }
}

/** A brace must span this share of the piece's width and height in its plane */
const BRACE_SPAN = 0.5
/** …and be held by joints that hold to this many other parts of the piece */
const BRACE_HELD_TO = 2

/** Racking per vertical plane (RackingPlane): what braces the piece there, or not checked. */
function racking(parts: StabilityPart[]): RackingPlane[] {
  const ids = new Set(parts.map((p) => p.id))
  const ext = (k: 'x' | 'y' | 'z'): number => Math.max(...parts.map((p) => p.box[`${k}1`])) - Math.min(...parts.map((p) => p.box[`${k}0`]))
  return (['front', 'side'] as const).map((plane) => {
    // the front plane lies across z (a back panel), the side plane across x (a side panel)
    const across = plane === 'front' ? 'z' : 'x', along = plane === 'front' ? 'x' : 'z'
    const by = parts.filter((p) => {
      const inPlane = p.diagonal ? p.diagonal === plane : !p.turned && p.thickness === across
      const spans = p.diagonal || ((p.box[`${along}1`] - p.box[`${along}0`]) >= BRACE_SPAN * ext(along) && (p.box.y1 - p.box.y0) >= BRACE_SPAN * ext('y'))
      return inPlane && spans && new Set(p.heldTo.filter((x) => x !== p.id && ids.has(x))).size >= BRACE_HELD_TO
    }).map((p) => p.id).sort()
    return { plane, status: by.length ? 'braced' : 'notChecked', by }
  })
}
