import type { FastenerType, Project } from '../types/furniture'
import { planAssembly, stepIndexOf } from './assemblySteps'
import { activeAssemblies } from './activeParts'
import type { FastenerPlace } from './drillings'
import { toolBlocks } from './toolPath'
import { madeOnBench } from './restingOn'
import { stepPieces } from './stepPieces'
import { onePartOf } from './supplyUnits'

/**
 * Can a fastener still be reached at its step (spec 05, first version)? A screw, nail or cam connector is driven
 * at the step in which the second of its two parts goes in (utils/assemblySteps). It needs a free tool path along
 * its axis: from where it goes in, outward, TOOL_REACH_MM long and TOOL_DIAMETER_MM wide (a cordless screwdriver,
 * a hammer, the handle of a screwdriver for the cam), its first BIT_REACH_MM only as wide as a bit, except for a nail. A part installed in an earlier step that lies in that path
 * blocks it, and is reported; a part of the same step may block it, depending on the order within the step, and
 * is reported as such. A bracket's own screws, entered as fixed into each part (Fastener.fastenFrom 'each'), are
 * driven from inside the corner, away from the part each goes into (FastenerPlace.tool); those into a face that is not
 * known (a plate across a seam) are not checked. A screw that goes through a third part into the far one (utils/fastenerPath,
 * decision 0123) is driven from the outer face of the part it goes in through, as the drilling list drills it. A joint
 * made on the bench, between the parts of one glued piece (utils/restingOn madeOnBench, decision 0455), is driven
 * there, before the piece goes in: it is not asked. In a step built on the bench (AssemblyStep.bench, decision 0457) the
 * joints within a piece are made with only the piece around them, and so are a bracket's screws into a part of the step:
 * the bracket is on it when it goes in. Not checked: dowels, biscuits and the bracket itself (pushed
 * together), the angle a tool can be tilted, and whether a hand fits beside the tool. Guide values, no rule of a maker.
 */
export { TOOL_REACH_MM, REACH_LIMITS } from './toolPath'

export interface ReachProblem {
  /** the step (0-based) at which the fastener is driven */
  step: number
  jointId: string
  fastenerType: FastenerType
  /** the part it goes in through, and the part in the way */
  throughId: string
  blockerId: string
  /** the step the part in the way goes in (0-based) */
  blockerStep: number
  /** it goes in at the same step, on its own: the order within the step decides. False for a part of the same piece
   *  (utils/stepPieces): it is there as soon as the piece is */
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
  const one = onePartOf(project)
  const hit = cache.get(project.assemblies)?.get(steps)
  if (hit && hit.one === one) return hit.out
  const out = reachOf(project)
  let inner = cache.get(project.assemblies)
  if (!inner) { inner = new WeakMap(); cache.set(project.assemblies, inner) }
  inner.set(steps, { one, out })
  return out
}

const cache = new WeakMap<object, WeakMap<object, { one: ReadonlyMap<string, string>; out: ReachProblem[] }>>()
const NO_STEPS: NonNullable<Project['assemblySteps']> = []

function reachOf(project: Project): ReachProblem[] {
  const plan = planAssembly(project)
  const index = stepIndexOf(project.assemblySteps)
  const boards = new Map(plan.steps.flatMap((s) => s.boards).map((p) => [p.board.id, p.board]))
  // the parts a screw may go through on its way (utils/fastenerPath): the parts that count, as for the drilling list
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const pieces = stepPieces(project, plan)
  const out: ReachProblem[] = []
  for (const { index: at, step, joints: made } of plan.steps) {
    const installed = [...boards.values()].filter((b) => (index.get(b.id) ?? Infinity) <= at)
    for (const joint of made) {
      const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
      if (!a || !b || madeOnBench(project, joint)) continue
      // on the bench only the piece itself lies around: for a joint within it, also of a piece put together in a step that is
      // not all built on the bench, and for a bracket's screws into a part of it
      const own = (id: string): ReadonlySet<string> => new Set(pieces.get(id)?.ids ?? [id])
      const piece = pieces.get(a.id)
      const within = piece && piece === pieces.get(b.id) && (step.bench || piece.bench) ? own(a.id) : null
      const around = (place: FastenerPlace): ReadonlySet<string> | null =>
        within ?? (step.bench && place.tool !== undefined && index.get(place.firstId) === at ? own(place.firstId) : null)
      for (const block of toolBlocks(joint, a, b, boards, counting, installed, around)) {
        const blockerStep = index.get(block.blockerId)!
        // a part of the piece that goes in here is there as soon as the piece is: no order within the step helps
        const comesAlong = !within && [a.id, b.id].some((id) => pieces.get(id)?.ids.includes(block.blockerId))
        out.push({ step: at, jointId: joint.id, fastenerType: block.fastenerType, throughId: block.throughId, blockerId: block.blockerId, blockerStep, sameStep: blockerStep === at && !comesAlong, count: block.count, ...(block.at ? { at: [block.at.x, block.at.y, block.at.z] as [number, number, number] } : {}) })
      }
    }
  }
  return out.sort((x, y) => x.step - y.step || Number(x.sameStep) - Number(y.sameStep))
}
