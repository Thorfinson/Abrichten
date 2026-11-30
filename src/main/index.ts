import { app, shell, BrowserWindow, ipcMain, dialog, Menu, nativeTheme, safeStorage, type IpcMainInvokeEvent } from 'electron'
import { dirname, extname, isAbsolute, join } from 'path'
import { safeWriteFile, writeProjectFile, writeTarget } from './safeWrite'
import { appMenuTemplate } from './appMenu'
import { LastFile } from './lastFile'
import { AppState } from './appState'
import { startFileFrom } from './startFile'
import { readDesignFile, writeDesignFile } from './designFile'
import { registerBundleIpc } from './bundleIpc'
import type { AppStateReport } from '../shared/projectFile'
import { answerAssistant, lazyHost } from './assistant'
import type { HostCall } from '../shared/assistant/host'

/** URL schemes that links may hand to the operating system (system browser). */
const EXTERNAL_PROTOCOLS = new Set(['https:'])

function isAllowedExternalUrl(url: string): boolean {
  try {
    return EXTERNAL_PROTOCOLS.has(new URL(url).protocol)
  } catch {
    return false
  }
}

const withoutHash = (url: string): string => url.split('#')[0]

// Since Electron 43 the dialogs open in Downloads unless a defaultPath is
// given, so remember the folder of the last opened/saved file ourselves.
let lastDir: string | undefined
const inLastDir = (fileName: string): string => (lastDir ? join(lastDir, fileName) : fileName)

const germanUi = (): boolean => app.getLocale().toLowerCase().startsWith('de')

// ⌘Q / app.quit() closes the window first. If the user discards unsaved changes
// in the dialog below, that close — and with it the quit — has been cancelled
// by then, so quit again once the window is gone.
let quitting = false
app.on('before-quit', () => {
  quitting = true
})

/** The window that holds the project, and the file it holds (lastFile.ts) */
let projectWindow: BrowserWindow | null = null
let files: LastFile
/** What the app holds, for outside tools (appState.ts, decision 0171) */
let appState: AppState | null = null

// the state file goes with the app; one a crash left behind names a process that is gone
app.on('will-quit', () => appState?.removeNow())

/** Project file calls come only from the project window's own page, not from a frame inside it */
function filesFor(event: IpcMainInvokeEvent): LastFile {
  const contents = projectWindow?.webContents
  if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame) {
    throw new Error('Invalid project file IPC sender')
  }
  return files
}

/** The file the app was started with (startFile.ts, decision 0221), until the window has asked for it once */
let startPath: string | null = startFileFrom(process.argv, process.cwd())
// macOS hands a file opened with the app (a double click, "open with") to the running app, also before it is ready
app.on('open-file', (event, path) => {
  event.preventDefault()
  startPath = path
  if (projectWindow && !projectWindow.isDestroyed()) projectWindow.webContents.send('file:start')
})

/** Tell the page to check the held file (a change in its folder, the timer, window focus) */
const noticeFile = (): void => {
  if (projectWindow && !projectWindow.isDestroyed()) projectWindow.webContents.send('file:notice')
}

/** An export never replaces the open project file: the window would lose its file to a CSV */
class ExportOverProjectError extends Error {
  constructor(path: string) {
    super(`abrichten:export-over-project ${path}`)
    this.name = 'ExportOverProjectError'
  }
}

/**
 * Tests only (tests/integration): ABRICHTEN_HIDDEN_WINDOW=1 keeps the window hidden. It is never shown
 * or focused, takes no focus from whoever works on the machine, and on macOS gets no Dock icon. A
 * hidden page is not throttled, so its timers (the auto-save) run as in a visible one.
 */
const hiddenWindow = process.env['ABRICHTEN_HIDDEN_WINDOW'] === '1'

