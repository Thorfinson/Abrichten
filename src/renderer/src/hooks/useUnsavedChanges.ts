import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import { hasUnsavedWork } from '../services/unsavedWork'
import { useUIStore } from '../store/useUIStore'
import { currentFileOf, fileNameOf, folderOf, windowTitle } from '../utils/changedFile'
import { isReadOnlyFormat } from '../../../shared/projectFile'
import { webFiles } from '../services/webFiles'
import { plainShown } from '../utils/textMarks'
import { useTexts } from './useTexts'

const never = (): (() => void) => () => {}

/** Whether there is unsaved work (services/unsavedWork.ts), followed as it changes */
export function useUnsaved(): boolean {
  useSyncExternalStore(webFiles()?.subscribe ?? never, hasUnsavedWork)
  return useProjectStore(hasUnsavedWork)
}

/**
 * Unsaved-changes feedback: the window title carries a bullet while the project
 * differs from the last loaded or saved one. Mount once (App). That closing the
 * window asks first is services/unsavedWork.ts, which outlives a drawing fault.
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
}
