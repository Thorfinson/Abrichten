import type { Assembly, Board, Joint, Project, Vec3 } from '../types/furniture'
import { assemblyCounts, countingJoints } from './activeParts'
import { boardBox } from './snap'
import { roomAxisOfDim, squareToRoom } from './machiningFace'
import { resizeFromFace, type BoardDim } from './projection'
import { boardFace } from './boardFace'
import { faceCutout } from './geometry'
import { cutoutInRoom, type RoomAxis } from './cutoutPlace'
import { computeJointPosition } from './geometry'
import { jointContact } from './drillings'
import { withSizeRule, FORMULA_FIELDS } from './boardFormulas'
import { keyDimensionChecks, type KeyDimCheck } from './keyDims'
import { isSawn } from './cuttingDims'

/**
 * Bulk edits by a plane (decision 0150): every part that lies beyond a plane moves by a distance, every part that crosses
 * it is stretched by that distance (its face beyond the plane moves, the other stays), so an overall height or length
 * changes in one step — a worktop raised by 15 mm: what lies above the plane moves up, the side panels and posts that
 * cross it get 15 mm longer. What is measured on a part keeps its place from the edge it is measured from: a cutout,
 * a machining step, a fastener stated from an end of its contact; the plan says for each whether it moves with the
 * moving edge or stays, and warns where that contradicts where it lies. Joints follow their parts. A part bought ready
 * (an appliance, a bought part, origin "ready") or turned at an angle is not stretched: it stays and is named. Only the
 * parts that count (the tick) are changed; one call is one change, so one undo step.
 */

export interface PlaneEditOptions {
  /** The room axis the plane lies across: 'y' a height, 'x' a length from left to right, 'z' a depth */
  axis: RoomAxis
  /** Where the plane lies on the axis, mm */
  at: number
  /** How far every face beyond the plane moves, mm; below 0 toward the plane (shorter, lower) */
  by: number
  /** Which side of the plane is beyond it: '+' the greater values (above, right, front; as missing), '-' the smaller */
  side?: '+' | '-'
  /** Only these parts (missing: every part that counts) */
  boardIds?: string[]
}

/** How a part is changed: moved, stretched, or left as it is although it crosses the plane, with the reason */
export type PartEditKind = 'move' | 'stretch' | 'blocked'
export type BlockedReason = 'ready' | 'turned' | 'tooShort'

/** What happens to a cutout or a machining step of a stretched part: it moves with the moving edge, or stays; a groove
 *  along the stretched axis grows with it (through) or keeps its start and length (stopped). `warn`: it lies beyond the
 *  plane but stays, lies before it but moves, or crosses the plane (it keeps its size). */
export interface FeatureEdit { n: number; id: string; follows: 'moves' | 'stays' | 'grows' | 'keeps'; warn?: 'beyondStays' | 'beforeMoves' | 'crosses' }

export interface PartEdit {
  boardId: string
  assemblyId: string
  kind: PartEditKind
  reason?: BlockedReason
  /** the position after the edit */
  position: Vec3
  /** a stretched part: the dimension that changes, before and after */
  size?: { dim: BoardDim; from: number; to: number }
  /** the formula of that dimension, dropped (a size set by this edit replaces its formula, decision 0015) */
  formulaDropped?: string
  cutouts: FeatureEdit[]
  machining: FeatureEdit[]
  /** placed loads that no longer lie on the part after it got shorter: removed */
  loadsRemoved: number
}

export interface JointEdit {
  jointId: string
  ownerId: string
  from: Vec3
  to: Vec3
  /** its parts no longer touch after the edit (one moved away from the other) */
  lost?: boolean
  /** fasteners stated at distances from an end of the contact, which keep them from that end ('min' left, bottom, back) */
  stated?: ('min' | 'max')[]
}

export interface PlaneEditPlan {
  options: PlaneEditOptions
  parts: PartEdit[]
  joints: JointEdit[]
  /** parts in assemblies that do not count that lie beyond or across the plane: not changed */
  leftOut: number
  /** key dimensions whose measured value changes: before and after; the dimension itself, and a niche size with where it
   *  is from, so it is named in the language it is shown in (utils/keyDims keyDimName; spec 13) */
  keyDims: { n: number; dim: KeyDimCheck['dim']; from?: KeyDimCheck['from']; before: number | null; after: number | null }[]
}

const TOL = 0.01
const DIMS: BoardDim[] = ['width', 'height', 'depth']

/** Whether the part is bought ready and so not stretched: an appliance, a bought part, origin "ready" */
const isReady = (b: Board): boolean => !isSawn(b) || b.origin === 'ready'

