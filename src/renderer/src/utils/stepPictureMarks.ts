import type { Project } from '../types/furniture'
import { board3DAABB } from './collision'
import type { AssemblyPlan } from './assemblySteps'
import { reachProblems, type ReachProblem } from './drillingReach'
import { STATE_COLORS } from './stateColors'

/**
 * The critical points of a step, marked in its picture (decision 0217): where a fastener of the step is driven that
 * the tool cannot reach (utils/drillingReach) — a part of an earlier step is in its way (critical), or one of its own
 * step, where the order within the step decides (a warning). One place, read by the 3D pictures
 * (utils/assemblySnapshots) and the line pictures (utils/assemblyLinePictures), so both mark the same points; the
 * colours are the palette's (utils/stateColors, the print colours: a picture is paper).
 *
 * Not marked: a part that needs a temporary support. That is known only from the statics of what stands after the
 * step (utils/buildStates), a run per step that the pictures do not make; the step's page says it in words.
 */

export type Point = [number, number, number]

export interface PictureMark {
  /** Where the fastener goes in, in room coordinates, mm */
  at: Point
  severity: 'critical' | 'warning'
  /** How many reports it stands for (several parts in the way of one fastener line) */
  count: number
}

/** A step of more parts than this shows no dashed hidden edges: the picture would be lines only */
export const DASHED_PARTS_MAX = 12

/** At most this many marks in one picture; the page lists every report in words */
export const MARKS_MAX = 8

/** The colour of a mark on paper */
export const markColor = (m: Pick<PictureMark, 'severity'>): string => STATE_COLORS[m.severity].print

/** How large a mark is drawn, as a share of the model's longest side, and its bounds in mm (a sphere's radius in 3D) */
export function markRadius(plan: AssemblyPlan): number {
  const boxes = plan.steps.flatMap((s) => s.boards.map((p) => board3DAABB(p.board)))
  if (!boxes.length) return 12
  const span = Math.max(
    Math.max(...boxes.map((b) => b.maxX)) - Math.min(...boxes.map((b) => b.minX)),
    Math.max(...boxes.map((b) => b.maxY)) - Math.min(...boxes.map((b) => b.minY)),
    Math.max(...boxes.map((b) => b.maxZ)) - Math.min(...boxes.map((b) => b.minZ)))
  return Math.max(8, Math.min(40, span * 0.014))
}

/** The marks of step `index`: one per place a fastener out of reach goes in, the worst first */
export function stepPictureMarks(project: Project, plan: AssemblyPlan, index: number): PictureMark[] {
  if (!plan.steps[index]) return []
  return marksOfReach(reachProblems(project), index)
}

/**
 * The marks of step `index` from the reach check's reports: the one marking rule of stepPictureMarks, for a caller
 * that has the reports already — the step view takes them from the checks worked out in the background
 * (components/views3d/StepPicture3D, decision 0350) and never asks the reach check on the window's thread.
 */
export function marksOfReach(reach: readonly ReachProblem[], index: number): PictureMark[] {
  const at = new Map<string, PictureMark>()
  for (const r of reach) {
    if (r.step !== index || !r.at) continue
    const key = r.at.map((v) => Math.round(v)).join('|')
    const prev = at.get(key)
    const severity = r.sameStep ? 'warning' : 'critical'
    if (prev) { prev.count++; if (severity === 'critical') prev.severity = 'critical' }
    else at.set(key, { at: r.at, severity, count: 1 })
  }
  return [...at.values()].sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical')).slice(0, MARKS_MAX)
}
