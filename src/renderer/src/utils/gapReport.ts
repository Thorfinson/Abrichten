import type { Board, BoardRole, KeyDimension, KeyDimensionEnd, PartFace, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardBox, type SnapBox } from './snap'
import { squareToRoom } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'

/**
 * The gaps there are (stage 2 of "key dimensions and tolerances", decision 0225): every pair of parts that count whose
 * faces face each other across a small distance — a reveal between two fronts, the joint between a front and an end
 * panel, the air beside a worktop. A report, not a check: the app does not know which gap is meant, so it judges none.
 * A gap becomes a rule when a key dimension is taken from it (utils/keyDims), with a target and limits; the report says
 * which gaps already have one. The one place where "two faces face each other" is decided.
 *
 * Only parts square to the room are measured; a part turned at an angle is named as not measured, never left out
 * silently. Parts that touch or overlap have no gap (the collision check and the joints speak for them).
 */

/** Faces closer than this (mm) touch: no gap */
export const GAP_TOUCH_MM = 0.05
/** The largest distance (mm) read as a gap unless the caller says otherwise: beyond it two faces are a compartment */
export const GAP_MAX_MM = 10
/** Two faces face each other when they overlap by more than this (mm) both ways across the gap */
export const GAP_MIN_FACING_MM = 1

const AXES: readonly RoomAxis[] = ['x', 'y', 'z']
const round = (v: number): number => Math.round(v * 1000) / 1000

export interface Gap {
  /** The face on the low side of the gap (left, bottom, back): the part's '+' face along the axis */
  a: KeyDimensionEnd
  /** The face on the high side: the other part's '−' face */
  b: KeyDimensionEnd
  axis: RoomAxis
  /** The distance between the two faces, mm */
  mm: number
  /** How far the two faces face each other: the longer and the shorter side of the area both cover, mm */
  along: number
  across: number
  /** The parts that lie in the gap between the two faces (a strip, a seal modelled as a part): the gap is then not air */
  between: string[]
  /** The key dimension that names these two faces, when there is one */
  keyDimensionId?: string
}

export interface GapReport {
  gaps: Gap[]
  /** The gap sizes there are, the most frequent first: a size that occurs once beside one that occurs twelve times is
   *  what the eye finds */
  sizes: { mm: number; count: number }[]
  /** Parts in the scope that are turned at an angle: not measured */
  turned: string[]
  /** How many parts were looked at */
  parts: number
}

export interface GapOptions {
  /** The roles whose parts are looked at; missing: every part that counts. The window asks for the visible parts first. */
  roles?: readonly BoardRole[]
  /** The largest distance read as a gap, mm (GAP_MAX_MM) */
  maxMm?: number
}

/** How far two boxes overlap along an axis, mm (negative: apart) */
export const overlapAlong = (a: SnapBox, b: SnapBox, k: RoomAxis): number => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])

/** The two axes across `k`, in the room's order */
export const acrossAxes = (k: RoomAxis): [RoomAxis, RoomAxis] => AXES.filter((x) => x !== k) as [RoomAxis, RoomAxis]

const sameEnd = (x: KeyDimensionEnd, y: KeyDimensionEnd): boolean => x.boardId === y.boardId && x.face === y.face

/** The key dimension that measures between exactly these two faces, in either order */
export function keyDimensionOfGap(dims: readonly KeyDimension[] | undefined, a: KeyDimensionEnd, b: KeyDimensionEnd): KeyDimension | undefined {
  return (dims ?? []).find((d) => (sameEnd(d.a, a) && sameEnd(d.b, b)) || (sameEnd(d.a, b) && sameEnd(d.b, a)))
}

/** Every gap between two parts that count and face each other, the smallest first */
export function gapReport(project: Pick<Project, 'assemblies' | 'keyDimensions'>, options: GapOptions = {}): GapReport {
  const maxMm = options.maxMm ?? GAP_MAX_MM
  const all = activeAssemblies(project).flatMap((a) => a.boards)
  const scope = options.roles ? all.filter((b) => !!b.role && options.roles!.includes(b.role)) : all
  const turned = scope.filter((b) => !squareToRoom(b)).map((b) => b.id)
  const boxes = new Map<string, SnapBox>(all.filter(squareToRoom).map((b) => [b.id, boardBox(b)]))
  const parts = scope.filter((b: Board) => boxes.has(b.id))
  const gaps: Gap[] = []

  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const A = boxes.get(parts[i].id)!, B = boxes.get(parts[j].id)!
      for (const k of AXES) {
        // the part on the low side first
        const [lo, hi, loId, hiId] = A.max[k] <= B.min[k] + GAP_TOUCH_MM ? [A, B, parts[i].id, parts[j].id] : B.max[k] <= A.min[k] + GAP_TOUCH_MM ? [B, A, parts[j].id, parts[i].id] : [null, null, '', '']
        if (!lo || !hi) continue
        const mm = hi.min[k] - lo.max[k]
        if (mm <= GAP_TOUCH_MM || mm > maxMm + 1e-9) continue
        const [u, v] = acrossAxes(k)
        const ou = overlapAlong(lo, hi, u), ov = overlapAlong(lo, hi, v)
        if (ou <= GAP_MIN_FACING_MM || ov <= GAP_MIN_FACING_MM) continue
        // what lies in the gap: a part that reaches into the space between the two faces, over the area both cover
        const space: SnapBox = { min: { ...lo.min }, max: { ...lo.max } }
        space.min[k] = lo.max[k]; space.max[k] = hi.min[k]
        for (const x of [u, v]) { space.min[x] = Math.max(lo.min[x], hi.min[x]); space.max[x] = Math.min(lo.max[x], hi.max[x]) }
        const between = [...boxes].filter(([id, box]) => id !== loId && id !== hiId && AXES.every((x) => overlapAlong(space, box, x) > GAP_TOUCH_MM)).map(([id]) => id)
        const a: KeyDimensionEnd = { boardId: loId, face: `+${k}` as PartFace }
        const b: KeyDimensionEnd = { boardId: hiId, face: `-${k}` as PartFace }
        const named = keyDimensionOfGap(project.keyDimensions, a, b)
        gaps.push({ a, b, axis: k, mm: round(mm), along: round(Math.max(ou, ov)), across: round(Math.min(ou, ov)), between, ...(named ? { keyDimensionId: named.id } : {}) })
      }
    }
  }
  gaps.sort((x, y) => x.mm - y.mm || x.a.boardId.localeCompare(y.a.boardId) || x.b.boardId.localeCompare(y.b.boardId) || x.axis.localeCompare(y.axis))

  const counts = new Map<number, number>()
  for (const g of gaps) { const key = Math.round(g.mm * 10) / 10; counts.set(key, (counts.get(key) ?? 0) + 1) }
  const sizes = [...counts].map(([mm, count]) => ({ mm, count })).sort((x, y) => y.count - x.count || x.mm - y.mm)
  return { gaps, sizes, turned, parts: scope.length }
}

/** The gaps whose size is not the most frequent one of the report: where a reveal differs from the others */
export function oddGaps(report: GapReport): Gap[] {
  const common = report.sizes[0]
  if (!common || report.sizes.length < 2 || common.count < 2) return []
  return report.gaps.filter((g) => Math.round(g.mm * 10) / 10 !== common.mm)
}
