import Dexie, { type Table } from 'dexie'
import type { Project } from '../types/furniture'
import type { FileRevision } from '../../../shared/projectFile'

/**
 * `unsaved`: the auto-save differs from the last file save; `saved` is that version (if any).
 * `binding`: the file the saved version is (path, resolved target, content hash), null when none;
 * missing in entries of older builds, which did not record it.
 */
interface AutoSaveEntry { key: string; data: Project; unsaved?: boolean; saved?: Project | null; binding?: FileRevision | null }

class AbrichtenDB extends Dexie {
  projects!: Table<AutoSaveEntry, string>

  constructor() {
    super('abrichten-db')
    this.version(1).stores({
      projects: 'key'
    })
  }
}

const db = new AbrichtenDB()

const CURRENT_KEY = 'current'
/** Unreadable auto-saves are kept under "unreadable-<ISO time>" in the same table. */
const BACKUP_PREFIX = 'unreadable-'

/** Set when the user discards changes on close: a pending auto-save must not undo that. */
let frozen = false

/** The file the app holds now; services/projectFile.ts registers it, so every write of the entry records it. */
let bindingNow: () => FileRevision | null = () => null

export function setAutoSaveBinding(source: () => FileRevision | null): void {
  bindingNow = source
}

/**
 * Save a project to IndexedDB (auto-save, crash recovery). `saved` is the version
 * last written to a file (null = never saved), so a restore knows what is unsaved,
 * and the entry records which file that is, so the next start knows it again.
 */
export async function saveProjectToDB(project: Project, saved: Project | null = project): Promise<void> {
  if (frozen) return
  const unsaved = project !== saved
  await db.projects.put({ key: CURRENT_KEY, data: project, unsaved, saved: unsaved ? saved : undefined, binding: bindingNow() })
}

/**
 * Load the auto-saved project from IndexedDB, with whether it holds unsaved changes,
 * the last saved version and the file that version is. Entries from older versions count
 * as saved, and their `binding` is undefined (not recorded), not null (no file).
 */
export async function loadProjectFromDB(): Promise<{ project: Project; unsaved: boolean; saved: Project | null; binding: FileRevision | null | undefined } | null> {
  const entry = await db.projects.get(CURRENT_KEY)
  if (!entry) return null
  return { project: entry.data, unsaved: entry.unsaved === true, saved: entry.saved ?? null, binding: 'binding' in entry ? entry.binding ?? null : undefined }
}

/**
 * "Discard changes" on close: the auto-save goes back to the last saved version
 * (or is cleared when there never was one), and no later auto-save may overwrite it.
 */
export async function discardAutoSave(saved: Project | null): Promise<void> {
  frozen = true
  if (saved) await db.projects.put({ key: CURRENT_KEY, data: saved, unsaved: false, binding: bindingNow() })
  else await db.projects.delete(CURRENT_KEY)
}

/**
 * Move the auto-save to a backup key when it no longer loads, so the next
 * auto-save cannot overwrite it. Returns the backup key (null if there was none).
 */
export async function backupAutoSave(): Promise<string | null> {
  const key = BACKUP_PREFIX + new Date().toISOString()
  return db.transaction('rw', db.projects, async () => {
    const entry = await db.projects.get(CURRENT_KEY)
    if (!entry) return null
    await db.projects.put({ key, data: entry.data })
    await db.projects.delete(CURRENT_KEY)
    return key
  })
}

/**
 * The auto-saves set aside as unreadable (backupAutoSave), newest first: their key, when they were set aside, and the
 * project as it was (E14: nothing in the app gave them back). The data is as it was stored, unchecked.
 */
export async function setAsideAutoSaves(): Promise<{ key: string; at: string; data: unknown }[]> {
  const entries = await db.projects.where('key').startsWith(BACKUP_PREFIX).toArray()
  return entries.map((e) => ({ key: e.key, at: e.key.slice(BACKUP_PREFIX.length), data: e.data as unknown })).sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * Clear the auto-saved project.
 */
export async function clearAutoSave(): Promise<void> {
  await db.projects.delete(CURRENT_KEY)
}
