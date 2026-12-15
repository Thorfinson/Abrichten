import type { Board, FastenerType, Joint, Project } from '../types/furniture'
import { FASTENER_RULES } from '../data/fasteners'
import { boardFace } from './boardFace'
import { boardBox, type SnapBox } from './snap'
import { jointDrillings, type FastenerPlace } from './drillings'
import { activeAssemblies, activeJoints } from './activeParts'
import { madeOnBench } from './restingOn'
import { roomAxisOfDim } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'

/**
 * The path a tool needs to drive a fastener, and the parts that lie in it: the geometry of the reach check, without
 * the steps (utils/drillingReach asks it per step; utils/assemblySteps suggestSteps reads it for the order it
 * suggests, decision 0210). A screw, nail or cam connector needs a free path along its axis: from where it goes in,
 * outward, TOOL_REACH_MM long and TOOL_DIAMETER_MM wide (a cordless screwdriver, a hammer, the handle of a
 * screwdriver for the cam). Its first BIT_REACH_MM are only BIT_DIAMETER_MM wide where a bit or a blade reaches in
 * (decision 0459): a low edge beside the screw is passed, a wall along the whole path is not. A nail has no such part:
 * the hammer comes down to it. Guide values, no rule of a maker; what is not checked is said in utils/drillingReach.
 */
export const TOOL_REACH_MM = 250
export const TOOL_DIAMETER_MM = 40
/** A long bit (E 6.3, 89 mm, of which about 20 sit in the chuck) */
export const BIT_REACH_MM = 70
export const BIT_DIAMETER_MM = 8
/** The same values for the words that say what was checked (montage.reachLimits) */
export const REACH_LIMITS = { reach: TOOL_REACH_MM, diameter: TOOL_DIAMETER_MM, bitReach: BIT_REACH_MM, bitDiameter: BIT_DIAMETER_MM }

const AXES: RoomAxis[] = ['x', 'y', 'z']

/** Where the tool is put on and which way it points: the room axis, the coordinate on it where the fastener goes in,
 *  the direction outward, and the place across it. Null where that is not known (see toolPath). */
export function toolLine(place: FastenerPlace, boards: Map<string, Board>): { axis: RoomAxis; from: number; dir: 1 | -1; p: Record<RoomAxis, number> } | null {
  const first = boards.get(place.firstId), second = boards.get(place.secondId)
  if (!first || !second) return null
  let axis: RoomAxis = place.normal, from: number, dir: 1 | -1
  const p = { ...place.point }
  if (place.tool === null) return null   // fixed into a face that is not known: not checked
  if (place.tool) {
    // fixed into one part from outside the joint (a bracket's screw): from inside the corner, away from that part
    axis = place.tool.axis
    from = place.tool.from
    dir = place.tool.dir
  } else if (place.type === 'cam_lock') {
    // the cam is turned from its housing: in the edge part's face, toward the face part's middle
    const edgePart = second
    const t = roomAxisOfDim(edgePart, boardFace(edgePart).thicknessAxis).room
    const eb = boardBox(edgePart), fb = boardBox(first)
    const up = (fb.min[t] + fb.max[t]) / 2 >= (eb.min[t] + eb.max[t]) / 2 ? 1 : -1
    const into = -place.firstSide as 1 | -1   // the edge part lies on the other side of the plane
    p[place.normal] = place.point[place.normal] + into * place.length
    axis = t
    from = up > 0 ? eb.max[t] : eb.min[t]
    dir = up
  } else {
    // in through the first part's outer face (the face away from the other part)
    const fb = boardBox(first)
    from = place.firstSide > 0 ? fb.max[place.normal] : fb.min[place.normal]
    dir = place.firstSide
  }
  return { axis, from, dir, p }
}

/** Where a fastener goes in (the point the tool is put on), in room coordinates; null where that is not known */
export function toolEntry(place: FastenerPlace, boards: Map<string, Board>): { x: number; y: number; z: number } | null {
  const line = toolLine(place, boards)
  return line ? { ...line.p, [line.axis]: line.from } as { x: number; y: number; z: number } : null
}

/** The tool's path for a fastener, as boxes from where it goes in, outward along its axis: the bit, then the machine
 *  behind it; for a nail the hammer alone. Empty where the place or the side it goes in from is not known. */
