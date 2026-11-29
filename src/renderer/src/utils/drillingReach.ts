import type { Board, FastenerType, Project } from '../types/furniture'
import { FASTENER_RULES } from '../data/fasteners'
import { boardFace } from './boardFace'
import { boardBox, type SnapBox } from './snap'
import { jointDrillings, type FastenerPlace } from './drillings'
import { planAssembly, stepIndexOf } from './assemblySteps'
import { activeAssemblies } from './activeParts'
import { roomAxisOfDim } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'

/**
 * Can a fastener still be reached at its step (spec 05, first version)? A screw, nail or cam connector is driven
 * at the step in which the second of its two parts goes in (utils/assemblySteps). It needs a free tool path along
 * its axis: from where it goes in, outward, TOOL_REACH_MM long and TOOL_DIAMETER_MM wide (a cordless screwdriver
 * with its bit, a hammer, a screwdriver for the cam). A part installed in an earlier step that lies in that path
 * blocks it, and is reported; a part of the same step may block it, depending on the order within the step, and
 * is reported as such. A bracket's own screws, entered as fixed into each part (Fastener.fastenFrom 'each'), are
 * driven from inside the corner, away from the part each goes into (FastenerPlace.tool); those into a face that is not
 * known (a plate across a seam) are not checked. A screw that goes through a third part into the far one (utils/fastenerPath,
 * decision 0123) is driven from the outer face of the part it goes in through, as the drilling list drills it. Not checked: dowels, biscuits and the bracket itself (pushed
 * together), the angle a tool can be tilted, and whether a hand fits beside the tool. Guide values, no rule of a maker.
 */
export const TOOL_REACH_MM = 250
export const TOOL_DIAMETER_MM = 40

export interface ReachProblem {
  /** the step (0-based) at which the fastener is driven */
  step: number
  jointId: string
  fastenerType: FastenerType
  /** the part it goes in through, and the part in the way */
  throughId: string
  blockerId: string
  /** the step the part in the way goes in (0-based); the same as `step`: the order within the step decides */
  blockerStep: number
  sameStep: boolean
  /** how many of the fastener's pieces it blocks */
  count: number
}

const AXES: RoomAxis[] = ['x', 'y', 'z']

/** The tool's path for a fastener: a box from where it goes in, outward along its axis. */
export function toolPath(place: FastenerPlace, boards: Map<string, Board>): SnapBox | null {
  const first = boards.get(place.firstId), second = boards.get(place.secondId)
  if (!first || !second) return null
  const half = TOOL_DIAMETER_MM / 2
  const min = { x: 0, y: 0, z: 0 }, max = { x: 0, y: 0, z: 0 }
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
  for (const k of AXES) {
    if (k === axis) {
      const a = from + dir * 0.5, b = from + dir * TOOL_REACH_MM
      min[k] = Math.min(a, b); max[k] = Math.max(a, b)
    } else {
      min[k] = p[k] - half; max[k] = p[k] + half
    }
  }
  return { min, max }
}

const overlaps = (a: SnapBox, b: SnapBox): boolean => AXES.every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.5)

/**
 * Every driven fastener of the planned steps whose tool path a part already installed crosses: one report per
 * fastener and part in the way, earliest step first. Parts in no step are not installed and block nothing; joints
 * with a part in no step are not checked.
 */
export function reachProblems(project: Project): ReachProblem[] {
  const plan = planAssembly(project)
  const index = stepIndexOf(project.assemblySteps)
  const boards = new Map(plan.steps.flatMap((s) => s.boards).map((p) => [p.board.id, p.board]))
  // the parts a screw may go through on its way (utils/fastenerPath): the parts that count, as for the drilling list
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const out = new Map<string, ReachProblem>()
  for (const { index: at, joints: made } of plan.steps) {
    const installed = [...boards.values()].filter((b) => (index.get(b.id) ?? Infinity) <= at)
    for (const joint of made) {
      const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
      if (!a || !b) continue
      for (const place of jointDrillings(joint, a, b, counting).places) {
        const rule = FASTENER_RULES[place.type]
        if (!rule?.driven || !place.placed) continue
        const path = toolPath(place, boards)
        if (!path) continue
        for (const other of installed) {
          if (other.id === a.id || other.id === b.id || !overlaps(path, boardBox(other))) continue
          const blockerStep = index.get(other.id)!
          const key = `${joint.id}|${place.fastenerId}|${other.id}`
          const prev = out.get(key)
          if (prev) prev.count++
          else out.set(key, { step: at, jointId: joint.id, fastenerType: place.type, throughId: place.firstId, blockerId: other.id, blockerStep, sameStep: blockerStep === at, count: 1 })
        }
      }
    }
  }
  return [...out.values()].sort((x, y) => x.step - y.step || Number(x.sameStep) - Number(y.sameStep))
}
