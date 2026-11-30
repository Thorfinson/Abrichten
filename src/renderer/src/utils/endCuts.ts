import type { Board, EndCut, EndCutFace } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { cuttingDims } from './cuttingDims'
import { dimDirection } from './projection'

/*
 * A part's ends sawn at an angle (Board.endCuts, decision 0378), from one place: the part's own frame, the plane of
 * each cut, what a statement must be to read at all (asked on loading and at the store's door) and what does not fit
 * the part as it is now (asked wherever a cut is read, so a part resized later says so and is never drawn wrong).
 *
 * The convention, in the part's own frame (l along its length, w along its width, t through its thickness, each from 0
 * at the start of that size's own axis to the size):
 *  - the length axis is the longer side of the face, by the rule of the cut list (utils/cuttingDims), the width the
 *    shorter one, the thickness as utils/boardFace says;
 *  - end 'min' is the end at l = 0, end 'max' the end at l = L;
 *  - a cut across 'width' is a plane square to the face: its place along l depends on w only; across 'thickness' it
 *    is square to the edge and depends on t only. `a` below is that coordinate, S its size;
 *  - a cut keeps the full length at its long point, at a = p, and sets the end back by (distance from p) · tan(angle)
 *    on the side it covers: with long 'max' it covers a ≤ p, with long 'min' a ≥ p. One cut: p = S for long 'max',
 *    p = 0 for long 'min' (the long point on that edge or face). Two cuts: p = ridge for both;
 *  - kept at end 'max': l ≤ L − setback(a); at end 'min': l ≥ setback(a).
 * The box stays the stock piece: no cut reaches past it, and its length is the length over the long points.
 */

export type EndSide = 'min' | 'max'
export const END_SIDES: readonly EndSide[] = ['min', 'max']
export const END_CUT_ACROSS = ['width', 'thickness'] as const
export type EndCutAcross = (typeof END_CUT_ACROSS)[number]

/** The largest angle from the square end a cut may have, degrees: beyond it the cut runs along the part */
export const END_CUT_MAX_ANGLE = 89
/** The largest ridge distance a file may hold, mm: the largest size of a part (utils/validateProject MAX_MM) */
const MAX_RIDGE_MM = 100_000
/** What the cuts of the two ends must leave of the length along every fibre of the part, mm */
export const END_CUT_MIN_LEFT_MM = 0.01

/** A statement that does not read: refused at the store's door, dropped on loading (and the load report says so) */
export type EndCutShapeProblem =
  | 'end'           // the end is neither 'min' nor 'max', or the field is no list
  | 'twice'         // a second statement for the same end
  | 'across'        // neither 'width' nor 'thickness'
  | 'count'         // not one cut or two
  | 'angle'         // an angle that is not above 0 and at most END_CUT_MAX_ANGLE
  | 'long'          // the long point's side is neither 'min' nor 'max'
  | 'sameSide'      // two cuts with their long point toward the same side
  | 'ridgeMissing'  // two cuts without a ridge above 0
  | 'ridgeAlone'    // a ridge with one cut
/** A statement that reads but does not fit the part as it is: said by every output, the end is then not cut */
export type EndCutFitProblem =
  | 'ridgeOutside'  // the ridge lies on or past the far side of the section
  | 'nothingLeft'   // the cuts of the two ends meet: along some fibre nothing of the part is left
export type EndCutProblem = EndCutShapeProblem | EndCutFitProblem
export const END_CUT_PROBLEMS: readonly EndCutProblem[] = ['end', 'twice', 'across', 'count', 'angle', 'long', 'sameSide', 'ridgeMissing', 'ridgeAlone', 'ridgeOutside', 'nothingLeft']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export const isEndCutAngle = (v: unknown): v is number => isNum(v) && v > 0 && v <= END_CUT_MAX_ANGLE

/**
 * Why a statement does not read, or null: the one rule for loading (utils/validateProject) and for the store's door.
 * `seen`: the ends the statements before it named.
 */
export function endCutShape(raw: unknown, seen: ReadonlySet<string> = new Set()): EndCutShapeProblem | null {
  if (!isRecord(raw) || (raw.end !== 'min' && raw.end !== 'max')) return 'end'
  if (seen.has(raw.end)) return 'twice'
  if (raw.across !== 'width' && raw.across !== 'thickness') return 'across'
  if (!Array.isArray(raw.cuts) || raw.cuts.length < 1 || raw.cuts.length > 2) return 'count'
  for (const c of raw.cuts) {
    if (!isRecord(c) || !isEndCutAngle(c.angle)) return 'angle'
    if (c.long !== 'min' && c.long !== 'max') return 'long'
  }
  const ridge = raw.ridge ?? undefined
  if (raw.cuts.length === 2) {
    if (raw.cuts[0].long === raw.cuts[1].long) return 'sameSide'
    if (!isNum(ridge) || ridge <= 0 || ridge > MAX_RIDGE_MM) return 'ridgeMissing'
  } else if (ridge !== undefined) return 'ridgeAlone'
  return null
}

