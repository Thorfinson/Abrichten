import { execFile } from 'child_process'
import { randomBytes } from 'crypto'
import { constants, type Stats } from 'fs'
import { access, lstat, open, readlink, realpath, rename, stat, unlink, type FileHandle } from 'fs/promises'
import { basename, dirname, join, resolve } from 'path'

/**
 * Marks the refusal to write over a file without write permission. The renderer turns it into a sentence
 * (utils/changedFile.ts READ_ONLY_MARK, the same text; tests/unit/save-file.test.mjs checks both).
 */
export const READ_ONLY_MARK = 'abrichten:read-only'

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

const codeOf = (err: unknown): string | undefined => (err as NodeJS.ErrnoException | null)?.code
const REFUSED = new Set(['EACCES', 'EPERM', 'EROFS'])

/** A refusal of the system as ReadOnlyFileError (where: the file, or its folder), other errors as they are */
function refusal(err: unknown, filePath: string, where: 'file' | 'folder'): unknown {
  const code = codeOf(err) ?? ''
  if (!REFUSED.has(code)) return err
  return new ReadOnlyFileError(filePath, code === 'EROFS' ? 'volume' : where)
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
      if (codeOf(err) !== 'ENOENT') throw err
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

/**
 * Give the new file what the old one had (a file written in place keeps all of it):
 * on macOS the extended attributes, Finder tags among them, the ACL, the
 * permission bits and the file flags, copied by the system's own /bin/cp -p (copyfile(3)). Node's
 * fs.copyFile does not do this: libuv 1.52.1 (Electron 45.2.1) copies the data with sendfile and sets only
 * owner, mode and times (src/unix/fs.c uv__fs_copyfile), measured: the tag is lost. Elsewhere, or when
 * cp fails (an old file that may not be read), only the permission bits. Failing here does not stop the
 * save: the content counts, the attributes are kept as far as the disk allows; the failure is logged.
 */
async function keepAttributes(target: string, tmp: string, fh: FileHandle, old: Stats): Promise<void> {
  if (process.platform === 'darwin') {
    const copied = await new Promise<boolean>((done) => {
      execFile('/bin/cp', ['-p', target, tmp], (err) => {
        if (err) console.warn('Keeping the attributes of the old file failed, keeping only its permission bits:', err.message)
        done(!err)
      })
    })
    if (copied) return
  }
  // open's mode is cut by the umask; the old file's bits stay as they were. A disk that does not take
  // them is no refusal: the file is written all the same.
  await fh.chmod(old.mode & 0o7777).catch((err) => console.warn('Keeping the permission bits failed:', err))
}

/**
 * Write a file so it is never left half written:
 * first a temporary file in the same folder (same disk, so the rename is atomic), flushed to disk,
 * then renamed over the target. If anything fails the target keeps its old content and the
 * temporary file is removed. A crash in between leaves at most a hidden "*.tmp" next to it.
 *  - A symlink stays a link; its target gets the new content.
 *  - The new file keeps what the old one had: on macOS extended attributes (Finder tags), ACL, permission
 *    bits and flags (keepAttributes), elsewhere the permission bits.
 *  - A file without write permission or a locked file ("Geschützt" in Finder) is refused with
 *    ReadOnlyFileError before anything is written, as is a folder that may not be written or a disk
 *    mounted read-only (EROFS), each named as such, instead of being replaced behind the
 *    user's back.
 *  - fh.sync() is a full flush on macOS: libuv (Electron 45.2.1: libuv 1.52.1, src/unix/fs.c
 *    uv__fs_fsync) calls fcntl F_FULLFSYNC, falling back to F_BARRIERFSYNC, then fsync.
 * Not kept: the owner when another user owned the file (it is now the saving user's), the creation date.
 */
export async function safeWriteFile(filePath: string, data: string): Promise<void> {
  const target = await writeTarget(filePath)
  const old = await stat(target).catch((err) => {
    if (codeOf(err) === 'ENOENT') return null
    throw err
  })
  if (old) await access(target, constants.W_OK).catch((err) => { throw refusal(err, filePath, 'file') })
  const tmp = tempNameFor(target)
  // the temporary file is made here, exclusively, so a folder or disk that may not be written is refused
  // with its own error code before anything else. It stays open: the copied bits may not let it be opened again.
  const fh = await open(tmp, 'wx', 0o666).catch((err) => { throw refusal(err, filePath, 'folder') })
  try {
    try {
      if (old) await keepAttributes(target, tmp, fh, old)
      await fh.truncate(0)                 // cp brought the old content along
      await fh.writeFile(data, 'utf-8')
      await fh.sync()
    } finally {
      await fh.close()
    }
    // the folder is locked, or the file in it (rename refused): nothing changed
    await rename(tmp, target).catch((err) => { throw refusal(err, filePath, 'folder') })
  } catch (err) {
    await unlink(tmp).catch(() => {})
    throw err
  }
}
