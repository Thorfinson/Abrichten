import type { Project } from '../types/furniture'
import { fastenedJoint } from '../services/static-sim'
import { planAssembly, type AssemblyPlan } from './assemblySteps'
import { board3DAABB, type AABB3D } from './collision'
import { insertionOf, type InsertWay, type PartInsertion } from './insertionWays'
import { squareToRoom } from './machiningFace'
import { stepPieces } from './stepPieces'
import { onePartOf } from './supplyUnits'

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

const cache = new WeakMap<object, WeakMap<object, { one: AssemblyPlan['oneParts']; out: PartInsertion[] }>>()
const NO_STEPS: NonNullable<Project['assemblySteps']> = []

/**
 * Every part of the planned steps, how it can be put in at its step: per way free, blocked (by which parts of which
 * earlier steps) or not known, and the parts of its own step in the way. Parts in no step are not installed: they
 * block nothing and are not asked. Only the parts that count (utils/assemblySteps planAssembly). Worked out once per
 * version of the parts, of what is one part to order and of the steps; the geometry is utils/insertionWays insertionOf.
 */
export function insertionPaths(project: Project): PartInsertion[] {
  const steps = project.assemblySteps ?? NO_STEPS
  const one = onePartOf(project)
  const hit = cache.get(project.assemblies)?.get(steps)
  if (hit && hit.one === one) return hit.out
  const plan = planAssembly(project)
  const free = freeSides(plan)
  const out = insertionOf(plan.steps.flatMap((s) => s.boards.map((p) => ({ board: p.board, step: s.index }))), stepPieces(project, plan), plan.oneParts)
    .map((p) => { const against = !p.piece ? free.get(p.id) : undefined; return against ? { ...p, against } : p })
  let inner = cache.get(project.assemblies)
  if (!inner) { inner = new WeakMap(); cache.set(project.assemblies, inner) }
  inner.set(steps, { one, out })
  return out
}

/** A sheet: this many times wider and higher than it is thick */
const SHEET = 5

/**
 * The standing sheets that are fastened to one side only, and the way from their other, free side (decision 0472): a
 * rear panel stapled from behind, an end panel hung on from outside, a wall screwed to its posts. It is held against
 * what it is fastened to and fixed from that side, so that is how it comes in, though it could also be lowered from
 * above. Read from its joints that hold and are made when it goes in.
 */
function freeSides(plan: AssemblyPlan): Map<string, InsertWay> {
  const out = new Map<string, InsertWay>()
  const boards = new Map(plan.steps.flatMap((s) => s.boards.map((p) => [p.board.id, p.board] as const)))
  for (const s of plan.steps) {
    for (const { board } of s.boards) {
      if (!squareToRoom(board)) continue
      const b = board3DAABB(board)
      const [w, h, d] = [b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ]
      const side = SHEET * w <= Math.min(h, d) ? 'x' : SHEET * d <= Math.min(h, w) ? 'z' : null
      if (!side) continue
      const [lo, hi] = side === 'x' ? ['minX', 'maxX'] as const : ['minZ', 'maxZ'] as const
      const partners = s.joints.flatMap((j) => (fastenedJoint(j) && (j.boardA === board.id || j.boardB === board.id) ? [boards.get(j.boardA === board.id ? j.boardB : j.boardA)] : []))
        .flatMap((x) => (x && x.id !== board.id ? [board3DAABB(x)] : []))
      if (!partners.length) continue
      const middle = (x: AABB3D): number => (x[lo] + x[hi]) / 2
      if (partners.every((x) => middle(x) > middle(b) && x[lo] >= b[hi] - 1)) out.set(board.id, side === 'x' ? 'left' : 'back')
      else if (partners.every((x) => middle(x) < middle(b) && x[hi] <= b[lo] + 1)) out.set(board.id, side === 'x' ? 'right' : 'front')
    }
  }
  return out
}

/** The parts that cannot be put in at their step, or not known, and those whose order within the step decides */
export function insertionProblems(project: Project): PartInsertion[] {
  return insertionPaths(project).filter((p) => p.state !== 'free' || p.orderInStep)
}