/** Which side of the plane the part lies on along the axis: beyond it, across it, or before it */
function placeOf(b: Board, o: PlaneEditOptions): 'beyond' | 'across' | 'before' {
  const box = boardBox(b)
  const k = o.axis
  if ((o.side ?? '+') === '+') return box.min[k] >= o.at - TOL ? 'beyond' : box.max[k] > o.at + TOL ? 'across' : 'before'
  return box.max[k] <= o.at + TOL ? 'beyond' : box.min[k] < o.at - TOL ? 'across' : 'before'
}

/** The part's dimension that runs along the room axis, and whether its + end lies beyond the plane */
function dimAlong(b: Board, o: PlaneEditOptions): { dim: BoardDim; plusBeyond: boolean } | null {
  for (const dim of DIMS) {
    const { room, sign } = roomAxisOfDim(b, dim)
    if (room === o.axis) return { dim, plusBeyond: sign === ((o.side ?? '+') === '+' ? 1 : -1) }
  }
  return null
}

const shift = (p: Vec3, k: RoomAxis, d: number): Vec3 => ({ ...p, [k]: p[k] + d })

/** What happens to the cutouts and machining steps of a part stretched along its dimension `dim` */
function featureEdits(b: Board, dim: BoardDim, plusBeyond: boolean, o: PlaneEditOptions): { cutouts: FeatureEdit[]; machining: FeatureEdit[] } {
  const face = boardFace(b)
  const axis: 'u' | 'v' | null = face.uAxis === dim ? 'u' : face.vAxis === dim ? 'v' : null
  if (!axis) return { cutouts: [], machining: [] }   // along the thickness: nothing on the face moves
  const moving: 'min' | 'max' = plusBeyond ? 'max' : 'min'
  const beyondSide = (o.side ?? '+') === '+'
  const cutouts = (b.cutouts ?? []).map((c, i): FeatureEdit => {
    const from = (axis === 'u' ? c.uFrom : c.vFrom) ?? 'min'
    const follows = from === moving ? 'moves' : 'stays'
    const [lo, hi] = cutoutInRoom(b, faceCutout(b, c))[o.axis]
    const beyond = beyondSide ? lo >= o.at - TOL : hi <= o.at + TOL
    const before = beyondSide ? hi <= o.at + TOL : lo >= o.at - TOL
    const warn = !beyond && !before ? 'crosses' : beyond && follows === 'stays' ? 'beyondStays' : before && follows === 'moves' ? 'beforeMoves' : undefined
    return { n: i + 1, id: c.id, follows, ...(warn ? { warn } : {}) }
  })
  const machining = (b.machining ?? []).map((m, i): FeatureEdit => {
    // e1/e2 run along u (at v = 0 / V), e3/e4 along v (at u = 0 / U)
    const runsAlong = m.edge === 'e1' || m.edge === 'e2' ? 'u' : 'v'
    if (runsAlong === axis) return { n: i + 1, id: m.id, follows: m.kind === 'groove' && m.length !== undefined ? 'keeps' : 'grows' }
    const at: 'min' | 'max' = m.edge === 'e2' || m.edge === 'e4' ? 'max' : 'min'
    return { n: i + 1, id: m.id, follows: at === moving ? 'moves' : 'stays' }
  })
  return { cutouts, machining }
}

/** The plan of a bulk edit by a plane on the project as it is: what moves, what stretches, what stays and why */
export function planeEditPlan(project: Pick<Project, 'assemblies' | 'keyDimensions'>, o: PlaneEditOptions): PlaneEditPlan {
  const only = o.boardIds ? new Set(o.boardIds) : null
  const d = (o.side ?? '+') === '+' ? o.by : -o.by
  const parts: PartEdit[] = []
  let leftOut = 0
  for (const a of project.assemblies) {
    const counts = assemblyCounts(a)
    for (const b of a.boards) {
      if (only && !only.has(b.id)) continue
      const place = placeOf(b, o)
      if (place === 'before' || o.by === 0) continue
      if (!counts) { leftOut++; continue }
      const base = { boardId: b.id, assemblyId: a.id, cutouts: [], machining: [], loadsRemoved: 0 }
      if (place === 'beyond') { parts.push({ ...base, kind: 'move', position: shift(b.position, o.axis, d) }); continue }
      if (isReady(b)) { parts.push({ ...base, kind: 'blocked', reason: 'ready', position: b.position }); continue }
      const along = squareToRoom(b) ? dimAlong(b, o) : null
      if (!along) { parts.push({ ...base, kind: 'blocked', reason: 'turned', position: b.position }); continue }
      const to = Math.round((b[along.dim] + o.by) * 1000) / 1000
      if (to <= 0.5) { parts.push({ ...base, kind: 'blocked', reason: 'tooShort', position: b.position }); continue }
      const position = resizeFromFace(b, along.dim, along.plusBeyond ? 1 : -1, to)
      const formula = FORMULA_FIELDS.find(([dim]) => dim === along.dim)?.[1]
      const stretched = { ...b, [along.dim]: to, position }
      const loadsRemoved = (b.loads ?? []).length - keptLoads(stretched).length
      parts.push({
        ...base, kind: 'stretch', position, size: { dim: along.dim, from: b[along.dim], to },
        ...(formula && b[formula] ? { formulaDropped: b[formula] } : {}),
        ...featureEdits(b, along.dim, along.plusBeyond, o), loadsRemoved
      })
    }
  }
  const after = { ...project, assemblies: applyPlaneEdit(project, { options: o, parts, joints: [], leftOut, keyDims: [] }, false) }
  const joints = jointEdits(project, after.assemblies, new Set(parts.filter((p) => p.kind !== 'blocked').map((p) => p.boardId)))
  // the key dimensions whose measured value changes
  const before = keyDimensionChecks(project), later = keyDimensionChecks(after)
  const keyDims = before.flatMap((c, i) => (c.actual !== later[i]?.actual ? [{ n: c.n, dim: c.dim, ...(c.from ? { from: c.from } : {}), before: c.actual, after: later[i]?.actual ?? null }] : []))
  return { options: o, parts, joints, leftOut, keyDims }
}

