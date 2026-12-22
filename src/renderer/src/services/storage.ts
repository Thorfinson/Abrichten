import Dexie, { type Table } from 'dexie'
import type { Project } from '../types/furniture'
import type { FileRevision } from '../../../shared/projectFile'
import { IS_WEB_PAGE } from './webPage'

/**
 * `unsaved`: the auto-save differs from the last file save; `saved` is that version (if any).
 * `binding`: the file the saved version is (path, resolved target, content hash), null when none;
 * missing in entries of older builds, which did not record it. `at`: when the entry was written (ISO), missing in
 * entries of builds before decision 0470.
 */
interface AutoSaveEntry { key: string; data: Project; unsaved?: boolean; saved?: Project | null; binding?: FileRevision | null; at?: string }

class AbrichtenDB extends Dexie {
  projects!: Table<AutoSaveEntry, string>

  constructor() {
    super('abrichten-db')
    this.version(1).stores({
      projects: 'key'
    })
  }
}

/**
 * The web page keeps nothing (services/webPage.ts, decision 0240): there the database is never opened. Every read
 * below finds nothing, every write is left out, and saveProjectToDB says so.
 */
const db = IS_WEB_PAGE ? null : new AbrichtenDB()

const CURRENT_KEY = 'current'
/** Auto-saves set aside — unreadable at a start, or started without (decision 0470) — are kept under "unreadable-<ISO time>" in the same table. */
const BACKUP_PREFIX = 'unreadable-'

/** Set when the user discards changes on close: a pending auto-save must not undo that. */
let frozen = false

/**
 * Writes one entry over the one before; whole, or not at all. With the database open, all of it happens in the turn of
 * the call: the entry is copied, handed over and committed, so a write begun while the page goes away (`pagehide`) is
 * finished without the page. Dexie's own put commits only after its request has answered, which a page that is gone
 * does not hear.
 */
async function put(database: AbrichtenDB, entry: AutoSaveEntry): Promise<void> {
  if (!database.isOpen()) await database.open()
  const tx = database.backendDB().transaction('projects', 'readwrite')
  tx.objectStore('projects').put(entry)
  tx.commit()
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('aborted'))
  })
}

/**
 * Save a project to IndexedDB (auto-save, crash recovery). `saved` is the version
 * last written to a file (null = never saved), so a restore knows what is unsaved,
 * and `binding` the file that is, so the next start knows it again.
 * When it was stored (ISO); null when nothing was (the web page, or after "discard" on close),
 * so nothing says "auto-saved" then. Called by services/autoSave.ts only, which knows what the copy holds.
 */
export async function saveProjectToDB(project: Project, saved: Project | null, binding: FileRevision | null): Promise<string | null> {
  if (frozen || !db) return null
  const unsaved = project !== saved
  const at = new Date().toISOString()
  await put(db, { key: CURRENT_KEY, data: project, unsaved, saved: unsaved ? saved : undefined, binding, at })
  return at
}

/**
 * Load the auto-saved project from IndexedDB, with whether it holds unsaved changes,
 * the last saved version, the file that version is and when it was written. Entries from older versions count
 * as saved, their `binding` is undefined (not recorded), not null (no file), and so is their time.
 */
export async function loadProjectFromDB(): Promise<{ project: Project; unsaved: boolean; saved: Project | null; binding: FileRevision | null | undefined; at: string | undefined } | null> {
  const entry = await db?.projects.get(CURRENT_KEY)
  if (!entry) return null
  return { project: entry.data, unsaved: entry.unsaved === true, saved: entry.saved ?? null, binding: 'binding' in entry ? entry.binding ?? null : undefined, at: entry.at }
}

/**
 * "Discard changes" on close: the auto-save goes back to the last saved version
 * (or is cleared when there never was one), and no later auto-save may overwrite it.
 */
export async function discardAutoSave(saved: Project | null, binding: FileRevision | null): Promise<void> {
  frozen = true
  if (!db) return
  if (saved) await put(db, { key: CURRENT_KEY, data: saved, unsaved: false, binding, at: new Date().toISOString() })
  else await db.projects.delete(CURRENT_KEY)
}

/**
 * Move the auto-save to a backup key when it no longer loads, or when a person starts without it, so the next
 * auto-save cannot overwrite it. Returns the backup key (null if there was none).
 */
export async function backupAutoSave(): Promise<string | null> {
  if (!db) return null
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
 * The auto-saves set aside (backupAutoSave), newest first: their key, when they were set aside, and the
 * project as it was (E14: nothing in the app gave them back). The data is as it was stored, unchecked.
 */
export async function setAsideAutoSaves(): Promise<{ key: string; at: string; data: unknown }[]> {
  if (!db) return []
  const entries = await db.projects.where('key').startsWith(BACKUP_PREFIX).toArray()
  return entries.map((e) => ({ key: e.key, at: e.key.slice(BACKUP_PREFIX.length), data: e.data as unknown })).sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * Clear the auto-saved project.
 */
export async function clearAutoSave(): Promise<void> {
  await db?.projects.delete(CURRENT_KEY)
}
