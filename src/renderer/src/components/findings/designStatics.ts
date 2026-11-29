import type { Project } from '../../types/furniture'
import { setStaticsSource } from '../../design/designChecks'
import { askFinishedSoon, askStepsSoon, sameFinishedInput, sameStepsInput, stepsInputOf, useCheckRuns } from '../../store/useCheckRuns'

/*
 * The statics the design module's criterion "stands" reads, in the window (decision 0260): the finished piece's statics
 * and a step's build state come from the window's background runs (store/useCheckRuns), so a report of the entries
 * never runs the statics on the window's thread. A run that is not there for the model now is asked for, and the
 * criterion is unknown ("being worked out") until it arrives; then the report is made again (design/designChecks
 * staticsVersion). Installed once the window's modules load; a script keeps working them out where it asks.
 */

const NONE = {}
const versions = new WeakMap<object, WeakMap<object, object>>()
/** One object per pair of results: another one once a run arrives */
function versionOf(finished: object | null, steps: object | null): object {
  const a = finished ?? NONE, b = steps ?? NONE
  let inner = versions.get(a)
  if (!inner) { inner = new WeakMap(); versions.set(a, inner) }
  let v = inner.get(b)
  if (!v) { v = {}; inner.set(b, v) }
  return v
}

if (typeof window !== 'undefined') {
  setStaticsSource({
    finished: (project: Project) => {
      const input = stepsInputOf(project)
      const done = useCheckRuns.getState().finished.done
      if (done && sameFinishedInput(done.input, input)) return done.result
      askFinishedSoon(input)
      return null
    },
    at: (project: Project, stepIndex: number) => {
      const input = stepsInputOf(project)
      const done = useCheckRuns.getState().steps.done
      if (done && sameStepsInput(done.input, input)) return done.result.steps?.states[stepIndex] ?? null
      askStepsSoon(input)
      return null
    },
    version: () => { const s = useCheckRuns.getState(); return versionOf(s.finished.done, s.steps.done) },
    subscribe: (listener) => useCheckRuns.subscribe(listener)
  })
}
