import { mkdir, readdir, readFile, unlink } from 'fs/promises'
import { unlinkSync } from 'fs'
import { hostname } from 'os'
import { join } from 'path'
import { safeWriteFile } from './safeWrite'
import type { AppStateReport, AppStateRecord, FileRevision } from '../shared/projectFile'

/*
 * What the running app holds, for outside tools (decision 0171): a small JSON file per running app in its data folder,
 * `<userData>/app-state/<process id>.json`, with the file the window holds (path, resolved target, the hash of the
 * version its saved state is), whether the window has unsaved changes, when it last saved, and whether the project is
 * read only (a newer file format). Scripts read it before they edit (scripts/lib/appState.mjs, scripts/edit-project.mjs).
 *  - Written whole and atomically (safeWriteFile) on every change, so a reader never sees half a file.
 *  - Removed when the app quits; one left by a crash names a process that is gone, which readers skip.
 *  - `unsaved` is null until the window has said it: a reader then knows nothing and must not assume "saved".
 */

/** The folder of the state files inside the app's data folder */
export const APP_STATE_FOLDER = 'app-state'

export interface AppStateOptions {
  version: string
  pid?: number
  host?: string
  now?: () => Date
}

export class AppState {
  readonly path: string
  private readonly dir: string
  private readonly now: () => Date
  private record: AppStateRecord
  private queue: Promise<void> = Promise.resolve()
  private removed = false

  /** `userData`: the app's data folder (app.getPath('userData')) */
  constructor(userData: string, options: AppStateOptions) {
    this.dir = join(userData, APP_STATE_FOLDER)
    const pid = options.pid ?? process.pid
    this.path = join(this.dir, `${pid}.json`)
    this.now = options.now ?? (() => new Date())
    const at = this.now().toISOString()
    this.record = {
      app: 'abrichten', stateFormat: 1, version: options.version, pid, host: options.host ?? hostname(),
      startedAt: at, updatedAt: at, file: null, unsaved: null, lastSave: null, readOnly: false
    }
  }

  /** What is written now */
  get current(): AppStateRecord {
    return structuredClone(this.record)
  }

  /** The app has started: the file is written once, holding nothing yet */
  announce(): Promise<void> {
    return this.update({})
  }

  /** The file the window holds now (src/main/lastFile.ts onHeld), or none */
  setFile(revision: FileRevision | null): Promise<void> {
    const file = revision ? { path: revision.path, target: revision.target, hash: revision.hash } : null
    if (JSON.stringify(file) === JSON.stringify(this.record.file)) return this.queue
    return this.update({ file })
  }

  /** What the window says about its project (ipc app:state): unsaved, its last save, read only */
  report(state: AppStateReport): Promise<void> {
    const unsaved = typeof state.unsaved === 'boolean' ? state.unsaved : null
    const lastSave = typeof state.lastSave === 'string' && Number.isFinite(Date.parse(state.lastSave)) ? state.lastSave : this.record.lastSave
    return this.update({ unsaved, lastSave, readOnly: state.readOnly === true })
  }

  /** The app quits: the file goes, at once (no await is left at quit) */
  removeNow(): void {
    this.removed = true
    try { unlinkSync(this.path) } catch { /* never written, or gone */ }
  }

  /** Files of apps that are gone (a crash): their process does not run any more on this computer */
  async removeStale(alive: (pid: number) => boolean = isAlive): Promise<number> {
    let names: string[]
    try { names = await readdir(this.dir) } catch { return 0 }
    let n = 0
    for (const name of names) {
      const m = /^(\d+)\.json$/.exec(name)
      if (!m || Number(m[1]) === this.record.pid) continue
      try {
        const r = JSON.parse(await readFile(join(this.dir, name), 'utf-8')) as Partial<AppStateRecord>
        if (r.host !== this.record.host || alive(Number(m[1]))) continue
      } catch { /* unreadable: left as it is */ continue }
      await unlink(join(this.dir, name)).then(() => { n++ }, () => {})
    }
    return n
  }

  private update(change: Partial<AppStateRecord>): Promise<void> {
    this.record = { ...this.record, ...change, updatedAt: this.now().toISOString() }
    const snapshot = JSON.stringify(this.record, null, 2)
    this.queue = this.queue.then(async () => {
      if (this.removed) return
      try {
        await mkdir(this.dir, { recursive: true })
        await safeWriteFile(this.path, snapshot)
      } catch (err) {
        // outside tools then do not learn the state; the app itself is not affected
        console.error('Writing the app state failed:', err)
      }
    })
    return this.queue
  }
}

/** Whether a process runs (on this computer) */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}
