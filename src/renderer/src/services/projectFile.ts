import i18n from '../i18n'
import { useProjectStore, isProjectDirty } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { autoSave } from './autoSave'
import { hasUnsavedWork } from './unsavedWork'
import { loadProjectFromDB, backupAutoSave, putBackStateBefore, setAsideAutoSaves } from './storage'
import { validateProject } from '../utils/validateProject'
import { checkChangedFile, checkFileContent, conflictOf, currentFileOf, fileNameOf, ipcErrorReason, refusalOf, safeFileName, type ChangedProjectFile } from '../utils/changedFile'
import { fileFormatLine, formatLoadChange, type LoadChange } from '../utils/loadChanges'
import { isDragActive } from '../utils/transformLock'
import { useLoadReport } from '../components/onboarding/LoadChangesDialog'
import { FORMAT_VERSION, formatState, isReadOnlyFormat, projectFileContent, type FileObservation, type SaveNote } from '../../../shared/projectFile'
import { projectForFormat } from '../utils/fileFormat'
import type { Project } from '../types/furniture'
import { webFiles } from './webFiles'
import { bundleOpenedText, bundleRefusalText } from './bundleWords'
import { bytesText } from '../utils/bytesText'
import { releaseTime } from '../utils/releaseText'
import type { BundleObservation } from '../../../shared/bundle'

/*
 * The project file of the window (decision 0019). The main process holds the file and is asked first:
 * opening, reloading after an outside change and answering the question all accept the file in the main
 * process before the window loads it, as one transaction (takeFile). Refused, the window keeps its model,
 * its file, its unsaved marker and its undo history. A reply that comes after newer edits in the window
 * never overwrites them: the accept is taken back.
 */

const store = useProjectStore.getState
const ui = useUIStore.getState
const say = (msg: string): void => ui().setExportStatus(msg)

/** What a file transaction does; one runs at a time */
type Kind = 'restore' | 'open' | 'save' | 'answer' | 'reload' | 'without'
let running: { kind: Kind; done: Promise<void> } | null = null
const busy = (): boolean => running !== null

/**
 * One file transaction at a time (open, save, an answer, a reload, the restore). One that comes while
 * another runs waits for it, so a ⌘S pressed right after an open is not lost; the same kind twice (a
 * second ⌘S while the save dialog is open, a double click on an answer) is dropped and gives `dropped`.
 * Afterwards the held file is checked again.
 */
async function transaction<T>(kind: Kind, dropped: T, op: () => Promise<T>): Promise<T> {
  if (running?.kind === kind) return dropped
  while (running) await running.done
  let finish = (): void => {}
  running = { kind, done: new Promise<void>((resolve) => { finish = resolve }) }
  try {
    return await op()
  } finally {
    running = null
    finish()
    requestFileCheck()
  }
}

let checking: Promise<void> | null = null
let checkAgain = false
/** Counts the projects loaded that are not a file of this module (New, the sample) */
let generation = 0
/** Set while this module loads a project itself */
let loadingOwn = false
/** Set while this module closes the question itself, which is no "decide later" */
let closingOwn = false
/** The revision whose question was closed undecided: not asked about again until the file changes again */
let deferred: string | null = null
/** After a refused save or answer the next change is asked about, never reloaded without a word */
let askNext = false
/** The revision the app itself last wrote or read, found at the start: newer than an auto-save that lacks it, and not changed outside */
let ownRevision: string | null = null
/** The last problem said about the file (missing, does not load), so the timer does not repeat it */
let lastProblem: string | null = null

/** When the window last saved, in this run (the app's state file, decision 0171) */
let lastSaveAt: string | null = null
let lastReported = ''

/**
 * What the window holds, for outside tools: the main process writes it with the held file into the app's state file
 * (src/main/appState.ts), which scripts read before they edit (scripts/edit-project.mjs refuses a file the app holds
 * unsaved changes for). Said whenever it changes.
 */
