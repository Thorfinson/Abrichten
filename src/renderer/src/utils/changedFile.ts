import type { Project } from '../types/furniture'
import { validateProject } from './validateProject'

/** Sanity cap for project files; a real project is well under 1 MB. */
export const MAX_FILE_CHARS = 50_000_000

/** The file a project was opened from or saved to, and which project that was. */
export interface ProjectFileRef {
  path: string
  projectId: string
}

/**
 * The file of the project now in the app, or null. A file counts only for the project it was
 * opened or saved with: after New, a template or an AI import the project has another id, and
 * ⌘S must not suggest overwriting the old file.
 */
export function currentFileOf(ref: ProjectFileRef | null, project: { id: string }): string | null {
  return ref && ref.projectId === project.id ? ref.path : null
}

/** Window title: the file name (or the project name while there is no file), a bullet while unsaved, then the app. */
export const windowTitle = (label: string, dirty: boolean): string => `${label}${dirty ? ' •' : ''} — Abrichten`

/** The last opened or saved project file, changed outside the app: the startup question. */
export interface ChangedProjectFile {
  path: string
  /** Last modification time of the file (ms since 1970) */
  modifiedAt: number
  /** The file's project, validated, ready to load */
  project: Project
  /** The file as read, before the check: loading it reports what the check changes (utils/loadChanges) */
  raw?: unknown
}

export type ChangedFileCheck =
  /** Same project as the one restored from the auto-save: ask whether to load the file */
  | { kind: 'ask'; project: Project; raw: unknown }
  /** The file holds another project (e.g. after "New"): nothing to ask */
  | { kind: 'otherProject' }
  /** The file does not load: keep the app's state and say why */
  | { kind: 'invalid'; reason: string }

/**
 * What to do at startup with a project file that changed outside the app.
 * The question only comes for the project the app restored (same project id),
 * so a new project is never swapped for the last file by mistake.
 */
export function checkChangedFile(currentProjectId: string, content: string): ChangedFileCheck {
  try {
    if (content.length > MAX_FILE_CHARS) throw new Error('file too large')
    const raw = JSON.parse(content)
    const project = validateProject(structuredClone(raw))
    return project.id === currentProjectId ? { kind: 'ask', project, raw } : { kind: 'otherProject' }
  } catch (err) {
    return { kind: 'invalid', reason: err instanceof Error ? err.message : String(err) }
  }
}

/** "Musterküche.abrichten.json" from a full path (macOS or Windows). */
export const fileNameOf = (path: string): string => path.split(/[\\/]/).pop() || path

/** The folder part of a full path, without the file name. */
export const folderOf = (path: string): string => {
  const name = fileNameOf(path)
  return path.length > name.length ? path.slice(0, path.length - name.length - 1) : ''
}

/**
 * A file name made from a project name, for the save and export dialogs:
 * a slash would make "/Regal" a path in the root folder and "Regal 60/80" a folder "Regal 60". Slashes become
 * "-", control characters go, and a leading dot or dash (a hidden file) is dropped.
 */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[/\\]+/g, '-').replace(/^[-.\s]+/, '').trim()
  // nothing was left before the extension ("-" or "" as project name): the extension keeps a name in
  // front of it, not "abrichten.json"
  const ext = /\.abrichten\.json$|\.[a-z0-9]+$/i.exec(name.trim())?.[0] ?? ''
  if (ext && s === ext.slice(1)) return `Projekt${ext}`
  return s || 'Projekt'
}

/**
 * Marks the refusal to write (src/main/safeWrite.ts ReadOnlyFileError):
 * "abrichten:read-only <path>" for the file, "…-folder" for its folder, "…-volume" for a disk that is
 * mounted read-only. Main puts it into the error; here it becomes a sentence. Both copies are checked to
 * be equal (tests/unit/save-file.test.mjs).
 */
export const READ_ONLY_MARK = 'abrichten:read-only'
/** The file is held by another program, also after waiting (src/main/safeWrite.ts FileInUseError) */
export const IN_USE_MARK = 'abrichten:in-use'
/** The folder lets the app create no file next to the target (src/main/safeWrite.ts NoNewFilesError) */
export const NO_NEW_FILES_MARK = 'abrichten:no-new-files'
/** The temporary file that could not be removed (src/main/safeWrite.ts LEFT_BEHIND_MARK) */
export const LEFT_BEHIND_MARK = 'abrichten:left-behind'

const REFUSAL_KEY = {
  [READ_ONLY_MARK]: 'func.fileReadOnly',
  [`${READ_ONLY_MARK}-folder`]: 'func.folderReadOnly',
  [`${READ_ONLY_MARK}-volume`]: 'func.volumeReadOnly',
  [IN_USE_MARK]: 'func.fileInUse',
  [NO_NEW_FILES_MARK]: 'func.folderNoNewFiles'
} as const
type RefusalKey = (typeof REFUSAL_KEY)[keyof typeof REFUSAL_KEY]

const REFUSAL = new RegExp(`(${READ_ONLY_MARK}(?:-folder|-volume)?|${IN_USE_MARK}|${NO_NEW_FILES_MARK}) ([^\\n]+)`)
const LEFT_BEHIND = new RegExp(`\\n${LEFT_BEHIND_MARK} ([^\\n]+)`)

/**
 * What main refused to write, as the sentence to say and its file and folder name, or null for any other
 * failure. `leftBehind`: the name of a temporary file that could not be removed, if any.
 */
export function refusalOf(err: unknown): { key: RefusalKey; name: string; folder: string; leftBehind?: string } | null {
  const msg = String(err instanceof Error ? err.message : err)
  const m = REFUSAL.exec(msg)
  if (!m) return null
  const left = LEFT_BEHIND.exec(msg)?.[1]
  return {
    key: REFUSAL_KEY[m[1] as keyof typeof REFUSAL_KEY],
    name: fileNameOf(m[2]),
    folder: fileNameOf(folderOf(m[2])) || '/',
    ...(left ? { leftBehind: fileNameOf(left) } : {})
  }
}

/** The reason of a failed main-process call, without Electron's "Error invoking remote method 'x': Error: " */
export const ipcErrorReason = (err: unknown): string =>
  String(err instanceof Error ? err.message : err)
    .replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')
    .replace(LEFT_BEHIND, '')