/**
 * The statements of a file that read, as the app keeps them: a statement that does not read whole is left out (the
 * end is then square, as an older build reads it), never repaired — half a point would be another workpiece. Fields
 * the app does not know stay on a statement and on its cuts.
 */
export function cleanEndCuts(raw: unknown[]): EndCut[] {
  const seen = new Set<string>()
  return raw.flatMap((s): EndCut[] => {
    if (endCutShape(s, seen) !== null) return []
    const { ridge, ...rest } = s as Record<string, unknown> & EndCut
    seen.add(rest.end)
    return [{ ...rest, cuts: rest.cuts.map((c) => ({ ...c })), ...(rest.cuts.length === 2 ? { ridge } : {}) }]
  })
}

// ── The part's own frame ──────────────────────────────────────────────────────

type FrameInput = Pick<Board, 'width' | 'height' | 'depth' | 'grainDirection'> & Partial<Pick<Board, 'thicknessAxis' | 'edgeBanding'>>

/** A part's length, width and thickness as the cut list names them, each with the size of the part it is */
export interface PartFrame {
  lengthAxis: BoardAxis
  widthAxis: BoardAxis
  thicknessAxis: BoardAxis
  /** the model's sizes along them, mm (the cut list's are the sawn ones, less the edge bands) */
  length: number
  width: number
  thickness: number
}

/** The one rule for which size of a part is its length: the cut list's (utils/cuttingDims), with the face of utils/boardFace */
export function partFrame(b: FrameInput): PartFrame {
  const d = cuttingDims(b)
  const thicknessAxis = boardFace(b).thicknessAxis
  return { lengthAxis: d.lengthAxis, widthAxis: d.widthAxis, thicknessAxis, length: b[d.lengthAxis], width: b[d.widthAxis], thickness: b[thicknessAxis] }
}

/** The section size a statement's cuts run across, mm */
export const acrossSize = (f: PartFrame, across: EndCutAcross): number => (across === 'width' ? f.width : f.thickness)

// ── The planes ────────────────────────────────────────────────────────────────

/** One cut as a plane of the part's own box, centred as the 3D view draws it (x along Board.width, y along height, z
 *  along depth, the middle of the box at 0): what is kept lies at n · p ≤ d. */
export interface CutPlane {
  end: EndSide
  /** which cut of its end's statement, 0 or 1 */
  index: number
  across: EndCutAcross
  cut: EndCutFace
  /** where its long point lies across the section, mm from the 'min' side */
  longAt: number
  /** how far its short point lies back from the end of the stock, mm */
  setBack: number
  n: [number, number, number]
  d: number
}

const AXIS: Record<BoardAxis, 0 | 1 | 2> = { width: 0, height: 1, depth: 2 }
const rad = (deg: number): number => (deg * Math.PI) / 180

/** The planes of one statement on a part with this frame */
export function statementPlanes(f: PartFrame, s: EndCut): CutPlane[] {
  const S = acrossSize(f, s.across)
  const l = AXIS[f.lengthAxis], a = AXIS[s.across === 'width' ? f.widthAxis : f.thicknessAxis]
  const e = s.end === 'max' ? 1 : -1
  return s.cuts.map((cut, index) => {
    const g = cut.long === 'max' ? -1 : 1
    const p = s.cuts.length === 2 ? (s.ridge ?? 0) : cut.long === 'max' ? S : 0
    const tan = Math.tan(rad(cut.angle)), cos = Math.cos(rad(cut.angle)), sin = Math.sin(rad(cut.angle))
    const n: [number, number, number] = [0, 0, 0]
    n[l] = e * cos
    n[a] = g * sin
    return { end: s.end, index, across: s.across, cut, longAt: p, setBack: (cut.long === 'max' ? p : S - p) * tan, n, d: (f.length / 2 + g * (p - S / 2) * tan) * cos }
  })
}