function reportAppState(): void {
  const api = window.electronAPI
  if (!api?.reportState) return
  const s = store()
  const state = { unsaved: isProjectDirty(s), lastSave: lastSaveAt, readOnly: isReadOnlyFormat(s.project.formatVersion) }
  const key = JSON.stringify(state)
  if (key === lastReported) return
  lastReported = key
  api.reportState(state).catch((err) => console.error('Reporting the app state failed:', err))
}
useProjectStore.subscribe(reportAppState)
reportAppState()

// Another project came in (New, the sample): it is not the file's, the file is let go
useProjectStore.subscribe((s, prev) => {
  // a load replaces project and saved copy at once; an edit, an undo or a save changes only one of them
  if (loadingOwn || s.project === prev.project || s.savedProject === prev.savedProject) return
  generation++
  if (!ui().projectFile && !ui().changedFile) return
  closeQuestion()
  ui().setProjectFile(null)
  window.electronAPI?.detachFile?.().catch((err) => console.error('Releasing the project file failed:', err))
})

// The question closed without an answer (Esc, ×, "Später entscheiden"): undecided for this revision
useUIStore.subscribe((s, prev) => {
  if (prev.changedFile && !s.changedFile && !closingOwn) deferred = prev.changedFile.token
})

function closeQuestion(): void {
  if (!ui().changedFile) return
  closingOwn = true
  try { ui().setChangedFile(null) } finally { closingOwn = false }
}

/** A text field has focus or a drag runs: a reload now would pull the model away under the user's hand */
function isEditing(): boolean {
  const el = document.activeElement
  return isDragActive() || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable)
}

/** A problem with the held file (missing, a sync placeholder, half written), said once until it changes */
function problem(path: string, reason: string, key = 'fileChanged.invalid'): void {
  const msg = i18n.t(key, { name: fileNameOf(path), reason })
  if (msg !== lastProblem) say(msg)
  lastProblem = msg
}

/**
 * The window takes a file's project, as one transaction: the main process accepts first (it reads the
 * file again and refuses when it no longer holds the revision of `token`; the error is thrown and nothing
 * in the window has changed). Only then the project is loaded, which starts a fresh undo history. When the
 * window changed meanwhile (an edit, another project), the accept is taken back and nothing is loaded:
 * 'stale'.
 */
async function takeFile(file: { token: string }, raw: unknown, before: { project: Project; generation: number }): Promise<'loaded' | 'stale'> {
  const api = window.electronAPI
  if (!api?.acceptFile) throw new Error('no file access')
  const revision = await api.acceptFile(file.token)
  const withdraw = (): Promise<void> => (api.withdrawFile?.(file.token) ?? Promise.resolve())
    .catch((err) => console.error('Taking back the file failed:', err))
  if (store().project !== before.project || generation !== before.generation) {
    await withdraw()
    return 'stale'
  }
  const previous = ui().projectFile
  let changes: LoadChange[]
  loadingOwn = true
  try {
    changes = store().loadProject(raw)
  } catch (err) {
    await withdraw()
    throw err
  } finally {
    loadingOwn = false
  }
  ui().setProjectFile(revision)
  // another file, also a copy with the same project id, brings its own parts: eye and X-ray start afresh
  if (previous?.target !== revision.target) useUIStore.setState({ hiddenParts: [], highlightedParts: [] })
  ui().deselectAll()
  closeQuestion()
  deferred = null
  askNext = false
  lastProblem = null
  reportLoadChanges(changes, raw)
  await autoSave.store()
  return 'loaded'
}

/**
 * Native open dialog → validate → the main process accepts → load. Shared by toolbar, palette and Ctrl+O
 * so every path gets the same validation and the same error feedback.
 * Returns true when a project was loaded.
 */
export function openProjectFile(): Promise<boolean> {
  const api = window.electronAPI
  if (!api?.fileOpen) return Promise.resolve(false)
  return transaction('open', false, () => openFile(api))
}

