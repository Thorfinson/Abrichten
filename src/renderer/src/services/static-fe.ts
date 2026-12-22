import type { Material, MaterialCategory } from '../types/furniture'
import { solvePlate, isotropicRigidity, orthotropicRigidity, plateMoments, type PlateRigidity, type PatchLoad } from '../utils/fe/plate'
import { solvePlaneStress, isotropicPlane, orthotropicPlane, type LineLoad, type PlaneMaterial } from '../utils/fe/planeStress'
import { buildLines, ELEMENTS_ALONG_LONGEST, MIN_ELEMENT_MM } from '../utils/fe/grid'
import { alongSections, uprightSections, type LevelForce, type SpanForce } from '../utils/fe/sections'
import { DEFLECTION_LIMITS, columnUtilisation, type ColumnCheck, type DeflectionLimits } from './static-calc'
import { columnCurve, grainDependent, longTermFactors, timberValues } from '../data/materials'

/*
 * The finite-element model of one board in the load simulation (services/static-sim.ts):
 *  - a lying board (thickness vertical) is a Kirchhoff plate over its face
 *    (utils/fe/plate.ts), loaded by its own weight, the payload on its free top,
 *    placed loads and the boards resting on it at their real footprint;
 *  - a standing board (side panel, back, post, a rail on edge) is a plane-stress model
 *    in its vertical plane (utils/fe/planeStress.ts), loaded where the shelves and the
 *    boards on top really bear on it.
 * Supports are regions of nodes: the contact area with the board below, the touching
 * end of a shelf over the contact length, or a pair of shelf pins per end. They only
 * push. The result is a field over the whole board: the utilisation (stress /
 * strength), the deflection against the free span, the hot spot, and the reactions
 * handed to the supporting boards.
 */

/** Material axes and strengths: mean E, characteristic strengths (data/materials.ts). */
/** Poisson's ratio per category: wood-based panels and metal ≈ 0.3, stone 0.25, glass 0.22. */
const POISSON: Record<MaterialCategory, number> = { solid_wood: 0.3, panel: 0.3, stone: 0.25, glass: 0.22, metal: 0.3 }
/** Stiffness across the grain of solid wood that gives no value across: EN 338 gives E90,mean = E0,mean / 30 (softwood). */
const CROSS_GRAIN_E_DIVISOR = 30
/** Solid wood, major Poisson's ratio ν_LT (strain across per strain along the grain); typical 0.4–0.5. */
const NU_ALONG_GRAIN = 0.4
/** In-plane shear modulus of solid wood: G ≈ E0 / 16 (EN 338: C24 G = 690 = 11000 / 16). */
const SHEAR_MODULUS_DIVISOR = 16
/** Node selection tolerance, mm (feature lines closer than 1.5 mm are merged). */
const TOL = 1.6
/**
 * Plates get fewer elements than standing boards (utils/fe/grid.ts MAX_ELEMENTS): with
 * three DOF per node and contact passes over large contact areas they cost the most;
 * a shelf still gets about 23 × 11 elements.
 */
const PLATE_MAX_ELEMENTS = 240
/** Shelf pins: the front row of the 32 mm system sits 37 mm from the front edge; the rear pin mirrors it. */
export const SHELF_PIN_INSET_MM = 37

/**
 * No memory of earlier contact states: every board's contact iteration starts cold, so the same input gives
 * the same result whatever was computed before (a warm start picked one of several solutions, and results
 * changed after other runs).
 */

export type WorldAxis = 'x' | 'y' | 'z'
export interface Rect { x0: number; x1: number; z0: number; z1: number }
export interface StaticBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/**
 * A force (N, downward) entering a board over `rect` (world x/z; a line or point when degenerate) at height y.
 * `contact`: the whole region the giver touches this board in there, where the force is one of the pieces a support of
 * the giver hands on (its solution puts them at the nodes that carry); missing: the piece is all of it.
 */
export interface EnteringLoad {
  rect: Rect; y: number; F: number; from: string; contact?: Rect
  /**
   * A moment the giver brings with this piece, N·mm, about the axis across the plane it reaches out in: a block fixed to
   * the side of a part acts off that part's face (services/static-bracket, decision 0313). A standing board in that plane
   * takes it as bending over its whole section (solveStanding); elsewhere it is not computed, and the part says so.
   */
  moment?: number
}

/** One contact a board rests on. */
export interface ContactSupport {
  /**
   * floor, below (resting on a board), end (an end face touching a board): these only
   * push. joint: a modelled connection (Assembly.joints), holding in both directions
   * over the contact region of the two boards.
   */
  kind: 'floor' | 'below' | 'end' | 'joint'
  /** Contact footprint in world x/z; an end contact is a line on the end face */
  rect: Rect
  /** Vertical extent of the contact (the end contact of a rail, a joint region) */
  y0: number
  y1: number
  /** Shelf pins: point supports here instead of the contact line */
  pins?: { x: number; z: number }[]
  /** A joint that is a wall fixing (services/static-sim wallSupport, decision 0091): only marks its nodes apart (held 3) */
  wall?: true
  /**
   * A joint whose other part cannot hold a pull (services/static-sim, decision 0122): it presses like a contact in every
   * joint mode, never pulls
   */
  pushOnly?: true
}

/** A joint that may pull: the joint modes beyond the contact try it */
const pulls = (s: ContactSupport): boolean => s.kind === 'joint' && !s.pushOnly

/**
 * The result field over a board: a grid in world coordinates along `axes` (lying
 * boards x/z on the top face, standing boards their horizontal axis and y); node (i, j)
 * at j·a.length + i, cell (i, j) at j·(a.length − 1) + i.
 */
export interface StaticField {
  axes: ['x', 'z'] | ['x', 'y'] | ['z', 'y']
  a: number[]
  b: number[]
  /** 1 for cells with material (0 inside a cutout) */
  cells: Uint8Array
  /** Utilisation per node: stress / strength, for a standing panel at least its buckling share (1 = breaks) */
  u: Float32Array
  /** Deflection per node against its free span / its critical limit (200, stone 480; 1 = critical) */
  sag: Float32Array
  /** Deflection per node, mm downward (a standing board: its in-plane vertical displacement) */
  w: Float32Array
  /** Standing boards: in-plane displacement along `a`, mm */
  da?: Float32Array
  /** Node rests on a support in the final contact state: 1 on a contact, 2 on a joint, 3 on a wall fixing only */
  held: Uint8Array
}

export interface FeOutcome {
  field: StaticField
  uMax: number
  /** Node index of uMax, and of the worst deflection */
  uNode: number
  sagNode: number
  /** Stress share and buckling share of a standing board's uMax */
  uStress: number
  uBuckling: number
  /** Worst deflection against its reference length (δ / span, a cantilever: δ / 2·length) */
  ratio: number
  deflectionMm: number
  allowableMm: number
  spanMm: number
  cantilever: boolean
  /** Forces handed to the supports, by index into the input's supports */
  reactions: { support: number; rect: Rect; y: number; F: number }[]
  /** Standing boards: solved with a fastened base (StandingInput.fastened) */
  fastened?: boolean
  /**
   * Standing boards checked for buckling: the column it was checked as (static-calc ColumnCheck, decision 0400), for the
   * minimum-thickness advice to read the same rule at another thickness
   */
  column?: ColumnCheck
  /** Its free top governs its buckling (StandingInput.freeTop): the length it buckles over, mm */
  freeTopMm?: number
  /** How its joints held it (JointMode) */
  jointMode?: JointMode
  /**
   * Where its joints held it beyond a hinge (jointMode fastenedArea or clamped): per such joint its pull, its push and the
   * moment it holds (JointCouple). Missing in the modes contact and fastened: there no joint holds a moment.
   */
  couples?: JointCouple[]
  /**
   * Lying boards: per layer resting on it (in the order of LyingInput.layers), the common curvature over the cells that
   * layer covers, and where the layer ends (layerEdges): for the layer's share of the moment (layerField)
   */
  layerCurvature?: LayerCurvature[]
}

/**
 * The curvature a layer shares with the board it rests on, per node of that board's grid, averaged over the cells the
 * layer lies on only (0 where it lies on none) and weighted by its share of its rigidity there (static-fe layerShare):
 * aa, bb the curvatures across a and b with the share across a and b; aaM, bbM, abM with the smaller share (coupling,
 * twist). The layer's moments are its rigidity times these: Ma = -(Da·aa + D1·bbM), Mb = -(D1·aaM + Db·bb), Mab = -Dab·abM.
 */
export interface LayerCurvature {
  aa: Float64Array; bb: Float64Array; aaM: Float64Array; bbM: Float64Array; abM: Float64Array
  /** The node lies on a free end of the layer across a, across b: it lies on one side of the node only. Its moment across that end is 0 there, and the board under it carries it */
  edgeA: Uint8Array; edgeB: Uint8Array
}

// ── Material ────────────────────────────────────────────────────────────────

interface InPlane {
  orthotropic: boolean
  /** Solid wood: the quadratic interaction of the stresses (utilisationAt); another orthotropic material: its stresses
   *  scaled to the strength along the grain, then the larger principal stress */
  wood: boolean
  Ea: number
  Eb: number
  nuAB: number
  G: number
  /** Strength along a and b in tension and compression, and in shear */
  fa: { t: number; c: number }
  fb: { t: number; c: number }
  fv: number
}

/**
 * Stiffness and strength in the plane spanned by world axes a and b (decision 0060). A material that is the same in
 * every direction (data/materials grainDependent: one value, as metal, stone, glass and most panels) is isotropic.
 * A direction-dependent one with its grain in that plane is orthotropic:
 *  - solid wood: E/30 across the grain (EN 338), or its own value across (Material.eModulAcross); across the grain in
 *    tension (a beam bent across its grain) and in compression, and in shear, the values of its class of EN 338, shear
 *    with the crack factor, or the safe side of the table where its class is not known (data/materials timberValues,
 *    decision 0399), or its own bending strength across (bendingStrengthAcross); G = E/16, ν = 0.4 along the grain;
 *  - any other material: its values across (a plywood across the face grain, an OSB along its minor axis), its
 *    Poisson's ratio along, G = √(E·E_across) / (2(1 + ν)), and a compressive strength across in the ratio of the
 *    bending strengths. With the same values both ways this is the isotropic material exactly.
 * A grain along the thickness, or none, is taken as isotropic along the grain: the favourable case. The structural
 * check never relies on it: a part of a direction-dependent material without a direction in its face is computed
 * with its grain one way and the other (services/static-sim solveMember). `bending`: plate stresses, where tension
 * and compression come together and the bending strength governs both.
 */
function inPlane(mat: Material, grain: WorldAxis | undefined, a: WorldAxis, b: WorldAxis, bending: boolean): InPlane {
  const E = mat.eModul, fm = mat.bendingStrength
  const fc = bending ? fm : (mat.compressiveStrength ?? fm)
  const along = { t: fm, c: fc }
  const nu = POISSON[mat.category]
  if (!grainDependent(mat) || (grain !== a && grain !== b)) {
    return { orthotropic: false, wood: false, Ea: E, Eb: E, nuAB: nu, G: E / (2 * (1 + nu)), fa: along, fb: along, fv: fm }
  }
  if (mat.category === 'solid_wood') {
    const tv = timberValues(mat)
    const fAcross = mat.bendingStrengthAcross ?? tv.tensionAcross
    const across = { t: fAcross, c: bending ? fAcross : tv.compressionAcross }
    const Eacross = mat.eModulAcross ?? E / CROSS_GRAIN_E_DIVISOR
    // the minor Poisson's ratio ν_TL = ν_LT · E_T / E_L (exactly as before with the EN 338 ratio)
    const nuMinor = mat.eModulAcross === undefined ? NU_ALONG_GRAIN / CROSS_GRAIN_E_DIVISOR : (NU_ALONG_GRAIN * Eacross) / E
    const G = E / SHEAR_MODULUS_DIVISOR, fv = tv.shear
    return grain === a
      ? { orthotropic: true, wood: true, Ea: E, Eb: Eacross, nuAB: NU_ALONG_GRAIN, G, fa: along, fb: across, fv }
      : { orthotropic: true, wood: true, Ea: Eacross, Eb: E, nuAB: nuMinor, G, fa: across, fb: along, fv }
  }
  const Eacross = mat.eModulAcross ?? E
  const fAcross = mat.bendingStrengthAcross ?? fm
  const across = { t: fAcross, c: (fc * fAcross) / fm }
  const G = Math.sqrt(E * Eacross) / (2 * (1 + nu))
  return grain === a
    ? { orthotropic: true, wood: false, Ea: E, Eb: Eacross, nuAB: nu, G, fa: along, fb: across, fv: fm }
    : { orthotropic: true, wood: false, Ea: Eacross, Eb: E, nuAB: (nu * Eacross) / E, G, fa: across, fb: along, fv: fm }
}

/** Plate rigidity of a lying board of thickness t. */
export function plateRigidity(mat: Material, grain: WorldAxis | undefined, t: number): PlateRigidity {
  const p = inPlane(mat, grain, 'x', 'z', true)
  return p.orthotropic ? orthotropicRigidity(p.Ea, p.Eb, p.nuAB, p.G, t) : isotropicRigidity(p.Ea, p.nuAB, t)
}

/**
 * Plate rigidity of a lying board whose grain direction is not known: in every term the weaker of its grain along x
 * and along z (a layer on a board, services/static-sim: what is not known is not counted as stiffening). For a
 * material that is the same in every direction it is plateRigidity.
 */
export function plateRigidityEitherWay(mat: Material, t: number): PlateRigidity {
  const p = plateRigidity(mat, 'x', t), q = plateRigidity(mat, 'z', t)
  return { Da: Math.min(p.Da, q.Da), Db: Math.min(p.Db, q.Db), D1: Math.min(p.D1, q.D1), Dab: Math.min(p.Dab, q.Dab) }
}

function planeMaterial(p: InPlane): PlaneMaterial {
  return p.orthotropic ? orthotropicPlane(p.Ea, p.Eb, p.nuAB, p.G) : isotropicPlane(p.Ea, p.nuAB)
}

/**
 * Utilisation of a stress state (σa, σb, τ): isotropic materials by the larger principal
 * stress against the strength in its sense; solid wood by the quadratic interaction
 * (σ_L/f_L)² + (σ_T/f_T)² + (τ/f_v)² (Norris), the root taken so it scales with the load.
 * Another orthotropic material (a plywood, an OSB) by the larger principal stress of its stresses scaled to the
 * strength along a: σb by f_a/f_b (in its sense), τ by √(f_a/f_b). So each direction is held against its own strength,
 * and with the same strength both ways it is the isotropic rule.
 */
