import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore, isProjectDirty } from '../store/useProjectStore'
import { discardAutoSave } from '../services/storage'
import { useUIStore } from '../store/useUIStore'
import { currentFileOf, fileNameOf, folderOf, windowTitle } from '../utils/changedFile'
import { isReadOnlyFormat } from '../../../shared/projectFile'
import { webFiles } from '../services/webFiles'
import { plainShown } from '../utils/textMarks'
import { useTexts } from './useTexts'

/** Cancelling beforeunload makes Electron's main process ask (see 'will-prevent-unload'). */
function blockUnload(e: BeforeUnloadEvent): void {
  e.preventDefault()
  e.returnValue = true   // legacy browsers need a value as well
}

const never = (): (() => void) => () => {}

/**
 * Whether there is unsaved work: the project differs from the last loaded or saved one — or, on the web page, entries
 * or attachments were written in the tab since the last save, which nothing else holds (services/webFiles.ts,
 * decision 0356). In the desktop app the entries are in their file at once, and only the project counts.
 */
export function useUnsaved(): boolean {
  const project = useProjectStore(isProjectDirty)
  const files = webFiles()
  const inTab = useSyncExternalStore(files?.subscribe ?? never, () => files?.state().unsaved ?? false)
  return project || inTab
}

/**
 * Unsaved-changes feedback: the window title carries a bullet while the project
 * differs from the last loaded or saved one, and closing the window asks first.
 * Mount once (App).
 *
 * The close guard needs a bridge: in Electron the main process shows a native dialog, and on the
 * web page, which keeps nothing (services/webPage.ts), the browser asks before the tab closes.
 * In the E2E harness (a plain browser without a bridge) the auto-save keeps the work, and a browser
 * prompt would block every test that reloads after an edit.
 */
export function useUnsavedChanges(): void {
  const { t } = useTranslation()
  const dirty = useUnsaved()
  // the project's name in the window's language, with its tag where it has none there (spec 13)
  const tx = useTexts()
  const name = useProjectStore((s) => plainShown(tx.shown('project', s.project, 'name')))
  // a project of a newer or an unreadable file format is read only: the title says so (decision 0170)
  const readOnly = useProjectStore((s) => isReadOnlyFormat(s.project.formatVersion))
  const ref = useUIStore((s) => s.projectFile)
  // the file name once the project was opened from or saved to a file, with its folder: copies of a
  // project share its name and id, the folder tells the working file from a backup
  const file = currentFileOf(ref)
  const state = readOnly ? t('fileFormat.readOnly') : ''

  useEffect(() => {
    document.title = windowTitle(file ? fileNameOf(file) : name, dirty, file ? folderOf(file) : '', state)
  }, [dirty, name, file, state])

  useEffect(() => {
    if (!dirty || !window.electronAPI) return
    // called by the main process when the user chooses "discard" in the close dialog
    window.__abrichtenDiscard = () => discardAutoSave(useProjectStore.getState().savedProject)
    window.onbeforeunload = blockUnload
    return () => {
      if (window.onbeforeunload === blockUnload) window.onbeforeunload = null
    }
  }, [dirty])
}
