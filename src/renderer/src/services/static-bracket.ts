/*
 * A block fixed to the side of another part (decision 0313): a seat block screwed to a post under the end of a beam, a
 * cleat's stub under a rail. It is a standing part held by nothing but its joint to one part, along one of its upright
 * edges, and it reaches no farther from that part than the joint is high. Such a block is carried in shear by its
 * joint: bending theory, which reads it as a cantilever clamped at the post, does not describe a part this deep, and
 * what limits it is what a carpenter checks on a block: the screws, the pressure of what sits on it, the shear through
 * it. So it is
 *  - recognised (bracketOf): by its supports, its proportions and the fasteners of its joint;
 *  - rated (bracketResult) by the shear over its upright section (τ = 1.5 V / A against the shear strength, EN 1995-1-1
 *    6.1.7) and by the bearing of each part on its top (services/static-fe topBearings, decisions 0195 and 0306);
 *  - handed on to the part it is fixed to with its lever: its load along the joint, at that part's face, and the moment of
 *    the load about that face (EnteringLoad.moment). A part that stands in the block's plane takes that moment into its
 *    own calculation, as bending over its whole section (services/static-fe solveStanding); where the part lies or stands
 *    across, the moment is not in its calculation, and it says so.
 * The fasteners themselves are not compared with a capacity: the model gives no strength for a screw (its steel, its
 * thread), so the support stays "assumed", and the block says what its fasteners have to hold.
 */
import type { Material } from '../types/furniture'
import { standingStrengths, topBearings, type EnteringLoad, type Rect, type StaticBox, type WorldAxis } from './static-fe'

/** A block reaches no farther from the face it is fixed to than this many heights of its joint: beyond, it is a cantilever */
export const BRACKET_REACH = 1
/** A block's joint takes its load and the pull from the load's lever with at least this many screws */
export const BRACKET_SCREWS = 2
/** Fasteners that hold a pull along their axis: what takes the upper pull of the couple (a nail, a dowel and glue do not count) */
const PULL_FASTENERS: readonly string[] = ['wood_screw', 'confirmat', 'pocket_screw']
/** The load a block hands to the part it is fixed to is spread over this many heights of its joint */
const HAND_ON_PIECES = 4
const TOL = 0.5

type HAxis = 'x' | 'z'
const lo = (r: Rect | StaticBox, a: HAxis): number => (a === 'x' ? r.x0 : r.z0)
const hi = (r: Rect | StaticBox, a: HAxis): number => (a === 'x' ? r.x1 : r.z1)
const line = (a: HAxis, at: number, o0: number, o1: number): Rect => (a === 'x' ? { x0: at, x1: at, z0: o0, z1: o1 } : { x0: o0, x1: o1, z0: at, z1: at })

/** What bracketOf reads of a part (services/static-sim Member) */
export interface BracketPart {
  box: StaticBox
  lying: boolean
  /** The horizontal axis of its plane */
  along: HAxis
  supports: { kind: string; by: number; rect: Rect; y0: number; y1: number; pushOnly?: true; pins?: unknown; runner?: unknown }[]
}

/** The fasteners of the joints between a block and the part it is fixed to */
export interface BracketFastener { type: string; quantity?: number }

/**
 * A block as bracketOf finds it: the part it is fixed to, the axis it reaches out along from that part (`axis`: along its
 * own plane where it sits edge on, across it where its broad face lies on the part; decision 0408), the face of that part
 * it sits on (its place along `axis`, and which end of the block that is: -1 its start, 1 its end), how far it reaches
 * from the face, the height and width of the joint, the screws that hold it, and whether the part it is fixed to takes
 * its moment in its own plane (`inPlane`).
 */
export interface Bracket {
  carrier: number
  axis: HAxis
  side: -1 | 1
  face: number
  reach: number
  y0: number
  y1: number
  across: [number, number]
  screws: number
  inPlane: boolean
}

/**
 * Whether a part is a block fixed to the side of another (decision 0313), or null:
 *  - it stands, and every support it has is a joint that holds both ways to one and the same part;
 *  - that joint lies on one upright face of the block, over an area: face to face with the part beside it; an upright
 *    end of the block's plane (edge on), or one of its broad faces (flat on: the same block turned, decision 0408);
 *  - the block reaches no farther from that face than BRACKET_REACH times the height of the joint;
 *  - the joints of the pair have at least BRACKET_SCREWS screws between them: they take the load in shear and the pull
 *    from its lever. A block held by glue alone, by nails or dowels, or by one screw is none: it keeps the reading of a
 *    cantilever, whose pull across the glue line or about the one screw is what would fail.
 * `carrier`: the part it is fixed to, for the plane it takes the moment in.
 */
