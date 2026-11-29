import type { FastenerType, Project } from '../types/furniture'
import { planAssembly, stepIndexOf } from './assemblySteps'
import { activeAssemblies } from './activeParts'
import { toolBlocks } from './toolPath'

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
export { TOOL_REACH_MM, TOOL_DIAMETER_MM, toolPath } from './toolPath'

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
  /** where the first of those pieces goes in, in room coordinates [x, y, z] (utils/stepPictureMarks marks it) */
  at?: [number, number, number]
}

/**
 * Every driven fastener of the planned steps whose tool path a part already installed crosses: one report per
 * fastener and part in the way, earliest step first. Parts in no step are not installed and block nothing; joints
 * with a part in no step are not checked. The geometry is utils/toolPath toolBlocks, which the suggested order reads
 * too (utils/assemblySteps suggestSteps), so the suggestion and this check judge the same paths. Worked out once per
 * version of the parts and the steps (the step panel, its pictures and their marks ask it at every step shown).
 */
export function reachProblems(project: Project): ReachProblem[] {
  const steps = project.assemblySteps ?? NO_STEPS
  const hit = cache.get(project.assemblies)?.get(steps)
  if (hit) return hit
  const out = reachOf(project)
  let inner = cache.get(project.assemblies)
  if (!inner) { inner = new WeakMap(); cache.set(project.assemblies, inner) }
  inner.set(steps, out)
  return out
}

const cache = new WeakMap<object, WeakMap<object, ReachProblem[]>>()
const NO_STEPS: NonNullable<Project['assemblySteps']> = []

function reachOf(project: Project): ReachProblem[] {
  const plan = planAssembly(project)
  const index = stepIndexOf(project.assemblySteps)
  const boards = new Map(plan.steps.flatMap((s) => s.boards).map((p) => [p.board.id, p.board]))
  // the parts a screw may go through on its way (utils/fastenerPath): the parts that count, as for the drilling list
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const out: ReachProblem[] = []
  for (const { index: at, joints: made } of plan.steps) {
    const installed = [...boards.values()].filter((b) => (index.get(b.id) ?? Infinity) <= at)
    for (const joint of made) {
      const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
      if (!a || !b) continue
      for (const block of toolBlocks(joint, a, b, boards, counting, installed)) {
        const blockerStep = index.get(block.blockerId)!
        out.push({ step: at, jointId: joint.id, fastenerType: block.fastenerType, throughId: block.throughId, blockerId: block.blockerId, blockerStep, sameStep: blockerStep === at, count: block.count, ...(block.at ? { at: [block.at.x, block.at.y, block.at.z] as [number, number, number] } : {}) })
      }
    }
  }
  return out.sort((x, y) => x.step - y.step || Number(x.sameStep) - Number(y.sameStep))
}
