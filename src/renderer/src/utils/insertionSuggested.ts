import type { AssemblyStep, Project } from '../types/furniture'
import { suggestSteps } from './assemblySteps'
import { insertionPaths, type PartInsertion } from './insertionPaths'

/**
 * "Can it be put in?" for a project without planned assembly steps. The insertion paths (utils/insertionPaths, decision
 * 0141) judge a part at its step, past what is installed before, so they need an order; without planned steps nothing
 * was said. Here the suggested order is asked instead (utils/assemblySteps suggestSteps: bottom-up along what carries
 * what), and the parts that cannot go in along it — or whose way is not known — are given, as the insertion paths give
 * them, with the suggested steps their step numbers mean. It is the order the assembly workspace suggests, with the
 * same defaults: that suggestion reads the insertion check itself and puts a part in before what would close its way
 * (decision 0214), so what is left here is what no order it found could put right.
 *
 * It is a hint, not a verdict on a plan: another order may let the part in, and planning the steps shows where it must
 * go in earlier. With planned steps the answer is null: the insertion paths judge those, and this adds nothing.
 */
export interface SuggestedInsertion {
  /** the suggested order the parts were judged by */
  steps: AssemblyStep[]
  /** the parts that are blocked along it, or not known; free parts are left out */
  problems: PartInsertion[]
}

export function insertionBySuggestedOrder(project: Project): SuggestedInsertion | null {
  if (project.assemblySteps?.length) return null
  // the titles are never shown, and the ids only pair a part with its step: counted, so the same model gives the same answer
  let n = 0
  const steps = suggestSteps(project, () => '', () => `suggested-${++n}`)
  if (steps.length === 0) return { steps, problems: [] }
  return { steps, problems: insertionPaths({ ...project, assemblySteps: steps }).filter((p) => p.state !== 'free') }
}
