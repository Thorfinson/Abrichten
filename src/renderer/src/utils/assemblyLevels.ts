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
  // (where only the step's own text asks for two people, that text says what for)
  if (checks.twoPeople && checks.twoPeople.reason !== 'note') out.add(checks.twoPeople.reason === 'weight' ? 'twoPeopleWeight' : 'twoPeopleSize')
  if (fasteners.some((l) => l.kind === 'fastener' && (l.type === 'wood_screw' || l.type === 'confirmat' || l.type === 'pocket_screw'))) out.add('screws')
  return [...out]
}

// ── The overview (level 1): what the step list does not answer (decision 0324) ─────────────────────────────────────

/**
 * What the overview shows of the plan: the steps a filter matches, each with what the filter is about. The step list
 * on the left already lists every step; the overview answers which steps ask for something.
 *  attention  a part that cannot be put in (or may not), a fastener the tool cannot reach: does not work as planned
 *  support    a temporary support or a prop is needed
 *  twoPeople  two people are needed, by weight or size
 *  holdPoint  it cannot be undone: it glues, sets down stone, ceramic or glass, or installs a part cut to measure
 *  all        every step
 */
export const OVERVIEW_FILTERS = ['attention', 'support', 'twoPeople', 'holdPoint', 'all'] as const
export type OverviewFilter = (typeof OVERVIEW_FILTERS)[number]

/** What the overview knows of a step without a run: who does it, whether it can be undone, how much goes in */
export interface StepFacts { twoPeople: boolean; holdPoint: boolean; parts: number; fasteners: number }

/** The facts of a step from its check list and its fastener lines */
export function stepFacts(checks: StepChecks, fasteners: readonly FastenerLine[], parts: number): StepFacts {
  return {
    twoPeople: !!checks.twoPeople, holdPoint: cannotBeUndone(stepTraits(checks, fasteners)), parts,
    fasteners: fasteners.reduce((n, l) => n + (l.kind === 'fastener' ? l.qty : 0), 0)
  }
}

/**
 * The steps (by index) a filter of the overview matches. `marks`: the marks of every step from the checks worked out
 * in the background (stepMarksOf), or null while they are — then a filter that reads them answers null: not known
 * yet, never "no step" (never a false OK).
 */
export function overviewSteps(filter: OverviewFilter, facts: readonly StepFacts[], marks: readonly (readonly StepMarkLevel[])[] | null): number[] | null {
  const all = facts.map((_, i) => i)
  switch (filter) {
    case 'attention': return marks ? all.filter((i) => (marks[i] ?? []).some((m) => m.kind !== 'support')) : null
    case 'support': return marks ? all.filter((i) => (marks[i] ?? []).some((m) => m.kind === 'support')) : null
    case 'twoPeople': return all.filter((i) => facts[i].twoPeople)
    case 'holdPoint': return all.filter((i) => facts[i].holdPoint)
    case 'all': return all
  }
}

/** How many steps each filter matches; null: being worked out */
export function overviewCounts(facts: readonly StepFacts[], marks: readonly (readonly StepMarkLevel[])[] | null): Record<OverviewFilter, number | null> {
  return Object.fromEntries(OVERVIEW_FILTERS.map((f) => [f, overviewSteps(f, facts, marks)?.length ?? null])) as Record<OverviewFilter, number | null>
}

/** What a step does that cannot be undone (decision 0215): it glues, it sets down stone, ceramic or glass, it
 *  installs a part that is cut to measure on site. Such a step gets a hold point with more help. */
export const IRREVERSIBLE = ['glue', 'brittle', 'toMeasure'] as const satisfies readonly StepTrait[]
export const cannotBeUndone = (traits: readonly StepTrait[]): boolean => IRREVERSIBLE.some((x) => traits.includes(x))

/** The joints of a step a fastener line of it sums up (utils/assemblySteps fastenerLines), with its notes or without */
export function jointsOfLine(joints: readonly Joint[], line: FastenerLine, withNotes = true): Joint[] {
  return joints.filter((j) => {
    // text-ok: the line's group key, the note as the file holds it (fastenerLines)
    const note = (withNotes && j.note?.trim()) || undefined
    if (note !== line.note) return false
    const fasteners = j.fasteners.filter((f) => f.quantity > 0)
    if (line.kind === 'joint') return fasteners.length === 0 && j.type === line.jointType
    return fasteners.some((f) => f.type === line.type && f.diameter === line.diameter && f.length === line.length && f.headType === line.headType)
  })
}

/** A step lists its fastener lines one by one up to this many; more are grouped by what they are */
export const FASTENER_LINES_SHOWN = 6

/** Fastener lines of one kind and size (their label), with their pieces summed; each line keeps its place in the
 *  step's list (the hand move of a line is asked for by it) */
export interface FastenerGroup { label: string; qty: number; lines: { line: FastenerLine; index: number }[] }

/**
 * The fastener lines of a step as the step panel lists them: one by one while they are few, else those of the same
 * kind and size as one group with its count — "12 × Glued", its lines (they differ by the joints' notes) a click
 * away. A kind with one line stays that line. The order is the lines' own.
 */
export function fastenerGroups(lines: readonly FastenerLine[], labelOf: (l: FastenerLine) => string, max = FASTENER_LINES_SHOWN): FastenerGroup[] {
  const each = lines.map((line, index) => ({ line, index, label: labelOf(line) }))
  if (lines.length <= max) return each.map((x) => ({ label: x.label, qty: x.line.qty, lines: [{ line: x.line, index: x.index }] }))
  const out: FastenerGroup[] = []
  for (const x of each) {
    const group = out.find((g) => g.label === x.label)
    if (group) { group.qty += x.line.qty; group.lines.push({ line: x.line, index: x.index }) } else out.push({ label: x.label, qty: x.line.qty, lines: [{ line: x.line, index: x.index }] })
  }
  return out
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
