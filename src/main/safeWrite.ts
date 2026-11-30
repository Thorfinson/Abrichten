import { execFile } from 'child_process'
import { createHash, randomBytes } from 'crypto'
import { constants, type Stats } from 'fs'
import { access, lstat, open, readFile, readlink, realpath, rename, stat, unlink, type FileHandle } from 'fs/promises'
import { hostname } from 'os'
import { basename, dirname, join, resolve } from 'path'
import type { FileRevision, SaveNote } from '../shared/projectFile'

/**
 * Marks the refusal to write over a file without write permission. The renderer turns it into a sentence
 * (utils/changedFile.ts READ_ONLY_MARK, the same text; tests/unit/save-file.test.mjs checks both).
 */
export const READ_ONLY_MARK = 'abrichten:read-only'
/** The file could not be replaced although it may be written: another program holds it (utils/changedFile.ts, the same text) */
export const IN_USE_MARK = 'abrichten:in-use'
/** The folder does not let the app create the temporary file next to the target (utils/changedFile.ts, the same text) */
export const NO_NEW_FILES_MARK = 'abrichten:no-new-files'
/** Appended to a failure when the temporary file could not be removed (utils/changedFile.ts, the same text) */
export const LEFT_BEHIND_MARK = 'abrichten:left-behind'
/** The file's own access rights do not let the app resolve it (utils/changedFile.ts, the same text) */
export const PROTECTED_MARK = 'abrichten:protected'

/**
 * What may not be written: the file itself (no write permission, or "Geschützt" in Finder), its folder,
 * or the whole disk (mounted read-only, EROFS). The renderer says each in its own sentence.
 */
export type ReadOnlyWhere = 'file' | 'folder' | 'volume'

/**
 * The file, its folder or its disk may not be written: nothing was written. The message is the mark
 * ("abrichten:read-only", "…-folder", "…-volume"), then the path the user chose.
 */
export class ReadOnlyFileError extends Error {
  readonly path: string
  readonly where: ReadOnlyWhere
  constructor(path: string, where: ReadOnlyWhere = 'file') {
    super(`${READ_ONLY_MARK}${where === 'file' ? '' : `-${where}`} ${path}`)
    this.name = 'ReadOnlyFileError'
    this.path = path
    this.where = where
  }
}

/**
 * The system refused to replace the file although it may be written, also after waiting: on Windows a
 * virus scanner, a sync client, an indexer or another program holds it open (or an access list forbids
 * replacing it). Nothing was written.
 */
export class FileInUseError extends Error {
  readonly path: string
  constructor(path: string) {
    super(`${IN_USE_MARK} ${path}`)
    this.name = 'FileInUseError'
    this.path = path
  }
}

/**
 * The folder does not let the app create a file (EPERM), although the target itself might be written:
 * on macOS a folder the app has no access to (Privacy & Security › Files and Folders), on Windows a
 * protected folder (Controlled folder access) or an access list. A safe save needs a temporary file next
 * to the target, so nothing was written. EACCES (the folder's own permissions) stays "read-only folder".
 */
export class NoNewFilesError extends Error {
  readonly path: string
  constructor(path: string) {
    super(`${NO_NEW_FILES_MARK} ${path}`)
    this.name = 'NoNewFilesError'
    this.path = path
  }
}

/**
 * The file's own access rights refuse the app even its path (Windows: an entry that denies deleting it, measured with
 * icacls; realpath then fails with EPERM). Replacing it would drop those rights, as the new file takes the folder's:
 * nothing is written (E37).
 */
export class ProtectedFileError extends Error {
  readonly path: string
  constructor(path: string) {
    super(`${PROTECTED_MARK} ${path}`)
    this.name = 'ProtectedFileError'
    this.path = path
  }
}

const codeOf = (err: unknown): string | undefined => (err as NodeJS.ErrnoException | null)?.code
const REFUSED = new Set(['EACCES', 'EPERM', 'EROFS'])
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** A refusal of the system as ReadOnlyFileError (where: the file, or its folder), other errors as they are */
function refusal(err: unknown, filePath: string, where: 'file' | 'folder'): unknown {
  const code = codeOf(err) ?? ''
  if (!REFUSED.has(code)) return err
  return new ReadOnlyFileError(filePath, code === 'EROFS' ? 'volume' : where)
}

/** Creating a file in the folder was refused: EROFS the disk, EACCES the folder's permissions, EPERM a protection */
function createRefusal(err: unknown, filePath: string): unknown {
  return codeOf(err) === 'EPERM' ? new NoNewFilesError(filePath) : refusal(err, filePath, 'folder')
}

/**
 * Waits after a refusal that may pass, in ms; about 1.6 s in all. On Windows a virus scanner, a sync
 * client or the search indexer opens a file that was just written or replaced for a moment, and while it
 * holds it, replacing or deleting it fails with EPERM, EACCES or EBUSY (measured: a rename over a file
 * another handle holds open fails with EPERM). Elsewhere only EBUSY passes; EPERM there is a lock.
 */
