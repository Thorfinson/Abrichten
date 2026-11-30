import { createReadStream } from 'fs'
import { mkdir, open, readdir, readFile, stat } from 'fs/promises'
import { createHash } from 'crypto'
import { basename, dirname, join } from 'path'
import { contentHash, safeWriteFile, writeTarget } from './safeWrite'
import { designPathFor } from './designFile'
import {
  ATTACHMENTS_DIR, BUNDLE_MAX_BYTES, DOCUMENTS_DIR, BundleRefusal, attachmentFileName, attachmentOfFileName, attachmentReport,
  attachmentTypeOf, isConversationFile, isSafeName, isZip, keptDocuments, namedAttachments, packBundle, unpackBundle,
  type AttachmentAdded, type AttachmentFile, type AttachmentReport, type BundleFile, type BundleParts, type BundleReading
} from '../shared/bundle'

/*
 * A project's folder as the bundle's layout names it (src/shared/bundle.ts, decision 0354), on a disk: the project
 * file, the entries file beside it, attachments/ and documents/. The main process reads and writes it here for the
 * window (src/main/bundleIpc.ts), and scripts/bundle.mjs calls the same functions: packing a folder into a bundle,
 * unpacking one into a folder, and the files of attachments/. Every write goes through safeWriteFile; nothing is ever
 * written over a file that is there. Nothing here needs Electron.
 */

const codeOf = (err: unknown): string | undefined => (err as NodeJS.ErrnoException | null)?.code

/** attachments/ beside a project file: in the folder of the path as chosen, as the entries file is */
export const attachmentsDirFor = (projectPath: string): string => join(dirname(projectPath), ATTACHMENTS_DIR)

/** The hash of a file's bytes, read as a stream: an attachment may be large */
function hashFile(path: string): Promise<string> {
  return new Promise((done, fail) => {
    const hash = createHash('sha256')
    createReadStream(path).on('data', (chunk) => hash.update(chunk)).on('error', fail).on('end', () => done(hash.digest('hex')))
  })
}

/** A file's hash is worked out once per version of it: its path, size and time of change */
const hashes = new Map<string, { size: number; mtimeMs: number; hash: string }>()

/** The regular files of a folder by name, sorted; none when the folder is not there */
async function filesIn(dir: string): Promise<{ name: string; path: string; size: number; mtimeMs: number }[]> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch (err) {
    if (codeOf(err) === 'ENOENT' || codeOf(err) === 'ENOTDIR') return []
    throw err
  }
  const out = []
  for (const name of names.sort()) {
    const path = join(dir, name)
    const info = await stat(path).catch(() => null)
    if (info?.isFile()) out.push({ name, path, size: info.size, mtimeMs: info.mtimeMs })
  }
  return out
}

/**
 * The files in attachments/ beside `projectPath`, each with the hash of its bytes (null: it cannot be read). Every
 * regular file is listed, also one that is not named as an attachment is: what is to be said about them is one rule
 * (src/shared/bundle.ts attachmentReport).
 */
export async function listAttachments(projectPath: string): Promise<AttachmentFile[]> {
  const out: AttachmentFile[] = []
  for (const f of await filesIn(attachmentsDirFor(projectPath))) {
    const known = hashes.get(f.path)
    let hash: string | null = known && known.size === f.size && known.mtimeMs === f.mtimeMs ? known.hash : null
    if (hash === null) {
      hash = await hashFile(f.path).catch(() => null)
      if (hash !== null) hashes.set(f.path, { size: f.size, mtimeMs: f.mtimeMs, hash })
    }
    out.push({ name: f.name, size: f.size, hash })
  }
  return out
}

/** Where a file of attachments/ lies; refused for a name that is none (a path, a name no system can hold) */
export function attachmentPath(projectPath: string, file: string): string {
  if (typeof file !== 'string' || !isSafeName(file)) throw new BundleRefusal('unsafeName', String(file))
  return join(attachmentsDirFor(projectPath), file)
}

/**
 * Stores `bytes` as an attachment of the project at `projectPath`: attachments/<sha256>.<ext>, the type by the
 * ending of `name`. The same bytes a second time are the same file, and nothing is written. Refused for a kind of
 * file an entry does not take.
 */
