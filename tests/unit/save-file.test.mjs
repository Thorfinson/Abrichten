// Saving the project file.
// Before: ⌘S always suggested "<project name>.abrichten.json" in the last folder, the title named only the
// project, and the file was written in place (a crash or a full disk mid-write left it half written).
// Known answers:
//  - safe write: the target gets the whole new content, and no temporary file is left next to it;
//  - when the rename fails, the target keeps what it had and the temporary file is gone;
//  - the file counts only for the project it was opened or saved with (after New: no file, no overwrite suggested);
//  - the title names the file, with a bullet while unsaved;
//  - guard: the main process writes project and export files only through safeWriteFile.
//  - an export may be bytes (a picture of the realistic look, spec 12): written byte for byte.
// Links, permissions and file names:
//  - a symlink stays a link and its target gets the new content, also when the target does not exist yet;
//  - the old file's permission bits stay; a file without write permission, a locked file or a folder that
//    may not be written is refused with the read-only mark, and nothing changes;
//  - a file name of 250 bytes saves; a project name with a slash makes no path;
//  - guard: exports go through services/exportFile.ts, failures of save and export reach the status bar.
// Attributes, links in linked folders, unreadable files, read-only disks:
//  - a save keeps the old file's extended attributes, Finder tags among them (as a write in place did);
//  - a link without a target points relative to the real folder of the link, not to its spelled path;
//  - a failing chmod is not a refusal, and an old file that may not be read still saves;
//  - a folder or a disk that may not be written is said as such, not as a locked file (EROFS);
//  - a project name of only dashes or dots keeps the extension ("-" → "Projekt.abrichten.json").
//  The export guard scans every renderer file (a list of panels let the measurement CSV and the nesting SVG
//    download past it).
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks, syncBuiltinESMExports } from 'node:module'
import { execFileSync } from 'node:child_process'
import fsp, { chmod, link, lstat, mkdtemp, mkdir, open, readdir, readFile, readlink, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir, userInfo } from 'node:os'
import { basename, join } from 'node:path'

// What Windows does not have, or only with Developer Mode: these cases run on macOS and Linux (as the
// chflags and xattr cases below run on macOS only). The save itself is the same code on every system.
const WIN = process.platform === 'win32'
const NO_LINKS = WIN && 'not on Windows (symbolic links need Developer Mode, and read back with back-slashes)'
const NO_BITS = WIN && 'not on Windows (no POSIX permission bits)'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const main = await import('../../src/main/safeWrite.ts')
const { safeWriteFile } = main
const renderer = await import('../../src/renderer/src/utils/changedFile.ts')
const { currentFileOf, windowTitle, safeFileName, refusalOf, ipcErrorReason, READ_ONLY_MARK } = renderer

const folder = () => mkdtemp(join(tmpdir(), 'abrichten-save-'))

