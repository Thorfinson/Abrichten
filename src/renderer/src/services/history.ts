import { useProjectStore } from '../store/useProjectStore'
import { refusesChange, tellDesignLocked } from '../store/designLock'

// Undo and redo for the whole app (⌘Z, ⇧⌘Z, the toolbar). Undo history bypasses the
// project store's `set`, so the design lock (store/designLock.ts) is applied here: in
// the assembly or the manufacturing workspace a step back or forward that would change
// what that workspace may not change is not taken, and the user is told to take it in
// the design workspace. The same rule as the store's: in the manufacturing workspace a
// change of the workshop settings goes back and forth (decision 0320).

/** What the next step back is: none, one the workspace shown refuses, or one it may take */
function stepBack(): 'none' | 'refused' | 'free' {
  const before = useProjectStore.temporal.getState().pastStates.at(-1)
  if (!before) return 'none'
  return before.project && refusesChange(useProjectStore.getState().project, before.project) ? 'refused' : 'free'
}

/** There is a step back the workspace shown may take (the crash screen offers it only then) */
export const canUndo = (): boolean => stepBack() === 'free'

/** One step back; false when there is none or it belongs to the design. */
export function undo(): boolean {
  const step = stepBack()
  if (step === 'refused') tellDesignLocked('undo')
  if (step !== 'free') return false
  useProjectStore.temporal.getState().undo()
  return true
}

/** One step forward again; false when there is none or it belongs to the design. */
export function redo(): boolean {
  const temporal = useProjectStore.temporal.getState()
  const after = temporal.futureStates.at(-1)
  if (!after) return false
  if (after.project && refusesChange(useProjectStore.getState().project, after.project)) {
    tellDesignLocked('redo')
    return false
  }
  temporal.redo()
  return true
}
