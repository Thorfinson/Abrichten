import { useProjectStore } from './useProjectStore'

/**
 * Runs several of the store's own actions as one undo step: the history is paused while `run` calls them, and the
 * project from before is recorded once, as utils/dragHistory does for a drag. Every action still goes through the
 * store's `set`, so the design lock, the bounds a file may hold and the part numbers apply to each. If `run` throws,
 * the project from before is put back, the very object (the model then counts as unchanged, also for the unsaved
 * mark), and nothing is recorded. For a proposal the person accepts (assistant/propose.ts, decision 0341).
 */
export function inOneUndoStep<T>(run: () => T): T {
  const temporal = useProjectStore.temporal
  const before = useProjectStore.getState().project
  const tracking = temporal.getState().isTracking
  temporal.getState().pause()
  let done = false
  try {
    const out = run()
    done = true
    return out
  } finally {
    if (!done) useProjectStore.setState({ project: before })
    else if (useProjectStore.getState().project !== before) {
      temporal.setState({ pastStates: [...temporal.getState().pastStates, { project: before } as never], futureStates: [] })
    }
    if (tracking) temporal.getState().resume()
  }
}