test('safe write replaces the whole file and leaves no temporary file', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterküche.abrichten.json')
    await writeFile(f, 'alt'.repeat(1000))
    await safeWriteFile(f, '{"neu":true}')
    assert.equal(await readFile(f, 'utf8'), '{"neu":true}')
    assert.deepEqual(await readdir(d), ['Musterküche.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('safe write takes bytes as well as text: a picture is written byte for byte (spec 12)', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterküche_Ansicht.png')
    // bytes that are no valid UTF-8: written as text they would come back changed
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 254, 128, 200])
    await writeFile(f, 'alt')
    await safeWriteFile(f, bytes)
    assert.deepEqual(new Uint8Array(await readFile(f)), bytes)
    assert.deepEqual(await readdir(d), ['Musterküche_Ansicht.png'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('when the rename fails, the target keeps its content and the temporary file is gone', async () => {
  const d = await folder()
  try {
    const f = join(d, 'ziel.abrichten.json')
    await mkdir(f)                          // a folder in the way: rename over it fails
    await writeFile(join(f, 'drin'), 'bleibt')
    await assert.rejects(safeWriteFile(f, 'neu'))
    assert.equal(await readFile(join(f, 'drin'), 'utf8'), 'bleibt')
    assert.deepEqual(await readdir(d), ['ziel.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

// Before, the file counted for every project with the same id, so copies of a project were one (E24). Now the
// renderer lets the file go when another project is loaded (services/projectFile.ts), and the file is its revision.
test('the file the project came from is its revision: path, resolved target and content hash', () => {
  const ref = { path: '/Ablage/Musterküche.abrichten.json', target: '/Ablage/Musterküche.abrichten.json', hash: 'h1' }
  assert.equal(currentFileOf(ref), '/Ablage/Musterküche.abrichten.json')
  assert.equal(currentFileOf(null), null)
})

test('the title names the file, with a bullet while unsaved', () => {
  assert.equal(windowTitle('Musterküche.abrichten.json', false), 'Musterküche.abrichten.json — Abrichten')
  assert.equal(windowTitle('Musterküche.abrichten.json', true), 'Musterküche.abrichten.json • — Abrichten')
})

test('guard: the main process writes project and export files only through safeWriteFile and writeProjectFile', async () => {
  const src = await readFile(new URL('../../src/main/index.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /\bwriteFile\(/, 'src/main/index.ts: use safeWriteFile, not writeFile')
  assert.match(src, /writeProjectFile\(filePath, data, /, 'the project is saved through the guarded write')
  assert.match(src, /isAbsolute\(defaultName\)/, 'file:save takes the full path of the current file as the suggestion')
})

// ── Links, permissions and file names ───────────────────────────────────────

/** The save is refused with the read-only mark and the path the user chose */
const refused = (f, where = '') => (err) => {
  assert.ok(String(err.message).includes(`abrichten:read-only${where && `-${where}`} ${f}`), err.message)
  return true
}

test('a symlink stays a link, and the file it points to gets the new content', { skip: NO_LINKS }, async () => {
  const d = await folder()
  try {
    await mkdir(join(d, 'echt'))
    const real = join(d, 'echt', 'Musterküche.abrichten.json')
    const link = join(d, 'Musterküche.abrichten.json')
    await writeFile(real, 'alt')
    await symlink('echt/Musterküche.abrichten.json', link)        // a relative link (ln -s)
    await safeWriteFile(link, 'neu')
    assert.equal(await readFile(real, 'utf8'), 'neu')
    assert.ok((await lstat(link)).isSymbolicLink(), 'the link is still a link')
    assert.equal(await readlink(link), 'echt/Musterküche.abrichten.json')
    assert.deepEqual((await readdir(join(d, 'echt'))).sort(), ['Musterküche.abrichten.json'])
    assert.deepEqual((await readdir(d)).sort(), ['Musterküche.abrichten.json', 'echt'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a link whose target does not exist yet creates that target', { skip: NO_LINKS }, async () => {
  const d = await folder()
  try {
    const link = join(d, 'neu.abrichten.json')
    await symlink(join(d, 'ziel.abrichten.json'), link)
    await safeWriteFile(link, 'neu')
    assert.equal(await readFile(join(d, 'ziel.abrichten.json'), 'utf8'), 'neu')
    assert.ok((await lstat(link)).isSymbolicLink())
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('the old file keeps its permission bits', { skip: NO_BITS }, async () => {
  const d = await folder()
  try {
    const f = join(d, 'privat.abrichten.json')
    await writeFile(f, 'alt')
    await chmod(f, 0o600)
    await safeWriteFile(f, 'neu')
    assert.equal((await stat(f)).mode & 0o7777, 0o600)
    assert.equal(await readFile(f, 'utf8'), 'neu')
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a file without write permission is refused with the read-only mark, and nothing changes', async () => {
  const d = await folder()
  try {
    const f = join(d, 'nur-lesen.abrichten.json')
    await writeFile(f, 'alt')
    await chmod(f, 0o444)
    await assert.rejects(safeWriteFile(f, 'neu'), refused(f))
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.equal((await stat(f)).mode & 0o7777, 0o444)
    assert.deepEqual(await readdir(d), ['nur-lesen.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a folder that may not be written is refused, and nothing is left in it', { skip: NO_BITS }, async () => {
  const d = await folder()
  const box = join(d, 'gesperrt')
  try {
    await mkdir(box)
    const f = join(box, 'k.abrichten.json')
    await writeFile(f, 'alt')
    await chmod(box, 0o555)
    await assert.rejects(safeWriteFile(f, 'neu'), refused(f, 'folder'))
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(await readdir(box), ['k.abrichten.json'])
  } finally { await chmod(box, 0o755).catch(() => {}); await rm(d, { recursive: true, force: true }) }
})

test('a locked file ("Geschützt" in Finder) is refused, and nothing changes', { skip: process.platform !== 'darwin' && 'macOS only (chflags)' }, async () => {
  const d = await folder()
  const f = join(d, 'geschuetzt.abrichten.json')
  try {
    await writeFile(f, 'alt')
    execFileSync('chflags', ['uchg', f])
    await assert.rejects(safeWriteFile(f, 'neu'), refused(f))
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(await readdir(d), ['geschuetzt.abrichten.json'])
  } finally { execFileSync('chflags', ['nouchg', f]); await rm(d, { recursive: true, force: true }) }
})

test('a file name of 248 bytes saves, and its temporary file stays within 255 bytes', async () => {
  const d = await folder()
  try {
    const name = 'Küche ' + 'ü'.repeat(113) + '.abrichten.json'       // ü takes 2 bytes: 248 bytes in all
    assert.ok(Buffer.byteLength(name) >= 240 && Buffer.byteLength(name) <= 255, `${Buffer.byteLength(name)} bytes`)
    await safeWriteFile(join(d, name), 'neu')
    assert.equal(await readFile(join(d, name), 'utf8'), 'neu')
    assert.ok(Buffer.byteLength(basename(main.tempNameFor(join(d, name)))) <= 255)
    assert.deepEqual(await readdir(d), [name])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a project name with a slash makes a file name, not a path', () => {
  assert.equal(safeFileName('/Regal.abrichten.json'), 'Regal.abrichten.json')
  assert.equal(safeFileName('Regal 60/80.abrichten.json'), 'Regal 60-80.abrichten.json')
  assert.equal(safeFileName('../geheim_cost.csv'), 'geheim_cost.csv')
  // before, this pinned "C:-Küche.dxf": a colon Windows does not allow in a file name (E4)
  assert.equal(safeFileName('C:\\Küche.dxf'), 'C-Küche.dxf')
  assert.equal(safeFileName('Musterküche.abrichten.json'), 'Musterküche.abrichten.json')
  assert.equal(safeFileName('///'), 'Projekt')
  // a name of only dashes, dots or spaces before the extension
  assert.equal(safeFileName('-.abrichten.json'), 'Projekt.abrichten.json')
  assert.equal(safeFileName('.abrichten.json'), 'Projekt.abrichten.json')
  assert.equal(safeFileName(' - _cost.csv'), '_cost.csv')
  assert.equal(safeFileName('Regal 1.5.abrichten.json'), 'Regal 1.5.abrichten.json')
  // only the extension counts, not letter parts of the name (".Regal")
  assert.equal(safeFileName('.Regal.abrichten.json'), 'Regal.abrichten.json')
  assert.equal(safeFileName('..Bad.abrichten.json'), 'Bad.abrichten.json')
  assert.equal(safeFileName('.abrichten.abrichten.json'), 'abrichten.abrichten.json')
  assert.equal(safeFileName('-_cost.csv'), '_cost.csv')
})

test('a suggested file name holds on Windows: no forbidden characters, no trailing dot or space, no device name (E4)', () => {
  assert.equal(safeFileName('Regal: Eiche?.abrichten.json'), 'Regal- Eiche-.abrichten.json')
  assert.equal(safeFileName('Regal "groß" <2> | *.abrichten.json'), 'Regal -groß- -2- - -.abrichten.json')
  // Windows drops dots and spaces at the end of a name, also before the extension
  assert.equal(safeFileName('Regal. .abrichten.json'), 'Regal.abrichten.json')
  assert.equal(safeFileName('Regal…'), 'Regal…')
  assert.equal(safeFileName('Regal. '), 'Regal')
  // device names are reserved with any extension, in any case
  assert.equal(safeFileName('CON.abrichten.json'), 'CON_.abrichten.json')
  assert.equal(safeFileName('nul_cost.csv'), 'nul_cost.csv')
  assert.equal(safeFileName('Com1.dxf'), 'Com1_.dxf')
  assert.equal(safeFileName('LPT9.backup.csv'), 'LPT9_.backup.csv')
  assert.equal(safeFileName('Console.abrichten.json'), 'Console.abrichten.json')
  for (const name of ['Regal: Eiche?.abrichten.json', 'C:\\Küche.dxf', 'a<b>c|d*e"f.csv']) {
    assert.doesNotMatch(safeFileName(name), /[:*?"<>|\\/]/, name)
  }
})

test('the refusal reaches the renderer with the file name, and other failures without Electron\'s prefix', () => {
  assert.equal(main.READ_ONLY_MARK, READ_ONLY_MARK, 'main and renderer use the same mark')
  const ipc = (m) => new Error(`Error invoking remote method 'file:save': ${m}`)
  assert.equal(refusalOf(ipc(new main.ReadOnlyFileError('/Ablage/Musterküche.abrichten.json'))).name, 'Musterküche.abrichten.json')
  assert.equal(refusalOf(ipc(new Error('ENOSPC: no space left on device'))), null)
  assert.equal(ipcErrorReason(ipc(new Error('ENOSPC: no space left on device'))), 'ENOSPC: no space left on device')
  assert.equal(ipcErrorReason(new Error('file too large')), 'file too large')
})

test('guard: exports go through exportFile, and save and export say a refusal in the status bar', async () => {
  const read = (f) => readFile(new URL(`../../src/renderer/src/${f}`, import.meta.url), 'utf8')
  // every file of the renderer, not a list of panels: a file leaves
  // the app only through exportFile, or as the project through projectFile; nothing else downloads or calls the IPC
  const own = new Set(['services/exportFile.ts', 'services/projectFile.ts'])
  const root = new URL('../../src/renderer/src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.tsx?$/.test(f) && !own.has(f))
  assert.ok(files.length > 50, 'the scan sees the renderer')
  const bypass = []
  for (const f of files) {
    const src = await read(f)
    if (/createObjectURL|\.download\s*=|electronAPI\??\.fileExport/.test(src)) bypass.push(f)
  }
  assert.deepEqual(bypass, [], 'export through services/exportFile.ts')
  for (const f of ['services/projectFile.ts', 'services/exportFile.ts']) {
    const src = await read(f)
    assert.match(src, /refusalOf\(err\)[\s\S]{0,200}i18n\.t\(refused\.key/, `${f}: a refusal is said in its own sentence (file, folder, disk)`)
    assert.match(src, /safeFileName\(/, `${f}: the suggested name is made safe`)
  }
  assert.match(await read('services/exportFile.ts'), /window\.alert\(message\)/, 'an export failure is said above the open dialog')
  const de = JSON.parse(await read('i18n/de.json'))
  assert.match(de.func.fileReadOnly, /schreibgeschützt[\s\S]*Nichts wurde geschrieben/)
})

// ── Attributes, links in linked folders, unreadable files, read-only disks ──

const XATTR_TAGS = 'com.apple.metadata:_kMDItemUserTags'
// a real Finder tag: the binary plist ["Rot\n6"] that Finder writes for the red tag
const RED_TAG = '62706c6973743030a10155526f740a36080a0000000000000101000000000000000200000000000000000000000000000010'
const xattrHex = (f, name) => execFileSync('xattr', ['-px', name, f], { encoding: 'utf8' }).replace(/\s+/g, '').toLowerCase()

test('a save keeps the old file\'s extended attributes, Finder tags among them', { skip: process.platform !== 'darwin' && 'macOS only (xattr)' }, async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterküche.abrichten.json')
    await writeFile(f, 'alt')
    execFileSync('xattr', ['-wx', XATTR_TAGS, RED_TAG, f])
    execFileSync('xattr', ['-w', 'de.abrichten.probe', 'bleibt', f])
    await chmod(f, 0o640)
    await safeWriteFile(f, '{"neu":true}')
    assert.equal(await readFile(f, 'utf8'), '{"neu":true}')
    assert.equal(xattrHex(f, XATTR_TAGS), RED_TAG, 'the Finder tag stays')
    assert.equal(execFileSync('xattr', ['-p', 'de.abrichten.probe', f], { encoding: 'utf8' }).trim(), 'bleibt')
    assert.equal((await stat(f)).mode & 0o7777, 0o640)
    assert.deepEqual(await readdir(d), ['Musterküche.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a link without a target points relative to the real folder of the link', { skip: NO_LINKS }, async () => {
  const d = await folder()
  try {
    await mkdir(join(d, 'echt', 'tief'), { recursive: true })
    await symlink('echt/tief', join(d, 'kurz'))                       // a folder link
    await symlink('../ziel.abrichten.json', join(d, 'kurz', 'l.abrichten.json'))
    await safeWriteFile(join(d, 'kurz', 'l.abrichten.json'), 'neu')
    // the system reads ".." from the real folder echt/tief, so the link now finds echt/ziel.abrichten.json
    assert.equal(await readFile(join(d, 'echt', 'ziel.abrichten.json'), 'utf8'), 'neu')
    assert.equal(await readFile(join(d, 'kurz', 'l.abrichten.json'), 'utf8'), 'neu', 'the link reads the new content')
    assert.deepEqual((await readdir(d)).sort(), ['echt', 'kurz'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('an old file that may not be read still saves, and a failing chmod is not a refusal', { skip: NO_BITS }, async () => {
  const d = await folder()
  const f = join(d, 'nur-schreiben.abrichten.json')
  try {
    await writeFile(f, 'alt')
    await chmod(f, 0o200)                                            // write, but not read
    await safeWriteFile(f, 'neu')
    assert.equal((await stat(f)).mode & 0o7777, 0o200, 'the bits stay')
    await chmod(f, 0o600)
    assert.equal(await readFile(f, 'utf8'), 'neu')
    // a disk that does not take the bits (chmod fails with EPERM): the file is written all the same
    await chmod(f, 0o200)
    const probe = await open(f, 'w')
    const FileHandle = Object.getPrototypeOf(probe)
    await probe.close()
    const eperm = async () => { throw Object.assign(new Error('EPERM: operation not permitted, fchmod'), { code: 'EPERM' }) }
    mock.method(FileHandle, 'chmod', eperm)
    syncBuiltinESMExports()
    try {
      await safeWriteFile(f, 'neu 2')
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    await chmod(f, 0o600)
    assert.equal(await readFile(f, 'utf8'), 'neu 2')
    assert.deepEqual(await readdir(d), ['nur-schreiben.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a disk that may not be written (EROFS) is said as the disk, not as a locked file', async () => {
  const d = await folder()
  const f = join(d, 'neu.abrichten.json')
  try {
    mock.method(fsp, 'open', async () => { throw Object.assign(new Error('EROFS: read-only file system, open'), { code: 'EROFS' }) })
    syncBuiltinESMExports()
    try {
      await assert.rejects(safeWriteFile(f, 'neu'), refused(f, 'volume'))
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.deepEqual(await readdir(d), [])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('the renderer says a locked file, a locked folder and a read-only disk each in its own sentence', async () => {
  const ipc = (e) => new Error(`Error invoking remote method 'file:save': ReadOnlyFileError: ${e.message}`)
  const p = '/Volumes/Stick/Musterküche.abrichten.json'
  assert.deepEqual(refusalOf(ipc(new main.ReadOnlyFileError(p))), { key: 'func.fileReadOnly', name: 'Musterküche.abrichten.json', folder: 'Stick' })
  assert.deepEqual(refusalOf(ipc(new main.ReadOnlyFileError(p, 'folder'))), { key: 'func.folderReadOnly', name: 'Musterküche.abrichten.json', folder: 'Stick' })
  assert.deepEqual(refusalOf(ipc(new main.ReadOnlyFileError(p, 'volume'))), { key: 'func.volumeReadOnly', name: 'Musterküche.abrichten.json', folder: 'Stick' })
  assert.equal(refusalOf(new Error('ENOSPC: no space left on device')), null)
  for (const lang of ['de', 'en']) {
    const m = JSON.parse(await readFile(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')).func
    assert.match(m.folderReadOnly, /\{\{folder\}\}/)
    assert.doesNotMatch(m.volumeReadOnly, /Finder/, `${lang}: the Finder advice does not help for a disk`)
  }
  const de = JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')).func
  for (const k of ['fileReadOnly', 'folderReadOnly', 'volumeReadOnly']) assert.match(de[k], /schreibgeschützt[\s\S]*Nichts wurde geschrieben/, k)
})

// ── Refusals that pass, folders that refuse new files, what a save cannot keep (E10, E11, E12, E37) ──
// Before: any EPERM was "read-only" at once, with no second try, although on Windows a virus scanner or a
// sync client holds a file for a moment (E10); a folder that refuses new files by a protection was called
// read-only with Finder advice (E11); a hard link and lost attributes went unsaid (E12, E37); a temporary
// file that could not be removed after a failure was not mentioned (E37).

test('a refusal that may pass is tried again: Windows EPERM, EACCES and EBUSY, elsewhere only EBUSY', () => {
  assert.equal(main.isTransientRefusal('EPERM', 'win32'), true)
  assert.equal(main.isTransientRefusal('EACCES', 'win32'), true)
  assert.equal(main.isTransientRefusal('EBUSY', 'darwin'), true)
  assert.equal(main.isTransientRefusal('EPERM', 'darwin'), false, 'on macOS EPERM is a lock, not a moment')
  assert.equal(main.isTransientRefusal('ENOSPC', 'win32'), false)
  const total = main.RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)
  assert.ok(total >= 1000 && total <= 3000, `waits about a second or two in all (${total} ms)`)
})

test('a file held open for a moment by another program (a virus scanner) is saved once it lets go', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    await writeFile(f, 'alt')
    // on Windows a rename over a file that another handle holds open fails with EPERM (measured)
    const held = await open(f, 'r')
    setTimeout(() => void held.close(), 150)
    await safeWriteFile(f, 'neu')
    assert.equal(await readFile(f, 'utf8'), 'neu')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a file held open the whole time is refused as in use, not as read-only, and nothing changes', { skip: !WIN && 'Windows only (elsewhere an open file can be replaced)' }, async () => {
  const d = await folder()
  const f = join(d, 'Musterregal.abrichten.json')
  const held = await (async () => { await writeFile(f, 'alt'); return open(f, 'r') })()
  try {
    await assert.rejects(safeWriteFile(f, 'neu'), (err) => {
      assert.ok(err.message.startsWith(`abrichten:in-use ${f}`), err.message)
      assert.equal(refusalOf(new Error(`Error invoking remote method 'file:save': FileInUseError: ${err.message}`)).key, 'func.fileInUse')
      return true
    })
    await held.close()
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'])
  } finally { await held.close().catch(() => {}); await rm(d, { recursive: true, force: true }) }
})

test('a folder that refuses new files by a protection (EPERM) is said as such, and nothing changes', async () => {
  const d = await folder()
  const f = join(d, 'Musterregal.abrichten.json')
  try {
    await writeFile(f, 'alt')
    const realOpen = fsp.open
    mock.method(fsp, 'open', async (p, ...rest) => {
      if (String(p).endsWith('.tmp')) throw Object.assign(new Error('EPERM: operation not permitted, open'), { code: 'EPERM' })
      return realOpen(p, ...rest)
    })
    syncBuiltinESMExports()
    try {
      await assert.rejects(safeWriteFile(f, 'neu'), (err) => err.message === `abrichten:no-new-files ${f}`)
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(refusalOf(new Error(`abrichten:no-new-files ${f}`)).key, 'func.folderNoNewFiles')
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('Windows: a folder whose access list denies creating files refuses the save before anything is written', { skip: !WIN && 'Windows only (icacls)' }, async () => {
  const d = await folder()
  const box = join(d, 'geschuetzt')
  const user = userInfo().username
  try {
    await mkdir(box)
    const f = join(box, 'Musterregal.abrichten.json')
    await writeFile(f, 'alt')
    execFileSync('icacls', [box, '/deny', `${user}:(WD)`], { windowsHide: true })   // "create files / write data"
    try {
      await assert.rejects(safeWriteFile(f, 'neu'), (err) => err.message === `abrichten:no-new-files ${f}`)
    } finally { execFileSync('icacls', [box, '/remove:d', user], { windowsHide: true }) }
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(await readdir(box), ['Musterregal.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

// E37: an old file whose access list forbids deleting it. Reported as "folder read-only" with the temporary file left
// behind; measured on Windows, the path did not even resolve (realpath EPERM) and the save failed with the raw error.
// Replacing it would still go through (the folder lets its owner delete files) and drop the file's own entries, as the
// new file takes the folder's. Now the file's protection is kept: refused before anything is written, said as such
// (abrichten:protected), nothing changes and no temporary file stays.
test('Windows: an old file whose access list forbids deleting it is refused as protected, nothing written or left behind', { skip: !WIN && 'Windows only (icacls)' }, async () => {
  const d = await folder()
  const user = userInfo().username
  const f = join(d, 'Musterregal.abrichten.json')
  try {
    await writeFile(f, 'alt')
    execFileSync('icacls', [f, '/deny', `${user}:(D)`], { windowsHide: true })   // "delete"
    try {
      await assert.rejects(safeWriteFile(f, 'neu'), (err) => {
        assert.equal(err.message, `abrichten:protected ${f}`)
        assert.equal(refusalOf(new Error(`Error invoking remote method 'file:save': ProtectedFileError: ${err.message}`)).key, 'func.fileProtected')
        return true
      })
      await assert.rejects(main.writeProjectFile(f, 'neu', 'current'), /abrichten:protected/)
    } finally { execFileSync('icacls', [f, '/remove:d', user], { windowsHide: true }) }
    assert.equal(await readFile(f, 'utf8'), 'alt')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a second hard link keeps the old content, and the save says so', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    const other = join(d, 'Werkstatt-Kopie.abrichten.json')
    await writeFile(f, 'alt')
    await link(f, other)
    const notes = await safeWriteFile(f, 'neu')
    assert.deepEqual(notes, [{ kind: 'hardLinks', others: 1 }])
    assert.equal(await readFile(f, 'utf8'), 'neu')
    assert.equal(await readFile(other, 'utf8'), 'alt', 'the atomic replace makes them two files')
    assert.deepEqual(await safeWriteFile(f, 'neu 2'), [], 'now one name only')
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('permission bits that could not be kept are said, not only logged', async () => {
  const d = await folder()
  const f = join(d, 'Musterregal.abrichten.json')
  try {
    await writeFile(f, 'alt')
    const probe = await open(f, 'r')
    const FileHandle = Object.getPrototypeOf(probe)
    await probe.close()
    mock.method(FileHandle, 'chmod', async () => { throw Object.assign(new Error('EPERM: operation not permitted, fchmod'), { code: 'EPERM' }) })
    syncBuiltinESMExports()
    let notes
    try { notes = await safeWriteFile(f, 'neu') } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.equal(await readFile(f, 'utf8'), 'neu')
    // on macOS cp -p keeps them first, so only a failing cp leaves the bits to chmod
    if (process.platform !== 'darwin') assert.deepEqual(notes, [{ kind: 'attributes', kept: 'none' }])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('a temporary file that cannot be removed after a failure is named, and the sentence says so', async () => {
  const d = await folder()
  const f = join(d, 'Musterregal.abrichten.json')
  try {
    await writeFile(f, 'alt')
    mock.method(fsp, 'rename', async () => { throw Object.assign(new Error('ENOSPC: no space left on device, rename'), { code: 'ENOSPC' }) })
    mock.method(fsp, 'unlink', async () => { throw Object.assign(new Error('EACCES: permission denied, unlink'), { code: 'EACCES' }) })
    syncBuiltinESMExports()
    let message = ''
    try {
      await assert.rejects(safeWriteFile(f, 'neu'), (err) => { message = err.message; return true })
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.match(message, /^ENOSPC[^\n]*\nabrichten:left-behind .*Musterregal\.abrichten\.json\.\d+-[0-9a-f]{8}\.tmp$/)
    assert.equal(ipcErrorReason(new Error(message)), 'ENOSPC: no space left on device, rename', 'the reason without the mark')
    const refused = refusalOf(new Error(`abrichten:read-only-folder ${f}\nabrichten:left-behind ${join(d, '.Musterregal.abrichten.json.1-0a0b0c0d.tmp')}`))
    assert.deepEqual(refused, { key: 'func.folderReadOnly', name: 'Musterregal.abrichten.json', folder: basename(d), leftBehind: '.Musterregal.abrichten.json.1-0a0b0c0d.tmp' })
    assert.equal(main.LEFT_BEHIND_MARK, renderer.LEFT_BEHIND_MARK)
    assert.equal(main.IN_USE_MARK, renderer.IN_USE_MARK)
    assert.equal(main.NO_NEW_FILES_MARK, renderer.NO_NEW_FILES_MARK)
    assert.equal(main.PROTECTED_MARK, renderer.PROTECTED_MARK)
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('the new sentences exist in German and English', async () => {
  for (const lang of ['de', 'en']) {
    const m = JSON.parse(await readFile(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')).func
    for (const k of ['fileInUse', 'folderNoNewFiles', 'fileProtected', 'tempLeftBehind', 'attributesNotKept', 'bitsNotKept', 'hardLinksKeepOld_one', 'hardLinksKeepOld_other', 'exportOverProject']) {
      assert.ok(m[k], `${lang}: func.${k}`)
    }
    assert.doesNotMatch(m.fileInUse, /schreibgeschützt|read-only/, `${lang}: in use is not read-only`)
  }
})

// ── The guarded write of project files (spec 01 and 02, decision 0018) ──────
// Window and scripts write a project file only over the version they read, under one claim, and read it back.

const hashOf = (s) => main.contentHash(Buffer.from(s, 'utf8'))

test('guarded write: over the expected version it writes and reads back; over another it writes nothing', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    await writeFile(f, 'v1')
    const { revision } = await main.writeProjectFile(f, 'v2', new Set([hashOf('v1')]))
    assert.equal(revision.hash, hashOf('v2'))
    assert.equal(revision.path, f)
    assert.equal(await readFile(f, 'utf8'), 'v2')
    // a script wrote in between: the window's expected version is no longer there
    await writeFile(f, 'v3 vom Skript')
    const before = await readFile(f)
    await assert.rejects(main.writeProjectFile(f, 'v4', new Set([hashOf('v2')])), /abrichten:project-file-changed /)
    assert.deepEqual(await readFile(f), before, 'byte-identical')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'], 'no temporary file and no claim left')
    // a new file: expected "no file"
    const g = join(d, 'neu.abrichten.json')
    await main.writeProjectFile(g, 'n1', new Set([null]))
    await assert.rejects(main.writeProjectFile(g, 'n2', new Set([null])), /changed/)
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('guarded write: a change during the write is caught before the rename', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    await writeFile(f, 'v1')
    const probe = await open(f, 'r')
    const FileHandle = Object.getPrototypeOf(probe)
    await probe.close()
    const realSync = FileHandle.sync
    // another program writes the file while the temporary file is being flushed
    mock.method(FileHandle, 'sync', async function () { await writeFile(f, 'dazwischen'); return realSync.call(this) })
    syncBuiltinESMExports()
    try {
      await assert.rejects(main.writeProjectFile(f, 'v2', new Set([hashOf('v1')])), /changed/)
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.equal(await readFile(f, 'utf8'), 'dazwischen')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'])
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('one claim: a writer that holds it makes the other wait for nothing (busy); a claim left by a crash is taken over', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    await writeFile(f, 'v1')
    const claim = main.claimNameFor(f)
    assert.equal(basename(claim).length < 40, true, 'short, whatever the file is called')
    // a live writer (this very process, as another tool would be) holds it
    await writeFile(claim, JSON.stringify({ pid: process.pid, host: (await import('node:os')).hostname(), at: Date.now() }))
    await assert.rejects(main.writeProjectFile(f, 'v2', 'current'), /abrichten:project-file-busy /)
    assert.equal(await readFile(f, 'utf8'), 'v1')
    // left by a process that is gone: taken over
    await writeFile(claim, JSON.stringify({ pid: 2 ** 22 + 12345, host: (await import('node:os')).hostname(), at: Date.now() }))
    await main.writeProjectFile(f, 'v2', 'current')
    assert.equal(await readFile(f, 'utf8'), 'v2')
    // left on another computer (a shared folder): taken over once it is old
    await writeFile(claim, JSON.stringify({ pid: 1, host: 'werkstatt-rechner', at: 0 }))
    await assert.rejects(main.writeProjectFile(f, 'v3', 'current'), /busy/)
    const old = new Date(Date.now() - main.CLAIM_STALE_MS - 1000)
    await utimes(claim, old, old)
    await main.writeProjectFile(f, 'v3', 'current')
    assert.equal(await readFile(f, 'utf8'), 'v3')
    assert.deepEqual(await readdir(d), ['Musterregal.abrichten.json'], 'the claim is released')
  } finally { await rm(d, { recursive: true, force: true }) }
})

test('guarded write: what does not read back as written is refused as readback', async () => {
  const d = await folder()
  try {
    const f = join(d, 'Musterregal.abrichten.json')
    await writeFile(f, 'v1')
    const realRename = fsp.rename
    // a sync client puts its own version in right after the rename
    mock.method(fsp, 'rename', async (a, b) => { await realRename(a, b); await writeFile(b, 'vom Sync-Dienst') })
    syncBuiltinESMExports()
    try {
      await assert.rejects(main.writeProjectFile(f, 'v2', new Set([hashOf('v1')])), /abrichten:project-file-readback /)
    } finally { mock.restoreAll(); syncBuiltinESMExports() }
    assert.deepEqual(renderer.conflictOf(new Error(`Error invoking remote method 'file:save': ProjectFileConflict: abrichten:project-file-readback ${f}`)), { reason: 'readback', name: 'Musterregal.abrichten.json' })
  } finally { await rm(d, { recursive: true, force: true }) }
})