function utilisationAt(p: InPlane, sa: number, sb: number, tab: number): number {
  const principal = (x: number, y: number, xy: number): number => {
    const c = (x + y) / 2, r = Math.hypot((x - y) / 2, xy)
    const one = (s: number): number => (s >= 0 ? s / p.fa.t : -s / p.fa.c)
    return Math.max(one(c + r), one(c - r))
  }
  if (!p.orthotropic) return principal(sa, sb, tab)
  if (!p.wood) return principal(sa, sb * (sb >= 0 ? p.fa.t / p.fb.t : p.fa.c / p.fb.c), tab * Math.sqrt(p.fa.t / p.fb.t))
  const fa = sa >= 0 ? p.fa.t : p.fa.c, fb = sb >= 0 ? p.fb.t : p.fb.c
  return Math.sqrt((sa / fa) ** 2 + (sb / fb) ** 2 + (tab / p.fv) ** 2)
}

// ── Deflection against the free span ──────────────────────────────────────

interface LineRef { ref: number; span: number; cantilever: boolean }

/**
 * Reference length per node of one grid line for the deflection limit: between two
 * held nodes the free span; beyond the last one a cantilever, allowed twice its
 * length but at least the span next to it (a short overhang only tilts with that span);
 * ref 0 where the line holds nowhere.
 */
function lineRefs(p: number[], held: (k: number) => boolean): LineRef[] {
  const n = p.length
  const heldIdx: number[] = []
  for (let k = 0; k < n; k++) if (held(k)) heldIdx.push(k)
  const out: LineRef[] = new Array(n)
  if (heldIdx.length === 0) { for (let k = 0; k < n; k++) out[k] = { ref: 0, span: 0, cantilever: false }; return out }
  const spans: number[] = []
  for (let s = 1; s < heldIdx.length; s++) if (heldIdx[s] - heldIdx[s - 1] > 1) spans.push(p[heldIdx[s]] - p[heldIdx[s - 1]])
  const first = heldIdx[0], last = heldIdx[heldIdx.length - 1]
  let s = 0
  for (let k = 0; k < n; k++) {
    while (s < heldIdx.length && heldIdx[s] < k) s++
    if (held(k)) { out[k] = { ref: 0, span: 0, cantilever: false }; continue }
    if (k < first) {
      const free = p[first] - p[0]
      out[k] = { ref: Math.max(2 * free, spans[0] ?? 0), span: free, cantilever: true }
    } else if (k > last) {
      const free = p[n - 1] - p[last]
      out[k] = { ref: Math.max(2 * free, spans[spans.length - 1] ?? 0), span: free, cantilever: true }
    } else {
      const span = p[heldIdx[s]] - p[heldIdx[s - 1]]
      out[k] = { ref: span, span, cantilever: false }
    }
  }
  return out
}

/**
 * The node of a field's maximum. Of nodes that tie (the front and back edge of a
 * symmetric shelf) the last one counts: the larger z, nearer the viewer, the front.
 */
function peakNode(v: ArrayLike<number>): number {
  let max = 0
  for (let n = 0; n < v.length; n++) max = Math.max(max, v[n])
  if (!(max > 0)) return -1
  let node = -1
  for (let n = 0; n < v.length; n++) if (v[n] >= max * (1 - 1e-6)) node = n
  return node
}

/**
 * A free span or overhang shorter than this many thicknesses is no span to check for
 * deflection (a 20 mm projection of a 40 mm timber): the member is deep there, its load
 * goes straight down by shear, and span/300 means nothing.
 */
const SHORT_SPAN_THICKNESSES = 4

/** Below this many thicknesses across, a lying board's bending across is left out entirely (see acrossShare) */
const BEAM_ACROSS_FROM = 2

/**
 * A board under layers is held along a support at grid lines at most this many base elements apart (max(20 mm, longest
 * side / 24) each; decision 0307), whatever the coarsening for the element budget leaves of the grid there
 */
const SUPPORT_HELD_ELEMENTS = 2

/** Reference lengths with spans shorter than `min` left out (see SHORT_SPAN_THICKNESSES). */
function deepSpansOff(refs: LineRef[], min: number): LineRef[] {
  return refs.map((r) => (r && r.span > 0 && r.span < min ? { ref: 0, span: 0, cantilever: false } : r))
}

interface SagResult { sag: Float32Array; node: number; ratio: number; deflectionMm: number; allowableMm: number; spanMm: number; cantilever: boolean }

function sagFrom(w: ArrayLike<number>, refs: LineRef[], limits: DeflectionLimits = DEFLECTION_LIMITS): SagResult {
  const sag = new Float32Array(w.length)
  let node = -1, ratio = 0
  for (let n = 0; n < w.length; n++) {
    const r = refs[n]
    if (!r || r.ref <= 0) continue
    const q = Math.max(0, w[n]) / r.ref
    sag[n] = q * limits.critical
    if (q > ratio) ratio = q
  }
  node = peakNode(sag)
  if (ratio <= 0 || node < 0) return { sag, node: 0, ratio: 0, deflectionMm: 0, allowableMm: 0, spanMm: 0, cantilever: false }
  const r = refs[node]
  return { sag, node, ratio, deflectionMm: w[node], allowableMm: r.ref / limits.warning, spanMm: r.span, cantilever: r.cantilever }
}

/**
 * Reference lengths over a plate: per node the stricter (shorter) of the spans along
 * its grid row and column; where neither line holds (between point supports) the
 * extent of the supports, at least twice the distance to the nearest one.
 */
function plateRefs(xa: number[], xb: number[], held: Uint8Array, active: Uint8Array): LineRef[] {
  const na = xa.length, nb = xb.length
  const refs: LineRef[] = new Array(na * nb)
  const rows = Array.from({ length: nb }, (_, j) => lineRefs(xa, (i) => held[j * na + i] === 1))
  const cols = Array.from({ length: na }, (_, i) => lineRefs(xb, (j) => held[j * na + i] === 1))
  const heldPts: [number, number][] = []
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) if (held[j * na + i]) heldPts.push([xa[i], xb[j]])
  const ext = (k: 0 | 1): number => (heldPts.length ? Math.max(...heldPts.map((p) => p[k])) - Math.min(...heldPts.map((p) => p[k])) : 0)
  const base = Math.max(ext(0), ext(1))
  for (let j = 0; j < nb; j++) {
    for (let i = 0; i < na; i++) {
      const n = j * na + i
      if (!active[n] || held[n]) { refs[n] = { ref: 0, span: 0, cantilever: false }; continue }
      const c = [rows[j][i], cols[i][j]].filter((r) => r.ref > 0)
      if (c.length) { refs[n] = c.reduce((m, r) => (r.ref < m.ref ? r : m)); continue }
      let near = Infinity
      for (const [x, z] of heldPts) near = Math.min(near, Math.hypot(x - xa[i], z - xb[j]))
      const ref = Math.max(base, 2 * near)
      refs[n] = { ref, span: ref, cantilever: false }
    }
  }
  return refs
}

// ── Shared helpers ─────────────────────────────────────────────────────────

/**
 * How a board's joints hold it, tried in this order until the board is held:
 *  - contact: like a resting or end contact over the joint's region, pushing only. A
 *    board hanging on its joints is pushed up by them, so this is the usual case; it
 *    also avoids the push/pull pairs that rigid two-way supports would pass on through
 *    the frame (every supporter is taken as rigid, its own give is not modelled).
 *  - fastened: only the middle line of each region (the row of fasteners) holds, pushing and
 *    pulling: a hinge, for a board that would otherwise lift or tip (a loaded overhang screwed
 *    down). The lever law then gives the pull in the screws at the far support.
 *  - fastenedArea: the region pushes and its row of fasteners also pulls, for a board the rows
 *    alone leave free to turn about them (a narrow timber screwed along its length).
 *  - clamped: the same line also holds the rotation, for a board that would otherwise
 *    swing about it (a bracket or a shelf screwed at one end only).
 */
export type JointMode = 'contact' | 'fastened' | 'fastenedArea' | 'clamped'
const JOINT_MODES: JointMode[] = ['contact', 'fastened', 'fastenedArea', 'clamped']

/**
 * Whether the row of fasteners of a joint over a region `ea` × `eb` runs along a (else along b), on a part `La` × `Lb`
 * (decision 0397): the way the region spans more of the part. A batten crossing a post is screwed across itself, a
 * hinge about the post's middle, whichever way it lies in the room and whether the post is 1 mm narrower or wider than
 * the batten; a shelf screwed at its back edge along that edge; a timber screwed along its length along it. Before, the
 * row ran the long way of the region itself: over a square region (a 55 mm batten on a 55 mm post) it ran along the
 * batten in one orientation and clamped it inside the post's width, and a post 1 mm wider did the same. A tie (a region
 * as long relative to the part both ways) keeps the long way of the region, then a.
 */
export function rowAlongA(ea: number, eb: number, La: number, Lb: number): boolean {
  const sa = La > 0 ? ea / La : 0, sb = Lb > 0 ? eb / Lb : 0
  if (Math.abs(sa - sb) > 1e-9) return sa > sb
  return ea >= eb
}

/** A region in a board's own coordinates, mm from its min corner: along a, along b */
interface Region { a0: number; a1: number; b0: number; b1: number }
const regionOf = (r: Rect, box: StaticBox): Region => ({ a0: r.x0 - box.x0, a1: r.x1 - box.x0, b0: r.z0 - box.z0, b1: r.z1 - box.z0 })

/**
 * The stretch [lo, hi] of a board's length L over which it bears on a support that only pushes (decision 0398): from an
 * edge of the support that faces a span (`spanLo`, `spanHi`: another support lies beyond that edge) it bears the
 * bearing's middle in, but no more than `depth` (the member's depth). So a batten on two posts spans between the posts'
 * middles, as EN practice and a hand calculation take a span; a wide support (a shelf on a block much wider than the
 * shelf is thick) keeps an area, a depth in from its edges. An edge that faces an overhang, or lies on the board's
 * outline, stays where it is: a part tips about the edge of what it rests on, not about its middle.
 */
export function bearingSpan(lo: number, hi: number, L: number, depth: number, spanLo = true, spanHi = true, share = 1): [number, number] {
  const inset = share * Math.max(0, Math.min((hi - lo) / 2, depth))
  const out: [number, number] = [spanLo && lo > TOL ? lo + inset : lo, spanHi && hi < L - TOL ? hi - inset : hi]
  // a bearing narrower than the grid can hold apart (its lines merge within 1.5 mm) is the middle of its support
  return out[1] - out[0] > 0 && out[1] - out[0] < BEARING_RESOLUTION_MM ? [(lo + hi) / 2, (lo + hi) / 2] : out
}
/** The narrowest bearing the grid keeps apart: grid lines closer than 1.5 mm merge (utils/fe/grid) */
const BEARING_RESOLUTION_MM = 1.5

/** A support of a lying board that only pushes over an area in this mode: a resting contact, the floor, a joint that presses */
function pushesOver(s: ContactSupport, mode: JointMode): boolean {
  if (s.pins || s.kind === 'end') return false
  if (s.rect.x1 - s.rect.x0 < TOL || s.rect.z1 - s.rect.z0 < TOL) return false
  return s.kind !== 'joint' || mode === 'contact' || !pulls(s)
}

/** A row of fasteners that holds as a hinge (the fastened mode): the joint's region and its line, along a at b or along b at a */
interface HingeRow { r: Region; alongA: boolean; at: number }

/** The rows of a lying board's joints that hold it as hinges in the fastened mode (decision 0397), in its own coordinates */
function hingeRows(supports: ContactSupport[], box: StaticBox, La: number, Lb: number): HingeRow[] {
  return supports.flatMap((s) => {
    if (!pulls(s) || s.pins) return []
    const r = regionOf(s.rect, box)
    const lineA = r.a1 - r.a0 < TOL, lineB = r.b1 - r.b0 < TOL
    if (lineA && lineB) return []
    if (lineA || lineB) {
      const onEndA = r.a1 - r.a0 < r.b1 - r.b0
      return [{ r, alongA: !onEndA, at: onEndA ? r.a0 : r.b0 }]
    }
    const alongA = rowAlongA(r.a1 - r.a0, r.b1 - r.b0, La, Lb)
    return [{ r, alongA, at: alongA ? (r.b0 + r.b1) / 2 : (r.a0 + r.a1) / 2 }]
  })
}

/**
 * Where a lying board bears on a support that only pushes over the region `r` (decision 0398), in its own coordinates:
 *  - where the support touches a joint that holds the board as a hinge (the fastened mode), on that joint's row and
 *    nowhere else: a beam screwed to a post and resting on a block beside it bears on one line across its end, a hinge;
 *    the row's pull and the block's push a few millimetres apart would clamp it, with a pull of several times its weight
 *    (decision 0027 assumes no such couple where a hinge holds). null: the row does not cross the region, the row holds;
 *  - else its bearing (bearingSpan) along each axis.
 */
function bearingOf(r: Region, hinges: HingeRow[], others: Region[], La: number, Lb: number, depth: number): Region | null {
  const mid = (h: HingeRow): number => Math.abs(h.at - (h.alongA ? (r.b0 + r.b1) / 2 : (r.a0 + r.a1) / 2))
  const touching = hinges.filter((h) => h.r.a0 <= r.a1 + TOL && r.a0 <= h.r.a1 + TOL && h.r.b0 <= r.b1 + TOL && r.b0 <= h.r.b1 + TOL)
    .sort((p, q) => mid(p) - mid(q) || p.at - q.at || Number(p.alongA) - Number(q.alongA))[0]
  if (touching) {
    const { at } = touching
    if (touching.alongA) return at >= r.b0 - TOL && at <= r.b1 + TOL ? { a0: r.a0, a1: r.a1, b0: at, b1: at } : null
    return at >= r.a0 - TOL && at <= r.a1 + TOL ? { a0: at, a1: at, b0: r.b0, b1: r.b1 } : null
  }
  // an edge faces a span where another support of the board lies further that way, with a gap between them (a plate spans
  // to it, also diagonally); a support that touches this one makes one bearing with it, not a span
  const [a0, a1] = bearingSpan(r.a0, r.a1, La, depth, others.some((q) => q.a1 < r.a0 - TOL), others.some((q) => q.a0 > r.a1 + TOL))
  const [b0, b1] = bearingSpan(r.b0, r.b1, Lb, depth, others.some((q) => q.b1 < r.b0 - TOL), others.some((q) => q.b0 > r.b1 + TOL))
  return { a0, a1, b0, b1 }
}

/**
 * What a joint held a board with beyond a hinge (FeOutcome.couples, decision 0397), in the modes fastenedArea and clamped:
 * per joint (by index into the input's supports), the pull its row of fasteners carries and the push of its region, N,
 * and the moment the joint holds about its row, N·mm: the couple of the two, and in the clamped mode the moment the clamp
 * holds besides, which no node force shows (the board's moment balance about the row: its loads against its supports).
 */