export async function addAttachment(projectPath: string, name: string, bytes: Uint8Array): Promise<AttachmentAdded> {
  const type = attachmentTypeOf(name)
  if (!type) throw new Error(`abrichten:attachment-type ${name}`)
  const hash = contentHash(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
  const file = attachmentFileName(hash, type)
  const path = attachmentPath(projectPath, file)
  const there = await stat(path).then((s) => s.isFile(), () => false)
  if (!there || await hashFile(path) !== hash) {
    await mkdir(attachmentsDirFor(projectPath), { recursive: true })
    await safeWriteFile(path, bytes)
  }
  return { hash, type, file, size: bytes.byteLength }
}

/** The bytes of a file of attachments/; null when it is not there */
export async function readAttachment(projectPath: string, file: string): Promise<Uint8Array | null> {
  try {
    return await readFile(attachmentPath(projectPath, file))
  } catch (err) {
    if (codeOf(err) === 'ENOENT') return null
    throw err
  }
}

/** documents/ beside a project file: in the folder of the path as chosen */
export const documentsDirFor = (projectPath: string): string => join(dirname(projectPath), DOCUMENTS_DIR)

/**
 * Stores a conversation with the assistant in documents/ beside `projectPath` (decision 0362): a new text file under
 * the name given, which must be one a saved conversation has (src/shared/bundle.ts isConversationFile). Never over a
 * file that is there: a second one of the same second gets a count. Returns the name it was written under.
 */
export async function saveConversationFile(projectPath: string, name: string, text: string): Promise<{ file: string }> {
  if (typeof name !== 'string' || !isConversationFile(name)) throw new BundleRefusal('unsafeName', String(name))
  const dir = documentsDirFor(projectPath)
  await mkdir(dir, { recursive: true })
  const stem = name.replace(/(?:-[1-9]\d?)?\.txt$/, '')
  for (let n = 1; n < 100; n++) {
    const file = n === 1 ? `${stem}.txt` : `${stem}-${n}.txt`
    const there = await stat(join(dir, file)).then(() => true, (err) => { if (codeOf(err) === 'ENOENT') return false; throw err })
    if (there) continue
    await safeWriteFile(join(dir, file), Buffer.from(text, 'utf8'))
    return { file }
  }
  throw new BundleRefusal('twice', `${DOCUMENTS_DIR}/${name}`)
}

/** The files under a folder, by their path below it with forward slashes; folders with a name no system can hold, and
 *  what lies in them, are left out and named */
async function filesBelow(dir: string, prefix = '', leftOut: string[] = []): Promise<{ files: BundleFile[]; leftOut: string[] }> {
  const files: BundleFile[] = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (err) {
    if (codeOf(err) === 'ENOENT' || codeOf(err) === 'ENOTDIR') return { files, leftOut }
    throw err
  }
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = `${prefix}${e.name}`
    if (!isSafeName(e.name)) { leftOut.push(`${DOCUMENTS_DIR}/${rel}`); continue }
    if (e.isDirectory()) files.push(...(await filesBelow(join(dir, e.name), `${rel}/`, leftOut)).files)
    else if (e.isFile()) files.push({ name: rel, bytes: await readFile(join(dir, e.name)) })
  }
  return { files, leftOut }
}

/** What a project's folder holds of the layout, as read now */
export interface FolderReading {
  parts: BundleParts
  /** the entries' attachments against the folder's: what is missing, damaged, or named by no entry */
  report: AttachmentReport
  /** what lies in attachments/ or documents/ and is no part of a bundle, by its path in the folder */
  leftOut: string[]
}

/**
 * The parts of the project at `projectPath`, read from its folder: the project file and the entries file as they
 * are on disk, byte for byte, every file of attachments/ that is named as an attachment is — also one no entry
 * names: it is kept — and the documents. `documents`: 'folder' takes the folder's documents/ as it is, a list takes
 * those (the window generates them), null none; with a list or with none, the conversations a person saved into
 * documents/ are taken from the folder as well: they are not generated and cannot be made again (decision 0362).
 * Nothing else of the folder is read: a bundle holds the layout's files.
 */
export async function readProjectFolder(projectPath: string, documents: 'folder' | BundleFile[] | null = null): Promise<FolderReading> {
  const project: BundleFile = { name: basename(projectPath), bytes: await readFile(await writeTarget(projectPath)) }
  const entriesPath = designPathFor(projectPath)
  const entriesBytes = await readFile(entriesPath).catch((err) => { if (codeOf(err) === 'ENOENT') return null; throw err })
  const entries: BundleFile | null = entriesBytes ? { name: basename(entriesPath), bytes: entriesBytes } : null
  const listed = await listAttachments(projectPath)
  const attachments: BundleFile[] = []
  const leftOut: string[] = []
  for (const f of listed) {
    if (!attachmentOfFileName(f.name)) { leftOut.push(`${ATTACHMENTS_DIR}/${f.name}`); continue }
    attachments.push({ name: f.name, bytes: await readFile(attachmentPath(projectPath, f.name)) })
  }
  let docs: BundleFile[] = []
  if (documents === 'folder') {
    const below = await filesBelow(join(dirname(projectPath), DOCUMENTS_DIR))
    docs = below.files
    leftOut.push(...below.leftOut)
  } else {
    const generated = documents ?? []
    const kept = keptDocuments((await filesBelow(join(dirname(projectPath), DOCUMENTS_DIR))).files)
    docs = [...generated, ...kept.filter((k) => !generated.some((g) => g.name.toLowerCase() === k.name.toLowerCase()))]
  }
  let design: unknown = null
  if (entriesBytes) { try { design = JSON.parse(Buffer.from(entriesBytes).toString('utf8')) } catch { /* said by whoever reads the entries */ } }
  return { parts: { project, entries, attachments, documents: docs }, report: attachmentReport(namedAttachments(design), listed), leftOut }
}