function createWindow(): void {
  nativeTheme.themeSource = 'dark'

  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Abrichten',
    backgroundColor: '#27272a',
    show: !hiddenWindow,
    ...(hiddenWindow ? { focusable: false, skipTaskbar: true } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Electron's defaults, spelled out so they cannot silently change
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      ...(hiddenWindow ? { backgroundThrottling: false } : {})
    }
  })

  projectWindow = mainWindow
  // sync folders and network drives do not always send events: focus checks the file again
  mainWindow.on('focus', noticeFile)
  mainWindow.on('closed', () => {
    files.stop()
    if (projectWindow === mainWindow) projectWindow = null
  })

  mainWindow.on('ready-to-show', () => {
    if (!hiddenWindow) mainWindow.show()
  })

  // The app never opens windows of its own; https links go to the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Never leave the app, e.g. when an HTML file is dropped onto the window.
  mainWindow.webContents.on('will-navigate', (event) => {
    if (withoutHash(event.url) !== withoutHash(mainWindow.webContents.getURL())) {
      event.preventDefault()
    }
  })

  // The renderer cancels beforeunload while the project has unsaved changes
  // (hooks/useUnsavedChanges.ts). Ask here. On "discard" the renderer first resets
  // its auto-save to the last saved version (else the next start would restore the
  // discarded edits), then the window is destroyed — destroy() skips beforeunload.
  mainWindow.webContents.on('will-prevent-unload', () => {
    const quitAfterClose = quitting
    quitting = false
    const de = germanUi()
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: de ? ['Änderungen verwerfen und schließen', 'Abbrechen'] : ['Discard changes and close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: 'Abrichten',
      message: de ? 'Das Projekt hat ungespeicherte Änderungen.' : 'The project has unsaved changes.',
      detail: de ? 'Beim Schließen gehen sie verloren.' : 'They will be lost when the window closes.'
    })
    if (choice !== 0) return
    mainWindow.webContents
      .executeJavaScript('window.__abrichtenDiscard?.()')
      .catch((err) => console.error('Discarding the auto-save failed:', err))
      .finally(() => {
        mainWindow.destroy()
        if (quitAfterClose) app.quit()
      })
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServerUrl) {
    mainWindow.loadURL(devServerUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // a hidden test run neither shows a Dock icon nor becomes the active app (macOS)
  if (hiddenWindow) app.dock?.hide()
  // No menu bar on Windows / Linux: every shortcut is the renderer's. macOS
  // always has a menu bar, see appMenu.ts.
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate(appMenuTemplate(germanUi(), undefined, (command, win) => {
          // the window the menu was used in (its click), else the focused one
          const target = win instanceof BrowserWindow ? win : BrowserWindow.getFocusedWindow()
          target?.webContents.send('menu:command', command)
        }))
      : null
  )

  // The project file the window holds, and the one it held last (lastFile.ts): watched while held,
  // asked about at startup when it changed since, and the dialogs start in its folder again.
  // what the app holds, for outside tools: the held file below, the window's unsaved state (app:state)
  appState = new AppState(app.getPath('userData'), { version: app.getVersion() })
  void appState.removeStale().then(() => appState?.announce())
  files = new LastFile(app.getPath('userData'), noticeFile, {
    onHeld: (revision) => {
      // macOS shows the file in the title bar (⌘-click gives its folders)
      if (process.platform === 'darwin' && projectWindow && !projectWindow.isDestroyed()) projectWindow.setRepresentedFilename(revision?.path ?? '')
      void appState?.setFile(revision)
    }
  })
  void files.read().then((known) => { if (known && !lastDir) lastDir = dirname(known.path) })

  // The dialogs belong to the project window: while one is open, the page takes no input
  const saveDialog = (options: Electron.SaveDialogOptions): Promise<Electron.SaveDialogReturnValue> =>
    projectWindow ? dialog.showSaveDialog(projectWindow, options) : dialog.showSaveDialog(options)
  const openDialog = (options: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> =>
    projectWindow ? dialog.showOpenDialog(projectWindow, options) : dialog.showOpenDialog(options)

  // IPC: the project as one bundle, and the attachments beside the held project file (bundleIpc.ts; decisions 0354, 0355)
  const bundles = registerBundleIpc<IpcMainInvokeEvent>({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    held: (event) => filesFor(event).binding,
    saveDialog,
    openDialog,
    openPath: (path) => shell.openPath(path),
    trash: (path) => shell.trashItem(path),
    german: germanUi
  })

  // IPC: Datei speichern
  // defaultName: the file the project came from (full path), or a bare name. The write is guarded
  // (safeWrite.ts writeProjectFile): over the held file only while it is the version the window read,
  // wrote or chose to keep its state over; any other existing file only after the dialog asked.
  ipcMain.handle('file:save', async (event, data: string, defaultName: string) => {
    const session = filesFor(event)
    const { canceled, filePath } = await saveDialog({
      defaultPath: isAbsolute(defaultName) ? defaultName : inLastDir(defaultName),
      filters: [
        { name: 'Abrichten Projekt', extensions: ['abrichten.json'] },
        { name: 'JSON', extensions: ['json'] }
      ]
    })
    if (canceled || !filePath) return null
    filesFor(event)
    const result = await session.save(async () =>
      writeProjectFile(filePath, data, session.expectedFor(await writeTarget(filePath)) ?? 'current'))
    lastDir = dirname(filePath)
    return result
  })

  // IPC: Datei laden — the chosen file as read, with a token; nothing is held until file:accept
  ipcMain.handle('file:open', async (event) => {
    const session = filesFor(event)
    const { canceled, filePaths } = await openDialog({
      defaultPath: lastDir,
      filters: [
        { name: 'Abrichten Projekt', extensions: ['abrichten.json', 'json', 'abrichten.zip', 'zip'] }
      ],
      properties: ['openFile']
    })
    if (canceled || filePaths.length === 0) return null
    filesFor(event)
    lastDir = dirname(filePaths[0])
    // a bundle is unpacked into a folder the person chooses, and its project file is the one opened (bundleIpc.ts)
    return bundles.open(filePaths[0], (path) => session.observe(path))
  })

  // IPC: the file the app was started with, as read, once (startFile.ts): offered like the open dialog's choice, nothing
  // is held until file:accept. The path comes from the command line or the system, never from the page
  ipcMain.handle('file:start', (event) => {
    const session = filesFor(event)
    const path = startPath
    startPath = null
    if (!path) return null
    lastDir = dirname(path)
    return session.observe(path)
  })

  // IPC: the held file and the answers about it (src/shared/projectFile.ts ElectronAPI)
  ipcMain.handle('file:restore', (event) => filesFor(event).restore())
  ipcMain.handle('file:accept', (event, token: string, baseline?: string) => filesFor(event).accept(token, baseline))
  ipcMain.handle('file:withdraw', (event, token: string) => filesFor(event).withdraw(token))
  ipcMain.handle('file:keep', (event, token: string) => filesFor(event).keep(token))
  ipcMain.handle('file:detach', (event) => filesFor(event).detach())
  ipcMain.handle('file:check', (event) => filesFor(event).check())
  // IPC: what the window says about its project (unsaved, last save, read only), into the app's state file
  ipcMain.handle('app:state', (event, state: AppStateReport) => {
    filesFor(event)
    return appState?.report(state ?? { unsaved: false, lastSave: null, readOnly: false })
  })

  // IPC: the design module's entries file beside the held project file (src/main/designFile.ts, decision 0070).
  // Only for the file the window holds, which the page names by its resolved target; never another path.
  ipcMain.handle('design:read', (event, projectTarget: string, knownHash?: string | null) => {
    const held = filesFor(event).binding
    if (!held || held.target !== projectTarget) return { kind: 'noProject' }
    return readDesignFile(held.path, knownHash)
  })
  ipcMain.handle('design:write', (event, projectTarget: string, content: string, expectedHash: string | null) => {
    const held = filesFor(event).binding
    if (!held || held.target !== projectTarget) throw new Error('abrichten:design-no-project')
    return writeDesignFile(held.path, content, expectedHash)
  })

  // IPC: the assistant (src/main/assistant.ts, decision 0345). The main process holds a provider's key and asks the
  // provider; the window gets the answer and its pieces, and of a key no more than that it is set and its last four
  const assistant = lazyHost(app.getPath('userData'), safeStorage)
  ipcMain.handle('assistant:call', (event, call: HostCall) => {
    filesFor(event)
    const page = event.sender
    return answerAssistant(assistant, call, (e) => { if (!page.isDestroyed()) page.send('assistant:event', e) })
  })

  // IPC: Export (CSV, DXF as text; an attachment saved again or a picture of the realistic look as bytes)
  ipcMain.handle('file:export', async (event, content: string | Uint8Array, defaultName: string) => {
    const session = filesFor(event)
    // CSV, DXF, …: the file type filter follows the suggested name's extension
    const ext = extname(defaultName).slice(1).toLowerCase() || 'txt'
    const { canceled, filePath } = await saveDialog({
      defaultPath: inLastDir(defaultName),
      filters: [
        { name: ext.toUpperCase(), extensions: [ext] }
      ]
    })
    if (canceled || !filePath) return null
    if (session.binding && session.binding.target === await writeTarget(filePath)) throw new ExportOverProjectError(filePath)
    await safeWriteFile(filePath, content)
    lastDir = dirname(filePath)
    return filePath
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