export interface JointCouple { support: number; pullN: number; pushN: number; momentNmm: number }

/** An unbraced stretch shorter than this many thicknesses does not buckle as a column. */
const BRACED_GAP = 2
/** Above its highest hold a standing part carries more than this (N, half a kilogram): it is read as a free post there (StandingInput.freeTop) */
const FREE_TOP_MIN_N = 5

/** The held nodes, marked 2 where they hold on a joint, 3 where only a wall fixing holds them (for the support markers). */
function markJoints(held: Uint8Array, cover: number[][], supports: ContactSupport[]): Uint8Array {
  const out = held.slice()
  for (let n = 0; n < out.length; n++) {
    const joints = out[n] ? cover[n].filter((si) => supports[si].kind === 'joint') : []
    if (joints.length) out[n] = joints.every((si) => supports[si].wall) ? 3 : 2
  }
  return out
}

/** Half-way to the neighbouring grid lines: the stretch a node stands for. */
const tributary = (g: number[], k: number): [number, number] =>
  [k > 0 ? (g[k - 1] + g[k]) / 2 : g[0], k < g.length - 1 ? (g[k] + g[k + 1]) / 2 : g[g.length - 1]]

const inside = (p: number, lo: number, hi: number): boolean => p >= lo - TOL && p <= hi + TOL

/** A field with no stress and no deflection over the board's box (a board on the floor, a block). */
export function restingField(box: StaticBox, axes: StaticField['axes']): StaticField {
  const lo = (k: WorldAxis): number => (k === 'x' ? box.x0 : k === 'y' ? box.y0 : box.z0)
  const hi = (k: WorldAxis): number => (k === 'x' ? box.x1 : k === 'y' ? box.y1 : box.z1)
  return {
    axes, a: [lo(axes[0]), hi(axes[0])], b: [lo(axes[1]), hi(axes[1])], cells: Uint8Array.of(1),
    u: new Float32Array(4), sag: new Float32Array(4), w: new Float32Array(4), held: new Uint8Array(4).fill(1)
  }
}

/**
 * Reaction pieces of the held nodes, split evenly between the supports covering a node. A node that pulls hands its
 * pull only to the supports there that can pull (`canPull`: a joint, not a contact beside it), never to a board it only
 * rests on: a contact that would pass on a pull is load from nowhere in the balance.
 */
function collectReactions(
  R: Float64Array, held: Uint8Array, cover: number[][],
  piece: (n: number, support: number) => { rect: Rect; y: number },
  canPull: (support: number) => boolean
): FeOutcome['reactions'] {
  return nodeForces(R, held, cover, canPull).map((f) => ({ support: f.support, ...piece(f.n, f.support), F: f.F }))
}

/** The reaction of each held node split between the supports covering it, as collectReactions hands them on */
function nodeForces(R: Float64Array, held: Uint8Array, cover: number[][], canPull: (support: number) => boolean): { n: number; support: number; F: number }[] {
  const out: { n: number; support: number; F: number }[] = []
  for (let n = 0; n < R.length; n++) {
    if (!held[n] || R[n] === 0 || cover[n].length === 0) continue
    const pulling = R[n] < 0 ? cover[n].filter(canPull) : []
    const by = pulling.length ? pulling : cover[n]
    const share = R[n] / by.length
    for (const s of by) out.push({ n, support: s, F: share })
  }
  return out
}

/**
 * The couples of the joints that held a board beyond a hinge (JointCouple): per joint with a row, its node forces' pull,
 * push and moment about its row (`arm`: a node's lever about the row of support si), and in the clamped mode the moment
 * the clamps hold besides, from the board's balance about the same row (`balance`: Σ load × lever − Σ node force × lever,
 * which is 0 where nothing is clamped), shared evenly between the clamped joints whose rows lie the same way.
 */
function jointCouples(
  forces: { n: number; support: number; F: number }[], rows: Map<number, { alongA: boolean; at: number }>,
  arm: (si: number, n: number) => number, balance: (si: number) => number, clamped: boolean
): JointCouple[] {
  const out: JointCouple[] = []
  for (const [si, row] of [...rows].sort((p, q) => p[0] - q[0])) {
    let pullN = 0, pushN = 0, moment = 0
    for (const f of forces) {
      if (f.support !== si) continue
      if (f.F < 0) pullN -= f.F; else pushN += f.F
      moment += f.F * arm(si, f.n)
    }
    const alike = [...rows.values()].filter((r) => r.alongA === row.alongA).length
    if (clamped) moment += balance(si) / alike
    out.push({ support: si, pullN, pushN, momentNmm: Math.abs(moment) })
  }
  return out
}

// ── Lying board: plate ─────────────────────────────────────────────────────

export interface LyingInput {
  box: StaticBox
  material: Material
  grain?: WorldAxis
  /** Cutouts through the board, world x/z */
  cutouts: Rect[]
  supports: ContactSupport[]
  /** Own weight, N: spread evenly over the cells with material (its total stays this, also for a bounding box) */
  selfN: number
  /** Payload, N, spread over the free top */
  payloadN: number
  /** Parts of the top that other boards rest on (no payload there) */
  covers: Rect[]
  /** Loads placed by the user, world x/z patches */
  placed: { rect: Rect; F: number }[]
  received: EnteringLoad[]
  /**
   * Lying boards resting on this one over most of their area: they bend with it, each over its overlap `rect` with its
   * rigidity D, which builds up from its free ends over its thickness t (layerShare)
   */
  layers: { rect: Rect; D: PlateRigidity; t: number }[]
  /** Its deflection limits (static-calc DeflectionLimits); missing: span/300 and span/200 */
  limits?: DeflectionLimits
  /**
   * A section of lying parts side by side (services/static-composite, decision 0305): the width of its narrowest part
   * across its length. Across, it bends as its parts do: a pair of battens stays a beam (see acrossShare in solveLyingWith),
   * and sags as one (sectionSag, decision 0436)
   */
  partsAcross?: number
}

/**
 * Solves a lying board as a plate; null when its supports cannot hold it (a mechanism).
 * Joint lines act as hinges (a shelf screwed between two sides is simply supported);
 * only a board that would swing about them (a bracket or a shelf screwed at one end)
 * is held by the joints' moment: then its joint lines are clamped.
 */
export function solveLying(inp: LyingInput): FeOutcome | null {
  const modes = inp.supports.some(pulls) ? JOINT_MODES : JOINT_MODES.slice(0, 1)
  for (const mode of modes) {
    const fe = solveLyingWith(inp, mode)
    if (fe) return { ...fe, jointMode: mode }
  }
  return null
}

