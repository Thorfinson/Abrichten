import type { Project } from '../types/furniture'
import type { AssemblyPlan } from './assemblySteps'
import { builtAsOne } from './restingOn'

/**
 * The parts of a step that go in together, as one piece (decisions 0455, 0457). Two kinds:
 *  - glued: parts glued along their length (utils/restingOn builtAsOne) that are in one step. The glue has set before;
 *  - bench: in a step that is built on the bench (AssemblyStep.bench), the parts joined to each other by the joints
 *    made in it: a frame lying on the floor, a drawer box. They are screwed together with the piece free all round,
 *    then the piece goes in. A glued piece of such a step is part of it.
 * The one place for what goes in as one: the insertion check asks the piece as a whole (utils/insertionPaths), the
 * reach check asks its own joints with only the piece around them (utils/drillingReach), and the step view moves it as
 * one, its fixings driven before (utils/stepMotion, utils/stepFixings).
 */
export interface StepPiece {
  /** its parts, in the order of the step; always more than one */
  ids: string[]
  /** put together on the bench at this step; false: glued before, nothing else */
  bench: boolean
}

/** Per part that goes in together with others of its step: its piece (the same object for all its parts) */
export function stepPieces(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan): Map<string, StepPiece> {
  const out = new Map<string, StepPiece>()
  const glued = builtAsOne(project)
  for (const step of plan.steps) {
    const ids = step.boards.map((p) => p.board.id)
    const here = new Set(ids)
    const bench = step.step.bench === true
    const root = new Map(ids.map((id) => [id, id]))
    const find = (id: string): string => { let r = id; while (root.get(r) !== r) r = root.get(r)!; return r }
    const join = (a: string, b: string): void => { root.set(find(b), find(a)) }
    for (const piece of glued) {
      const inStep = piece.filter((id) => here.has(id))
      inStep.slice(1).forEach((id) => join(inStep[0], id))
    }
    if (bench) for (const j of step.joints) if (here.has(j.boardA) && here.has(j.boardB)) join(j.boardA, j.boardB)
    const groups = new Map<string, string[]>()
    for (const id of ids) groups.set(find(id), [...(groups.get(find(id)) ?? []), id])
    for (const group of groups.values()) {
      if (group.length < 2) continue
      const piece: StepPiece = { ids: group, bench }
      for (const id of group) out.set(id, piece)
    }
  }
  return out
}

/** The pieces themselves, each once, in the order of the steps */
export const piecesOf = (by: ReadonlyMap<string, StepPiece>): StepPiece[] => [...new Set(by.values())]
