import { useProjectStore, isProjectDirty } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { autoSave } from './autoSave'
import { discardAutoSave } from './storage'
import { webFiles } from './webFiles'

/*
 * Whether the window holds work no file holds, and the question before it is left (decision 0470). Like the auto-save it
 * is no part of a component: after a drawing fault the window's components are gone, and the work is not.
 */

/**
 * The project differs from the last loaded or saved one — or, on the web page, entries or attachments were written in
 * the tab since the last save, which nothing else holds (services/webFiles.ts, decision 0356). In the desktop app the
 * entries are in their file at once, and only the project counts.
 */
export const hasUnsavedWork = (): boolean =>
  isProjectDirty(useProjectStore.getState()) || (webFiles()?.state().unsaved ?? false)

let leaving = false

/**
 * Leaving with unsaved work asks. The question needs a bridge: in Electron the main process shows a native dialog
 * (src/main/index.ts 'will-prevent-unload'), and on the web page, which keeps nothing (services/webPage.ts), the
 * browser asks before the tab closes. In the E2E harness (a plain browser without a bridge) the auto-save keeps the
 * work, and a browser prompt would block every test that reloads after an edit.
 * Called once, before the window is drawn (main.tsx).
 */
export function guardLeaving(): void {
  if (!window.electronAPI) return
  // called by the main process when the user chooses "discard" in the close dialog
  window.__abrichtenDiscard = () => discardAutoSave(useProjectStore.getState().savedProject, useUIStore.getState().projectFile)
  window.addEventListener('beforeunload', (e) => {
    if (leaving || !hasUnsavedWork()) return
    // the copy is whole while the question stands; "discard" puts it back
    void autoSave.store()
    e.preventDefault()
    e.returnValue = true   // legacy browsers need a value as well
  })
}

/** The person has just answered, or the copy holds everything: leaving now is not asked about again */
export function leaveWithoutAsking(): void {
  leaving = true
}