function solveLyingWith(inp: LyingInput, mode: JointMode): FeOutcome | null {
  const { box } = inp
  const La = box.x1 - box.x0, Lb = box.z1 - box.z0, t = box.y1 - box.y0
  const fa: number[] = [], fb: number[] = []
  const feature = (r: Rect): void => { fa.push(r.x0 - box.x0, r.x1 - box.x0); fb.push(r.z0 - box.z0, r.z1 - box.z0) }
  inp.cutouts.forEach(feature)
  inp.covers.forEach(feature)
  inp.layers.forEach((l) => feature(l.rect))
  // where a layer carries its full share again, a transfer length in from each free end (layerShare)
  for (const l of inp.layers) {
    const len = LAYER_TRANSFER_THICKNESSES * l.t
    if (l.rect.x0 > box.x0 + TOL) fa.push(l.rect.x0 + len - box.x0)
    if (l.rect.x1 < box.x1 - TOL) fa.push(l.rect.x1 - len - box.x0)
    if (l.rect.z0 > box.z0 + TOL) fb.push(l.rect.z0 + len - box.z0)
    if (l.rect.z1 < box.z1 - TOL) fb.push(l.rect.z1 - len - box.z0)
  }
  inp.placed.forEach((p) => feature(p.rect))
  // a load narrower than two elements has its middle as a grid line too, where the moment under it peaks: read at the lines
  // beside it, it was 1 to 2.6 % low (a 40 mm block on a batten). A placed load, and all a part hands on, by its extent; only
  // a load of at least NARROW_LOAD_SHARE of all the board carries, since every line costs the solver (a small one does not
  // make the board's peak)
  const element = Math.max(MIN_ELEMENT_MM, Math.max(La, Lb) / ELEMENTS_ALONG_LONGEST)
  const extents = new Map<string, { r: Rect; F: number }>()
  for (const l of inp.received) {
    const e = extents.get(l.from)
    extents.set(l.from, e ? { r: { x0: Math.min(e.r.x0, l.rect.x0), x1: Math.max(e.r.x1, l.rect.x1), z0: Math.min(e.r.z0, l.rect.z0), z1: Math.max(e.r.z1, l.rect.z1) }, F: e.F + l.F } : { r: { ...l.rect }, F: l.F })
  }
  const carried = inp.selfN + inp.payloadN + inp.placed.reduce((s, p) => s + p.F, 0) + inp.received.reduce((s, l) => s + Math.max(0, l.F), 0)
  for (const { r, F } of [...inp.placed.map((p) => ({ r: p.rect, F: p.F })), ...extents.values()]) {
    if (!(F >= NARROW_LOAD_SHARE * carried)) continue
    if (r.x1 - r.x0 > TOL && r.x1 - r.x0 < 2 * element) fa.push((r.x0 + r.x1) / 2 - box.x0)
    if (r.z1 - r.z0 > TOL && r.z1 - r.z0 < 2 * element) fb.push((r.z0 + r.z1) / 2 - box.z0)
  }
  // where each support that only pushes over an area holds the board (decision 0398): its bearing, or the row of a joint
  // that holds as a hinge beside it; null: it holds nowhere in this mode
  const hinges = mode === 'fastened' ? hingeRows(inp.supports, box, La, Lb) : []
  const regions = inp.supports.map((s) => (s.pins
    ? s.pins.map((p) => ({ a0: p.x - box.x0, a1: p.x - box.x0, b0: p.z - box.z0, b1: p.z - box.z0 }))
    : [regionOf(s.rect, box)]))
  const bears = inp.supports.map((s, si) => (pushesOver(s, mode)
    ? bearingOf(regionOf(s.rect, box), hinges, regions.flatMap((r, k) => (k === si ? [] : r)), La, Lb, t)
    : undefined))
  for (const [si, s] of inp.supports.entries()) {
    const b = bears[si]
    // a support that bears inside its region has the edges of its bearing as grid lines, not its own: a line a few
    // millimetres from another (a cut-out beside a batten) would leave a sliver of cells whose curvature reads as a peak
    if (s.pins) for (const p of s.pins) { fa.push(p.x - box.x0); fb.push(p.z - box.z0) }
    else if (b) { fa.push(b.a0, b.a1); fb.push(b.b0, b.b1) }
    else if (b === undefined) feature(s.rect)
    if (s.kind === 'joint') { fa.push((s.rect.x0 + s.rect.x1) / 2 - box.x0); fb.push((s.rect.z0 + s.rect.z1) / 2 - box.z0) }
  }
  // a board under layers (a carrier under a stone top) is held along each support at least every SUPPORT_HELD_ELEMENTS base
  // elements (decision 0307): the stiff layers make it a chain of stiff pieces joined at their ends, and held only where
  // the coarsened grid happens to put a line, a support a few hundred millimetres long held at its two ends is bridged
  if (inp.layers.length) {
    const step = SUPPORT_HELD_ELEMENTS * Math.max(MIN_ELEMENT_MM, Math.max(La, Lb) / ELEMENTS_ALONG_LONGEST)
    for (const s of inp.supports) {
      if (s.pins) continue
      const [p0, p1, lines] = s.rect.x1 - s.rect.x0 >= s.rect.z1 - s.rect.z0 ? [s.rect.x0 - box.x0, s.rect.x1 - box.x0, fa] : [s.rect.z0 - box.z0, s.rect.z1 - box.z0, fb]
      const n = Math.ceil((p1 - p0) / step)
      for (let k = 1; k < n; k++) lines.push(p0 + ((p1 - p0) * k) / n)
    }
  }
  const { xa, xb } = buildLines(La, Lb, fa, fb, PLATE_MAX_ELEMENTS)
  const na = xa.length, nb = xb.length
  const nCells = (na - 1) * (nb - 1)
  const cells = new Uint8Array(nCells)
  const centreIn = (r: Rect, i: number, j: number): boolean => {
    const x = box.x0 + (xa[i] + xa[i + 1]) / 2, z = box.z0 + (xb[j] + xb[j + 1]) / 2
    return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1
  }
  const D = plateRigidity(inp.material, inp.grain, t)
  const rigidities: PlateRigidity[] = new Array(nCells)
  const pressure = new Float64Array(nCells)
  let freeArea = 0, solidArea = 0
  const free = new Uint8Array(nCells)
  const cellArea = (i: number, j: number): number => (xa[i + 1] - xa[i]) * (xb[j + 1] - xb[j])
  for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
    const c = j * (na - 1) + i
    cells[c] = inp.cutouts.some((r) => centreIn(r, i, j)) ? 0 : 1
    if (cells[c]) solidArea += cellArea(i, j)
  }
  // the own weight over the material there is: its total is the board's weight, however the grid cuts the holes
  const selfPressure = solidArea > 0 ? inp.selfN / solidArea : 0
  // per layer and cell its share of its rigidity across a and across b (0 where it does not lie)
  const shares = inp.layers.map((l) => layerShare(l, D, box, xa, xb, cells, centreIn))
  for (let j = 0; j < nb - 1; j++) {
    for (let i = 0; i < na - 1; i++) {
      const c = j * (na - 1) + i
      let Dc = D
      inp.layers.forEach((l, li) => {
        const sa = shares[li].a[c], sb = shares[li].b[c]
        if (sa > 0 || sb > 0) Dc = addRigidity(Dc, scaleRigidity(l.D, sa, sb))
      })
      rigidities[c] = Dc
      if (!cells[c]) continue
      pressure[c] = selfPressure
      if (!inp.covers.some((r) => centreIn(r, i, j))) {
        free[c] = 1
        freeArea += (xa[i + 1] - xa[i]) * (xb[j + 1] - xb[j])
      }
    }
  }
  // The payload goes on the free top; a payload set on a board that is covered all over
  // (Board.loadKg on a carrier under a stone layer) is spread over the whole face
  if (inp.payloadN > 0) {
    let area = freeArea
    if (area <= 0) {
      for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
        const c = j * (na - 1) + i
        if (cells[c]) { free[c] = 1; area += (xa[i + 1] - xa[i]) * (xb[j + 1] - xb[j]) }
      }
    }
    if (area > 0) for (let c = 0; c < nCells; c++) if (free[c]) pressure[c] += inp.payloadN / area
  }
  const local = (r: Rect, F: number): PatchLoad => ({ a0: r.x0 - box.x0, a1: r.x1 - box.x0, b0: r.z0 - box.z0, b1: r.z1 - box.z0, F })
  const patches = [...inp.placed.map((p) => local(p.rect, p.F)), ...inp.received.map((l) => local(l.rect, l.F))]

  // Supports as node sets
  const cover: number[][] = Array.from({ length: na * nb }, () => [])
  const nodeAt = (i: number, j: number): number => j * na + i
  const nearest = (lines: number[], p: number): number => lines.reduce((best, v, k) => (Math.abs(v - p) < Math.abs(lines[best] - p) ? k : best), 0)
  // Nodes on a fastened joint's row of fasteners: they hold both ways
  const fastener = new Uint8Array(na * nb)
  // per joint held over an area in a fastened mode, its row of fasteners: along a at b (else along b at a), local mm
  const rows = new Map<number, { alongA: boolean; at: number }>()
  inp.supports.forEach((s, si) => {
    const r = { a0: s.rect.x0 - box.x0, a1: s.rect.x1 - box.x0, b0: s.rect.z0 - box.z0, b1: s.rect.z1 - box.z0 }
    if (s.pins) {
      for (const p of s.pins) cover[nodeAt(nearest(xa, p.x - box.x0), nearest(xb, p.z - box.z0))].push(si)
      return
    }
    const lineA = r.a1 - r.a0 < TOL, lineB = r.b1 - r.b0 < TOL
    const fastened = pulls(s) && mode !== 'contact'
    // the row of fasteners: the middle line of the region, the way the region spans more of the board (rowAlongA)
    const row = (mark: (n: number) => void): void => {
      if (rowAlongA(r.a1 - r.a0, r.b1 - r.b0, La, Lb)) {
        const j = nearest(xb, (r.b0 + r.b1) / 2)
        rows.set(si, { alongA: true, at: xb[j] })
        for (let i = 0; i < na; i++) if (inside(xa[i], r.a0, r.a1)) mark(nodeAt(i, j))
      } else {
        const i = nearest(xa, (r.a0 + r.a1) / 2)
        rows.set(si, { alongA: false, at: xa[i] })
        for (let j = 0; j < nb; j++) if (inside(xb[j], r.b0, r.b1)) mark(nodeAt(i, j))
      }
    }
    if (fastened && !lineA && !lineB && mode !== 'fastened') {
      // fastened over an area (fastenedArea, clamped): the area still pushes (covered below), and its row of
      // fasteners also pulls
      row((n) => { fastener[n] = 1 })
    } else if (fastened && !lineA && !lineB) {
      // fastened over an area: its row of fasteners holds, both ways, and only it: a hinge, not a clamp. Had the area
      // pushed beside a pulling row, a 40 mm rail would clamp a screwed overhang inside its own width, with a pull
      // several times the load, and the rail at the other end would get almost nothing instead of the lever law's
      // pull (the fasteners' strength is not checked, so no such couple is assumed)
      row((n) => { cover[n].push(si); fastener[n] = 1 })
      return
    } else if (s.kind === 'end' || (s.kind === 'joint' && (lineA || lineB) && !(lineA && lineB))) {
      // the line on the end face, over the contact length
      const onEndA = r.a1 - r.a0 < r.b1 - r.b0   // the end face lies at a fixed a (an x end)
      const hold = (n: number): void => { cover[n].push(si); if (fastened) fastener[n] = 1 }
      if (onEndA) {
        const i = nearest(xa, r.a0)
        if (fastened) rows.set(si, { alongA: false, at: xa[i] })
        for (let j = 0; j < nb; j++) if (inside(xb[j], r.b0, r.b1)) hold(nodeAt(i, j))
      } else {
        const j = nearest(xb, r.b0)
        if (fastened) rows.set(si, { alongA: true, at: xb[j] })
        for (let i = 0; i < na; i++) if (inside(xa[i], r.a0, r.a1)) hold(nodeAt(i, j))
      }
      return
    }
    // a support that only pushes holds where the board bears on it (bearingOf); a joint pushing beside its pulling row
    // (fastenedArea, clamped) over its whole region, the couple of decision 0027
    const b = bears[si]
    if (b === null) return
    const h = b ?? r
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      if (!inside(xa[i], h.a0, h.a1) || !inside(xb[j], h.b0, h.b1)) continue
      cover[nodeAt(i, j)].push(si)
      if (fastened && lineA && lineB) fastener[nodeAt(i, j)] = 1
    }
  })
  // end contacts and joint lines are lines (the slope along them is held too), contact
  // areas and pins hold their nodes; joints hold in both directions
  // Fastened, only the row of fasteners is a line: the rest of the area holds its nodes, so
  // the row stays a hinge (held slopes beside it would clamp it and make the contact chatter)
  const isLine = (si: number, n: number): boolean => {
    const s = inp.supports[si]
    if (s.pins) return false
    if (s.kind === 'end') return true
    if (s.kind !== 'joint') return false
    const lineA = s.rect.x1 - s.rect.x0 < TOL, lineB = s.rect.z1 - s.rect.z0 < TOL
    if (lineA && lineB) return false
    // pressing (contact mode, or a joint that only presses): a line region is a line, an area holds its nodes as a resting
    // contact does; holding the slopes over an area would clamp the board in a contact that only presses
    if (mode === 'contact' || s.pushOnly) return lineA || lineB
    return fastener[n] === 1
  }
  const group = (line: boolean, joint: boolean): number[] =>
    cover.flatMap((c, n) => (c.length && c.some((si) => isLine(si, n)) === line && (fastener[n] === 1) === joint ? [n] : []))
  const lineNodes = group(true, false), otherNodes = group(false, false)
  const jointLines = group(true, true), jointNodes = group(false, true)

  const res = solvePlate({
    xa, xb, cells,
    rigidity: (c) => rigidities[c],
    pressure,
    patches,
    supports: [
      { nodes: lineNodes, unilateral: true, line: true }, { nodes: otherNodes, unilateral: true },
      { nodes: jointLines, unilateral: false, line: true, clamped: mode === 'clamped' }, { nodes: jointNodes, unilateral: false }
    ],
    // no warm start: the contact problem can have several solutions, and starting from an earlier one made
    // the result depend on what was computed before
  })
  if (!res) return null
  const held = markJoints(res.held, cover, inp.supports)

  // Utilisation from this board's own share of the moment (a layer on top takes the rest)
  const props = inPlane(inp.material, inp.grain, 'x', 'z', true)
  // A board narrower than BEAM_ACROSS_FROM thicknesses (a 40 × 60 timber) is a beam: only its bending along the length
  // counts; across, it is too deep for plate bending. From there to SHORT_SPAN_THICKNESSES thicknesses the bending across
  // counts in proportion, so a board a few millimetres wider does not jump from a beam to a plate (decision 0120)
  const acrossShare = (narrow: number, wide: number): number => (narrow >= wide ? 1
    : Math.min(1, Math.max(0, (narrow / t - BEAM_ACROSS_FROM) / (SHORT_SPAN_THICKNESSES - BEAM_ACROSS_FROM))))
  // a section of parts side by side bends across as its narrowest part does (decision 0305)
  const across = (narrow: number, wide: number): number => (inp.partsAcross !== undefined && narrow <= wide ? Math.min(narrow, inp.partsAcross) : narrow)
  const wa = acrossShare(across(La, Lb), Lb), wb = acrossShare(across(Lb, La), La)
  // a section of parts side by side sags as one beam in the share its parts are beams across (sectionSag, decision 0436);
  // its length runs along its box's longer side, as services/static-composite sectionShape reads it (x on a tie)
  const alongA = !(Lb > La + 1e-9)
  const w = inp.partsAcross !== undefined ? sectionSag(res.w, xa, xb, cells, alongA, 1 - (alongA ? wb : wa)) : res.w
  const nodes = na * nb
  const u = new Float32Array(nodes)
  let uMax = 0, uNode = 0
  const layerK = inp.layers.length ? shares.map((sh) => layerCurvature(sh, na, nb, cells, res.cornerK)) : null
  for (let n = 0; n < nodes; n++) {
    if (!res.nodeActive[n]) continue
    const M = layerK ? hostMoments(n, D, inp.layers, shares, layerK, na, nb, cells, res.cornerK) : plateMoments(D, res.kaa[n], res.kbb[n], res.kab[n])
    const k = 6 / (t * t)
    u[n] = utilisationAt(props, wa * k * M.Ma, wb * k * M.Mb, Math.min(wa, wb) * k * M.Mab)
    uMax = Math.max(uMax, u[n])
  }
  uNode = Math.max(0, peakNode(u))
  const s = sagFrom(w, deepSpansOff(plateRefs(xa, xb, res.held, res.nodeActive), SHORT_SPAN_THICKNESSES * t), inp.limits)
  const ax = xa.map((v) => v + box.x0), bz = xb.map((v) => v + box.z0)
  const reactions = collectReactions(res.R, res.held, cover, (n, si) => {
    const sup = inp.supports[si]
    const i = n % na, j = Math.floor(n / na)
    const pin = sup.pins?.find((p) => nearest(xa, p.x - box.x0) === i && nearest(xb, p.z - box.z0) === j)
    if (pin) return { rect: { x0: pin.x, x1: pin.x, z0: pin.z, z1: pin.z }, y: box.y0 }
    const y = sup.kind === 'joint' ? (sup.y0 + sup.y1) / 2 : box.y0
    const [x0, x1] = tributary(ax, i), [z0, z1] = tributary(bz, j)
    const r = sup.rect
    return {
      rect: { x0: Math.max(x0, r.x0), x1: Math.max(Math.max(x0, r.x0), Math.min(x1, r.x1)), z0: Math.max(z0, r.z0), z1: Math.max(Math.max(z0, r.z0), Math.min(z1, r.z1)) },
      y
    }
  }, (si) => pulls(inp.supports[si]))
  // where a joint held it beyond a hinge: the couple of its push and pull, and a clamp's moment (decision 0397)
  let couples: JointCouple[] | undefined
  if ((mode === 'fastenedArea' || mode === 'clamped') && rows.size) {
    const loads: { a: number; b: number; F: number }[] = []
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
      const c = j * (na - 1) + i
      if (pressure[c] !== 0) loads.push({ a: (xa[i] + xa[i + 1]) / 2, b: (xb[j] + xb[j + 1]) / 2, F: pressure[c] * cellArea(i, j) })
    }
    for (const p of patches) loads.push({ a: (p.a0 + p.a1) / 2, b: (p.b0 + p.b1) / 2, F: p.F })
    const lever = (si: number, a: number, b: number): number => { const r = rows.get(si)!; return r.alongA ? b - r.at : a - r.at }
    couples = jointCouples(nodeForces(res.R, res.held, cover, (si) => pulls(inp.supports[si])), rows,
      (si, n) => lever(si, xa[n % na], xb[Math.floor(n / na)]),
      (si) => loads.reduce((m, l) => m + l.F * lever(si, l.a, l.b), 0) - Array.from(res.R).reduce((m, R, n) => m + (res.held[n] ? R * lever(si, xa[n % na], xb[Math.floor(n / na)]) : 0), 0),
      mode === 'clamped')
  }
  return {
    field: { axes: ['x', 'z'], a: ax, b: bz, cells, u, sag: s.sag, w: Float32Array.from(w), held },
    uMax, uNode, sagNode: s.node, uStress: uMax, uBuckling: 0,
    ratio: s.ratio, deflectionMm: s.deflectionMm, allowableMm: s.allowableMm, spanMm: s.spanMm, cantilever: s.cantilever,
    reactions,
    ...(couples ? { couples } : {}),
    ...(layerK ? { layerCurvature: layerK } : {})
  }
}

/** The cells around node (i, j) that have material, each with the node's corner index in it (plate.ts cellNodes order) */
function cellsAround(i: number, j: number, na: number, nb: number, cells: Uint8Array): { cell: number; corner: number }[] {
  const out: { cell: number; corner: number }[] = []
  // corner k of cell (ci, cj): 0 (ci, cj), 1 (ci + 1, cj), 2 (ci + 1, cj + 1), 3 (ci, cj + 1)
  for (const [ci, cj, corner] of [[i, j, 0], [i - 1, j, 1], [i - 1, j - 1, 2], [i, j - 1, 3]] as const) {
    if (ci < 0 || cj < 0 || ci >= na - 1 || cj >= nb - 1) continue
    const cell = cj * (na - 1) + ci
    if (cells[cell]) out.push({ cell, corner })
  }
  return out
}

/**
 * The sag of a section of lying parts side by side (services/static-composite, decision 0436): glued, or screwed close
 * enough to sag together (decision 0305), its parts deflect alike along it, as one beam. At each grid line across its
 * length (along a when `alongA`) the deflection is the mean of the plate's over the section's width there, each node by
 * the width of material beside it on that line: the sag of the section's middle. That mean counts in the share `beam` the
 * section is a beam across (1 − its parts' share of plate bending across, decision 0120: all of it for parts narrower than
 * two thicknesses, none from four); a plate across keeps its own deflection. So a part of a section sags as the section
 * does where they are glued together, and as itself where it reaches beyond the others. Not in it: the turn of the section
 * about its length where its load lies on one part and its supports are under another (the plate gives it; decision 0305
 * rates no twist).
 */
function sectionSag(w: ArrayLike<number>, xa: number[], xb: number[], cells: Uint8Array, alongA: boolean, beam: number): Float64Array {
  const out = Float64Array.from(w)
  if (!(beam > 0)) return out
  const na = xa.length, nb = xb.length
  const [stations, acrossLines] = alongA ? [na, xb] : [nb, xa]
  const node = (s: number, k: number): number => (alongA ? k * na + s : s * na + k)
  const solid = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < na - 1 && j < nb - 1 && cells[j * (na - 1) + i] === 1
  // the interval k..k+1 across the line at station s has material on one side of the line or the other
  const filled = (s: number, k: number): boolean => (alongA ? solid(s - 1, k) || solid(s, k) : solid(k, s - 1) || solid(k, s))
  for (let s = 0; s < stations; s++) {
    const weight = new Float64Array(acrossLines.length)
    for (let k = 0; k + 1 < acrossLines.length; k++) {
      if (!filled(s, k)) continue
      const half = (acrossLines[k + 1] - acrossLines[k]) / 2
      weight[k] += half
      weight[k + 1] += half
    }
    let sum = 0, width = 0
    for (let k = 0; k < acrossLines.length; k++) { sum += weight[k] * w[node(s, k)]; width += weight[k] }
    if (!(width > 0)) continue
    const mean = sum / width
    for (let k = 0; k < acrossLines.length; k++) if (weight[k] > 0) out[node(s, k)] = beam * mean + (1 - beam) * w[node(s, k)]
  }
  return out
}

