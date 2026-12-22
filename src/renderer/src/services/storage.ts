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
/**
 * The copy as it was before the window broke with the project now under "current" (decision 0470): the last state the
 * window could still show. There only for as long as the window has shown nothing newer (LastCopy).
 */
const BEFORE_KEY = 'before-fault'
/** Auto-saves set aside — unreadable at a start, or started without (decision 0470) — are kept under "unreadable-<ISO time>" in the same table. */
const BACKUP_PREFIX = 'unreadable-'

/** Set when the copy was put back by hand (discarded on close, the state before a fault): no auto-save may undo that. */
let frozen = false

/**
 * What a write does with the copy it replaces: 'keep' puts it beside as the state before the fault, 'drop' ends the
 * one kept there (the window has shown something newer), 'leave' touches neither. services/autoSave.ts knows which.
 */
export type LastCopy = 'keep' | 'drop' | 'leave'

/**
 * Writes one entry over the one before; whole, or not at all.
 *  - With the database open, the entry is copied, handed over and committed in the turn of the call (but for 'keep',
 *    which reads first). So a write begun while the page goes away (`pagehide`) mostly still arrives. That is a try,
 *    no promise: a browser fetches a large project from the page afterwards, and one that is gone cannot give it. Who
 *    ends the page itself waits for the write (components/ErrorBoundary.tsx, the question before leaving).
 *  - 'strict': complete means on the disk, not only handed to the system, or a power cut could take a copy the status
 *    bar has named. The browser's default does not wait for that; the window's thread is held no longer by it.
 */
async function put(database: AbrichtenDB, entry: AutoSaveEntry, last: LastCopy): Promise<void> {
  if (!database.isOpen()) await database.open()
  const tx = database.backendDB().transaction('projects', 'readwrite', { durability: 'strict' })
  const entries = tx.objectStore('projects')
  let failed: unknown = null
  const written = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(failed ?? tx.error ?? new Error('aborted'))
  })
  const write = (before?: AutoSaveEntry): void => {
    try {
      if (before) entries.put({ ...before, key: BEFORE_KEY })
      if (last === 'drop') entries.delete(BEFORE_KEY)
      entries.put(entry)
      tx.commit()
    } catch (err) {
      failed = err
      tx.abort()
    }
  }
  if (last === 'keep') {
    const before = entries.get(CURRENT_KEY)
    before.onsuccess = () => write(before.result)
  } else {
    write()
  }
  await written
}

/**
 * Save a project to IndexedDB (auto-save, crash recovery). `saved` is the version
 * last written to a file (null = never saved), so a restore knows what is unsaved,
 * and `binding` the file that is, so the next start knows it again.
 * When it was stored (ISO); null when nothing was (the web page, or after "discard" on close),
 * so nothing says "auto-saved" then. Called by services/autoSave.ts only, which knows what the copy holds and what
 * becomes of the one before (`last`).
 */
export async function saveProjectToDB(project: Project, saved: Project | null, binding: FileRevision | null, last: LastCopy): Promise<string | null> {
  if (frozen || !db) return null
  const unsaved = project !== saved
  const at = new Date().toISOString()
  await put(db, { key: CURRENT_KEY, data: project, unsaved, saved: unsaved ? saved : undefined, binding, at }, last)
  return at
}

/**
 * Load the auto-saved project from IndexedDB, with whether it holds unsaved changes,
 * the last saved version, the file that version is and when it was written. Entries from older versions count
 * as saved, their `binding` is undefined (not recorded), not null (no file), and so is their time.
 * `before`: the copy from before the window broke with this one, when there is one: the project's name and its time.
 */
export async function loadProjectFromDB(): Promise<{ project: Project; unsaved: boolean; saved: Project | null; binding: FileRevision | null | undefined; at: string | undefined; before: { name: string; at: string } | null } | null> {
  const [entry, before] = (await db?.projects.bulkGet([CURRENT_KEY, BEFORE_KEY])) ?? []
  if (!entry) return null
  return {
    project: entry.data, unsaved: entry.unsaved === true, saved: entry.saved ?? null, binding: 'binding' in entry ? entry.binding ?? null : undefined, at: entry.at,
    // text-ok: the name as written, for the crash screen, which reads no more of a project than it must
    before: before?.at ? { name: String(before.data.name), at: before.at } : null
  }
}

/**
 * "Discard changes" on close: the auto-save goes back to the last saved version
 * (or is cleared when there never was one), and no later auto-save may overwrite it.
 */
export async function discardAutoSave(saved: Project | null, binding: FileRevision | null): Promise<void> {
  frozen = true
  if (!db) return
  if (saved) await put(db, { key: CURRENT_KEY, data: saved, unsaved: false, binding, at: new Date().toISOString() }, 'drop')
  else await db.projects.bulkDelete([CURRENT_KEY, BEFORE_KEY])
}

/**
 * Move the auto-save to a backup key when it no longer loads, or when a person starts without it, so the next
 * auto-save cannot overwrite it; one from before a fault goes with it, under its own time. Returns the backup key
 * (null if there was none).
 */
export async function backupAutoSave(): Promise<string | null> {
  if (!db) return null
  const key = BACKUP_PREFIX + new Date().toISOString()
  return db.transaction('rw', db.projects, async () => {
    const [entry, before] = await db.projects.bulkGet([CURRENT_KEY, BEFORE_KEY])
    if (!entry) return null
    await db.projects.put({ key, data: entry.data })
    if (before?.at) await db.projects.put({ key: BACKUP_PREFIX + before.at, data: before.data })
    await db.projects.bulkDelete([CURRENT_KEY, BEFORE_KEY])
    return key
  })
}

/**
 * "Stand von davor öffnen" on the crash screen (decision 0470): the copy from before the fault is the auto-save again,
 * whole, with its saved version and its file, and the one that breaks the window is set aside. The page is reloaded
 * then, and until it is, no auto-save writes the window's project over it. False: there is none, and nothing changed.
 */
export async function putBackStateBefore(): Promise<boolean> {
  if (!db) return false
  frozen = true
  try {
    frozen = await db.transaction('rw', db.projects, async () => {
      const [entry, before] = await db.projects.bulkGet([CURRENT_KEY, BEFORE_KEY])
      if (!before) return false
      if (entry) await db.projects.put({ key: BACKUP_PREFIX + new Date().toISOString(), data: entry.data })
      await db.projects.put({ ...before, key: CURRENT_KEY })
      await db.projects.delete(BEFORE_KEY)
      return true
    })
  } catch (err) {
    frozen = false
    throw err
  }
  return frozen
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
