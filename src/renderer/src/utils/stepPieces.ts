import type { Project } from '../types/furniture'
import type { AssemblyPlan } from './assemblySteps'
import { builtAsOne } from './restingOn'

/**
 * The parts of a step that go in together, as one piece (decisions 0455, 0457, 0472). Three kinds:
 *  - one: the plates that are one part to order (AssemblyPlan.oneParts, utils/supplyUnits): nothing is put together;
 *  - glued: parts glued along their length (utils/restingOn builtAsOne) that are in one step. The glue has set before;
 *  - bench: in a step that is built on the bench (AssemblyStep.bench), the parts joined to each other by the joints
 *    made in it: a frame lying on the floor, a drawer box. They are screwed together with the piece free all round,
 *    then the piece goes in. A glued piece of such a step is part of it. So too, in any step, the plates that the project
 *    says are one piece (Board.pieceOf) and that are sawn or bought one by one: someone joins them before it goes in.
 * The one place for what goes in as one: the insertion check asks the piece as a whole (utils/insertionPaths), the
 * reach check asks its own joints with only the piece around them (utils/drillingReach), and the step view moves it as
 * one, its fixings driven before (utils/stepMotion, utils/stepFixings).
 */
export interface StepPiece {
  /** its parts, in the order of the step; always more than one */
  ids: string[]
  /** put together at this step before it goes in; false: glued before, or one part anyway */
  bench: boolean
  /** the plates of one part to order and nothing else, whatever the model draws it from */
  one?: true
  /** glued at this earlier step (0-based index; utils/assemblySteps gluedAt); missing: no step of the plan says when */
  gluedIn?: number
}

/** Per part that goes in together with others of its step: its piece (the same object for all its parts) */
export function stepPieces(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan): Map<string, StepPiece> {
  const out = new Map<string, StepPiece>()
  const glued = builtAsOne(project)
  const gluedTo = new Map(glued.flatMap((ids) => ids.map((id): [string, string] => [id, ids[0]])))
  const gluedIn = new Map(plan.steps.flatMap((s) => s.glued.flatMap((piece) => piece.map((p): [string, number] => [p.board.id, s.index]))))
  for (const step of plan.steps) {
    const ids = step.boards.map((p) => p.board.id)
    const here = new Set(ids)
    const bench = step.step.bench === true
    const root = new Map(ids.map((id) => [id, id]))
    const find = (id: string): string => { let r = id; while (root.get(r) !== r) r = root.get(r)!; return r }
    const join = (a: string, b: string): void => { root.set(find(b), find(a)) }
    const mains = new Map(step.boards.map((p) => [p.board.id, p.board.pieceOf ?? p.board.id]))
    for (const [id, main] of mains) if (main !== id && here.has(main)) join(main, id)
    for (const piece of glued) {
      const inStep = piece.filter((id) => here.has(id))
      inStep.slice(1).forEach((id) => join(inStep[0], id))
    }
    if (bench) for (const j of step.joints) if (here.has(j.boardA) && here.has(j.boardB)) join(j.boardA, j.boardB)
    const groups = new Map<string, string[]>()
    for (const id of ids) groups.set(find(id), [...(groups.get(find(id)) ?? []), id])
    for (const group of groups.values()) {
      if (group.length < 2) continue
      const one = new Set(group.map((id) => plan.oneParts.get(id) ?? id)).size === 1
      // a plate that is one piece with its main plate by the project's word, but is neither one part to order with it nor glued along it
      const made = group.some((id) => { const main = mains.get(id)!; return main !== id && here.has(main) && !plan.oneParts.has(id) && (gluedTo.get(id) ?? id) !== (gluedTo.get(main) ?? main) })
      const first = !one && (bench || made)
      const at = one || first ? undefined : group.map((id) => gluedIn.get(id)).find((i) => i !== undefined)
      const piece: StepPiece = { ids: group, bench: first, ...(one ? { one: true as const } : {}), ...(at !== undefined ? { gluedIn: at } : {}) }
      for (const id of group) out.set(id, piece)
    }
  }
  return out
}

/** The pieces themselves, each once, in the order of the steps */
export const piecesOf = (by: ReadonlyMap<string, StepPiece>): StepPiece[] => [...new Set(by.values())]
