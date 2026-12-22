import type { Project } from '../types/furniture'
import type { FileRevision } from '../../../shared/projectFile'
import { validateProject } from './validateProject'
import { describeDifferences, describeLoadChanges, formatLoadChange, type LoadChange } from './loadChanges'

/** Sanity cap for project files; a real project is well under 1 MB. */
export const MAX_FILE_CHARS = 50_000_000

/**
 * The file the project in the app was opened from or saved to: its path, the file it resolves to and the
 * hash of the version the app's saved state is (src/shared/projectFile.ts). Identity is path and content,
 * not the project id, which copies share. Loading anything else (New, the sample) drops it
 * (services/projectFile.ts).
 */
export type ProjectFileRef = FileRevision

/** The file of the project now in the app, or null. */
export function currentFileOf(ref: ProjectFileRef | null): string | null {
  return ref ? ref.path : null
}

/**
 * Window title: the file name (or the project name while there is no file), a bullet while unsaved, a state in
 * brackets when there is one ("nur lesen" for a file of a newer format, decision 0170), the folder of the file (so a
 * working file and a copy can be told apart), then the app.
 */
export const windowTitle = (label: string, dirty: boolean, folder = '', state = ''): string =>
  `${label}${dirty ? ' •' : ''}${state ? ` (${state})` : ''}${folder ? ` — ${folder}` : ''} — Abrichten`

/** The held file, changed outside the app: the question (components/onboarding/ChangedFileDialog). */
export interface ChangedProjectFile {
  path: string
  /** The revision the question is about: every answer is bound to it (src/main/lastFile.ts) */
  token: string
  hash: string
  /** Last modification time of the file (ms since 1970) */
  modifiedAt: number
  /** The file's project, validated, ready to load */
  project: Project
  /** The file as read, before the check: loading it reports what the check changes (utils/loadChanges) */
  raw?: unknown
  /** Asked at startup (the app shows its auto-save), not while running */
  startup?: boolean
  /** Not changed outside: the app itself last wrote or read this version, after the auto-save it shows (decision 0470).
   *  Only then may the question say "newer"; else the app knows no more than that the file differs (E22) */
  newer?: boolean
}

/**
 * A load-report entry that changes what the file holds: an entry removed, a value changed, an id given
 * twice. Entries that only say something (a field kept as it is) are no repair.
 */
export const isRepair = (c: LoadChange): boolean => c.kind === 'removed' || c.kind === 'changed' || c.kind === 'duplicate'

export type FileContentCheck =
  /** Loads; `repairs` is what loading would change in it (empty for a file the app wrote) */
  | { kind: 'ok'; project: Project; raw: unknown; repairs: LoadChange[] }
  /** Does not load (not JSON, not a project, too large): the reason */
  | { kind: 'invalid'; reason: string }

/** What a project file's content would load as, without loading it. */
export function checkFileContent(content: string): FileContentCheck {
  try {
    if (content.length > MAX_FILE_CHARS) throw new Error('file too large')
    const raw = JSON.parse(content)
    const project = validateProject(structuredClone(raw))
    return { kind: 'ok', project, raw, repairs: describeLoadChanges(raw, project).filter(isRepair) }
  } catch (err) {
    return { kind: 'invalid', reason: err instanceof Error ? err.message : String(err) }
  }
}

export type ChangedFileCheck =
  /** Same project id as the one restored from the auto-save */
  | { kind: 'ask'; project: Project; raw: unknown }
  /** The file holds another project (e.g. after "New") */
  | { kind: 'otherProject' }
  /** The file does not load: the reason */
  | { kind: 'invalid'; reason: string }

/**
 * The file last held, for an auto-save of an older build, which recorded no file: the older build tied
 * the file to the project by its id, so such an entry counts as that file's only when the file holds
 * the same project id (services/projectFile.ts reconnect). Everything else goes by path and content.
 */
export function checkChangedFile(currentProjectId: string, content: string): ChangedFileCheck {
  const check = checkFileContent(content)
  if (check.kind === 'invalid') return check
  return check.project.id === currentProjectId ? { kind: 'ask', project: check.project, raw: check.raw } : { kind: 'otherProject' }
}

