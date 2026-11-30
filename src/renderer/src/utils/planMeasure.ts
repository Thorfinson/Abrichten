import type { Project } from '../types/furniture'
import { measureOf, type PlanMeasure } from './assemblySteps'
import { buildStates } from './buildStates'
import { reachProblems } from './drillingReach'
import { insertionPaths } from './insertionPaths'

/**
 * The planned steps of a project in numbers, by the app's own checks (utils/assemblySteps measureOf): how many steps,
 * how many times the kind of work changes along them, and how many steps need a temporary support, have a fastener the
 * tool cannot reach, or have a part that cannot be put in. It runs the checks of every step (one run of the statics per
 * step), so the window does not call it: there the checks come from the background run (store/useCheckRuns) and are
 * measured with measureOf. For a script and the tests.
 */
export function measurePlan(project: Project): PlanMeasure {
  return measureOf(project, { states: buildStates(project), reach: reachProblems(project), insertion: insertionPaths(project) })
}
