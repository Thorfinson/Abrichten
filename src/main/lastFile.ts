import { randomUUID } from 'crypto'
import { watch, type FSWatcher } from 'fs'
import { mkdir, readFile, stat } from 'fs/promises'
import { basename, dirname, join } from 'path'
import { contentHash, ProjectFileConflict, safeWriteFile, writeTarget } from './safeWrite'
import type { FileObservation, FileRevision, RestoreResult } from '../shared/projectFile'

export { contentHash } from './safeWrite'

/*
 * The project file the window holds, and the one it held last (remembered across restarts in a small
 * JSON file in the app's data folder). Decision 0019:
 *  - A file is its path, the file that path resolves to, and its content hash; never the project id.
 *  - Only the main process names paths: they come from the native dialogs or from this memory. The
 *    renderer gets a token for each revision it is shown, and every answer it gives (load, keep) is
 *    refused once the file holds something else.
 *  - While a file is held, its folder is watched (an atomic replace gives the file a new identity, a
 *    watch on the file itself would lose it), with a timer as fallback for folders that send no events
 *    (sync and network folders); window focus checks too (src/main/index.ts). Each only notifies; the
 *    renderer then asks for the check, which compares content hashes, so a touch is no change.
 *  - One operation at a time (serial): a check never runs between the app's own write and the binding
 *    that follows it, so the app's own save is never reported as an outside change.
 */

/** The renderer's cap is 50,000,000 characters (utils/changedFile.ts MAX_FILE_CHARS); no real project comes near */
const MAX_FILE_BYTES = 50_000_000
/** Offered revisions kept for an answer (open, the startup question, a change while running) */
const MAX_OFFERS = 16

/** What is remembered on disk: the file last held and the hash it had. `acknowledged`: a newer version
 *  the user chose to keep the app's state over (keepFile), which the next save may replace. */
interface Memo {
  path: string
  hash: string
  target?: string
  acknowledged?: string
}

/** The file held now: the revision the window's saved state corresponds to */
interface Held extends FileRevision {
  acknowledged?: string
}

export interface LastFileOptions {
  /** Fallback check of the file's stat, in ms */
  pollMs?: number
  /** Quiet time after the last folder event before notifying, in ms */
  debounceMs?: number
  /** Called whenever the held file changes (macOS shows it in the title bar) */
  onHeld?: (revision: FileRevision | null) => void
}

const codeOf = (err: unknown): string | undefined => (err as NodeJS.ErrnoException | null)?.code
const revisionOf = (h: Held): FileRevision => ({ path: h.path, target: h.target, hash: h.hash })
const sameRevision = (a: FileRevision, b: FileRevision): boolean => a.path === b.path && a.target === b.target && a.hash === b.hash
/** File names compare as the file system does on macOS and Windows: one normal form, any case */
const fold = (name: string): string => {
  const n = name.normalize('NFC')
  return process.platform === 'linux' ? n : n.toLowerCase()
}

export class LastFile {
  private readonly dir: string
  private readonly memoPath: string
  private readonly notify: () => void
  private readonly pollMs: number
  private readonly debounceMs: number
  private readonly onHeld: (revision: FileRevision | null) => void
  private held: Held | null = null
  private readonly offers = new Map<string, FileRevision>()
  private lastAccept: { token: string; bound: Held; previous: Held | null; memo: Memo | null } | null = null
  private watchers: FSWatcher[] = []
  private debounce: ReturnType<typeof setTimeout> | undefined
  private poll: ReturnType<typeof setInterval> | undefined
  private lastStat = ''
  private queue: Promise<unknown> = Promise.resolve()

  /** `dir`: where the memo is kept (the app's userData folder). `notify`: tell the window to check. */
  constructor(dir: string, notify: () => void = () => {}, options: LastFileOptions = {}) {
    this.dir = dir
    this.memoPath = join(dir, 'last-project-file.json')
    this.notify = notify
    this.pollMs = options.pollMs ?? 2000
    this.debounceMs = options.debounceMs ?? 200
    this.onHeld = options.onHeld ?? (() => {})
  }

