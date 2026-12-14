/*
 * What the main process, the preload and the renderer share about the project file, and the one
 * function that turns a project into file content. Both tsconfigs include this folder, so nothing here
 * may use Node or the DOM. The rules: docs/decisions-log/0018 (guarded writes) and 0019 (the open file).
 */
import type { DesignAPI } from './designFile'
import type { AssistantAPI } from './assistant/bridge'

/** One version of one file. Identity is the path and the content, never the project id (copies share it). */
export interface FileRevision {
  /** The path as chosen in the dialog; a symbolic link stays the link */
  path: string
  /** The file it resolves to, symbolic links followed (src/main/safeWrite.ts writeTarget) */
  target: string
  /** sha256 (hex) of the file's bytes */
  hash: string
}

/**
 * What the main process saw at a path: a readable file with a token for exactly this revision, or why it
 * cannot be read (missing, a sync placeholder not downloaded, not a file, too large). A token names one
 * revision; an answer given with it is refused once the file holds something else.
 */
export type FileObservation =
  | { kind: 'file'; token: string; revision: FileRevision; content: string; modifiedAt: number }
  | { kind: 'unavailable'; path: string; reason: string }

/** A save went through, but could not keep everything the old file had (src/main/safeWrite.ts notesOf) */
export type SaveNote =
  /** macOS: tags, ACL and flags were lost ('bits': the permission bits were kept, 'none': not even those) */
  | { kind: 'attributes'; kept: 'bits' | 'none' }
  /** The old file had other names (hard links); they keep the old content */
  | { kind: 'hardLinks'; others: number }

export interface SaveResult {
  revision: FileRevision
  notes: SaveNote[]
}

/** Startup: the file the main process remembers as last opened or saved, and what it holds now */
export interface RestoreResult {
  /** Its path and the hash it had when the app last read or wrote it */
  known: { path: string; hash: string } | null
  observation: FileObservation | null
}

/** What a macOS menu item asks the page to do, the same as its key (src/main/appMenu.ts, hooks/useKeyboard.ts runMenuCommand) */
export type MenuCommand = 'save' | 'undo' | 'redo' | 'selectAll'

/** What the window says about its project, for outside tools (src/main/appState.ts, decision 0171) */
export interface AppStateReport {
  /** The project differs from the version the held file is (or was last saved as) */
  unsaved: boolean
  /** When the window last saved (ISO 8601), in this run; null: not yet */
  lastSave: string | null
  /** A file of a newer or an unreadable format: never saved (decision 0170) */
  readOnly: boolean
}

/**
 * The state file of a running app, `<userData>/app-state/<pid>.json` (src/main/appState.ts), read by scripts before they
 * edit a project file (scripts/lib/appState.mjs). `unsaved` null: the window has not said yet, nothing is known.
 */
export interface AppStateRecord {
  app: 'abrichten'
  /** The layout of this record */
  stateFormat: 1
  /** The app's version (package.json) */
  version: string
  pid: number
  host: string
  startedAt: string
  updatedAt: string
  /** The file the window holds, and the hash of the version its saved state is; null: none */
  file: FileRevision | null
  unsaved: boolean | null
  lastSave: string | null
  readOnly: boolean
}

/**
 * The bridge src/preload/index.ts exposes as window.electronAPI. The renderer never names a path to read
 * or to bind: paths come from the native dialogs or from the main process's memory, and the renderer
 * refers to them by token. The design module's entries file beside the project file: DesignAPI
 * (src/shared/designFile.ts). The assistant's calls to the main process, which holds the keys: AssistantAPI
 * (src/shared/assistant/bridge.ts).
 */