export const RETRY_DELAYS_MS: readonly number[] = [10, 25, 50, 100, 200, 300, 400, 500]

export function isTransientRefusal(code: string | undefined, platform: NodeJS.Platform = process.platform): boolean {
  return code === 'EBUSY' || (platform === 'win32' && (code === 'EPERM' || code === 'EACCES'))
}

/** `op`, tried again after a refusal that may pass (isTransientRefusal), until RETRY_DELAYS_MS is used up */
async function retrying<T>(op: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await op()
    } catch (err) {
      if (i >= RETRY_DELAYS_MS.length || !isTransientRefusal(codeOf(err))) throw err
      await sleep(RETRY_DELAYS_MS[i])
    }
  }
}

/** A rename still refused after waiting: on Windows the file is held (in use); elsewhere a locked folder or file */
function renameRefusal(err: unknown, filePath: string): unknown {
  const code = codeOf(err)
  if (isTransientRefusal(code)) return new FileInUseError(filePath)
  return refusal(err, filePath, 'folder')
}

/**
 * The file a save really writes: a symlink's target, followed to the end,
 * so the link stays a link and the file it points to gets the new content. A link whose target does not
 * exist yet points at the file to create. Otherwise the path itself (an ordinary or a new file).
 */
export async function writeTarget(filePath: string): Promise<string> {
  let p = filePath
  for (let hops = 0; hops < 32; hops++) {
    try {
      return await realpath(p)
    } catch (err) {
      const code = codeOf(err)
      // Windows: an access list of the file's own that forbids deleting it makes realpath fail with EPERM (measured).
      // Replacing the file would still go through (the folder lets the app delete its files) and drop that list, so
      // the file's protection is kept: nothing is written, and said as such (E37)
      if ((code === 'EPERM' || code === 'EACCES') && await lstat(p).then((s) => s.isFile(), () => false)) throw new ProtectedFileError(filePath)
      if (code !== 'ENOENT') throw err
    }
    let link: string
    try {
      if (!(await lstat(p)).isSymbolicLink()) return p
      link = await readlink(p)
    } catch (err) {
      if (codeOf(err) === 'ENOENT') return p   // not there at all: a new file
      throw err
    }
    // relative to the folder the link really is in: the system reads ".." from there, not from the
    // spelled path (a link in a linked folder)
    p = resolve(await realpath(dirname(p)), link)
  }
  throw Object.assign(new Error(`ELOOP: too many symbolic links, '${filePath}'`), { code: 'ELOOP' })
}

/**
 * Name of the temporary file next to the target: hidden, says which file it belongs to, and stays within
 * the 255 bytes a file name may have (otherwise names from about 236 bytes on fail
 * with ENAMETOOLONG). The name part is cut at a whole character.
 */
export function tempNameFor(target: string): string {
  const tail = `.${process.pid}-${randomBytes(4).toString('hex')}.tmp`
  let name = ''
  let bytes = 0
  for (const ch of basename(target)) {
    const n = Buffer.byteLength(ch)
    if (bytes + n > 255 - 1 - Buffer.byteLength(tail)) break
    name += ch
    bytes += n
  }
  return join(dirname(target), `.${name}${tail}`)
}

/** How much of the old file's metadata the new one has: all of it, only the permission bits, or none */
type Kept = 'all' | 'bits' | 'none'

/**
 * Give the new file what the old one had (a file written in place keeps all of it):
 * on macOS the extended attributes, Finder tags among them, the ACL, the
 * permission bits and the file flags, copied by the system's own /bin/cp -p (copyfile(3)). Node's
 * fs.copyFile does not do this: libuv 1.52.1 (Electron 45.2.1) copies the data with sendfile and sets only
 * owner, mode and times (src/unix/fs.c uv__fs_copyfile), measured: the tag is lost. Elsewhere, or when
 * cp fails (an old file that may not be read), only the permission bits. Failing here does not stop the
 * save: the content counts, the attributes are kept as far as the disk allows. What was lost is returned,
 * and the save says so (SaveNote 'attributes').
 */
async function keepAttributes(target: string, tmp: string, fh: FileHandle, old: Stats): Promise<Kept> {
  if (process.platform === 'darwin') {
    const copied = await new Promise<boolean>((done) => {
      execFile('/bin/cp', ['-p', target, tmp], (err) => {
        if (err) console.warn('Keeping the attributes of the old file failed, keeping only its permission bits:', err.message)
        done(!err)
      })
    })
    if (copied) return 'all'
  }
  // open's mode is cut by the umask; the old file's bits stay as they were. A disk that does not take
  // them is no refusal: the file is written all the same.
  const bits = await fh.chmod(old.mode & 0o7777).then(() => true, (err) => {
    console.warn('Keeping the permission bits failed:', err)
    return false
  })
  if (!bits) return 'none'
  return process.platform === 'darwin' ? 'bits' : 'all'
}