/**
 * A layer's moment builds up from a free end over this many of its thicknesses (decision 0120). A stone piece resting on
 * a carrier carries no moment at its own end: at the joint between two pieces, 0 mm or 3 mm wide, the carrier under it
 * carries the moment of both, and the layer takes its full share only a transfer length further in. Before, a layer
 * stiffened every cell its middle lay over, fully, up to its edge: two pieces butted at 0 mm bent as one stone, and with
 * a 3 mm joint the one cell between them, the carrier alone, bent so much more that the pieces beside it read its
 * curvature as theirs (a piece from 1 % to several hundred per cent for 3 mm, the same forces and 0.01 mm of sag).
 */
const LAYER_TRANSFER_THICKNESSES = 1

/** A load narrower than two elements of a lying board gets a grid line at its middle from this share of all it carries */
const NARROW_LOAD_SHARE = 0.05

/**
 * The share of a layer's rigidity a cell [p0, p1] gets along one axis: the layer's rigidity there rises from 0 at its free
 * ends e0, e1 to full a transfer length `len` in (g = min(1, (p − e0)/len, (e1 − p)/len), at least 0), and the cell gets
 * the rigidity that bends as much as the stretch does: the harmonic mean of Dh + g·Dl over it (exact, g is piecewise
 * linear). So the joint between two pieces bends by its width plus the transfer lengths whatever the grid does with
 * it: a joint narrower than a cell is in the cell's mean, not lost when grid lines closer than 1.5 mm are merged.
 */
function layerShareAlong(p0: number, p1: number, e0: number, e1: number, len: number, Dh: number, Dl: number): number {
  const g = (p: number): number => Math.max(0, Math.min(1, (p - e0) / len, (e1 - p) / len))
  if (!(Dl > 0)) return 0
  if (!(p1 > p0)) return g(p0)
  const xs = [p0, ...[e0, e0 + len, e1 - len, e1, (e0 + e1) / 2].filter((p) => p > p0 && p < p1).sort((p, q) => p - q), p1]
  let compliance = 0
  for (let k = 0; k + 1 < xs.length; k++) {
    const d = xs[k + 1] - xs[k]
    if (!(d > 0)) continue
    const A = Dh + g(xs[k]) * Dl, B = Dh + g(xs[k + 1]) * Dl
    compliance += Math.abs(B - A) <= 1e-12 * A ? d / A : (d * Math.log(B / A)) / (B - A)
  }
  return Math.min(1, Math.max(0, ((p1 - p0) / compliance - Dh) / Dl))
}

/**
 * The share of a layer's rigidity per cell of the board it rests on (layerShareAlong): across a (its Da) by its free
 * ends along a, across b (its Db) by those along b; 0 for a cell its middle does not lie on. An edge of the layer on
 * the board's own outline is no free end there (both end together).
 */
function layerShare(
  l: LyingInput['layers'][number], D: PlateRigidity, box: StaticBox, xa: number[], xb: number[], cells: Uint8Array,
  centreIn: (r: Rect, i: number, j: number) => boolean
): { a: Float64Array; b: Float64Array } {
  const na = xa.length, nb = xb.length
  const len = LAYER_TRANSFER_THICKNESSES * l.t
  const free = (edge: number, outline: number): boolean => Math.abs(edge - outline) > TOL
  const ex0 = free(l.rect.x0, box.x0) ? l.rect.x0 : -Infinity, ex1 = free(l.rect.x1, box.x1) ? l.rect.x1 : Infinity
  const ez0 = free(l.rect.z0, box.z0) ? l.rect.z0 : -Infinity, ez1 = free(l.rect.z1, box.z1) ? l.rect.z1 : Infinity
  const along = Array.from({ length: na - 1 }, (_, i) => layerShareAlong(box.x0 + xa[i], box.x0 + xa[i + 1], ex0, ex1, len, D.Da, l.D.Da))
  const across = Array.from({ length: nb - 1 }, (_, j) => layerShareAlong(box.z0 + xb[j], box.z0 + xb[j + 1], ez0, ez1, len, D.Db, l.D.Db))
  const a = new Float64Array((na - 1) * (nb - 1)), b = new Float64Array((na - 1) * (nb - 1))
  for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
    const c = j * (na - 1) + i
    if (!cells[c] || !centreIn(l.rect, i, j)) continue
    a[c] = along[i]; b[c] = across[j]
  }
  return { a, b }
}

/** A rigidity with its part across a taken sa times, across b sb times, coupling and twist the smaller (stays positive) */
const scaleRigidity = (d: PlateRigidity, sa: number, sb: number): PlateRigidity =>
  ({ Da: sa * d.Da, Db: sb * d.Db, D1: Math.min(sa, sb) * d.D1, Dab: Math.min(sa, sb) * d.Dab })

/**
 * The curvature a layer shares with the board under it, per node of that board (LayerCurvature): over the cells the
 * layer lies on only, each weighted by the layer's share there (layerShare), so its moment is its rigidity times these.
 */
function layerCurvature(sh: { a: Float64Array; b: Float64Array }, na: number, nb: number, cells: Uint8Array, cornerK: Float64Array): LayerCurvature {
  const nodes = na * nb
  const out: LayerCurvature = {
    aa: new Float64Array(nodes), bb: new Float64Array(nodes), aaM: new Float64Array(nodes), bbM: new Float64Array(nodes), abM: new Float64Array(nodes),
    edgeA: new Uint8Array(nodes), edgeB: new Uint8Array(nodes)
  }
  const lies = (ci: number, cj: number): boolean => ci >= 0 && cj >= 0 && ci < na - 1 && cj < nb - 1 && (sh.a[cj * (na - 1) + ci] > 0 || sh.b[cj * (na - 1) + ci] > 0)
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
    const n = j * na + i
    // on one side of the node only, inside the board (its own outline is no free end of the layer)
    if (i > 0 && i < na - 1 && (lies(i - 1, j - 1) || lies(i - 1, j)) !== (lies(i, j - 1) || lies(i, j))) out.edgeA[n] = 1
    if (j > 0 && j < nb - 1 && (lies(i - 1, j - 1) || lies(i, j - 1)) !== (lies(i - 1, j) || lies(i, j))) out.edgeB[n] = 1
    const on = cellsAround(i, j, na, nb, cells).filter(({ cell }) => sh.a[cell] > 0 || sh.b[cell] > 0)
    for (const { cell, corner } of on) {
      const at = (cell * 4 + corner) * 3, sa = sh.a[cell], sb = sh.b[cell], m = Math.min(sa, sb)
      out.aa[n] += sa * cornerK[at]; out.bb[n] += sb * cornerK[at + 1]
      out.aaM[n] += m * cornerK[at]; out.bbM[n] += m * cornerK[at + 1]; out.abM[n] += m * cornerK[at + 2]
    }
    if (on.length) for (const k of ['aa', 'bb', 'aaM', 'bbM', 'abM'] as const) out[k][n] /= on.length
  }
  return out
}

const addRigidity = (p: PlateRigidity, q: PlateRigidity): PlateRigidity => ({ Da: p.Da + q.Da, Db: p.Db + q.Db, D1: p.D1 + q.D1, Dab: p.Dab + q.Dab })

/**
 * The board's own moments at node n where layers rest on it: in each cell around the node its own rigidity times the
 * cell's curvature there, and at a free end of a layer (LayerCurvature edgeA, edgeB) also the layer's moment across that
 * end: the layer carries none there, the board under it all of it (the joint between two stone pieces, 0 mm or 3 mm
 * wide, the same).
 */
function hostMoments(
  n: number, D: PlateRigidity, layers: LyingInput['layers'], shares: { a: Float64Array; b: Float64Array }[], layerK: LayerCurvature[],
  na: number, nb: number, cells: Uint8Array, cornerK: Float64Array
): { Ma: number; Mb: number; Mab: number } {
  const around = cellsAround(n % na, Math.floor(n / na), na, nb, cells)
  let Ma = 0, Mb = 0, Mab = 0
  for (const { cell, corner } of around) {
    const at = (cell * 4 + corner) * 3
    const ka = cornerK[at], kb = cornerK[at + 1], kt = cornerK[at + 2]
    let a = D, b = D, tw = D
    layerK.forEach((lc, li) => {
      const sa = shares[li].a[cell], sb = shares[li].b[cell]
      if (!(sa > 0 || sb > 0) || !(lc.edgeA[n] || lc.edgeB[n])) return
      const L = scaleRigidity(layers[li].D, sa, sb)
      if (lc.edgeA[n]) a = addRigidity(a, L)
      if (lc.edgeB[n]) b = addRigidity(b, L)
      tw = addRigidity(tw, L)
    })
    Ma += -(a.Da * ka + a.D1 * kb)
    Mb += -(b.D1 * ka + b.Db * kb)
    Mab += -tw.Dab * kt
  }
  const c = around.length || 1
  return { Ma: Ma / c, Mb: Mb / c, Mab: Mab / c }
}

/**
 * The field of a layer (stone on a carrier board) from the plate it rests on: the common curvature over the cells it
 * lies on (LayerCurvature) with the layer's own rigidity gives its share of the moment, which builds up from its free
 * ends (layerShare); the carrier's deflection is its deflection. `index`: its place in the carrier's LyingInput.layers.
 */
export function layerField(own: StaticField, layer: { material: Material; grain?: WorldAxis; t: number }, host: FeOutcome, index: number): { field: StaticField; uMax: number; uNode: number } | null {
  const hf = host.field
  const lc = host.layerCurvature?.[index]
  if (!lc || hf.axes[1] !== 'z') return null
  const na = hf.a.length
  const D = plateRigidity(layer.material, layer.grain, layer.t)
  const props = inPlane(layer.material, layer.grain, 'x', 'z', true)
  // the layer's moments at the carrier's nodes, from its share of its rigidity there (none at its own free ends)
  const nodes = lc.aa.length
  const Ma = new Float64Array(nodes), Mb = new Float64Array(nodes), Mab = new Float64Array(nodes)
  for (let n = 0; n < nodes; n++) {
    Ma[n] = lc.edgeA[n] ? 0 : -(D.Da * lc.aa[n] + D.D1 * lc.bbM[n])
    Mb[n] = lc.edgeB[n] ? 0 : -(D.D1 * lc.aaM[n] + D.Db * lc.bb[n])
    Mab[n] = lc.edgeA[n] || lc.edgeB[n] ? 0 : -D.Dab * lc.abM[n]
  }
  const sample = (arr: ArrayLike<number>, x: number, z: number): number => {
    const i = Math.min(na - 2, Math.max(0, hf.a.findIndex((v, k) => k < na - 1 && x <= hf.a[k + 1])))
    const j = Math.min(hf.b.length - 2, Math.max(0, hf.b.findIndex((v, k) => k < hf.b.length - 1 && z <= hf.b[k + 1])))
    const s = Math.min(1, Math.max(0, (x - hf.a[i]) / (hf.a[i + 1] - hf.a[i])))
    const r = Math.min(1, Math.max(0, (z - hf.b[j]) / (hf.b[j + 1] - hf.b[j])))
    const v = (ii: number, jj: number): number => arr[jj * na + ii]
    return (1 - s) * (1 - r) * v(i, j) + s * (1 - r) * v(i + 1, j) + s * r * v(i + 1, j + 1) + (1 - s) * r * v(i, j + 1)
  }
  const n = own.a.length * own.b.length
  const u = new Float32Array(n), w = new Float32Array(n), sag = new Float32Array(n)
  let uMax = 0, uNode = 0
  for (let j = 0; j < own.b.length; j++) {
    for (let i = 0; i < own.a.length; i++) {
      const k = j * own.a.length + i
      const x = own.a[i], z = own.b[j]
      const f = 6 / (layer.t * layer.t)
      u[k] = utilisationAt(props, f * sample(Ma, x, z), f * sample(Mb, x, z), f * sample(Mab, x, z))
      w[k] = sample(hf.w, x, z)
      sag[k] = sample(hf.sag, x, z)
      if (u[k] > uMax) { uMax = u[k]; uNode = k }
    }
  }
  return { field: { ...own, u, w, sag, held: new Uint8Array(n) }, uMax, uNode }
}

// ── Standing board: plane stress ───────────────────────────────────────────

export interface StandingInput {
  box: StaticBox
  /** Horizontal axis in the board's plane (the other one is its thickness) */
  along: 'x' | 'z'
  material: Material
  grain?: WorldAxis
  supports: ContactSupport[]
  /** Own weight, N: spread evenly over the plane (its total stays this, also for a bounding box) */
  weightN: number
  received: EnteringLoad[]
  /** Check Euler buckling (a standing panel or post), with this axial load, N */
  bucklingN: number | null
  /**
   * The longest unbraced stretch of its height (world y0, y1), pinned at both ends:
   * the whole height, or less where joints along it brace the panel. Default: the height.
   */
  bucklingGap?: [number, number]
  /**
   * Nothing holds its top sideways (services/static-sim freeTopOf, decision 0471): from `hold` (world y) up it is free, and
   * below that hold `back` mm run down to the next one (0: it is taken as clamped at the hold). Checked as a free post too,
   * besides the stretch bucklingGap names
   */
  freeTop?: { hold: number; back: number }
  /** The base is fastened: its supports hold in both directions (a panel the carcass keeps from tipping) */
  fastened?: boolean
  /** Its deflection limits (static-calc DeflectionLimits); missing: span/300 and span/200 */
  limits?: DeflectionLimits
  /** Cutouts through it, in its plane: from a0 to a1 along it, from y0 to y1 in world height */
  cutouts?: { a0: number; a1: number; y0: number; y1: number }[]
  /**
   * Parts joined into one section in this plane (services/static-composite, decision 0305): each part's rectangle in the
   * plane (along, world height) with its thickness. A cell has the thickness of the parts over it, none where there is
   * no part; a support holds at its own height and line, not at the outline of the whole. Missing: one board, its box.
   */
  parts?: { a0: number; a1: number; y0: number; y1: number; t: number }[]
  /** The thickness buckling out of the plane is computed with, where it is not the thickness (parts screwed beside each other) */
  bucklingT?: number
}

/**
 * A grid row next to a line where a load enters is at least this share of an element high (S14). A load bearing on a
 * strip a few millimetres wide (a beam on the edge of a post top) enters at the nodes of its line; a row only a few
 * millimetres high under it (the end of a joint's region just below the top) has cells many times wider than high, and
 * their corner stresses read the concentrated load several times over: a post went from 95 % to 370 % for a joint
 * ending 5 mm below its top instead of 1 mm, the same forces.
 */
const THIN_ROW_SHARE = 0.5