/**
 * The file the app was started with (a command-line argument, a double click on a file: src/main/startFile.ts,
 * decision 0221), opened as the open dialog's choice is: validated, accepted by the main process, then loaded. After the
 * startup restore, so the auto-save is known. Not opened over unsaved work (a crash recovery): said, and the window
 * keeps its state; the file the window holds again anyway is not loaded a second time.
 * Returns true when a project was loaded.
 */
export function openStartFile(): Promise<boolean> {
  const api = window.electronAPI
  if (!api?.startFile) return Promise.resolve(false)
  return transaction('open', false, () => openFile(api, async () => {
    const result = await api.startFile!()
    if (!result) return null
    // the file the restore holds again: its own question asks when it changed outside
    if (result.kind === 'file' && ui().projectFile?.target === result.revision.target) return null
    if (isProjectDirty(store())) {
      say(i18n.t('fileChanged.startUnsaved', { name: fileNameOf(result.kind === 'file' ? result.revision.path : result.path) }))
      return null
    }
    return result
  }))
}

/**
 * "Open the example" on the web page (decision 0240): the published project file, fetched by the page from its own
 * folder (services/webFiles.ts), opened as the open dialog's choice is: validated, accepted, then loaded, with the load
 * report. Its entries file comes with it and is shown read only. Returns true when a project was loaded.
 */
export function openExample(name: string): Promise<boolean> {
  const api = window.electronAPI
  const files = webFiles()
  if (!api?.acceptFile || !files) return Promise.resolve(false)
  return transaction('open', false, () => openFile(api, () => files.exampleFile(name)))
}

async function openFile(api: NonNullable<Window['electronAPI']>, choose: () => Promise<FileObservation | null> = () => api.fileOpen!()): Promise<boolean> {
  try {
    await checking
    // edits made while the dialog is open are newer than the user's "open": they are not overwritten
    const before = { project: store().project, generation }
    const result = await choose()
    if (!result) return false
    if (result.kind === 'unavailable') throw new Error(result.reason)
    const check = checkFileContent(result.content)
    if (check.kind === 'invalid') throw new Error(check.reason)
    if (await takeFile(result, check.raw, before) === 'stale') {
      say(i18n.t('fileChanged.stale', { name: fileNameOf(result.revision.path) }))
      return false
    }
    // opened from a bundle (src/shared/bundle.ts): where it was unpacked, and what the zip held besides a project
    const opened = (result as BundleObservation).bundle
    const said = opened ? bundleOpenedText(opened) : ''
    // after what is being said already (what the attachments have to say): neither message replaces the other
    if (said) say([ui().exportStatus, said].filter(Boolean).join(' '))
    return true
  } catch (err) {
    console.error('Failed to open project:', err)
    // refused by the main process (the file changed between reading and taking it): nothing was loaded
    const conflict = conflictOf(err)
    say(conflict
      ? i18n.t('fileChanged.openRefused', { name: conflict.name })
      // a zip that is no bundle, a folder that holds something already: said in the bundle's own words
      : i18n.t('actions.invalidProjectFile', { reason: bundleRefusalText(err) ?? ipcErrorReason(err) }))
    return false
  }
}

/** Browser fallback (no Electron: the web page, the E2E harness): hand the file to the browser as a download. The
 *  project file as text, or the bytes of a bundle (the web page, services/webFiles.ts save). */
