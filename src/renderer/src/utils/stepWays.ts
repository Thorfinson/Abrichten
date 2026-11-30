import type { AssemblyPlan } from './assemblySteps'
import type { ReachProblem } from './drillingReach'
import { arrowsOfWays, type InsertArrow } from './insertionArrows'
import { WAY_IN_ORDER, wayIn, type InsertWay, type PartInsertion } from './insertionWays'
import { partMiddle, type Point } from './stepCallouts'
import { MARKS_MAX, marksOfReach } from './stepPictureMarks'

/*
 * The way each part of the shown step comes in, as the step view draws it on the model (components/views3d/
 * StepPicture3D.tsx, decision 0350): the arrows and marks a printed step picture has (utils/insertionArrows,
 * utils/stepPictureMarks; decisions 0212 and 0217), from the results of the insertion and the reach check as they
 * arrive from the background (decision 0260). Nothing here asks a check: what is not worked out yet is not drawn, and
 * a way that is not known is never given as free.
 */

/** How a part of the shown step comes in, as the insertion check found it */
export type PartWay =
  /** a way is free: the one the instruction names (utils/insertionWays wayIn) */
  | { kind: 'free'; way: InsertWay }
  /** no way is free, and this one may be blocked by a part turned at an angle: not known, never free */
  | { kind: 'unknown'; way: InsertWay }
  /** every way is blocked: the part cannot be put in at this step */
  | { kind: 'blocked' }

/** The way of every part of step `index` (0-based), by part id, from the insertion check's results */
export function partWays(insertion: readonly PartInsertion[], index: number): Map<string, PartWay> {
  const out = new Map<string, PartWay>()
  for (const p of insertion) {
    if (p.step !== index) continue
    const free = wayIn(p)
    if (free) { out.set(p.id, { kind: 'free', way: free }); continue }
    const open = WAY_IN_ORDER.find((w) => p.ways[w].state === 'unknown')
    out.set(p.id, open ? { kind: 'unknown', way: open } : { kind: 'blocked' })
  }
  return out
}

/** An arrow of the step view: `known` false for a way that may be blocked, drawn dashed in the unknown state */
export interface StepArrow extends InsertArrow { known: boolean }

/**
 * The arrows of step `index`: from outside to each part along its way, as the print's picture has them — the same
 * rule (utils/insertionArrows arrowsOfWays), so more than three parts with one way share one arrow. A way that is not
 * known has its arrows too, apart from the free ones and marked as such. A part with no way gets none.
 */
export function stepArrows(plan: AssemblyPlan, index: number, ways: ReadonlyMap<string, PartWay>): StepArrow[] {
  const of = (kind: 'free' | 'unknown'): Map<string, InsertWay> =>
    new Map([...ways].flatMap(([id, w]) => (w.kind === kind ? [[id, w.way] as [string, InsertWay]] : [])))
  return [
    ...arrowsOfWays(plan, index, of('free')).map((a) => ({ ...a, known: true })),
    ...arrowsOfWays(plan, index, of('unknown')).map((a) => ({ ...a, known: false }))
  ]
}

/** A mark of the step view, where something of the step does not work as planned */
export interface StepMark {
  /** Its own among the marks of a step */
  id: string
  /** Where it stands, in room coordinates, mm */
  at: Point
  /**
   * reach: a fastener of the step is out of the tool's reach here — critical where a part of an earlier step is in
   * the way, a warning where the order within the step decides (decision 0217);
   * insert: this part has no free way in — critical where every way is blocked, unknown where one may be.
   */
  kind: 'reach' | 'insert'
  state: 'critical' | 'warning' | 'unknown'
  /** insert: the part */
  partId?: string
  /** reach: how many reports it stands for */
  count: number
}

/**
 * The marks of step `index`: where a fastener out of reach goes in (the print's marks, utils/stepPictureMarks
 * marksOfReach, at most MARKS_MAX), and the parts of the step without a free way, in the step's order (at most
 * MARKS_MAX too; the step panel names every one). What fails comes before what is not known.
 */
export function stepMarks(plan: AssemblyPlan, index: number, ways: ReadonlyMap<string, PartWay>, reach: readonly ReachProblem[]): StepMark[] {
  const step = plan.steps[index]
  if (!step) return []
  const insert: StepMark[] = step.boards.flatMap((p): StepMark[] => {
    const way = ways.get(p.board.id)
    if (!way || way.kind === 'free') return []
    return [{ id: `insert:${p.board.id}`, at: partMiddle(p.board), kind: 'insert', state: way.kind === 'blocked' ? 'critical' : 'unknown', partId: p.board.id, count: 1 }]
  })
  const rank = (m: StepMark): number => (m.state === 'critical' ? 0 : m.state === 'warning' ? 1 : 2)
  return [
    ...marksOfReach(reach, index).map((m, i): StepMark => ({ id: `reach:${i}`, at: m.at, kind: 'reach', state: m.severity, count: m.count })),
    ...insert.sort((a, b) => rank(a) - rank(b)).slice(0, MARKS_MAX)
  ].sort((a, b) => rank(a) - rank(b))
}