/**
 * Where a height of a standing board (from its foot) goes on its grid: the board's outline (0 and H) and the lines where
 * load enters, the strongest first, are lines; a height closer than THIN_ROW_SHARE of an element to one of them, and not
 * on it, is taken onto the nearest (a weaker load line, the edge of a support's region). So no thin row lies next to a
 * line where load enters. A load moved so is moved by less than half an element along its own direction, which changes
 * no force; a region moved so holds the nodes of the line it is moved to, as a coarser grid would. Cutout edges stay.
 */
export function rowSnap(loads: { y: number; F: number }[], H: number, longest: number): (y: number) => number {
  const min = THIN_ROW_SHARE * Math.max(MIN_ELEMENT_MM, longest / ELEMENTS_ALONG_LONGEST)
  const byLine = new Map<number, number>()
  for (const l of loads) byLine.set(l.y, (byLine.get(l.y) ?? 0) + Math.abs(l.F))
  const anchors = [0, H]
  const nearest = (y: number): number | null => {
    let best: number | null = null
    for (const a of anchors) if (Math.abs(a - y) < min && (best === null || Math.abs(a - y) < Math.abs(best - y))) best = a
    return best
  }
  // the strongest load lines first (then the lower), each a line unless it lies next to one already
  for (const [y] of [...byLine].sort((p, q) => q[1] - p[1] || p[0] - q[0])) if (y > 0 && y < H && nearest(y) === null) anchors.push(y)
  return (y) => {
    const a = nearest(y)
    return a === null || Math.abs(a - y) <= TOL ? y : a
  }
}

/**
 * How far the stresses at each node of a standing board's grid are read at the corners of the cells around it (1, as
 * everywhere) rather than at their centres (0): at a node where a load narrower than an element (`h`) enters, in
 * proportion to its width, a point (a shelf pin) at the centres. There the load is concentrated on a few nodes, and the
 * corner stresses grow without bound as the cells there get smaller (a beam bearing on 2 mm of a post top: 76 % with a 40
 * mm row under it, 138 % with a 20 mm row, 370 % with a 5 mm row, the same forces); at the centres they are what the load
 * spreads to. A load spread over an element or more (a payload along a rail's top edge, a shelf's end along a side) is read
 * at the corners, where a beam's extreme fibre is. A load's width is that of all a part hands on that line.
 */
function loadNodes(loads: { from: string; a0: number; a1: number; b: number; F: number }[], xa: number[], xb: number[], h: number): Float64Array {
  const na = xa.length
  const out = new Float64Array(na * xb.length).fill(1)
  const nearest = (lines: number[], p: number): number => lines.reduce((best, v, k) => (Math.abs(v - p) < Math.abs(lines[best] - p) ? k : best), 0)
  const groups = new Map<string, { j: number; p0: number; p1: number; pieces: { p0: number; p1: number }[] }>()
  for (const l of loads) {
    if (l.F === 0) continue
    const j = nearest(xb, l.b)
    if (Math.abs(xb[j] - l.b) > TOL) continue   // between two lines: spread over both rows by the shape functions, no node takes it alone
    const p0 = Math.min(l.a0, l.a1), p1 = Math.max(l.a0, l.a1)
    const g = groups.get(`${l.from}|${j}`) ?? { j, p0, p1, pieces: [] }
    g.p0 = Math.min(g.p0, p0); g.p1 = Math.max(g.p1, p1); g.pieces.push({ p0, p1 })
    groups.set(`${l.from}|${j}`, g)
  }
  for (const g of groups.values()) {
    for (const p of g.pieces) {
      // a point (a pin) is a point however many a part hands on that line; a stretch counts by the part's whole width there
      const k = p.p1 - p.p0 < TOL ? 0 : Math.min(1, (g.p1 - g.p0) / h)
      if (k >= 1) continue
      const nodes = p.p1 - p.p0 < TOL ? [nearest(xa, (p.p0 + p.p1) / 2)] : xa.flatMap((x, i) => (inside(x, p.p0, p.p1) ? [i] : []))
      for (const i of nodes) out[g.j * na + i] = Math.min(out[g.j * na + i], k)
    }
  }
  return out
}

/** How far beyond its contact timber pressed across the grain bears on each side, mm (EN 1995-1-1 6.1.5: l + 2 × 30 mm) */
export const BEARING_SPREAD_MM = 30

/**
 * The bearing stress of each part resting on a standing board's top edge, as a utilisation at the top nodes it covers: what
 * it hands down there, in all, over the area it touches the edge in, in compression against the strength along the board's
 * height: the bearing a hand calculation takes (decision 0195). It does not depend on a grid, neither this board's nor the
 * giver's: a beam on 2 mm of a 60 mm post top bears 1495 N on 120 mm², 12.5 N/mm², whatever the cells under it; and a
 * part whose own solution on rigid supports leans on one corner node of a wider contact, or holds there by a couple (a push
 * beside a pull), bears with what is left of its pieces over the whole contact (EnteringLoad.contact), not with one piece
 * over that node's few square millimetres. Point loads (shelf pins in their holes) and lines are no bearing on the edge;
 * pins are compared with their capacity (services/static-sim).
 */
function bearingOnTop(inp: StandingInput, xa: number[], xb: number[]): Float64Array {
  const na = xa.length, top = (xb.length - 1) * na
  const out = new Float64Array(na * xb.length)
  for (const g of topBearings(inp)) for (let i = 0; i < na; i++) if (inside(xa[i], g.a0, g.a1)) out[top + i] = Math.max(out[top + i], g.u)
  return out
}

/** What one part presses a standing board's top edge with (topBearings): all it hands there (N), from a0 to a1 along the
 *  board from its start, and the bearing stress as a utilisation */
export interface TopBearing { from: string; F: number; a0: number; a1: number; u: number }

/**
 * The bearing of each part that presses on a standing board's top edge (bearingOnTop, decisions 0195 and 0306): per giver
 * what it hands there in all, over the region it touches the edge in, against the board's strength in compression along
 * its height. Also read for a block that is not solved as a grid (services/static-bracket, decision 0313).
 */
export function topBearings(inp: Pick<StandingInput, 'box' | 'along' | 'received' | 'material' | 'grain'>): TopBearing[] {
  const { box, along } = inp
  const across = along === 'x' ? 'z' : 'x'
  const lo = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x0 : r.z0)
  const hi = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x1 : r.z1)
  const props = inPlane(inp.material, inp.grain, along, 'y', false)
  const length = hi(box, along) - lo(box, along)
  const out: TopBearing[] = []
  const byGiver = new Map<string, { F: number; area: number; a0: number; a1: number; seen: Set<string> }>()
  // the area of a region on the top edge: its length along the board times what of its width lies on the board
  const onEdge = (r: Rect): number => {
    const len = hi(r, along) - lo(r, along)
    const wide = Math.min(hi(r, across), hi(box, across)) - Math.max(lo(r, across), lo(box, across))
    return len > 0 && wide > 0 ? len * wide : 0
  }
  for (const l of inp.received) {
    // every piece a part hands on the top, pressing or pulling: only what is left of a couple presses the edge
    if (l.F === 0 || Math.abs(l.y - box.y1) > TOL) continue
    // the region the giver touches the edge in, counted once however many pieces it hands there; a contact that is a
    // line or a point (an end, a pin) has no area: then the piece itself
    const region = l.contact && onEdge(l.contact) > 0 ? l.contact : l.rect
    const area = onEdge(region)
    if (!(area > 0)) continue
    const g = byGiver.get(l.from) ?? { F: 0, area: 0, a0: Infinity, a1: -Infinity, seen: new Set<string>() }
    g.F += l.F
    const key = `${region.x0}|${region.x1}|${region.z0}|${region.z1}`
    if (region === l.rect || !g.seen.has(key)) { g.area += area; g.seen.add(key) }
    g.a0 = Math.min(g.a0, lo(region, along) - lo(box, along)); g.a1 = Math.max(g.a1, hi(region, along) - lo(box, along))
    byGiver.set(l.from, g)
  }
  // timber pressed across its grain (a post on a batten on edge) bears over the contact and up to BEARING_SPREAD_MM on each
  // side where the timber goes on: the effective length of EN 1995-1-1 6.1.5, k_c,90 taken as 1 (decision 0306)
  const spread = props.wood && props.fb.c < props.fa.c ? BEARING_SPREAD_MM : 0
  for (const [from, g] of byGiver) {
    if (!(g.F > 0)) continue
    const len = g.a1 - g.a0, grown = len > 0 ? len + Math.min(spread, Math.max(0, g.a0)) + Math.min(spread, Math.max(0, length - g.a1)) : len
    out.push({ from, F: g.F, a0: g.a0, a1: g.a1, u: utilisationAt(props, 0, -g.F / (len > 0 ? (g.area * grown) / len : g.area), 0) })
  }
  return out
}

/**
 * The strengths a standing board is held against where it is sheared and pressed, not bent (services/static-bracket,
 * decision 0313): in shear in its plane, and in compression along its height (along the grain of a block whose grain
 * stands, across the grain of one whose grain lies). Of the material handed in: under a permanent load, its long-term values.
 */
export function standingStrengths(material: Material, grain: WorldAxis | undefined, along: 'x' | 'z'): { shear: number; down: number } {
  const p = inPlane(material, grain, along, 'y', false)
  return { shear: p.fv, down: p.fb.c }
}

/**
 * A standing board longer than BEAM_FROM depths is a beam in part, and from BEAM_FULL depths in full (decision 0314): a
 * batten on edge, a rail, a post. Up to BEAM_FROM it is a panel or a block: below a span of three depths a member is a
 * deep beam, not a beam (EN 1992-1-1 5.3.1 (3)), and from four the check takes a span as a span (SHORT_SPAN_THICKNESSES).
 * Between the two in proportion, so nothing jumps at a size (decision 0120).
 */
const BEAM_FROM = 3
const BEAM_FULL = SHORT_SPAN_THICKNESSES
/** A beam's moment and shear are read at its grid lines, at its loads and at this many even steps along it */
const SECTION_CUTS = 200

/**
 * How far a standing board of length La and height H is rated as a beam (0: by the stresses of its grid; 1: by the forces
 * in its sections and by its bearings; between, in proportion): by its length over its depth, whichever way it stands.
 */
export function beamShare(La: number, H: number): number {
  const depth = Math.min(La, H)
  return depth > 0 ? Math.min(1, Math.max(0, (Math.max(La, H) / depth - BEAM_FROM) / (BEAM_FULL - BEAM_FROM))) : 0
}

/**
 * The utilisation of each section of a slender standing board, per node of its grid (decision 0314): from the forces on
 * the board (its loads, its weight, the reactions of its supports) the forces in each cut (utils/fe/sections), and from
 * them the stresses a hand calculation takes: bending M / W and shear 1.5 V / A in a member lying along (EN 1995-1-1
 * 6.1.6, 6.1.7), compression N / A with bending M / W in an upright one (6.2.4). Every node of a cut has its value.
 */
function sectionUtilisation(
  props: InPlane, xa: number[], xb: number[], t: number, loads: LineLoad[], weightN: number, R: Float64Array,
  bearings: { r0: number; r1: number; at: number }[] = []
): Float64Array {
  const na = xa.length, nb = xb.length, La = xa[na - 1], H = xb[nb - 1]
  const out = new Float64Array(na * nb)
  const within = (p: number): number => Math.min(La, Math.max(0, p))
  if (La >= H) {
    const pieces: SpanForce[] = loads.filter((l) => l.F !== 0).map((l) => ({ a0: within(l.a0), a1: within(l.a1), F: l.F }))
    const reactions: SpanForce[] = []
    for (let n = 0; n < R.length; n++) if (R[n] !== 0) reactions.push({ a0: xa[n % na], a1: xa[n % na], F: -R[n] })
    // for the shear, a load on the top within the member's depth of the edge of what it rests on goes straight into that
    // support (EN 1995-1-1 6.1.7(3)): a post standing over a pad is no shear in the batten between them
    const onTop = loads.filter((l) => l.F !== 0 && l.b >= H - TOL)
    const sheared: SpanForce[] = loads.filter((l) => l.F !== 0 && l.b < H - TOL).map((l) => ({ a0: within(l.a0), a1: within(l.a1), F: l.F }))
    for (const l of onTop) {
      let p0 = within(Math.min(l.a0, l.a1)), p1 = within(Math.max(l.a0, l.a1)), F = l.F
      for (const b of bearings) {
        const q0 = Math.max(p0, b.r0 - H), q1 = Math.min(p1, b.r1 + H)
        if (p1 - p0 < TOL ? p0 >= b.r0 - H && p0 <= b.r1 + H : q1 > q0) {
          const share = p1 - p0 < TOL ? F : (F * (q1 - q0)) / (p1 - p0)
          sheared.push({ a0: b.at, a1: b.at, F: share })
          // what is left of the piece beside that stretch stays where it is
          if (p1 - p0 >= TOL) {
            if (q0 > p0 + TOL) sheared.push({ a0: p0, a1: q0, F: (F * (q0 - p0)) / (p1 - p0) })
            if (q1 < p1 - TOL) sheared.push({ a0: q1, a1: p1, F: (F * (p1 - q1)) / (p1 - p0) })
          }
          F = 0
          break
        }
      }
      if (F !== 0) sheared.push({ a0: p0, a1: p1, F })
    }
    // the moment and the shear where they are largest, not only at the grid lines (under a load narrower than an
    // element the peak lies between two lines): read at every line, at the ends and middle of every load, and at a fine
    // even spacing, and each grid node takes the largest of the cuts nearer to it than to its neighbours
    const cuts = [...new Set([...xa, ...pieces.flatMap((f) => [f.a0, f.a1, (f.a0 + f.a1) / 2]), ...Array.from({ length: SECTION_CUTS + 1 }, (_, k) => (La * k) / SECTION_CUTS)])]
      .filter((x) => x >= 0 && x <= La).sort((p, q) => p - q)
    const sM = alongSections(cuts, La, [...pieces, ...reactions], weightN)
    // and what a bearing carries goes in where it takes its load: between the nodes of one bearing there is no shear to read
    const lumped = reactions.map((f) => {
      const b = bearings.find((g) => f.a0 >= g.r0 - TOL && f.a0 <= g.r1 + TOL)
      return b ? { a0: b.at, a1: b.at, F: f.F } : f
    })
    const sV = alongSections(cuts, La, [...sheared, ...lumped], weightN)
    const W = (t * H * H) / 6, A = t * H
    let k = 0
    for (let i = 0; i < na; i++) {
      const hiEdge = i < na - 1 ? (xa[i] + xa[i + 1]) / 2 : La
      let M = 0, V = 0
      while (k < cuts.length && cuts[k] <= hiEdge + 1e-9) { M = Math.max(M, sM.M[k]); V = Math.max(V, sV.V[k]); k++ }
      const bend = M / W
      const u = Math.max(utilisationAt(props, bend, 0, 0), utilisationAt(props, -bend, 0, 0), utilisationAt(props, 0, 0, (1.5 * V) / A))
      for (let j = 0; j < nb; j++) out[j * na + i] = u
    }
    return out
  }
  const forces: LevelForce[] = loads.filter((l) => l.F !== 0).map((l) => ({ a: (within(l.a0) + within(l.a1)) / 2, b: l.b, F: l.F }))
  for (let n = 0; n < R.length; n++) if (R[n] !== 0) forces.push({ a: xa[n % na], b: xb[Math.floor(n / na)], F: -R[n] })
  const s = uprightSections(xb, H, La / 2, forces, weightN)
  const W = (t * La * La) / 6, A = t * La
  for (let j = 0; j < nb; j++) {
    let u = 0
    for (const side of [0, 1] as const) {
      const press = -s.N[side][j] / A, bend = s.M[side][j] / W
      u = Math.max(u, utilisationAt(props, 0, press - bend, 0), utilisationAt(props, 0, press + bend, 0))
    }
    for (let i = 0; i < na; i++) out[j * na + i] = u
  }
  return out
}

