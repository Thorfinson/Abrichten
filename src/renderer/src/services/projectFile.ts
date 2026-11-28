import i18n from '../i18n'
import { useProjectStore, isProjectDirty } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { loadProjectFromDB, backupAutoSave } from './storage'
import { validateProject } from '../utils/validateProject'
import { checkChangedFile, currentFileOf, fileNameOf, ipcErrorReason, MAX_FILE_CHARS, refusalOf, safeFileName } from '../utils/changedFile'
import { formatLoadChange, type LoadChange } from '../utils/loadChanges'
import { useLoadReport } from '../components/onboarding/LoadChangesDialog'

/**
 * Native open dialog → validate → load. Shared by toolbar, palette and Ctrl+O
 * so every path gets the same validation and the same error feedback.
 * Returns true when a project was loaded.
 */
export async function openProjectFile(): Promise<boolean> {
  try {
    const result = await window.electronAPI?.fileOpen()
    if (!result) return false
    if (result.content.length > MAX_FILE_CHARS) throw new Error('file too large')
    reportLoadChanges(useProjectStore.getState().loadProject(JSON.parse(result.content)))
    rememberFile(result.path)
    useUIStore.getState().deselectAll()
    return true
  } catch (err) {
    console.error('Failed to open project:', err)
    const reason = err instanceof Error ? err.message : String(err)
    useUIStore.getState().setExportStatus(i18n.t('actions.invalidProjectFile', { reason }))
    return false
  }
}

/** The project now loaded came from this file (⌘S suggests it, the title names it). */
function rememberFile(path: string): void {
  useUIStore.getState().setProjectFile({ path, projectId: useProjectStore.getState().project.id })
}

/** Browser fallback (no Electron, e.g. the E2E harness): hand the file to the browser as a download. */
function downloadFile(data: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * Save the current project: the native save dialog in Electron, a download in a
 * plain browser. On success the project counts as saved (no unsaved changes).
 * Shared by toolbar, palette and Ctrl+S. Returns true when the file was written.
 */
export async function saveProjectFile(): Promise<boolean> {
  const project = useProjectStore.getState().project
  const data = JSON.stringify(project, null, 2)
  const fileName = safeFileName(`${project.name}.abrichten.json`)
  try {
    if (window.electronAPI) {
      // the dialog suggests the file this project was opened from or saved to (full path), else its name
      const path = await window.electronAPI.fileSave(data, currentFileOf(useUIStore.getState().projectFile, project) ?? fileName)
      if (!path) return false   // dialog cancelled
      useUIStore.getState().setProjectFile({ path, projectId: project.id })
      useUIStore.getState().setExportStatus(i18n.t('func.savedTo', { path }))
    } else {
      downloadFile(data, fileName)
    }
    // the project as written: edits made while the dialog was open stay unsaved
    useProjectStore.getState().markSaved(project)
    return true
  } catch (err) {
    console.error('Failed to save project:', err)
    // a file, folder or disk that may not be written is refused by main before anything is written,
    // each said in its own sentence
    const refused = refusalOf(err)
    useUIStore.getState().setExportStatus(refused
      ? [i18n.t(refused.key, { name: refused.name, folder: refused.folder }),
          refused.leftBehind ? i18n.t('func.tempLeftBehind', { name: refused.leftBehind }) : ''].filter(Boolean).join(' ')
      : i18n.t('func.saveFailed', { reason: ipcErrorReason(err) }))
    return false
  }
}

/**
 * Ask before New / Open would throw away unsaved changes. True when there is
 * nothing unsaved or the user agrees to discard it.
 */
export function confirmDiscardChanges(action?: 'new' | 'open'): boolean {
  if (!isProjectDirty(useProjectStore.getState())) return true
  const key = action === 'new' ? 'actions.confirmNew' : action === 'open' ? 'actions.confirmOpen' : 'func.confirmDiscard'
  return window.confirm(i18n.t(key))
}

let restoring: Promise<void> | null = null

/**
 * Startup restore from the IndexedDB auto-save. An auto-save that no longer
 * validates is moved to a backup key before anything can overwrite it, and
 * the user is told; the app then starts with an empty project.
 * Then, if the last opened or saved file was changed outside the app since,
 * the app asks whether to load it (askIfFileChanged).
 * Runs once per app start (React StrictMode mounts effects twice in dev).
 */
export function restoreAutoSave(): Promise<void> {
  restoring ??= restore()
  return restoring
}

async function restore(): Promise<void> {
  try {
    const entry = await loadProjectFromDB()
    if (entry) {
      reportLoadChanges(useProjectStore.getState().loadProject(entry.project))
      // crash recovery: changes that never reached a file stay marked as unsaved
      // design-lock-ok: only the saved copy (for the unsaved marker), not the project
      if (entry.unsaved) useProjectStore.setState({ savedProject: entry.saved ? validateProject(entry.saved) : null })
    }
  } catch (err) {
    console.error('Failed to restore project:', err)
    const reason = err instanceof Error ? err.message : String(err)
    const backup = await backupAutoSave().catch((e) => { console.error('Auto-save backup failed:', e); return null })
    useUIStore.getState().setExportStatus(backup
      ? i18n.t('store.restoreFailedBackup', { reason, backup })
      : i18n.t('store.restoreFailed', { reason }))
  }
  await askIfFileChanged()
}

/**
 * The start shows the auto-save, not the file. When the file last opened or
 * saved holds a newer version of the same project (changed by a script, another
 * program, a sync), the startup question offers it (ChangedFileDialog). A file
 * that no longer loads is reported; the app keeps its state.
 */
async function askIfFileChanged(): Promise<void> {
  try {
    const changed = await window.electronAPI?.lastFileChanged?.()
    if (!changed) return
    const check = checkChangedFile(useProjectStore.getState().project.id, changed.content)
    if (check.kind === 'ask') {
      useUIStore.getState().setChangedFile({ path: changed.path, modifiedAt: changed.modifiedAt, project: check.project, raw: check.raw })
    } else if (check.kind === 'invalid') {
      useUIStore.getState().setExportStatus(i18n.t('fileChanged.invalid', { name: fileNameOf(changed.path), reason: check.reason }))
    }
  } catch (err) {
    console.error('Checking the last project file failed:', err)
  }
}

/** Startup question answered: "Datei laden" (true) or "Stand der App behalten" (false). */
export function answerChangedFile(load: boolean): void {
  const file = useUIStore.getState().changedFile
  if (!file) return
  if (load) {
    // the file as read, not the checked copy: otherwise nothing would be left to report
    reportLoadChanges(useProjectStore.getState().loadProject(file.raw ?? file.project))
    rememberFile(file.path)
    useUIStore.getState().deselectAll()
  }
  useUIStore.getState().setChangedFile(null)
  window.electronAPI?.lastFileSeen?.().catch((err) => console.error('Marking the project file as seen failed:', err))
}

/**
 * Says what loading changed (utils/loadChanges), every change in words, in a window that stays until it is
 * closed (components/onboarding/LoadChangesDialog). The project then counts as unsaved (store loadProject).
 */
function reportLoadChanges(changes: LoadChange[]): void {
  if (!changes.length) return
  const lang = i18n.language
  console.warn('Loading changed the project:', changes)
  useLoadReport.getState().show(changes.map((c) => formatLoadChange(c, lang)))
}