  /** The remembered file, or null (none yet, or the memo is unreadable). Memos of older builds have path and hash only. */
  async read(): Promise<Memo | null> {
    try {
      const raw = JSON.parse(await readFile(this.memoPath, 'utf-8'))
      if (typeof raw?.path !== 'string' || typeof raw?.hash !== 'string') return null
      const memo: Memo = { path: raw.path, hash: raw.hash }
      if (typeof raw.target === 'string') memo.target = raw.target
      if (typeof raw.acknowledged === 'string') memo.acknowledged = raw.acknowledged
      return memo
    } catch {
      return null
    }
  }

  /** The file held now, or null */
  get binding(): FileRevision | null {
    return this.held ? revisionOf(this.held) : null
  }

  /**
   * The hashes a save to `target` may replace: the held file as the window knows it, the version the user
   * chose to keep the app's state over, or no file (deleted outside: writing it again loses nothing).
   * null when `target` is not the held file: then the save dialog's own question was the consent.
   */
  expectedFor(target: string): Set<string | null> | null {
    const h = this.held
    if (!h || h.target !== target) return null
    const set = new Set<string | null>([h.hash, null])
    if (h.acknowledged) set.add(h.acknowledged)
    return set
  }

  /**
   * What is at `path` now, read once: content, revision and a token for exactly this revision, or why it
   * cannot be read. Not a regular file (a folder, a pipe), too large, not UTF-8, missing (also a sync
   * placeholder that replaced it): unavailable, with the reason.
   */
  async observe(path: string): Promise<FileObservation> {
    try {
      const target = await writeTarget(path)
      const info = await stat(target)
      if (!info.isFile()) return { kind: 'unavailable', path, reason: 'not a file' }
      if (info.size > MAX_FILE_BYTES) return { kind: 'unavailable', path, reason: 'file too large' }
      const bytes = await readFile(target)
      let content: string
      try {
        // ignoreBOM keeps a byte order mark, as reading did before: JSON.parse then refuses the file
        content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      } catch {
        return { kind: 'unavailable', path, reason: 'not UTF-8' }
      }
      const revision: FileRevision = { path, target, hash: contentHash(bytes) }
      return { kind: 'file', token: this.offer(revision), revision, content, modifiedAt: info.mtimeMs }
    } catch (err) {
      return { kind: 'unavailable', path, reason: codeOf(err) ?? String(err) }
    }
  }

  /** Startup: the remembered file and what it holds now. Nothing is held until the window accepts. */
  restore(): Promise<RestoreResult> {
    return this.serial(async () => {
      const memo = await this.read()
      if (!memo) return { known: null, observation: null }
      return { known: { path: memo.path, hash: memo.hash }, observation: await this.observe(memo.path) }
    })
  }

  /**
   * The window takes the offered revision. Refused (ProjectFileConflict 'changed') when the token is
   * unknown or the file no longer holds that revision: then nothing changes here, and the window must
   * keep its model, its file and its undo history. `baseline`: the hash of the version the window's
   * saved state is (startup, when the file changed since); by default the offered one.
   */
  accept(token: string, baseline?: string): Promise<FileRevision> {
    return this.serial(async () => {
      const offered = await this.current(token)
      const memo = await this.read()
      const hash = baseline ?? offered.hash
      const acknowledged = baseline && memo?.path === offered.path && memo.hash === baseline ? memo.acknowledged : undefined
      const bound: Held = { ...offered, hash, ...(acknowledged ? { acknowledged } : {}) }
      this.lastAccept = { token, bound, previous: this.held, memo }
      await this.hold(bound)
      return revisionOf(bound)
    })
  }

  /** Takes back the last accept of this token, if nothing happened since: the window could not load it. */
  withdraw(token: string): Promise<void> {
    return this.serial(async () => {
      const last = this.lastAccept
      if (!last || last.token !== token || this.held !== last.bound) return
      this.lastAccept = null
      if (last.previous) await this.hold(last.previous)
      else {
        this.release()
        if (last.memo) await this.writeMemo(last.memo)
      }
    })
  }

  /** "Keep the app's state" over exactly the offered revision of the held file: a save may replace it. */
  keep(token: string): Promise<void> {
    return this.serial(async () => {
      const offered = await this.current(token)
      const h = this.held
      if (!h || h.target !== offered.target) throw new ProjectFileConflict('changed', offered.path)
      this.held = { ...h, acknowledged: offered.hash }
      await this.writeMemo(this.held)
    })
  }

  /** The window's project no longer belongs to the file. The memo stays: it is the file last held. */
  detach(): Promise<void> {
    return this.serial(async () => {
      this.lastAccept = null
      this.release()
    })
  }