function downloadFile(data: string | Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: typeof data === 'string' ? 'application/json' : 'application/zip' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** What a save could not keep of the old file, in words (src/main/safeWrite.ts notesOf) */
function notesText(notes: SaveNote[]): string[] {
  return notes.map((n) => n.kind === 'hardLinks'
    ? i18n.t('func.hardLinksKeepOld', { count: n.others })
    : i18n.t(n.kept === 'bits' ? 'func.attributesNotKept' : 'func.bitsNotKept'))
}

/**
 * Save the current project: the native save dialog in Electron, a download in a
 * plain browser. On success the project counts as saved (no unsaved changes).
 * Shared by toolbar, palette and Ctrl+S. Returns true when the file was written.
 * The main process writes only over the version the window read or wrote (or chose to keep its state
 * over); a file changed outside since is refused, and the change is then asked about. `canAsk` false: the
 * crash screen's save (components/ErrorBoundary.tsx), where that question cannot be shown.
 */
export function saveProjectFile({ canAsk = true }: { canAsk?: boolean } = {}): Promise<boolean> {
  return transaction('save', false, () => saveFile(canAsk))
}

async function saveFile(canAsk: boolean): Promise<boolean> {
  try {
    await checking
    const project = store().project
    // a project of a newer or an unreadable file format is read only (decision 0170): saving would change or lose
    // what this app does not know; said, nothing written, no dialog
    if (isReadOnlyFormat(project.formatVersion)) {
      say(readOnlyText(project.formatVersion))
      return false
    }
    const gen = generation
    const data = projectFileContent(project)
    // text-ok: the file is named by the name as written, the same in both languages (a file keeps its name)
    const fileName = safeFileName(`${project.name}.abrichten.json`)
    const api = window.electronAPI
    if (api?.fileSave) {
      // the dialog suggests the file this project was opened from or saved to (full path), else its name
      const result = await api.fileSave(data, currentFileOf(ui().projectFile) ?? fileName)
      if (!result) return false   // dialog cancelled
      if (generation !== gen) {
        // another project came in while the dialog was open: the file holds the one before, not the window's
        await api.detachFile?.().catch(() => {})
        say(i18n.t('func.savedTo', { path: result.revision.path }))
        return true
      }
      ui().setProjectFile(result.revision)
      closeQuestion()
      deferred = null
      askNext = false
      lastProblem = null
      say([i18n.t('func.savedTo', { path: result.revision.path }), ...notesText(result.notes)].join(' '))
    } else if (webFiles()) {
      // the web page: the project file alone, or with the entries and attachments the tab holds as one bundle; the
      // tab then holds what was saved, as a project of one's own (services/webFiles.ts save, decision 0356)
      const files = webFiles()!
      const saved = await files.save(fileName, data)
      downloadFile(saved.bytes ?? data, saved.name)
      if (generation !== gen) {
        // another project came in meanwhile: the download holds the one before, not the window's
        await files.detachFile().catch(() => {})
        return true
      }
      ui().setProjectFile(saved.revision)
      if (saved.bytes) say(i18n.t('bundle.web.saved', { name: saved.name, size: bytesText(saved.bytes.length, i18n.language) }))
    } else {
      downloadFile(data, fileName)
    }
    // the project as written: edits made while the dialog was open stay unsaved
    if (api?.fileSave) lastSaveAt = new Date().toISOString()
    store().markSaved(project)
    reportAppState()
    if (api?.fileSave) await autoSave.store()
    return true
  } catch (err) {
    console.error('Failed to save project:', err)
    const conflict = conflictOf(err)
    // the file changed outside: ask, also about a version the question was closed on undecided
    if (conflict) {
      askNext = true
      deferred = null
    }
    // a file, folder or disk that may not be written is refused by main before anything is written,
    // each said in its own sentence
    const refused = refusalOf(err)
    say(refused
      ? [i18n.t(refused.key, { name: refused.name, folder: refused.folder }),
          refused.leftBehind ? i18n.t('func.tempLeftBehind', { name: refused.leftBehind }) : ''].filter(Boolean).join(' ')
      : conflict
        ? i18n.t(!canAsk && conflict.reason === 'changed' ? 'ui.crashFileChanged' : `fileChanged.conflict_${conflict.reason}`, { name: conflict.name })
        : i18n.t('func.saveFailed', { reason: bundleRefusalText(err) ?? ipcErrorReason(err) }))
    return false
  }
}

/**
 * Ask before New / Open would throw away unsaved changes. True when there is
 * nothing unsaved (services/unsavedWork.ts) or the user agrees to discard it.
 */
export function confirmDiscardChanges(action?: 'new' | 'open'): boolean {
  if (!hasUnsavedWork()) return true
  const key = action === 'new' ? 'actions.confirmNew' : action === 'open' ? 'actions.confirmOpen' : 'func.confirmDiscard'
  return window.confirm(i18n.t(key))
}

let restoring: Promise<void> | null = null
/** The project as the start restored it from the auto-save */
let restored: Project | null = null
/** The auto-save from before the window broke with the restored one, when there is one (services/storage.ts) */
let before: { name: string; at: string } | null = null

/**
 * Startup restore from the IndexedDB auto-save. An auto-save that no longer
 * validates is moved to a backup key before anything can overwrite it, and
 * the user is told; the app then starts with an empty project.
 * Then the file the restored state belongs to is held again (reconnect), and when it
 * changed outside the app since, the app asks whether to load it.
 * Runs once per app start (React StrictMode mounts effects twice in dev).
 */
export function restoreAutoSave(): Promise<void> {
  restoring ??= transaction('restore', undefined, restore).finally(() => {
    window.electronAPI?.onFileNotice?.(() => requestFileCheck())
    // the file the app was started with, and one the system hands over later (macOS)
    window.electronAPI?.onStartFile?.(() => { void openStartFile() })
    void openStartFile()
  })
  return restoring
}

async function restore(): Promise<void> {
  let entry: Awaited<ReturnType<typeof loadProjectFromDB>> = null
  let changes: LoadChange[] = []
  const fresh = store().project
  try {
    entry = await loadProjectFromDB()
    if (entry) {
      loadingOwn = true
      try {
        // the auto-save is no file: no file format to name (a read-only project says so in its own line)
        changes = store().loadProject(entry.project)
        reportLoadChanges(changes)
      } finally {
        loadingOwn = false
      }
      // crash recovery: changes that never reached a file stay marked as unsaved
      // design-lock-ok: only the saved copy (for the unsaved marker), not the project
      if (entry.unsaved) useProjectStore.setState({ savedProject: entry.saved ? validateProject(entry.saved) : null })
      restored = store().project
      before = entry.before
    }
    // a copy that loading had to change, or whose build did not record its time, is written once more
    autoSave.begin({ at: entry?.at ?? null, asStored: entry ? !changes.length && !!entry.at : store().project === fresh })
  } catch (err) {
    entry = null
    console.error('Failed to restore project:', err)
    const reason = err instanceof Error ? err.message : String(err)
    let unread = false
    const backup = await backupAutoSave().catch((e) => { console.error('Auto-save backup failed:', e); unread = true; return null })
    autoSave.begin({ at: null, asStored: store().project === fresh, unread })
    say(backup
      ? i18n.t('store.restoreFailedBackup', { reason, backup })
      : i18n.t('store.restoreFailed', { reason }))
  }
  try {
    if (entry) await reconnect(entry)
  } catch (err) {
    console.error('Checking the last project file failed:', err)
  }
}

/** The window shows the project as the start restored it: a fault now comes back with every start */
export const isAsRestored = (): boolean => restored !== null && store().project === restored

/** While the window shows the project as restored: the auto-save from before it broke the window, or null */
export const stateBefore = (): { name: string; at: string } | null => isAsRestored() ? before : null

/**
 * "Stand von davor öffnen" (components/ErrorBoundary.tsx, decision 0470), offered beside "Ohne dieses Projekt starten":
 * the auto-save from before the fault takes its place again, and the one that breaks the window is set aside. The
 * caller reloads the window then, so it is opened as at every start, with its file. False: nothing has changed.
 */
export function takeStateBefore(): Promise<boolean> {
  return transaction('without', false, () =>
    putBackStateBefore().catch((err) => { console.error('Going back to the auto-save before the fault failed:', err); return false }))
}

/**
 * "Ohne dieses Projekt starten" (components/ErrorBoundary.tsx, decision 0470), offered while the window shows the
 * project as restored: the stored project makes the window fail at every start. Its copy is set aside, never deleted
 * ("Zurückgelegte Sicherung als Datei speichern" gives it back), and the window goes on with a new project, which lets
 * the project file go. False: it could not be set aside, and nothing has changed.
 */
export function startWithoutProject(): Promise<boolean> {
  return transaction('without', false, async () => {
    const key = await backupAutoSave().catch((err) => { console.error('Setting the auto-save aside failed:', err); return null })
    if (!key) return false
    restored = null
    before = null
    store().resetProject()
    autoSave.begin({ at: null, asStored: true })
    say(i18n.t('store.startedWithout'))
    return true
  })
}

/**
 * The file the restored auto-save belongs to, held again, so ⌘S suggests it and the title names it.
 * The entry records the file (path and the hash of its saved version); the main process confirms the
 * path from its own memory. An entry of an older build recorded nothing: then, once, the file last held
 * counts when it holds the same project id, as the older build had it. An entry of no file, when the app itself
 * saved this project into the file after it: the app could not write the auto-save any more (decision 0470). When the
 * file is not the entry's version, the startup question asks (assess).
 */
async function reconnect(entry: NonNullable<Awaited<ReturnType<typeof loadProjectFromDB>>>): Promise<void> {
  const api = window.electronAPI
  if (!api?.restoreFile || !api.acceptFile) return
  const restored = store().project
  const gen = generation
  const { known, observation } = await api.restoreFile()
  if (!known || !observation || store().project !== restored || generation !== gen) return
  let baseline: string | null = null
  const asLeft = observation.kind === 'file' && observation.revision.hash === known.hash
  if (entry.binding) {
    if (entry.binding.path === known.path) baseline = entry.binding.hash
  } else if (observation.kind === 'file' && checkChangedFile(restored.id, observation.content).kind === 'ask') {
    if (entry.binding === undefined) baseline = known.hash
    // '' is no version: until the question is answered, a save is refused and asks again
    else if (asLeft && entry.at && observation.modifiedAt > Date.parse(entry.at)) baseline = ''
  }
  if (baseline === null) return
  if (observation.kind === 'unavailable') {
    problem(observation.path, observation.reason, 'fileChanged.unavailable')
    return
  }
  const revision = await api.acceptFile(observation.token, baseline)
  if (store().project !== restored || generation !== gen) {
    await api.withdrawFile?.(observation.token)
    return
  }
  ui().setProjectFile(revision)
  await autoSave.store()
  if (asLeft) ownRevision = observation.token
  if (observation.revision.hash !== baseline) await assess(observation, true)
}

/**
 * Ask the main process whether the held file changed. Runs on its notice (a change in the folder, the
 * timer, window focus) and after every file transaction; one at a time, and once more when a notice
 * came while it ran.
 */
function requestFileCheck(): void {
  const api = window.electronAPI
  const ref = ui().projectFile
  if (!api?.checkFile || !ref) return
  if (busy() || checking) {
    checkAgain = true
    return
  }
  const gen = generation
  checkAgain = false
  checking = (async () => {
    try {
      const observed = await api.checkFile!()
      if (ui().projectFile !== ref || generation !== gen) return
      await assess(observed, false)
    } catch (err) {
      problem(ref.path, ipcErrorReason(err))
    }
  })().finally(() => {
    checking = null
    if (checkAgain && !busy()) {
      checkAgain = false
      requestFileCheck()
    }
  })
}

/**
 * What to do with what the held file holds now:
 *  - unchanged: nothing (an open question about it is no longer needed);
 *  - unreadable (missing, a sync placeholder, half written, not a project): say so once, keep the state;
 *  - nothing unsaved, nothing being edited, loads without repairs, no refused answer before: reload
 *    and say so in the status bar;
 *  - else: ask (load the file, keep the app's state, compare, decide later). The question is bound to
 *    this revision; a newer one replaces it, the same one closed undecided is not asked again.
 */
async function assess(observed: FileObservation | null, startup: boolean): Promise<void> {
  if (!observed) {
    lastProblem = null
    closeQuestion()
    return
  }
  if (observed.kind === 'unavailable') {
    problem(observed.path, observed.reason, 'fileChanged.unavailable')
    return
  }
  const { token, revision, content, modifiedAt } = observed
  const open = ui().changedFile
  if (open?.token === token || (!open && token === deferred)) return
  const check = checkFileContent(content)
  if (check.kind === 'invalid') {
    problem(revision.path, check.reason)
    return
  }
  lastProblem = null
  const name = fileNameOf(revision.path)
  // a transaction running (an open, a save, an answer) is never waited for here: it waits for this check
  if (!startup && !askNext && !open && !check.repairs.length && !isProjectDirty(store()) && !isEditing() && !busy()) {
    await transaction('reload', undefined, async () => {
      try {
        if (await takeFile(observed, check.raw, { project: store().project, generation }) === 'loaded') {
          say(i18n.t('fileChanged.reloaded', { name }))
        } else {
          checkAgain = true
        }
      } catch (err) {
        // changed once more since this check: look again
        if (conflictOf(err)) checkAgain = true
        else problem(revision.path, ipcErrorReason(err))
      }
    })
    return
  }
  closingOwn = true
  try {
    ui().setChangedFile({
      path: revision.path, token, hash: revision.hash, modifiedAt, project: check.project, raw: check.raw,
      startup: startup || open?.startup === true, newer: token === ownRevision
    })
  } finally {
    closingOwn = false
  }
}

/** "Später entscheiden": the question closes; this revision is not asked about again, a newer one is. */
export function postponeChangedFile(): void {
  ui().setChangedFile(null)
}

/**
 * The question answered: "Datei laden" (true) or "Stand der App behalten" (false), for exactly the
 * revision the question showed. When the file changed again since, the answer is refused and the app
 * asks again about what it holds now.
 */
export function answerChangedFile(load: boolean): Promise<void> {
  const file = ui().changedFile
  const api = window.electronAPI
  if (!file || !api) return Promise.resolve()
  return transaction('answer', undefined, () => answer(api, file, load))
}

async function answer(api: NonNullable<Window['electronAPI']>, file: ChangedProjectFile, load: boolean): Promise<void> {
  const name = fileNameOf(file.path)
  try {
    await checking
    if (ui().changedFile !== file) return
    if (load) {
      // the file as read, not the checked copy: otherwise nothing would be left to report
      if (await takeFile(file, file.raw ?? file.project, { project: store().project, generation }) === 'stale') {
        say(i18n.t('fileChanged.stale', { name }))
      }
    } else {
      if (!api.keepFile) throw new Error('no file access')
      await api.keepFile(file.token)
      closeQuestion()
      deferred = null
      askNext = false
      // the app's state is not what the file holds: it counts as unsaved until it is saved
      const s = store()
      // design-lock-ok: only the saved copy (for the unsaved marker), not the project
      if (!isProjectDirty(s)) useProjectStore.setState({ savedProject: structuredClone(s.project) })
      say(i18n.t('fileChanged.kept', { name }))
      await autoSave.store()
    }
  } catch (err) {
    if (conflictOf(err)?.reason === 'changed') {
      closeQuestion()
      askNext = true
      say(i18n.t('fileChanged.again', { name }))
    } else {
      console.error('Answering about the project file failed:', err)
      problem(file.path, ipcErrorReason(err))
    }
  }
}

/**
 * Says what loading changed (utils/loadChanges), every change in words, in a window that stays until it is
 * closed (components/onboarding/LoadChangesDialog), with the file's format at its head (decision 0170). The project
 * then counts as unsaved (store loadProject); a file of a newer format is reported and stays read only.
 */
function reportLoadChanges(changes: LoadChange[], raw?: unknown): void {
  if (!changes.length) return
  const lang = i18n.language
  console.warn('Loading changed the project:', changes)
  useLoadReport.getState().show(changes.map((c) => formatLoadChange(c, lang)), raw === undefined ? undefined : fileFormatLine(raw, lang))
}

/** Why a project of a newer or an unreadable format is not saved, in the app's words */
function readOnlyText(value: unknown): string {
  const f = formatState(value)
  return f.kind === 'newer'
    ? i18n.t('fileFormat.saveRefusedNewer', { file: f.version, app: FORMAT_VERSION })
    : i18n.t('fileFormat.saveRefusedUnknown', { value: JSON.stringify(value), app: FORMAT_VERSION })
}

/** The project is of a newer or an unreadable file format: the window shows it read only and never saves it */
export const isReadOnlyProject = (p: Pick<Project, 'formatVersion'>): boolean => isReadOnlyFormat(p.formatVersion)

/**
 * "Zurückgelegte Sicherung als Datei speichern" (E14): the newest auto-save that was set aside, because it no longer
 * loaded at a start or because a person started without it (startWithoutProject), written as it was (unchecked) through
 * the export dialog, so it can be opened, or mended in an editor first; the status bar says why it did not load. The
 * app's own project and file stay as they are.
 */
export async function exportSetAsideAutoSave(): Promise<boolean> {
  const [entry] = await setAsideAutoSaves().catch(() => [])
  if (!entry) { say(i18n.t('store.setAsideNone')); return false }
  let reason = ''
  try { validateProject(structuredClone(entry.data)) } catch (err) { reason = err instanceof Error ? err.message : String(err) }
  const name = safeFileName(`${(entry.data as { name?: unknown })?.name ?? 'Projekt'} (Sicherung ${entry.at.slice(0, 10)}).abrichten.json`)
  const content = JSON.stringify(entry.data, null, 2)
  try {
    let where = name
    const api = window.electronAPI
    if (api?.fileExport) {
      const path = await api.fileExport(content, name)
      if (!path) return false
      where = path
    } else {
      downloadFile(content, name)
    }
    const at = releaseTime(entry.at, i18n.language)
    say(reason ? i18n.t('store.setAsideSaved', { path: where, at, reason }) : i18n.t('store.setAsideSavedLoads', { path: where, at }))
    return true
  } catch (err) {
    say(i18n.t('func.saveFailed', { reason: ipcErrorReason(err) }))
    return false
  }
}

/**
 * "Für eine ältere App speichern": the project as a file for an app of an older format (utils/fileFormat
 * projectForFormat), through the export dialog, so it never replaces the project file the window holds. What that
 * format does not know is left out, and said in the status bar with the fields by name. The window keeps its file and
 * its unsaved marker: the exported file is a copy for someone else. Returns true when a file was written.
 */
export async function exportForFormat(version: number): Promise<boolean> {
  const project = store().project
  if (isReadOnlyFormat(project.formatVersion)) { say(readOnlyText(project.formatVersion)); return false }
  let result
  try {
    result = projectForFormat(project, version)
  } catch (err) {
    say(i18n.t('func.saveFailed', { reason: ipcErrorReason(err) }))
    return false
  }
  // text-ok: the file is named by the name as written, the same in both languages (a file keeps its name)
  const fileName = safeFileName(`${project.name} (Format ${version}).abrichten.json`)
  const api = window.electronAPI
  try {
    let where = fileName
    if (api?.fileExport) {
      const path = await api.fileExport(result.content, fileName)
      if (!path) return false
      where = path
    } else {
      downloadFile(result.content, fileName)
    }
    const fields = [...new Set(result.leftOut.map((f) => f.field))]
    say(fields.length
      ? i18n.t('fileFormat.exportedLeftOut', { version, path: where, count: result.leftOut.length, fields: fields.join(', ') })
      : i18n.t('fileFormat.exported', { version, path: where }))
    return true
  } catch (err) {
    const refused = refusalOf(err)
    say(refused ? i18n.t(refused.key, { name: refused.name, folder: refused.folder }) : i18n.t('func.saveFailed', { reason: ipcErrorReason(err) }))
    return false
  }
}