/** How far the planes of one end set that end back at a place of the section (w, t from the 'min' sides), mm */
function setBackAt(planes: CutPlane[], f: PartFrame, end: EndSide, w: number, t: number): number {
  const l = AXIS[f.lengthAxis]
  const p: [number, number, number] = [0, 0, 0]
  p[AXIS[f.widthAxis]] = w - f.width / 2
  p[AXIS[f.thicknessAxis]] = t - f.thickness / 2
  let back = 0
  for (const pl of planes) {
    if (pl.end !== end) continue
    // where the plane crosses this fibre, along l from the middle of the part
    const at = (pl.d - pl.n[0] * p[0] - pl.n[1] * p[1] - pl.n[2] * p[2]) / pl.n[l]
    back = Math.max(back, end === 'max' ? f.length / 2 - at : at + f.length / 2)
  }
  return back
}

/** The least these planes leave of the part's length along one of its fibres, mm. The set-back of an end is convex
 *  across the section, so the least lies on one of the four long edges of the box. */
function leastLeft(planes: CutPlane[], f: PartFrame): number {
  return Math.min(...[0, f.width].flatMap((w) => [0, f.thickness].map((t) => f.length - setBackAt(planes, f, 'min', w, t) - setBackAt(planes, f, 'max', w, t))))
}

/** A statement of a part with its planes, and why it is not cut when it does not fit the part */
export interface EndCutState {
  statement: EndCut
  planes: CutPlane[]
  problem?: EndCutFitProblem
}

const NONE: EndCutState[] = []
const states = new WeakMap<object, EndCutState[]>()

/**
 * Every statement of a part that reads, with its planes, and what does not fit the part as it is now: a ridge on or
 * past the far side of the section (that end is not cut), and cuts of the two ends that meet (neither end is cut).
 * The one rule every reader of a cut asks; kept per part as the store holds it.
 */
export function endCutStates(board: Board): EndCutState[] {
  const list = board.endCuts
  if (!Array.isArray(list) || list.length === 0) return NONE
  const known = states.get(board)
  if (known) return known
  const f = partFrame(board)
  const seen = new Set<string>()
  const out: EndCutState[] = []
  for (const s of list) {
    if (endCutShape(s, seen) !== null) continue
    seen.add(s.end)
    const outside = s.cuts.length === 2 && (s.ridge ?? 0) >= acrossSize(f, s.across) - 1e-9
    out.push({ statement: s, planes: statementPlanes(f, s), ...(outside ? { problem: 'ridgeOutside' as const } : {}) })
  }
  const fit = out.filter((s) => !s.problem)
  if (fit.length && leastLeft(fit.flatMap((s) => s.planes), f) < END_CUT_MIN_LEFT_MM) for (const s of fit) s.problem = 'nothingLeft'
  states.set(board, out)
  return out
}

/** The planes that are cut: of the statements that fit the part */
export function builtCutPlanes(board: Board): CutPlane[] {
  const s = endCutStates(board)
  return s === NONE ? [] : s.filter((x) => !x.problem).flatMap((x) => x.planes)
}

/** The part has an end that is cut at an angle (a statement that fits) */
export const hasEndCuts = (board: Board): boolean => endCutStates(board).some((s) => !s.problem)

/**
 * Why the part's end cuts cannot be taken as stated, or null: a statement that does not read, or one that does not
 * fit the part. Asked where a cut is set (the store's door, the card): a cut that is refused there never reaches the
 * file.
 */
export function endCutsProblem(board: Board): { problem: EndCutProblem; end?: EndSide } | null {
  const list: unknown = board.endCuts
  // null: how a script takes the field away (a file's null counts as absent)
  if (list === undefined || list === null) return null
  if (!Array.isArray(list)) return { problem: 'end' }
  const seen = new Set<string>()
  for (const s of list) {
    const problem = endCutShape(s, seen)
    const end = isRecord(s) && (s.end === 'min' || s.end === 'max') ? s.end : undefined
    if (problem) return { problem, ...(end ? { end } : {}) }
    seen.add(end!)
  }
  const bad = endCutStates(board).find((s) => s.problem)
  return bad ? { problem: bad.problem!, end: bad.statement.end } : null
}

// ── The cuts on the part's face, for its drawings ──────────────────────────────

/** What the cuts of a part do to the picture of its face (u, v from the face's min corner, utils/boardFace) */
export interface FaceCuts {
  /** cuts across the width: they cut the outline of the face; kept is nu · u + nv · v ≤ d */
  halfPlanes: { nu: number; nv: number; d: number }[]
  /** cuts across the thickness: the outline stays (the long point), and the cut meets one face with its short point
   *  along this line; `face`: the face it is on ('min' at the start of the thickness axis) */
  lines: { u0: number; v0: number; u1: number; v1: number; face: EndSide }[]
}

