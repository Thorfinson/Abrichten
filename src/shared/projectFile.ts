/*
 * What the main process, the preload and the renderer share about the project file, and the one
 * function that turns a project into file content. Both tsconfigs include this folder, so nothing here
 * may use Node or the DOM. The rules: docs/decisions/0018 (guarded writes) and 0019 (the open file).
 */
import type { DesignAPI } from './designFile'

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

/**
 * The bridge src/preload/index.ts exposes as window.electronAPI. The renderer never names a path to read
 * or to bind: paths come from the native dialogs or from the main process's memory, and the renderer
 * refers to them by token. The design module's entries file beside the project file: DesignAPI
 * (src/shared/designFile.ts).
 */
export interface ElectronAPI extends DesignAPI {
  /** Save dialog, then the guarded write; the main process then holds the written revision. null: cancelled */
  fileSave: (data: string, defaultName: string) => Promise<SaveResult | null>
  /** Open dialog and the chosen file as read. Nothing is held until acceptFile */
  fileOpen: () => Promise<FileObservation | null>
  /** Save dialog for exports (CSV, DXF, …); the file filter follows defaultName's extension */
  fileExport: (content: string, defaultName: string) => Promise<string | null>
  /** Startup: the remembered file and what it holds now */
  restoreFile: () => Promise<RestoreResult>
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
  /** A command from the macOS menu (File › Save, Edit › Undo/Redo, src/main/appMenu.ts); returns the unsubscribe */
  onMenuCommand: (handler: (command: 'save' | 'undo' | 'redo' | 'selectAll') => void) => () => void
}

/** The file content of a project: the one serialisation, used by the window's save and by scripts/edit-project.mjs */
export function projectFileContent(project: object): string {
  return JSON.stringify(project, null, 2)
}