export function toolPath(place: FastenerPlace, boards: Map<string, Board>): SnapBox[] {
  const line = toolLine(place, boards)
  if (!line) return []
  const { axis, from, dir, p } = line
  const part = (near: number, far: number, diameter: number): SnapBox => {
    const min = { x: 0, y: 0, z: 0 }, max = { x: 0, y: 0, z: 0 }
    for (const k of AXES) {
      const [a, b] = k === axis ? [from + dir * near, from + dir * far] : [p[k] - diameter / 2, p[k] + diameter / 2]
      min[k] = Math.min(a, b); max[k] = Math.max(a, b)
    }
    return { min, max }
  }
  return place.type === 'nail'
    ? [part(0.5, TOOL_REACH_MM, TOOL_DIAMETER_MM)]
    : [part(0.5, BIT_REACH_MM, BIT_DIAMETER_MM), part(BIT_REACH_MM, TOOL_REACH_MM, TOOL_DIAMETER_MM)]
}

const overlaps = (a: SnapBox, b: SnapBox): boolean => AXES.every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.5)

/** A driven fastener of a joint and a part that lies in its tool's path */
export interface ToolBlock {
  jointId: string
  /** the joint's two parts: the fastener is driven once both are in */
  boardA: string
  boardB: string
  fastenerId: string
  fastenerType: FastenerType
  /** the part the fastener goes in through */
  throughId: string
  /** the part in the tool's path */
  blockerId: string
  /** how many of the fastener's pieces it blocks */
  count: number
  /** where the first of those pieces goes in, in room coordinates (for the mark in a step's picture) */
  at?: { x: number; y: number; z: number }
}

/**
 * The driven fasteners of one joint (between `a` and `b`) whose tool path one of `others` crosses: one entry per
 * fastener and part in the way, in the order of the fastener's places and of `others`. `boards`: the parts a place may
 * name (a screw through a third part goes in through that one); `counting`: the parts a screw may go through on its
 * way (utils/fastenerPath), as for the drilling list. The joint's own two parts never block it. `around`: the only parts
 * that lie around a place when its fastener is driven (on the bench, utils/stepPieces); null: all of `others`.
 */
export function toolBlocks(joint: Joint, a: Board, b: Board, boards: Map<string, Board>, counting: Board[], others: Iterable<Board>, around?: (place: FastenerPlace) => ReadonlySet<string> | null): ToolBlock[] {
  const out = new Map<string, ToolBlock>()
  const list = [...others]
  for (const place of jointDrillings(joint, a, b, counting).places) {
    const rule = FASTENER_RULES[place.type]
    if (!rule?.driven || !place.placed) continue
    const path = toolPath(place, boards)
    if (!path.length) continue
    const entry = toolEntry(place, boards)
    const only = around?.(place) ?? null
    for (const other of list) {
      if (only && !only.has(other.id)) continue
      if (other.id === a.id || other.id === b.id || !path.some((box) => overlaps(box, boardBox(other)))) continue
      const key = `${place.fastenerId}|${other.id}`
      const prev = out.get(key)
      if (prev) prev.count++
      else out.set(key, { jointId: joint.id, boardA: a.id, boardB: b.id, fastenerId: place.fastenerId, fastenerType: place.type, throughId: place.firstId, blockerId: other.id, count: 1, ...(entry ? { at: entry } : {}) })
    }
  }
  return [...out.values()]
}

/**
 * In the finished piece: every driven fastener of the joints that count, with each part that counts and lies in its
 * tool's path. Such a part closes the access once it is in: it must go in after the joint is made, or the fastener
 * cannot be driven any more. The steps do not matter here; utils/drillingReach reachProblems asks the same per step.
 */
export function reachBlocks(project: Pick<Project, 'assemblies'>): ToolBlock[] {
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const boards = new Map(counting.map((b) => [b.id, b]))
  return activeJoints(project).flatMap(({ joint }) => {
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    // a joint made on the bench is driven there, before its piece goes in (utils/restingOn madeOnBench)
    return a && b && !madeOnBench(project, joint) ? toolBlocks(joint, a, b, boards, counting, counting) : []
  })
}