export interface ElectronAPI extends DesignAPI, AssistantAPI {
  /** Save dialog, then the guarded write; the main process then holds the written revision. null: cancelled */
  fileSave: (data: string, defaultName: string) => Promise<SaveResult | null>
  /** Open dialog and the chosen file as read. Nothing is held until acceptFile */
  fileOpen: () => Promise<FileObservation | null>
  /** Save dialog for exports (CSV, DXF, …); the file filter follows defaultName's extension. Text, or the bytes of a
   *  file that is none (an attachment saved again, a picture of the realistic look) */
  fileExport: (content: string | Uint8Array, defaultName: string) => Promise<string | null>
  /** Startup: the remembered file and what it holds now */
  restoreFile: () => Promise<RestoreResult>
  /** The file the app was started with (a command-line argument, a double click), as read, once; null: none. Nothing
   *  is held until acceptFile (decision 0221) */
  startFile: () => Promise<FileObservation | null>
  /** The system handed a file to the running app (macOS): ask startFile for it; returns the unsubscribe */
  onStartFile: (handler: () => void) => () => void
  /**
   * The window takes the file of this token. The main process accepts first: it reads the file again and
   * refuses ('abrichten:project-file-changed') when it no longer holds the token's revision. `baseline`
   * (startup): the hash of the version the window holds, when that is not the file's current one.
   */
  acceptFile: (token: string, baseline?: string) => Promise<FileRevision>
  /** Takes back the last accept, when the window could not load after it (newer edits came first) */
  withdrawFile: (token: string) => Promise<void>
  /** "Keep the app's state" for exactly this revision: the next save may replace it, a newer one is asked about */
  keepFile: (token: string) => Promise<void>
  /** The window's project no longer belongs to the file (New, the sample project) */
  detachFile: () => Promise<void>
  /** The held file, when it is no longer what the window read or wrote (null: unchanged, or none held) */
  checkFile: () => Promise<FileObservation | null>
  /** The main process saw a reason to check (a change in the folder, the timer, window focus); returns the unsubscribe */
  onFileNotice: (handler: () => void) => () => void
  /** What the window holds, for outside tools: written into the app's state file with the held file (decision 0171) */
  reportState?: (state: AppStateReport) => Promise<void>
  /** A command from the macOS menu (File › Save, Edit › Undo/Redo/Select All, src/main/appMenu.ts); returns the unsubscribe */
  onMenuCommand: (handler: (command: MenuCommand) => void) => () => void
}

/**
 * The project file format this app reads and writes (decision 0170). A file without `formatVersion` is format 1, the
 * format of every build before the field. Raise it when a file of this build could be misread by the build before (a
 * new value of a known field, a changed meaning); then freeze the fields of the format before in
 * src/renderer/src/utils/fileFormat.ts FORMAT_FIELDS. A new field an older build keeps as unknown needs no new format.
 */
export const FORMAT_VERSION = 2

/** What a file's `formatVersion` says to this app: older (or none: 1), this app's, newer, or not a format at all */
export type FormatState =
  | { kind: 'older' | 'current'; version: number }
  | { kind: 'newer'; version: number }
  | { kind: 'unknown'; value: unknown }

export function formatState(value: unknown): FormatState {
  if (value === undefined || value === null) return { kind: 'older', version: 1 }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) return { kind: 'unknown', value }
  if (value > FORMAT_VERSION) return { kind: 'newer', version: value }
  return { kind: value === FORMAT_VERSION ? 'current' : 'older', version: value }
}

/** A file this app may not write over: of a newer format, or of one it cannot read (what it does not know would be lost) */
export const isReadOnlyFormat = (value: unknown): boolean => {
  const k = formatState(value).kind
  return k === 'newer' || k === 'unknown'
}

/** projectFileContent refused: the project came from a file of a newer or an unreadable format (decision 0170) */
export class ReadOnlyFormatError extends Error {
  readonly value: unknown
  constructor(value: unknown) {
    super(`abrichten:newer-format ${JSON.stringify(value)}`)
    this.name = 'ReadOnlyFormatError'
    this.value = value
  }
}

/**
 * The file content of a project: the one serialisation, used by the window's save and by scripts/edit-project.mjs. It
 * names the format first (FORMAT_VERSION). A project that still carries a `formatVersion` of its own came from a newer
 * or an unreadable format and is never written (ReadOnlyFormatError): what this app does not know would be changed or lost.
 * An object's `translations` are written as the last of its fields, where loading puts them (decision 0418), whatever
 * field an edit added after them: so a saved file loads and saves again byte for byte (decision 0453).
 */
export function projectFileContent(project: object): string {
  const version = (project as { formatVersion?: unknown }).formatVersion
  if (version !== undefined && version !== null && isReadOnlyFormat(version)) throw new ReadOnlyFormatError(version)
  // the format first; a formatVersion of the project's own (an older one) is replaced in its place
  const { formatVersion: _own, ...rest } = project as { formatVersion?: unknown }
  return JSON.stringify({ formatVersion: FORMAT_VERSION, ...rest },
    (_key, value: unknown) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? translationsLast(value) : value), 2)
}

/** An object with its translations as the last of its fields, as a file holds them (decisions 0418, 0453) */
export function translationsLast<T extends object>(owner: T): T {
  const keys = Object.keys(owner)
  if ((owner as { translations?: unknown }).translations === undefined || keys[keys.length - 1] === 'translations') return owner
  const { translations, ...rest } = owner as T & { translations?: unknown }
  return { ...rest, translations } as T
}
