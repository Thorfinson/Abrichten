import type { Project } from '../types/furniture'
import { planAssembly } from './assemblySteps'
import { insertionOf, type PartInsertion } from './insertionWays'
import { stepPieces } from './stepPieces'

export * from './insertionWays'

/**
 * Can a part still be put in at its step (insertion paths, a first version)? A part goes in along a straight path —
 * from the front, from above, from the left, from the right or from the back — into its place, past the parts
 * installed in earlier steps. The drawer check (utils/drawerTravel insertionCheck) asks it along a drawer's travel;
 * this asks it for every part of every step and every one of the five ways.
 *
 * A way is free when the part's box, swept from its place outward along the way by its own length and a metre more
 * (WAY_ROOM_MM), meets no part installed before beyond touching (utils/collision TOUCH_MM). What the part already overlaps in its place (the groove of a dado or
 * rabbet, or a collision, which the collision check reports) does not block it; a groove stopped short of the edge
 * does, by the part's material beyond it. An opening counts: a notch or hole of the part in the way that the moving
 * part passes through, and a notch of the moving part that lets the other part through along its whole length; a
 * notch of the moving part around a part in its place lets it go only towards the notch's open side. A part turned at
 * an angle is asked by its real body, its cut ends too (decision 0463): a way it clears is free; a way where it meets
 * another is "not known", never blocked, because it may be tilted past.
 * Parts that go in together — glued along their length, or put together on the bench (utils/stepPieces, decision 0457)
 * — are asked as one piece: a way is free where it is free for all of them.
 * Not checked: turning or tilting a part on its way, a path that is not straight, the room's walls and floor, and the
 * room a hand or a tool needs.
 */

const cache = new WeakMap<object, WeakMap<object, PartInsertion[]>>()
const NO_STEPS: NonNullable<Project['assemblySteps']> = []

/**
 * Every part of the planned steps, how it can be put in at its step: per way free, blocked (by which parts of which
 * earlier steps) or not known, and the parts of its own step in the way. Parts in no step are not installed: they
 * block nothing and are not asked. Only the parts that count (utils/assemblySteps planAssembly). Worked out once per
 * version of the parts and the steps; the geometry is utils/insertionWays insertionOf.
 */
export function insertionPaths(project: Project): PartInsertion[] {
  const steps = project.assemblySteps ?? NO_STEPS
  const hit = cache.get(project.assemblies)?.get(steps)
  if (hit) return hit
  const plan = planAssembly(project)
  const out = insertionOf(plan.steps.flatMap((s) => s.boards.map((p) => ({ board: p.board, step: s.index }))), stepPieces(project, plan))
  let inner = cache.get(project.assemblies)
  if (!inner) { inner = new WeakMap(); cache.set(project.assemblies, inner) }
  inner.set(steps, out)
  return out
}

/** The parts that cannot be put in at their step, or not known, and those whose order within the step decides */
export function insertionProblems(project: Project): PartInsertion[] {
  return insertionPaths(project).filter((p) => p.state !== 'free' || p.orderInStep)
}