/**
 * The bearing of a slender standing board on each part it stands on, as a utilisation at the nodes that support covers
 * (decision 0314): what the support carries in all, pushes and pulls together, over the region the two touch in, in
 * compression along the board's height, spread along timber pressed across its grain as on its top (bearingOnTop,
 * decisions 0195 and 0306). The floor under its whole length, a part under it, a joint that lies under its foot; an end
 * held or a joint on its side is no bearing.
 */
function bearingOnSupports(inp: StandingInput, props: InPlane, cover: number[][], R: Float64Array, xa: number[]): Float64Array {
  const { box, along } = inp
  const across = along === 'x' ? 'z' : 'x'
  const lo = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x0 : r.z0)
  const hi = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x1 : r.z1)
  const La = xa[xa.length - 1], t = hi(box, across) - lo(box, across)
  const out = new Float64Array(cover.length)
  const spread = props.wood && props.fb.c < props.fa.c ? BEARING_SPREAD_MM : 0
  inp.supports.forEach((s, si) => {
    const under = s.kind === 'floor' || s.kind === 'below' || (s.kind === 'joint' && s.y1 - s.y0 < TOL && Math.abs(s.y0 - box.y0) < TOL)
    if (!under) return
    const nodes = cover.flatMap((c, n) => (c.includes(si) ? [n] : []))
    const F = nodes.reduce((sum, n) => sum + R[n] / cover[n].length, 0)
    const r0 = s.kind === 'floor' ? 0 : Math.max(0, lo(s.rect, along) - lo(box, along)), r1 = s.kind === 'floor' ? La : Math.min(La, hi(s.rect, along) - lo(box, along))
    const wide = s.kind === 'floor' ? t : Math.min(hi(s.rect, across), hi(box, across)) - Math.max(lo(s.rect, across), lo(box, across))
    if (!(F > 0) || !(r1 - r0 > 0) || !(wide > 0)) return
    const u = utilisationAt(props, 0, -F / ((r1 - r0 + Math.min(spread, r0) + Math.min(spread, La - r1)) * wide), 0)
    for (const n of nodes) out[n] = Math.max(out[n], u)
  })
  return out
}

/**
 * Solves a standing board in its plane; null when its supports cannot hold it. Joints
 * hold their region vertically; only a board that would swing about them (a rail
 * screwed at one end) is held in the plane as well, as by the joints' moment.
 */
export function solveStanding(inp: StandingInput): FeOutcome | null {
  const modes = inp.supports.some(pulls) ? JOINT_MODES : JOINT_MODES.slice(0, 1)
  for (const mode of modes) {
    const fe = solveStandingWith(inp, mode)
    if (fe) return { ...fe, jointMode: mode }
  }
  return null
}

