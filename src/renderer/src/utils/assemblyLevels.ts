import type { Board, FastenerType, Joint } from '../types/furniture'
import type { FastenerLine, PlannedStep } from './assemblySteps'
import type { BuildState, StepChecks } from './buildStates'
import type { PartInsertion } from './insertionPaths'
import type { ReachProblem } from './drillingReach'
import type { StepTrait } from './workshopTips'

/**
 * The assembly workspace in three levels (decision 0183): the overview of every step with its marks, the step with its
 * parts, fasteners, hardware and checks, and the hand move — one fastener line or one part of the step, with its picture
 * and its check. What follows here is read from the checks the step panel already shows, so the levels say the same.
 */

/** What a step asks attention for, by how much (utils/stateColors states): critical a fastener the tool cannot reach or a
 *  part that cannot be put in any more; warning a temporary support; unknown a way that may be blocked */
export interface StepMarkLevel { kind: 'support' | 'reach' | 'insert'; severity: 'critical' | 'warning' | 'unknown' }

/** The marks of step `index`, from the build states, the reach and the insertion of every step */
export function stepMarksOf(index: number, states: BuildState[], reach: ReachProblem[], insertion: PartInsertion[]): StepMarkLevel[] {
  const out: StepMarkLevel[] = []
  if (states[index]?.temporarySupport) out.push({ kind: 'support', severity: 'warning' })
  if (reach.some((r) => r.step === index && !r.sameStep)) out.push({ kind: 'reach', severity: 'critical' })
  const ins = insertion.filter((p) => p.step === index && p.state !== 'free')
  if (ins.some((p) => p.state === 'blocked')) out.push({ kind: 'insert', severity: 'critical' })
  else if (ins.length) out.push({ kind: 'insert', severity: 'unknown' })
  return out
}

/** What a step does, for its help and the tips that belong to it (utils/workshopTips) */
export function stepTraits(checks: StepChecks, fasteners: readonly FastenerLine[], state?: BuildState): StepTrait[] {
  const out = new Set<StepTrait>()
  for (const i of checks.items) {
    if (i.kind === 'glue' || i.kind === 'brittle' || i.kind === 'toMeasure') out.add(i.kind)
    if (i.kind === 'square') out.add('square')
    if (i.kind === 'support') out.add('support')
  }
  if (state?.temporarySupport) out.add('support')
  if (checks.twoPeople) out.add(checks.twoPeople.reason === 'weight' ? 'twoPeopleWeight' : 'twoPeopleSize')
  if (fasteners.some((l) => l.kind === 'fastener' && (l.type === 'wood_screw' || l.type === 'confirmat' || l.type === 'pocket_screw'))) out.add('screws')
  return [...out]
}

/** What a step does that cannot be undone (decision 0215): it glues, it sets a slab of stone or glass, it installs a
 *  part that is cut to measure on site. Such a step gets a hold point with more help. */
export const IRREVERSIBLE = ['glue', 'brittle', 'toMeasure'] as const satisfies readonly StepTrait[]
export const cannotBeUndone = (traits: readonly StepTrait[]): boolean => IRREVERSIBLE.some((x) => traits.includes(x))

/** The joints of a step a fastener line of it sums up (utils/assemblySteps fastenerLines), with its notes or without */
export function jointsOfLine(joints: readonly Joint[], line: FastenerLine, withNotes = true): Joint[] {
  return joints.filter((j) => {
    const note = (withNotes && j.note?.trim()) || undefined
    if (note !== line.note) return false
    const fasteners = j.fasteners.filter((f) => f.quantity > 0)
    if (line.kind === 'joint') return fasteners.length === 0 && j.type === line.jointType
    return fasteners.some((f) => f.type === line.type && f.diameter === line.diameter && f.length === line.length && f.headType === line.headType)
  })
}

/** The parts a fastener line joins, each once, in the order of the step's parts */
export function partsOfLine(step: Pick<PlannedStep, 'boards'>, joints: readonly Joint[], line: FastenerLine): string[] {
  const ids = new Set(jointsOfLine(joints, line).flatMap((j) => [j.boardA, j.boardB]))
  const inStep = step.boards.map((p) => p.board.id).filter((id) => ids.has(id))
  return [...inStep, ...[...ids].filter((id) => !inStep.includes(id))]
}

/** The fastener types that go into a part at a step: of the step's joints that reach it */
export function fastenersOfPart(joints: readonly Joint[], board: Pick<Board, 'id'>): FastenerType[] {
  return [...new Set(joints.filter((j) => j.boardA === board.id || j.boardB === board.id).flatMap((j) => j.fasteners.filter((f) => f.quantity > 0).map((f) => f.type)))]
}