/** A project's folder as one bundle: the bytes of the zip, and what was read for it */
export async function packProjectFolder(projectPath: string, documents: 'folder' | BundleFile[] | null = null): Promise<FolderReading & { bytes: Uint8Array }> {
  const reading = await readProjectFolder(projectPath, documents)
  return { ...reading, bytes: await packBundle(reading.parts) }
}

/** The bundle at `path`, read; null when the file is no zip (a project file is opened as it is) */
export async function readBundleFile(path: string): Promise<BundleReading | null> {
  const info = await stat(path)
  if (!info.isFile()) return null
  const head = Buffer.alloc(4)
  const fh = await open(path, 'r')
  try {
    await fh.read(head, 0, 4, 0)
  } finally {
    await fh.close()
  }
  if (!isZip(head)) return null
  // packed it may be smaller than what it holds; a file that is larger already is not read at all
  if (info.size > BUNDLE_MAX_BYTES) throw new BundleRefusal('tooLarge', String(info.size))
  return unpackBundle(await readFile(path))
}

/** What the system leaves in a folder by itself: such a folder still counts as empty */
const SYSTEM_FILES = new Set(['.ds_store', 'desktop.ini', 'thumbs.db'])
const isEmptyFolder = async (dir: string): Promise<boolean> => (await readdir(dir)).every((n) => SYSTEM_FILES.has(n.toLowerCase()))

/**
 * The folder a bundle is unpacked into, for the folder a person chose: that folder when it is empty (or not there
 * yet), else a new folder inside it, named after the project. Refused when that one is there and holds something:
 * unpacking never mixes a project into another folder's files.
 */
export async function unpackFolderFor(chosen: string, projectFileName: string): Promise<string> {
  const info = await stat(chosen).catch((err) => { if (codeOf(err) === 'ENOENT') return null; throw err })
  if (info && !info.isDirectory()) throw new BundleRefusal('noFolder', chosen)
  if (!info || await isEmptyFolder(chosen)) return chosen
  const name = projectFileName.replace(/\.json$/i, '').replace(/\.abrichten$/i, '')
  if (!isSafeName(name)) throw new BundleRefusal('unsafeName', name)
  const inside = join(chosen, name)
  const there = await stat(inside).catch((err) => { if (codeOf(err) === 'ENOENT') return null; throw err })
  if (there && (!there.isDirectory() || !(await isEmptyFolder(inside)))) throw new BundleRefusal('folderNotEmpty', inside)
  return inside
}

/**
 * Writes a bundle's parts into `folder` (made when it is not there): the project file, the entries file,
 * attachments/ and documents/. Nothing is written over a file that is there: when one of the files exists, nothing
 * is written at all (BundleRefusal 'folderNotEmpty'). Returns the project file's path and what was written, by its
 * path in the folder.
 */
export async function unpackInto(reading: BundleParts, folder: string): Promise<{ folder: string; projectPath: string; written: string[] }> {
  const files: { rel: string; bytes: Uint8Array }[] = [
    { rel: reading.project.name, bytes: reading.project.bytes },
    ...(reading.entries ? [{ rel: reading.entries.name, bytes: reading.entries.bytes }] : []),
    ...reading.attachments.map((a) => ({ rel: `${ATTACHMENTS_DIR}/${a.name}`, bytes: a.bytes })),
    ...reading.documents.map((d) => ({ rel: `${DOCUMENTS_DIR}/${d.name}`, bytes: d.bytes }))
  ]
  // every name once more, here where it becomes a path: nothing leads out of the folder
  for (const f of files) if (!f.rel.split('/').every(isSafeName)) throw new BundleRefusal('unsafeName', f.rel)
  for (const f of files) {
    const there = await stat(join(folder, ...f.rel.split('/'))).then(() => true, (err) => { if (codeOf(err) === 'ENOENT' || codeOf(err) === 'ENOTDIR') return false; throw err })
    if (there) throw new BundleRefusal('folderNotEmpty', join(folder, ...f.rel.split('/')))
  }
  for (const f of files) {
    const path = join(folder, ...f.rel.split('/'))
    await mkdir(dirname(path), { recursive: true })
    await safeWriteFile(path, f.bytes)
  }
  return { folder, projectPath: join(folder, reading.project.name), written: files.map((f) => f.rel) }
}