/**
 * "Vergleichen" in the question: the two versions in the words of the load report (utils/loadChanges
 * describeDifferences: entries by id, as both versions may add, remove or reorder them).
 * `byLoading`: what loading the file changes or removes in the app's state; `byKeeping`: what keeping the
 * app's state would remove of the file's (at the next save). The time of the last change is left out.
 */
export function compareProjects(mine: Project, file: Project, lang: string): { byLoading: string[]; byKeeping: string[] } {
  const strip = (p: Project): Omit<Project, 'updatedAt'> => {
    const { updatedAt: _ignored, ...rest } = p
    return rest
  }
  const a = strip(mine)
  const b = strip(file)
  return {
    byLoading: describeDifferences(a, b).map((c) => formatLoadChange(c, lang)),
    byKeeping: describeDifferences(b, a).filter((c) => c.kind === 'removed').map((c) => formatLoadChange(c, lang))
  }
}

/** "Musterregal.abrichten.json" from a full path (macOS or Windows). */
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
 * The name also holds on Windows (E4): the characters : * ? " < > | become "-", dots and spaces at the end
 * of the name go (Windows drops them, before the extension too), and a device name (CON, PRN, AUX, NUL,
 * COM1–9, LPT1–9), which Windows reserves with any extension, gets a "_".
 */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[/\\:*?"<>|]+/g, '-').replace(/^[-.\s]+/, '').trim()
  // nothing was left before the extension ("-" or "" as project name): the extension keeps a name in
  // front of it, not "abrichten.json"
  const ext = /\.abrichten\.json$|\.[a-z0-9]+$/i.exec(name.trim())?.[0] ?? ''
  if (ext && s === ext.slice(1)) return `Projekt${ext}`
  const kept = s || 'Projekt'
  const hasExt = ext !== '' && kept.length > ext.length && kept.toLowerCase().endsWith(ext.toLowerCase())
  let stem = (hasExt ? kept.slice(0, -ext.length) : kept).replace(/[.\s]+$/, '') || 'Projekt'
  // reserved also before a further dot ("NUL.backup.csv")
  stem = stem.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_')
  return hasExt ? stem + kept.slice(-ext.length) : stem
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
/** The file's own access rights refuse the app (src/main/safeWrite.ts ProtectedFileError, E37) */
export const PROTECTED_MARK = 'abrichten:protected'

const REFUSAL_KEY = {
  [READ_ONLY_MARK]: 'func.fileReadOnly',
  [`${READ_ONLY_MARK}-folder`]: 'func.folderReadOnly',
  [`${READ_ONLY_MARK}-volume`]: 'func.volumeReadOnly',
  [IN_USE_MARK]: 'func.fileInUse',
  [NO_NEW_FILES_MARK]: 'func.folderNoNewFiles',
  [PROTECTED_MARK]: 'func.fileProtected'
} as const
type RefusalKey = (typeof REFUSAL_KEY)[keyof typeof REFUSAL_KEY]

const REFUSAL = new RegExp(`(${READ_ONLY_MARK}(?:-folder|-volume)?|${IN_USE_MARK}|${NO_NEW_FILES_MARK}|${PROTECTED_MARK}) ([^\\n]+)`)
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

/**
 * A guarded write or an answer refused because of the file (src/main/safeWrite.ts ProjectFileConflict):
 * 'changed' (not the version the app read, or no longer the one the question showed), 'busy' (another
 * writer holds the claim), 'readback' (what was written could not be read back). Else null.
 */
export function conflictOf(err: unknown): { reason: 'changed' | 'busy' | 'readback'; name: string } | null {
  const m = /abrichten:project-file-(changed|busy|readback) ?([^\n]*)/.exec(String(err instanceof Error ? err.message : err))
  return m ? { reason: m[1] as 'changed' | 'busy' | 'readback', name: fileNameOf(m[2]) } : null
}

/** An export that would have replaced the open project file (src/main/index.ts) */
export const isExportOverProject = (err: unknown): boolean =>
  /abrichten:export-over-project /.test(String(err instanceof Error ? err.message : err))

/** The reason of a failed main-process call, without Electron's "Error invoking remote method 'x': Error: " */
export const ipcErrorReason = (err: unknown): string =>
  String(err instanceof Error ? err.message : err)
    .replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')
    .replace(LEFT_BEHIND, '')