  /** The held file, when it is not what the window read or wrote (or chose to keep its state over); else null. */
  check(): Promise<FileObservation | null> {
    return this.serial(async () => {
      const h = this.held
      if (!h) return null
      const now = await this.observe(h.path)
      if (now.kind === 'file' && now.revision.target === h.target &&
          (now.revision.hash === h.hash || now.revision.hash === h.acknowledged)) return null
      return now
    })
  }

  /** The app's own save: `write` runs alone, and the written revision is held right after it. */
  save<T extends { revision: FileRevision }>(write: () => Promise<T>): Promise<T> {
    return this.serial(async () => {
      const result = await write()
      this.lastAccept = null
      await this.hold({ ...result.revision })
      return result
    })
  }

  /** The window is gone: stop watching. */
  stop(): void {
    this.lastAccept = null
    this.release()
  }

  private serial<T>(op: () => Promise<T>): Promise<T> {
    const run = this.queue.then(op, op)
    this.queue = run.catch(() => {})
    return run
  }

  /** The offered revision of `token`, if the file still holds it; else 'changed' */
  private async current(token: string): Promise<FileRevision> {
    const offered = this.offers.get(token)
    if (!offered) throw new ProjectFileConflict('changed', '')
    const now = await this.observe(offered.path)
    if (now.kind !== 'file' || !sameRevision(now.revision, offered)) throw new ProjectFileConflict('changed', offered.path)
    return offered
  }

  /** The token of this revision: the same one while the revision is the same, so an answer stays bound to it */
  private offer(revision: FileRevision): string {
    for (const [token, r] of Array.from(this.offers)) if (sameRevision(r, revision)) return token
    const token = randomUUID()
    this.offers.set(token, revision)
    while (this.offers.size > MAX_OFFERS) this.offers.delete(this.offers.keys().next().value as string)
    return token
  }

  private async hold(h: Held): Promise<void> {
    this.held = h
    this.watch(h)
    this.onHeld(revisionOf(h))
    await this.writeMemo(h)
  }

  private release(): void {
    const had = this.held !== null
    this.held = null
    this.unwatch()
    if (had) this.onHeld(null)
  }

  private async writeMemo(m: Memo): Promise<void> {
    try {
      await mkdir(this.dir, { recursive: true })
      const memo: Memo = { path: m.path, hash: m.hash }
      if (m.target) memo.target = m.target
      if (m.acknowledged) memo.acknowledged = m.acknowledged
      await safeWriteFile(this.memoPath, JSON.stringify(memo))
    } catch (err) {
      // the running session keeps its file; only the next start would not know it
      console.error('Remembering the project file failed:', err)
    }
  }

  private watch(h: Held): void {
    this.unwatch()
    const names = new Set([basename(h.path), basename(h.target)].map(fold))
    const signal = (): void => {
      clearTimeout(this.debounce)
      this.debounce = setTimeout(() => { if (this.held === h) this.notify() }, this.debounceMs)
    }
    for (const folder of Array.from(new Set([dirname(h.path), dirname(h.target)]))) {
      try {
        const w = watch(folder, { persistent: false }, (_event, name) => {
          if (!name || names.has(fold(String(name)))) signal()
        })
        w.on('error', () => w.close())   // e.g. the folder was removed: the timer still runs
        this.watchers.push(w)
      } catch {
        // some sync and network folders cannot be watched: the timer still runs
      }
    }
    this.lastStat = ''
    void this.statKey(h.path).then((key) => { if (this.held === h && !this.lastStat) this.lastStat = key })
    this.poll = setInterval(() => {
      void this.statKey(h.path).then((key) => {
        if (this.held !== h || key === this.lastStat) return
        this.lastStat = key
        signal()
      })
    }, this.pollMs)
    this.poll.unref?.()
  }

  private unwatch(): void {
    for (const w of this.watchers) w.close()
    this.watchers = []
    clearTimeout(this.debounce)
    clearInterval(this.poll)
    this.poll = undefined
  }

  /** What the timer compares: a replaced, rewritten or removed file gives another key (links followed) */
  private async statKey(path: string): Promise<string> {
    try {
      const s = await stat(path)
      return `${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}`
    } catch (err) {
      return `missing:${codeOf(err) ?? ''}`
    }
  }
}