/** Loads placed on the part that still lie on its width × depth face (0.5 mm tolerance, as loading keeps them) */
function keptLoads(b: Board): NonNullable<Board['loads']> {
  return (b.loads ?? []).filter((l) => l.x >= -0.5 && l.z >= -0.5 && l.x + l.w <= b.width + 0.5 && l.z + l.d <= b.depth + 0.5)
}

/** The joints of changed parts: where they lie after the edit, whether their parts still touch, stated fasteners */
function jointEdits(project: Pick<Project, 'assemblies'>, after: Assembly[], changed: Set<string>): JointEdit[] {
  const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const next = new Map(after.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const counting = new Set(countingJoints(project.assemblies).map((j) => j.id))
  const out: JointEdit[] = []
  for (const a of project.assemblies) {
    for (const j of a.joints) {
      if (!counting.has(j.id) || (!changed.has(j.boardA) && !changed.has(j.boardB))) continue
      const A = next.get(j.boardA), B = next.get(j.boardB)
      const A0 = boards.get(j.boardA), B0 = boards.get(j.boardB)
      if (!A || !B || !A0 || !B0) continue
      const to = computeJointPosition(A, B)
      const wasTouching = jointContact(A0, B0) !== 'noContact'
      const lost = wasTouching && jointContact(A, B) === 'noContact'
      const stated = j.fasteners.filter((f) => f.positions?.length || f.positionsAcross?.length).map((f) => (f.positions?.length && f.positionsFrom) || 'min')
      out.push({ jointId: j.id, ownerId: a.id, from: j.position, to, ...(lost ? { lost } : {}), ...(stated.length ? { stated } : {}) })
    }
  }
  return out
}

/** The assemblies with the plan applied: parts moved and stretched (a stretched size drops its formula, decision 0015;
 *  loads that no longer lie on the part are removed), and, with `joints`, the joints at their new place. */
export function applyPlaneEdit(project: Pick<Project, 'assemblies'>, plan: PlaneEditPlan, joints = true): Assembly[] {
  const edits = new Map(plan.parts.filter((p) => p.kind !== 'blocked').map((p) => [p.boardId, p]))
  const moved = new Map(plan.joints.map((j) => [j.jointId, j.to]))
  if (edits.size === 0 && moved.size === 0) return project.assemblies
  return project.assemblies.map((a) => {
    const boards = a.boards.map((b) => {
      const e = edits.get(b.id)
      if (!e) return b
      if (e.kind === 'move') return { ...b, position: e.position }
      const updates: Partial<Board> = withSizeRule(b, { [e.size!.dim]: e.size!.to, position: e.position })
      const next = { ...b, ...updates }
      const loads = keptLoads(next)
      return loads.length === (b.loads ?? []).length ? next : { ...next, loads: loads.length ? loads : undefined }
    })
    const js = joints ? a.joints.map((j): Joint => { const to = moved.get(j.id); return to ? { ...j, position: to } : j }) : a.joints
    const same = boards.every((b, i) => b === a.boards[i]) && js.every((j, i) => j === a.joints[i])
    return same ? a : { ...a, boards, joints: js }
  })
}

/** A plan that changes nothing: no part to move or stretch */
export const planChangesNothing = (plan: PlaneEditPlan): boolean => !plan.parts.some((p) => p.kind !== 'blocked')