function solveStandingWith(inp: StandingInput, mode: JointMode): FeOutcome | null {
  const { box, along } = inp
  const across: 'x' | 'z' = along === 'x' ? 'z' : 'x'
  const lo = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x0 : r.z0)
  const hi = (r: Rect | StaticBox, k: 'x' | 'z'): number => (k === 'x' ? r.x1 : r.z1)
  const a0 = lo(box, along), La = hi(box, along) - a0, H = box.y1 - box.y0
  const t = hi(box, across) - lo(box, across)

  const fa: number[] = [], fb: number[] = []
  // heights where load enters and where supports hold, kept off thin rows next to a stronger load line (rowSnap, S14)
  const snap = rowSnap(inp.received.map((l) => ({ y: l.y - box.y0, F: l.F })), H, Math.max(La, H))
  // where it bears along each support that only pushes (decision 0398): a resting contact or a pressing joint at its
  // bearing (bearingSpan, the member's depth its height), as far as the board is rated as a beam by its sections
  // (beamShare): a panel, a block, a section of several parts and a part with a cutout are read from their grid, where a
  // reaction held on one column of nodes reads as a stress without limit, so they keep the whole of what they rest on;
  // beside the column of a joint that holds it as a hinge (the fastened mode) at that column only, or nowhere (null). The
  // floor under a part holds all of it, as before
  const asBeam = (inp.cutouts ?? []).length || (inp.parts ?? []).length || mode === 'clamped' ? 0 : beamShare(La, H)
  const span = (s: ContactSupport): [number, number] => (s.kind === 'floor' ? [0, La] : [lo(s.rect, along) - a0, hi(s.rect, along) - a0])
  const height = (s: ContactSupport): [number, number] =>
    s.kind === 'joint' ? [snap(Math.max(s.y0, box.y0) - box.y0), snap(Math.min(s.y1, box.y1) - box.y0)] : [s.y0 - box.y0, s.y0 - box.y0]
  const columns = mode === 'fastened' ? inp.supports.flatMap((s) => {
    if (!pulls(s)) return []
    const [p0, p1] = span(s), [q0, q1] = height(s)
    return rowAlongA(p1 - p0, q1 - q0, La, H) ? [] : [{ p0, p1, q0, q1, at: (p0 + p1) / 2 }]
  }) : []
  const bears = inp.supports.map((s): [number, number] | null | undefined => {
    if (!(s.kind === 'below' || (s.kind === 'joint' && (mode === 'contact' || s.pushOnly === true)))) return undefined
    const [r0, r1] = span(s), [h0, h1] = height(s)
    const col = columns.filter((c) => c.p0 <= r1 + TOL && r0 <= c.p1 + TOL && c.q0 <= h1 + TOL && h0 <= c.q1 + TOL)
      .sort((p, q) => Math.abs(p.at - (r0 + r1) / 2) - Math.abs(q.at - (r0 + r1) / 2) || p.at - q.at)[0]
    if (col) return col.at >= r0 - TOL && col.at <= r1 + TOL ? [col.at, col.at] : null
    // an edge faces a span where another support lies beyond it along the board, with a gap between them
    const others = inp.supports.filter((q) => q !== s).map(span)
    return asBeam > 0 ? bearingSpan(r0, r1, La, H, others.some((q) => q[1] < r0 - TOL), others.some((q) => q[0] > r1 + TOL), asBeam) : undefined
  })
  for (const [si, s] of inp.supports.entries()) {
    const b = bears[si]
    if (s.kind === 'end' || s.kind === 'joint') fb.push(snap(s.y0 - box.y0), snap(s.y1 - box.y0))
    // a support that bears inside its region: the edges of its bearing are grid lines, not its own (see solveLyingWith)
    if (b) fa.push(b[0], b[1])
    else if (s.kind !== 'end' && b === undefined) fa.push(lo(s.rect, along) - a0, hi(s.rect, along) - a0)
    if (s.kind === 'joint') { fa.push((lo(s.rect, along) + hi(s.rect, along)) / 2 - a0); fb.push(snap((s.y0 + s.y1) / 2 - box.y0)) }
  }
  // Where the loads come in: per giving board its extent along and its height
  const groups = new Map<string, { min: number; max: number; ys: Set<number> }>()
  for (const l of inp.received) {
    const g = groups.get(l.from) ?? { min: Infinity, max: -Infinity, ys: new Set<number>() }
    g.min = Math.min(g.min, lo(l.rect, along)); g.max = Math.max(g.max, hi(l.rect, along)); g.ys.add(l.y)
    groups.set(l.from, g)
  }
  for (const g of groups.values()) {
    fa.push(g.min - a0, g.max - a0)
    for (const y of g.ys) fb.push(snap(y - box.y0))
  }
  // cutouts: their edges are grid lines, their cells carry nothing
  const holes = (inp.cutouts ?? []).map((c) => ({ a0: c.a0 - a0, a1: c.a1 - a0, b0: c.y0 - box.y0, b1: c.y1 - box.y0 }))
  for (const c of holes) { fa.push(c.a0, c.a1); fb.push(c.b0, c.b1) }
  // the parts of one section (decision 0305): their edges are grid lines too
  const parts = (inp.parts ?? []).map((p) => ({ a0: p.a0 - a0, a1: p.a1 - a0, b0: p.y0 - box.y0, b1: p.y1 - box.y0, t: p.t }))
  for (const p of parts) { fa.push(p.a0, p.a1); fb.push(p.b0, p.b1) }
  const { xa, xb } = buildLines(La, H, fa, fb)
  const na = xa.length, nb = xb.length
  const cells = new Uint8Array((na - 1) * (nb - 1)).fill(1)
  const cellT = parts.length ? new Float64Array((na - 1) * (nb - 1)) : undefined
  // the area of the plane with material, at the nominal thickness t (a cell of a section counts by its own thickness)
  let solidArea = 0
  for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
    const x = (xa[i] + xa[i + 1]) / 2, y = (xb[j] + xb[j + 1]) / 2, c = j * (na - 1) + i
    if (cellT) cellT[c] = parts.reduce((s, p) => s + (x > p.a0 && x < p.a1 && y > p.b0 && y < p.b1 ? p.t : 0), 0)
    if (holes.some((h) => x > h.a0 && x < h.a1 && y > h.b0 && y < h.b1) || (cellT && !(cellT[c] > 0))) cells[c] = 0
    else solidArea += (xa[i + 1] - xa[i]) * (xb[j + 1] - xb[j]) * (cellT ? cellT[c] / t : 1)
  }
  // a node holds only where there is material around it (a notch at the foot stands on nothing)
  const solidNode = (n: number): boolean => {
    const i = n % na, j = Math.floor(n / na)
    for (const [ci, cj] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) if (ci >= 0 && cj >= 0 && ci < na - 1 && cj < nb - 1 && cells[cj * (na - 1) + ci]) return true
    return false
  }

  const cover: number[][] = Array.from({ length: na * nb }, () => [])
  // Nodes on a fastened joint's row of fasteners: they hold both ways
  const fastener = new Uint8Array(na * nb)
  // per fastened joint its row of fasteners (decision 0397): a row along the board at a height (alongA, `at` the row's
  // middle along it) or a column at `at` along it; its forces turn the board in its plane about that point's vertical
  const rows = new Map<number, { alongA: boolean; at: number }>()
  // the nodes of a bearing held as one column (decision 0398): its reaction is concentrated there as a narrow load's is,
  // and the stresses there are read at the cells' centres (loadNodes)
  const column = new Uint8Array(na * nb)
  inp.supports.forEach((s, si) => {
    if (s.kind === 'joint') {
      // the joint's region in the board's plane pushes like a contact; fastened, its middle
      // line the long way (the row of fasteners) also pulls: a row or a column of nodes
      const p0 = lo(s.rect, along) - a0, p1 = hi(s.rect, along) - a0
      const q0 = snap(Math.max(s.y0, box.y0) - box.y0), q1 = snap(Math.min(s.y1, box.y1) - box.y0)
      const near = (lines: number[], v: number): number => lines.reduce((best, x, k) => (Math.abs(x - v) < Math.abs(lines[best] - v) ? k : best), 0)
      if (mode !== 'fastened' || s.pushOnly) {
        // pressing, at its bearing (bears); beside a pulling row (fastenedArea, clamped) over its whole region
        const b = bears[si]
        if (b !== null) {
          const [c0, c1] = b ?? [p0, p1]
          for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
            if (!inside(xa[i], c0, c1) || !inside(xb[j], q0, q1)) continue
            cover[j * na + i].push(si)
            if (b && b[1] - b[0] < TOL) column[j * na + i] = 1
          }
        }
        if (mode === 'contact' || s.pushOnly) return
      }
      // fastened: the row of fasteners alone holds, both ways (a hinge, not a clamp inside the region: see
      // solveLyingWith); fastenedArea and clamped: the region pushes and the row also pulls
      const hold = (n: number): void => { if (mode === 'fastened') cover[n].push(si); fastener[n] = 1 }
      // the way the region spans more of the board (rowAlongA): a rail on edge screwed to a post's face is held by a
      // column of screws, a hinge, however wide the post; a panel screwed at its foot by a row along it
      if (rowAlongA(p1 - p0, q1 - q0, La, H)) {
        const j = near(xb, (q0 + q1) / 2)
        rows.set(si, { alongA: true, at: (Math.max(0, p0) + Math.min(La, p1)) / 2 })
        for (let i = 0; i < na; i++) if (inside(xa[i], p0, p1)) hold(j * na + i)
      } else {
        const i = near(xa, (p0 + p1) / 2)
        rows.set(si, { alongA: false, at: xa[i] })
        for (let j = 0; j < nb; j++) if (inside(xb[j], q0, q1)) hold(j * na + i)
      }
      return
    }
    // of a section of parts (decision 0305), a part's end and a part's foot hold at their own line, inside the whole
    const lineAt = (lines: number[], v: number): number => lines.reduce((best, x, k) => (Math.abs(x - v) < Math.abs(lines[best] - v) ? k : best), 0)
    if (s.kind === 'end') {
      const i = parts.length ? lineAt(xa, lo(s.rect, along) - a0) : Math.abs(lo(s.rect, along) - a0) < Math.abs(lo(s.rect, along) - (a0 + La)) ? 0 : na - 1
      const y0 = snap(Math.max(s.y0, box.y0) - box.y0), y1 = snap(Math.min(s.y1, box.y1) - box.y0)
      for (let j = 0; j < nb; j++) if (inside(xb[j], y0, y1)) cover[j * na + i].push(si)
      return
    }
    const b = bears[si]
    if (b === null) return
    const [r0, r1] = b ?? span(s)
    const j0 = parts.length ? lineAt(xb, s.y0 - box.y0) : 0, row = j0 * na
    for (let i = 0; i < na; i++) if (inside(xa[i], r0, r1)) cover[row + i].push(si)
    // a bearing at one point (its middle, decision 0398) holds the column of nodes above it up to the bearing's width: a
    // node alone would press into the plane as a point load and sink it there, more as the cells there get smaller
    if (b && b[1] - b[0] < TOL) {
      const [w0, w1] = span(s), top = xb[j0] + Math.min(H, w1 - w0)
      const i = xa.findIndex((x) => inside(x, r0, r1))
      if (i >= 0) {
        column[row + i] = 1
        for (let j = j0 + 1; j < nb; j++) if (xb[j] <= top + TOL) { cover[j * na + i].push(si); column[j * na + i] = 1 }
      }
    }
  })
  for (let n = 0; n < cover.length; n++) if (cover[n].length && !solidNode(n)) cover[n] = []
  const supportNodes = cover.flatMap((c, n) => (c.length ? [n] : []))
  if (supportNodes.length === 0) return null
  const contactNodes = supportNodes.filter((n) => !fastener[n])
  const jointNodes = supportNodes.filter((n) => fastener[n])
  // Hold the sliding at the lowest support node nearest the middle of the supports
  const mid = supportNodes.reduce((s, n) => s + xa[n % na], 0) / supportNodes.length
  const fixU = supportNodes.reduce((best, n) => {
    const key = (k: number): number => Math.floor(k / na) * 1e6 + Math.abs(xa[k % na] - mid)
    return key(n) < key(best) ? n : best
  })

  const props = inPlane(inp.material, inp.grain, along, 'y', false)
  const loads: LineLoad[] = inp.received.map((l) => ({ a0: lo(l.rect, along) - a0, a1: hi(l.rect, along) - a0, b: snap(l.y - box.y0), F: l.F }))
  const res = solvePlaneStress({
    xa, xb, cells, t, ...(cellT ? { cellT } : {}), C: planeMaterial(props), weight: solidArea > 0 ? inp.weightN / solidArea : 0, loads,
    supports: [{ nodes: contactNodes, unilateral: !inp.fastened }, { nodes: jointNodes, unilateral: false, holdU: mode === 'clamped' }],
    fixU,
    // no warm start: the contact problem can have several solutions, and starting from an earlier one made
    // the result depend on what was computed before
  })
  if (!res) return null
  const held = markJoints(res.held, cover, inp.supports)

  // the moments blocks fixed to its side bring (EnteringLoad.moment, decision 0313): bending about the axis across its plane,
  // over its section across its length (a post: its width), taken in full everywhere and added to what the grid reads there:
  // a board has no sideways support in this model that would share it, so this is the safe side
  const moment = inp.received.reduce((sum, l) => sum + Math.abs(l.moment ?? 0), 0)
  // Buckling as a column of EN 1995-1-1 6.3.2 (decision 0400), pinned at both ends of its longest unbraced stretch (the
  // whole height unless joints along it brace the panel), under all the load it carries, together with the bending in its
  // plane of what acts off its axis there (6.23, 6.24; static-calc columnUtilisation). Shown over that stretch as its first
  // mode, sin(π·s/L), on top of the stress field. A stretch shorter than BRACED_GAP thicknesses counts as braced throughout.
  let uBuckling = 0
  let asColumn: ColumnCheck | undefined
  const tb = inp.bucklingT ?? t
  const curve = columnCurve(inp.material), { kmod, kdef } = longTermFactors(inp.material)
  /** The column over the stretch y0 to y1 of its height, under N, buckling over `length` */
  const columnOver = (y0: number, y1: number, N: number, length: number): ColumnCheck => {
    // the moment in its plane over the stretch, by statics from the forces on it (utils/fe/sections), where it is a column
    // (narrower than it is high); the moment blocks fixed to its side bring, in full
    let M = moment
    if (La < H) {
      const within = (p: number): number => Math.min(La, Math.max(0, p))
      const forces: LevelForce[] = loads.filter((l) => l.F !== 0).map((l) => ({ a: (within(l.a0) + within(l.a1)) / 2, b: l.b, F: l.F }))
      for (let n = 0; n < res.R.length; n++) if (res.R[n] !== 0) forces.push({ a: xa[n % na], b: xb[Math.floor(n / na)], F: -res.R[n] })
      const cut = uprightSections(xb, H, La / 2, forces, inp.weightN)
      let inStretch = 0
      for (let j = 0; j < nb; j++) if (box.y0 + xb[j] >= y0 - TOL && box.y0 + xb[j] <= y1 + TOL) inStretch = Math.max(inStretch, cut.M[0][j], cut.M[1][j])
      M += inStretch
    }
    return {
      N, M, La, t, tb, length, fc: props.fb.c, fm: props.fb.t,
      // λ_rel from the characteristic values: f_c,k / E_0,05, the strength without k_mod, the modulus without creep
      fckOverE05: props.fb.c / kmod / (curve.e05Share * props.Eb * (1 + kdef)),
      beta: curve.beta, lambda0: curve.lambda0, km: curve.km
    }
  }
  const [g0, g1] = inp.bucklingGap ?? [box.y0, box.y1]
  const gap = g1 - g0
  if (inp.bucklingN !== null && inp.bucklingN > 0 && gap > BRACED_GAP * tb) {
    asColumn = columnOver(g0, g1, inp.bucklingN, gap)
    uBuckling = columnUtilisation(asColumn)
  }
  let modeShape = (y: number): number => (y > g0 && y < g1 ? Math.sin((Math.PI * (y - g0)) / gap) : 0)
  // where the hot spot of its buckling is: the middle of the unbraced stretch
  let bucklesAt = (g0 + g1) / 2
  // Nothing holds its top (decision 0471): a post clamped at its highest hold and free above it buckles over twice the free
  // height a (EN 1995-1-1 6.3.2 with the buckling length 2a). Held at that point only, with b below it down to the next
  // hold, over no more than 2a + b (exact for a = 0 and for b = 0, longer than the exact length between them). It carries
  // what enters above the hold, and a third of its own weight there: spread over the height, that buckles it as a third of
  // it on the top does (7.84 against 2.47 EI/a², so 0.315). Worst at the hold, where its bending is greatest. A part that
  // carries nothing up there but itself is read as before: a front, a side panel not joined yet, is no post
  let freeTopMm: number | undefined
  const top = inp.freeTop, a = top ? box.y1 - top.hold : 0
  if (top && inp.bucklingN !== null && a > BRACED_GAP * tb) {
    const above = inp.received.reduce((sum, l) => sum + (l.y > top.hold + TOL ? l.F : 0), 0)
    const N = above + ((inp.weightN * a) / H) / 3
    const length = 2 * a + top.back
    const free = above > FREE_TOP_MIN_N ? columnOver(top.hold - top.back, box.y1, N, length) : undefined
    const u = free ? columnUtilisation(free) : 0
    if (free && u > uBuckling) {
      asColumn = free
      uBuckling = u
      freeTopMm = length
      bucklesAt = top.hold
      modeShape = (y) => (y >= top.hold ? Math.cos((Math.PI * (y - top.hold)) / (2 * a)) : Math.max(0, 1 - (top.hold - y) / Math.max(top.back, BRACED_GAP * tb)))
    }
  }
  const uMoment = moment > 0 ? moment / ((t * Math.min(La, H) ** 2) / 6) / (H >= La ? props.fb.t : props.fa.t) : 0
  const nodes = na * nb
  // where a narrow load enters: its stresses towards the cells' centres, not at their corners (loadNodes, S14), and on the
  // top edge at least the bearing stress of what rests there (bearingOnTop)
  const entering = loadNodes(inp.received.map((l) => ({ from: l.from, a0: lo(l.rect, along) - a0, a1: hi(l.rect, along) - a0, b: snap(l.y - box.y0), F: l.F })),
    xa, xb, Math.max(MIN_ELEMENT_MM, Math.max(La, H) / ELEMENTS_ALONG_LONGEST))
  for (let n = 0; n < nodes; n++) if (column[n]) entering[n] = 0
  const bearing = bearingOnTop(inp, xa, xb)
  // a slender board (a batten on edge, a rail, a post) is rated as a beam: by the forces in its sections and by its
  // bearings, not by the local stress of its grid, which is singular at the edge of a rigid support and under a
  // concentrated piece and grows as the cells there get smaller (decision 0314). Not where the grid knows what the cut
  // does not: a cutout, a section of several parts, a joint that holds the board sideways
  const beam = holes.length || parts.length || mode === 'clamped' ? 0 : beamShare(La, H)
  // what it rests on, for the shear near a support: the region of each support under it and where it takes its load
  const bearings = inp.supports.flatMap((s, si) => {
    if (!(s.kind === 'floor' || s.kind === 'below' || (s.kind === 'joint' && s.y1 - s.y0 < TOL && Math.abs(s.y0 - box.y0) < TOL))) return []
    let F = 0, Fa = 0
    cover.forEach((c, n) => { if (c.includes(si) && res.R[n] > 0) { F += res.R[n] / c.length; Fa += (res.R[n] / c.length) * xa[n % na] } })
    const [r0, r1] = span(s)
    return F > 0 ? [{ r0, r1, at: Fa / F }] : []
  })
  const cuts = beam > 0 ? sectionUtilisation(props, xa, xb, t, loads, inp.weightN, res.R, bearings) : null
  const resting = beam > 0 ? bearingOnSupports(inp, props, cover, res.R, xa) : null
  const u = new Float32Array(nodes)
  let uMax = 0, uNode = 0, uStress = 0
  for (let n = 0; n < nodes; n++) {
    const k = entering[n], at = (corner: Float64Array, centre: Float64Array): number => k * corner[n] + (1 - k) * centre[n]
    const local = beam < 1 ? utilisationAt(props, at(res.sa, res.centre.sa), at(res.sb, res.centre.sb), at(res.tab, res.centre.tab)) : 0
    const s = Math.max(bearing[n], resting ? resting[n] : 0, cuts ? beam * cuts[n] + (1 - beam) * local : local) + uMoment
    uStress = Math.max(uStress, s)
    u[n] = Math.max(s, uBuckling * modeShape(box.y0 + xb[Math.floor(n / na)]))
    if (u[n] > uMax) { uMax = u[n]; uNode = n }
  }
  if (uBuckling > uMax) {
    // buckling governs: its hot spot is the middle of the unbraced stretch (of a free top: its hold), mid-width
    uMax = uBuckling
    const yMid = bucklesAt - box.y0
    const j = xb.reduce((best, v, k) => (Math.abs(v - yMid) < Math.abs(xb[best] - yMid) ? k : best), 0)
    const i = xa.reduce((best, v, k) => (Math.abs(v - La / 2) < Math.abs(xa[best] - La / 2) ? k : best), 0)
    uNode = j * na + i
  }
  // Deflection: a column of the grid that rests somewhere does not span; the others span between those that do
  const colHeld = (i: number): boolean => { for (let j = 0; j < nb; j++) if (res.held[j * na + i]) return true; return false }
  const colRefs = lineRefs(xa, colHeld)
  const s = sagFrom(res.v, deepSpansOff(Array.from({ length: nodes }, (_, n) => colRefs[n % na]), H), inp.limits)

  const aw = xa.map((v) => v + a0), bw = xb.map((v) => v + box.y0)
  const reactions = collectReactions(res.R, res.held, cover, (n, si) => {
    const sup = inp.supports[si]
    const i = n % na, j = Math.floor(n / na)
    if (sup.kind === 'end') return { rect: sup.rect, y: bw[j] }
    const [p0, p1] = tributary(aw, i)
    if (sup.kind === 'joint') {
      // into the joined board over the joint region, at the node's height
      const q0 = Math.max(p0, lo(sup.rect, along)), q1 = Math.max(q0, Math.min(p1, hi(sup.rect, along)))
      const c0 = lo(sup.rect, across), c1 = hi(sup.rect, across)
      return { rect: along === 'x' ? { x0: q0, x1: q1, z0: c0, z1: c1 } : { x0: c0, x1: c1, z0: q0, z1: q1 }, y: bw[j] }
    }
    const q0 = sup.kind === 'floor' ? p0 : Math.max(p0, lo(sup.rect, along)), q1 = sup.kind === 'floor' ? p1 : Math.min(p1, hi(sup.rect, along))
    // a section of parts hands down where the part resting there rests (decision 0305)
    const c0 = parts.length ? Math.max(lo(box, across), lo(sup.rect, across)) : lo(box, across)
    const c1 = parts.length ? Math.max(c0, Math.min(hi(box, across), hi(sup.rect, across))) : hi(box, across)
    return {
      rect: along === 'x' ? { x0: q0, x1: Math.max(q0, q1), z0: c0, z1: c1 } : { x0: c0, x1: c1, z0: q0, z1: Math.max(q0, q1) },
      y: parts.length ? sup.y0 : box.y0
    }
  }, (si) => inp.fastened === true || pulls(inp.supports[si]))
  // where a joint held it beyond a hinge: the couple of its push and pull in the plane, and a clamp's moment (decision 0397)
  let couples: JointCouple[] | undefined
  if ((mode === 'fastenedArea' || mode === 'clamped') && rows.size) {
    const acting: { a: number; F: number }[] = loads.map((l) => ({ a: (l.a0 + l.a1) / 2, F: l.F }))
    const perArea = solidArea > 0 ? inp.weightN / solidArea : 0
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) {
      const c = j * (na - 1) + i
      if (cells[c]) acting.push({ a: (xa[i] + xa[i + 1]) / 2, F: perArea * (xa[i + 1] - xa[i]) * (xb[j + 1] - xb[j]) * (cellT ? cellT[c] / t : 1) })
    }
    const lever = (si: number, a: number): number => a - rows.get(si)!.at
    couples = jointCouples(nodeForces(res.R, res.held, cover, (si) => inp.fastened === true || pulls(inp.supports[si])), rows,
      (si, n) => lever(si, xa[n % na]),
      (si) => acting.reduce((m, l) => m + l.F * lever(si, l.a), 0) - Array.from(res.R).reduce((m, R, n) => m + (res.held[n] ? R * lever(si, xa[n % na]) : 0), 0),
      mode === 'clamped')
  }
  return {
    field: {
      axes: along === 'x' ? ['x', 'y'] : ['z', 'y'],
      a: aw, b: bw, cells, u, sag: s.sag, w: Float32Array.from(res.v), da: Float32Array.from(res.ua), held
    },
    uMax, uNode, sagNode: s.node, uStress, uBuckling,
    ratio: s.ratio, deflectionMm: s.deflectionMm, allowableMm: s.allowableMm, spanMm: s.spanMm, cantilever: s.cantilever,
    reactions,
    ...(couples ? { couples } : {}),
    ...(asColumn ? { column: asColumn } : {}),
    ...(freeTopMm !== undefined ? { freeTopMm } : {}),
    fastened: inp.fastened === true
  }
}

/** Kept for callers (tests, benchmarks): there is no contact memory any more. */
export function clearContactMemo(): void {}