export function bracketOf(part: BracketPart, fasteners: (by: number) => BracketFastener[], carrier: (by: number) => { box: StaticBox; lying: boolean; along: HAxis; rated: boolean }): Bracket | null {
  const s = part.supports
  if (part.lying || !s.length || s.some((x) => x.kind !== 'joint' || x.by < 0 || x.by !== s[0].by || x.pushOnly || x.pins || x.runner)) return null
  const y0 = Math.max(part.box.y0, Math.min(...s.map((x) => x.y0))), y1 = Math.min(part.box.y1, Math.max(...s.map((x) => x.y1)))
  if (!(y1 - y0 > TOL)) return null
  // the face it is fixed by, over an area there: an upright end of its plane (the joint has no extent along the plane),
  // or a broad face (none across it); `r` is the axis it reaches out along, `o` the one along the face
  const extent = (k: HAxis): [number, number] => [Math.min(...s.map((x) => lo(x.rect, k))), Math.max(...s.map((x) => hi(x.rect, k)))]
  const along = part.along, across: HAxis = along === 'x' ? 'z' : 'x'
  const [pa0, pa1] = extent(along), [pc0, pc1] = extent(across)
  // flat on, the joint holds the block's middle along its plane, or the block is a cantilever in its plane from the joint
  // (a door hung on a side by a joint along one edge), which its own calculation reads
  const middle = (lo(part.box, along) + hi(part.box, along)) / 2
  const flat = pc1 - pc0 <= TOL && pa1 - pa0 > TOL && pa0 <= middle + TOL && pa1 >= middle - TOL
  const r: HAxis | null = pa1 - pa0 <= TOL && pc1 - pc0 > TOL ? along : flat ? across : null
  if (!r) return null
  const o: HAxis = r === 'x' ? 'z' : 'x'
  const [p0] = extent(r), [q0, q1] = extent(o)
  const o0 = Math.max(lo(part.box, o), q0), o1 = Math.min(hi(part.box, o), q1)
  if (!(o1 - o0 > TOL)) return null
  const side = Math.abs(p0 - lo(part.box, r)) <= TOL ? -1 : Math.abs(p0 - hi(part.box, r)) <= TOL ? 1 : 0
  if (!side) return null
  const reach = hi(part.box, r) - lo(part.box, r)
  if (reach > BRACKET_REACH * (y1 - y0)) return null
  const screws = fasteners(s[0].by).reduce((n, f) => n + (PULL_FASTENERS.includes(f.type) ? Math.max(0, f.quantity ?? 1) : 0), 0)
  if (screws < BRACKET_SCREWS) return null
  const c = carrier(s[0].by)
  // the part it is fixed to takes the moment in its own plane where it stands along the axis the block reaches along and
  // is rated
  return { carrier: s[0].by, axis: r, side: side as -1 | 1, face: p0, reach, y0, y1, across: [o0, o1], screws, inPlane: c.rated && !c.lying && c.along === r }
}

/** What a block carries and how (bracketResult) */
export interface BracketLoads {
  /** Everything it carries, N */
  V: number
  /** The moment of that about the face it is fixed to, N·mm, and the lever it gives the load, mm */
  M: number
  leverMm: number
  /** Shear through its upright section and the worst bearing on its top, as utilisations */
  uShear: number
  uBearing: number
  /** Where the worst bearing is, along the block from its start (mm); missing: nothing rests on it */
  bearingAt?: number
  /** What it hands to the part it is fixed to: its load in pieces along the joint, at that part's face */
  pieces: { rect: Rect; y: number; F: number }[]
}

/**
 * A block's load, its rating and what it hands on (decision 0313). `material`: under a permanent load. Every load is
 * taken at the place it enters: what rests on its top at the far edge of the region it rests in (a contact that only
 * presses can lean no farther out; its couples are no load, decision 0195), a piece elsewhere at its middle, its own
 * weight and a payload on it at half its reach.
 */
export function bracketResult(
  b: Bracket, part: { box: StaticBox; along: HAxis }, material: Material, grain: WorldAxis | undefined,
  ownN: number, received: EnteringLoad[]
): BracketLoads {
  // its own plane (`a`, for the bearing on its top and its strengths) and the axis it reaches along from the face (`r`:
  // `a` edge on, across it flat on; decision 0408): its upright section beside the face is its width across `r`
  const a = part.along, r = b.axis, box = part.box
  const t = hi(box, r === 'x' ? 'z' : 'x') - lo(box, r === 'x' ? 'z' : 'x'), H = box.y1 - box.y0
  const fromFace = (p: number): number => Math.min(b.reach, Math.max(0, b.side < 0 ? p - b.face : b.face - p))
  // per giver on the top: all it hands there, at the far edge of where it rests; other pieces where they enter
  const top = new Map<string, { F: number; far: number }>()
  let V = ownN, M = ownN * (b.reach / 2)
  for (const l of received) {
    // the moment a block fixed to this one brings goes on with it
    M += Math.abs(l.moment ?? 0)
    if (Math.abs(l.y - box.y1) > TOL) { V += l.F; M += l.F * fromFace((lo(l.rect, r) + hi(l.rect, r)) / 2); continue }
    const region = l.contact ?? l.rect
    const g = top.get(l.from) ?? { F: 0, far: 0 }
    g.F += l.F
    g.far = Math.max(g.far, fromFace(lo(region, r)), fromFace(hi(region, r)))
    top.set(l.from, g)
  }
  for (const g of top.values()) { V += g.F; M += g.F * g.far }
  const strength = standingStrengths(material, grain, a)
  const bearings = topBearings({ box, along: a, received, material, grain })
  const worst = bearings.reduce<{ u: number; at?: number }>((w, g) => (g.u > w.u ? { u: g.u, at: (g.a0 + g.a1) / 2 } : w), { u: 0 })
  const uShear = t > 0 && H > 0 && strength.shear > 0 ? (1.5 * Math.abs(V)) / (t * H) / strength.shear : 0
  // handed on over the height of the joint
  const pieces: BracketLoads['pieces'] = []
  for (let k = 0; k < HAND_ON_PIECES; k++) {
    pieces.push({ rect: line(r, b.face, b.across[0], b.across[1]), y: b.y0 + ((k + 0.5) * (b.y1 - b.y0)) / HAND_ON_PIECES, F: V / HAND_ON_PIECES })
  }
  return { V, M, leverMm: V !== 0 ? M / V : 0, uShear, uBearing: worst.u, ...(worst.at !== undefined ? { bearingAt: worst.at } : {}), pieces }
}
