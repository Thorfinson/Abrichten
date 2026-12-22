import type { Project } from '../types/furniture'
import { board3DAABB, type AABB3D } from './collision'
import type { AssemblyPlan } from './assemblySteps'
import { insertionPaths, wayDirection, wayIn, type InsertWay } from './insertionPaths'

/**
 * The arrows that show in a step's picture how its parts come in (decision 0212): per part the way the instruction
 * names (utils/insertionPaths wayIn), drawn from outside to the face of the part on that side. Parts that share a way
 * get one arrow each while they are few, and one arrow for all of them beyond that, so a step of twenty posts is not
 * a picture of arrows. The plates that are one part to order (AssemblyPlan.oneParts) share one arrow (decision 0472).
 * A part without a free way gets none: the instruction says what is wrong with it. One place, read
 * by the 3D pictures (utils/assemblySnapshots) and the line pictures (utils/assemblyLinePictures), so both show the same.
 */

/** Parts of one step that share a way: up to this many get an arrow each, more get one arrow for all */
export const ARROWS_EACH = 3
/** An arrow's length, as a share of the model's longest side, and its bounds in mm */
const LENGTH_SHARE = 0.16
const LENGTH_MIN = 80
const LENGTH_MAX = 450

export type Point = [number, number, number]

export interface InsertArrow {
  /** Where the arrow starts (outside) and where its tip is (on the part), in room coordinates, mm */
  from: Point
  to: Point
  way: InsertWay
  /** The parts it stands for */
  ids: string[]
}

const union = (boxes: AABB3D[]): AABB3D => ({
  minX: Math.min(...boxes.map((b) => b.minX)), maxX: Math.max(...boxes.map((b) => b.maxX)),
  minY: Math.min(...boxes.map((b) => b.minY)), maxY: Math.max(...boxes.map((b) => b.maxY)),
  minZ: Math.min(...boxes.map((b) => b.minZ)), maxZ: Math.max(...boxes.map((b) => b.maxZ))
})

/** The arrows of step `index`; `only`: for these parts alone, each with its own arrow (the picture of a hand move) */
export function insertionArrows(project: Project, plan: AssemblyPlan, index: number, only?: readonly string[]): InsertArrow[] {
  if (!plan.steps[index]) return []
  return arrowsOfWays(plan, index, new Map(insertionPaths(project).filter((p) => p.step === index).map((p) => [p.id, wayIn(p)])), only)
}

/**
 * The arrows of step `index` for the way each of its parts comes in by (`ways`, by part id; a part without one gets no
 * arrow): the one drawing rule of insertionArrows, for a caller that has the ways already — the step view takes them
 * from the checks worked out in the background (components/views3d/StepPicture3D, decision 0350) and never asks the
 * insertion check on the window's thread.
 */
export function arrowsOfWays(plan: AssemblyPlan, index: number, ways: ReadonlyMap<string, InsertWay | undefined>, only?: readonly string[]): InsertArrow[] {
  const step = plan.steps[index]
  if (!step) return []
  const all = plan.steps.flatMap((s) => s.boards.map((p) => board3DAABB(p.board)))
  if (!all.length) return []
  const model = union(all)
  const length = Math.max(LENGTH_MIN, Math.min(LENGTH_MAX, LENGTH_SHARE * Math.max(model.maxX - model.minX, model.maxY - model.minY, model.maxZ - model.minZ)))
  const wanted = only ? new Set(only) : null
  const here = new Set(step.boards.map((p) => p.board.id))
  const groups = new Map<InsertWay, { main: string; ids: string[]; box: AABB3D }[]>()
  for (const { board } of step.boards) {
    const way = ways.get(board.id)
    if (!way || (wanted && !wanted.has(board.id))) continue
    const one = plan.oneParts.get(board.id), main = one !== undefined && here.has(one) ? one : board.id
    const list = groups.get(way) ?? [], same = list.find((x) => x.main === main), box = board3DAABB(board)
    if (same) { same.ids.push(board.id); same.box = union([same.box, box]) } else list.push({ main, ids: [board.id], box })
    groups.set(way, list)
  }
  const arrow = (way: InsertWay, box: AABB3D, ids: string[]): InsertArrow => {
    const { axis, sign } = wayDirection(way)
    const to: Point = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2]
    const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
    to[k] = sign > 0 ? [box.maxX, box.maxY, box.maxZ][k] : [box.minX, box.minY, box.minZ][k]
    const from: Point = [...to]
    from[k] += sign * length
    return { from, to, way, ids }
  }
  return [...groups].flatMap(([way, parts]) => (wanted || parts.length <= ARROWS_EACH
    ? parts.map((p) => arrow(way, p.box, p.ids))
    : [arrow(way, union(parts.map((p) => p.box)), parts.flatMap((p) => p.ids))]))
}