/** What a save could not keep of the old file, as notes for the status bar */
function notesOf(old: Stats | null, kept: Kept): SaveNote[] {
  const notes: SaveNote[] = []
  if (old && kept !== 'all') notes.push({ kind: 'attributes', kept })
  // a second name of the same file (hard link) keeps the old content: replacing makes them two files
  if (old && old.nlink > 1) notes.push({ kind: 'hardLinks', others: old.nlink - 1 })
  return notes
}

/** The failure, with the temporary file named when it could not be removed (the user may delete it) */
function withLeftBehind(err: unknown, tmp: string): unknown {
  if (!(err instanceof Error)) return err
  err.message = `${err.message}\n${LEFT_BEHIND_MARK} ${tmp}`
  return err
}

/**
 * Write a file so it is never left half written:
 * first a temporary file in the same folder (same disk, so the rename is atomic), flushed to disk,
 * then renamed over the target. If anything fails the target keeps its old content and the
 * temporary file is removed. A crash in between leaves at most a hidden "*.tmp" next to it.
 *  - A symlink stays a link; its target gets the new content.
 *  - The new file keeps what the old one had: on macOS extended attributes (Finder tags), ACL, permission
 *    bits and flags (keepAttributes), elsewhere the permission bits. What could not be kept is returned as
 *    notes, as is a hard link that keeps the old content.
 *  - A file without write permission or a locked file ("Geschützt" in Finder) is refused with
 *    ReadOnlyFileError before anything is written, as is a folder that may not be written or a disk
 *    mounted read-only (EROFS), each named as such, instead of being replaced behind the
 *    user's back. A folder that refuses new files by a protection (EPERM) is NoNewFilesError.
 *  - A rename or clean-up refused for a moment (Windows: a virus scanner or sync client holds the file)
 *    is tried again for about 1.6 s (RETRY_DELAYS_MS); still refused, it is FileInUseError, not "read-only".
 *  - A temporary file that cannot be removed after a failure is named in the error (LEFT_BEHIND_MARK).
 *  - fh.sync() is a full flush on macOS: libuv (Electron 45.2.1: libuv 1.52.1, src/unix/fs.c
 *    uv__fs_fsync) calls fcntl F_FULLFSYNC, falling back to F_BARRIERFSYNC, then fsync.
 * Not kept: the owner when another user owned the file (it is now the saving user's), the creation date.
 * `data`: text, written as UTF-8, or the bytes of a file that is none (a bundle, an attachment), written as they are.
 */
export async function safeWriteFile(filePath: string, data: string | Uint8Array): Promise<SaveNote[]> {
  return replaceFile(filePath, await writeTarget(filePath), data)
}

async function replaceFile(filePath: string, target: string, data: string | Uint8Array, beforeRename?: () => Promise<void>): Promise<SaveNote[]> {
  const old = await stat(target).catch((err) => {
    if (codeOf(err) === 'ENOENT') return null
    throw err
  })
  // a folder in the way: the rename could only fail (on Windows after the waits, as "in use")
  if (old && !old.isFile()) throw Object.assign(new Error(`EISDIR: not a file, '${filePath}'`), { code: 'EISDIR' })
  if (old) await access(target, constants.W_OK).catch((err) => { throw refusal(err, filePath, 'file') })
  const tmp = tempNameFor(target)
  // the temporary file is made here, exclusively, so a folder or disk that may not be written is refused
  // with its own error code before anything else. It stays open: the copied bits may not let it be opened again.
  const fh = await open(tmp, 'wx', 0o666).catch((err) => { throw createRefusal(err, filePath) })
  let kept: Kept = 'all'
  try {
    try {
      if (old) kept = await keepAttributes(target, tmp, fh, old)
      await fh.truncate(0)                 // cp brought the old content along
      await fh.writeFile(data, 'utf-8')
      await fh.sync()
    } finally {
      await fh.close()
    }
    await beforeRename?.()
    // the folder is locked, or the file in it (rename refused): nothing changed
    await retrying(() => rename(tmp, target)).catch((err) => { throw renameRefusal(err, filePath) })
  } catch (err) {
    const removed = await retrying(() => unlink(tmp)).then(() => true, (e) => codeOf(e) === 'ENOENT')
    throw removed ? err : withLeftBehind(err, tmp)
  }
  return notesOf(old, kept)
}

export const contentHash = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex')

/** sha256 of the file's bytes; null when there is no file */
export async function fileHash(path: string): Promise<string | null> {
  try {
    return contentHash(await readFile(path))
  } catch (err) {
    if (codeOf(err) === 'ENOENT') return null
    throw err
  }
}