/** The cuts that are built, as the part's drawing and its DXF show them on the face */
export function faceCuts(board: Board): FaceCuts {
  const planes = builtCutPlanes(board)
  const out: FaceCuts = { halfPlanes: [], lines: [] }
  if (!planes.length) return out
  const face = boardFace(board)
  const f = partFrame(board)
  const iu = AXIS[face.uAxis], iv = AXIS[face.vAxis]
  const alongU = f.lengthAxis === face.uAxis
  for (const pl of planes) {
    if (pl.across === 'width') {
      out.halfPlanes.push({ nu: pl.n[iu], nv: pl.n[iv], d: pl.d + (pl.n[iu] * face.u) / 2 + (pl.n[iv] * face.v) / 2 })
      continue
    }
    const l = pl.end === 'max' ? f.length - pl.setBack : pl.setBack
    // the short point lies on the face away from the long point's side
    const on: EndSide = pl.cut.long === 'max' ? 'min' : 'max'
    out.lines.push(alongU ? { u0: l, v0: 0, u1: l, v1: face.v, face: on } : { u0: 0, v0: l, u1: face.u, v1: l, face: on })
  }
  return out
}

/** A closed outline on the face less what the half planes take away (each keeps nu · u + nv · v ≤ d) */
export function clipOutline(loop: [number, number][], halfPlanes: FaceCuts['halfPlanes']): [number, number][] {
  let pts = loop
  for (const h of halfPlanes) {
    const side = (q: [number, number]): number => h.nu * q[0] + h.nv * q[1] - h.d
    const next: [number, number][] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      const sa = side(a), sb = side(b)
      if (sa <= 1e-9) next.push(a)
      if ((sa < -1e-9 && sb > 1e-9) || (sa > 1e-9 && sb < -1e-9)) {
        const k = sa / (sa - sb)
        next.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])])
      }
    }
    pts = next
  }
  return pts
}

// ── A cut whose face is plumb or level in the room ────────────────────────────

export type RoomCutKind = 'plumb' | 'level'
/** Why no single cut gives that face: 'compound' the plane would tilt across both section sizes at once; 'square' the
 *  square end is so already; 'along' the plane would run along the part; 'steep' more than END_CUT_MAX_ANGLE from square */
export type RoomCutProblem = 'compound' | 'square' | 'along' | 'steep'
export type RoomCut = { across: EndCutAcross; angle: number; long: EndSide } | { problem: RoomCutProblem }

/**
 * The cut at an end of the part whose face is plumb (it holds the room's vertical) or level (it lies square to it), from
 * the part's rotation as it is now: which section size it runs across, its angle from square and the side of its long
 * point. A helper for filling in a statement — once set, the cut is the workpiece's and does not follow the room.
 * Where the part leans across both its width and its thickness the plane is a compound cut, which the model does not
 * hold, and the answer says so.
 */
export function roomCut(board: Board, end: EndSide, kind: RoomCutKind): RoomCut {
  const f = partFrame(board)
  // the room's vertical in the part's own frame
  const yl = dimDirection(board, f.lengthAxis).y, yw = dimDirection(board, f.widthAxis).y, yt = dimDirection(board, f.thicknessAxis).y
  const EPS = 1e-6
  const leansW = Math.abs(yw) > EPS, leansT = Math.abs(yt) > EPS
  const e = end === 'max' ? 1 : -1
  if (kind === 'level') {
    if (Math.abs(yl) <= EPS) return { problem: 'along' }
    if (!leansW && !leansT) return { problem: 'square' }
  } else {
    if (Math.abs(yl) <= EPS) return { problem: 'square' }
    if (!leansW && !leansT) return { problem: 'along' }
  }
  if (leansW && leansT) return { problem: 'compound' }
  const across: EndCutAcross = leansW ? 'width' : 'thickness'
  const ya = leansW ? yw : yt
  // the face's normal away from the part, on (l, a): level ± the vertical itself, plumb square to it; its l part looks
  // out of the end, and the sign of its a part says to which side the face falls away
  const [tan, g] = kind === 'level'
    ? [Math.abs(ya / yl), Math.sign(e * yl * ya)]
    : [Math.abs(yl / ya), -Math.sign(e * yl * ya)]
  const angle = Math.round((Math.atan(tan) * 180) / Math.PI * 1e6) / 1e6
  if (angle > END_CUT_MAX_ANGLE) return { problem: 'steep' }
  return { across, angle, long: g < 0 ? 'max' : 'min' }
}
