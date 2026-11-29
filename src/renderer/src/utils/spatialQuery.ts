import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardBox, type SnapBox } from './snap'
import { squareToRoom } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'

/**
 * Spatial questions about the model, for scripts and tools (decision 0224, scripts/evaluate-project.mjs `queryProject`):
 * the parts in a region, the parts at a plane, the parts at one plane and not at another. They read the parts that
 * count, by the box around each part in the room's axes — the same box the collision check, the gap report and the
 * room check start from — so a script needs no geometry of its own and no place written into it.
 *
 * A part turned at an angle is found by the box around it, which is larger than the part: it is marked `turned`, so a
 * caller can tell a sure answer from one to look at.
 */

const AXES: readonly RoomAxis[] = ['x', 'y', 'z']
/** Closer than this (mm) is on the boundary: a part that only touches a region is not in it; a part whose face lies
 *  on a plane is at it */
export const QUERY_EPS_MM = 1e-6

export interface SpatialQuery {
  /** A box in the room's axes, mm: the parts that reach into it (`inside`: that lie wholly in it) */
  region?: { min: Partial<Record<RoomAxis, number>>; max: Partial<Record<RoomAxis, number>> }
  inside?: boolean
  /** Planes the part must lie at: its box reaches from one side of the plane to the other, or ends on it */
  at?: Partial<Record<RoomAxis, number>>
  /** Planes the part must not lie at */
  notAt?: Partial<Record<RoomAxis, number>>
}

export interface FoundPart {
  board: Board
  assemblyId: string
  box: SnapBox
  /** Turned at an angle: found by the box around it */
  turned: boolean
}

const atPlane = (box: SnapBox, k: RoomAxis, v: number): boolean => box.min[k] <= v + QUERY_EPS_MM && box.max[k] >= v - QUERY_EPS_MM

/** Whether a query asks for anything: an empty one would return every part, which is no spatial question */
export const isSpatialQuery = (q: SpatialQuery): boolean =>
  !!q.region || AXES.some((k) => q.at?.[k] !== undefined || q.notAt?.[k] !== undefined)

/** The parts that count and meet every condition of the query, in the order of the project */
export function queryParts(project: Pick<Project, 'assemblies'>, q: SpatialQuery): FoundPart[] {
  const out: FoundPart[] = []
  for (const a of activeAssemblies(project)) {
    for (const board of a.boards) {
      const box = boardBox(board)
      const ok = AXES.every((k) => {
        const lo = q.region?.min[k] ?? -Infinity, hi = q.region?.max[k] ?? Infinity
        const inRegion = !q.region || (q.inside ? box.min[k] >= lo - QUERY_EPS_MM && box.max[k] <= hi + QUERY_EPS_MM : box.max[k] > lo + QUERY_EPS_MM && box.min[k] < hi - QUERY_EPS_MM)
        const at = q.at?.[k], notAt = q.notAt?.[k]
        return inRegion && (at === undefined || atPlane(box, k, at)) && (notAt === undefined || !atPlane(box, k, notAt))
      })
      if (ok) out.push({ board, assemblyId: a.id, box, turned: !squareToRoom(board) })
    }
  }
  return out
}