/**
 * A guarded write was refused: another writer holds the claim on the file (busy), the file is not the
 * version the writer read (changed), or what was written could not be read back (readback). The message
 * is the mark, then the path; the renderer says each in its own sentence (utils/changedFile.ts conflictOf).
 */
export class ProjectFileConflict extends Error {
  readonly reason: 'busy' | 'changed' | 'readback'
  constructor(reason: 'busy' | 'changed' | 'readback', path: string) {
    super(`abrichten:project-file-${reason} ${path}`)
    this.name = 'ProjectFileConflict'
    this.reason = reason
  }
}

/** A claim left by a writer that is gone counts as released after this long (a write takes well under a second) */
export const CLAIM_STALE_MS = 60_000

/** The claim file next to the target: one name per target, short whatever the target's name */
export function claimNameFor(target: string): string {
  const key = contentHash(basename(target).normalize('NFC').toLowerCase()).slice(0, 16)
  return join(dirname(target), `.abrichten-${key}.lock`)
}

/** Whether the process that wrote a claim is still running (only meaningful on the same computer) */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return codeOf(err) === 'EPERM'   // it exists, but belongs to someone else
  }
}

/**
 * Take the claim on the target, the same for the window and for scripts (scripts/edit-project.mjs):
 * an exclusive file `.abrichten-<key>.lock` next to it, holding who took it (process id, computer, time).
 * A claim that exists is refused as busy, unless it was left behind by a crash: its process is gone
 * (same computer) or it is older than CLAIM_STALE_MS. Such a claim is removed and taken again, so a crash
 * never needs a manual delete. Returns the release.
 */
async function takeClaim(target: string, filePath: string): Promise<() => Promise<void>> {
  const claim = claimNameFor(target)
  const who = JSON.stringify({ pid: process.pid, host: hostname(), at: Date.now() })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fh = await open(claim, 'wx', 0o600)
      try { await fh.writeFile(who, 'utf-8') } finally { await fh.close() }
      return () => retrying(() => unlink(claim)).catch((err) => {
        if (codeOf(err) !== 'ENOENT') console.warn('Releasing the write claim failed:', err)
      })
    } catch (err) {
      if (codeOf(err) !== 'EEXIST') throw createRefusal(err, filePath)
    }
    if (attempt === 0 && await staleClaim(claim)) {
      await unlink(claim).catch(() => {})
      continue
    }
    break
  }
  throw new ProjectFileConflict('busy', filePath)
}

async function staleClaim(claim: string): Promise<boolean> {
  try {
    const [text, info] = await Promise.all([readFile(claim, 'utf-8'), stat(claim)])
    if (Date.now() - info.mtimeMs > CLAIM_STALE_MS) return true
    const owner = JSON.parse(text) as { pid?: unknown; host?: unknown }
    return owner.host === hostname() && typeof owner.pid === 'number' && owner.pid !== process.pid && !alive(owner.pid)
  } catch (err) {
    // gone meanwhile: free; unreadable or half written: only its age tells
    return codeOf(err) === 'ENOENT'
  }
}

/** What a guarded write expects to find: these hashes (null: no file), or whatever is there now */
export type ExpectedVersion = ReadonlySet<string | null> | 'current'

/**
 * Write a project file only over the version the writer knows (spec 01 and 02, decision 0018):
 *  1. take the claim on the resolved target (takeClaim), shared by the window and scripts;
 *  2. the file there must have one of the expected hashes, else ProjectFileConflict 'changed', nothing written;
 *  3. safe write (temporary file, flush, rename), with the same check again just before the rename;
 *  4. read the file back: its hash must be that of `data`, else 'readback';
 *  5. release the claim.
 * Limits: a writer that does not take the claim (an editor, a sync client) can still replace the file
 * between the last check and the rename; this is no compare-and-swap of the file system.
 */
export async function writeProjectFile(path: string, data: string, expected: ExpectedVersion): Promise<{ revision: FileRevision; notes: SaveNote[] }> {
  const target = await writeTarget(path)
  const release = await takeClaim(target, path)
  try {
    const now = await fileHash(target)
    const allowed = expected === 'current' ? new Set([now]) : expected
    const check = async (): Promise<void> => {
      if (await writeTarget(path) !== target || !allowed.has(await fileHash(target))) {
        throw new ProjectFileConflict('changed', path)
      }
    }
    if (!allowed.has(now)) throw new ProjectFileConflict('changed', path)
    const notes = await replaceFile(path, target, data, check)
    const hash = contentHash(Buffer.from(data, 'utf-8'))
    const back = await fileHash(target).catch(() => null)
    if (back !== hash) throw new ProjectFileConflict('readback', path)
    return { revision: { path, target, hash }, notes }
  } finally {
    await release()
  }
}
