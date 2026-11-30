#!/usr/bin/env node
/*
 * A project as one bundle, without the window (docs/specs/11-assistant-and-bundle.md part 9; decisions 0354, 0355).
 * A project is a folder: the project file, its entries file beside it, attachments/ with the files the entries rest
 * on, and documents/ with generated documents. The same folder as one zip file, <name>.abrichten.zip, is the bundle
 * the web page opens and downloads. This command packs a folder, unpacks a bundle, says what either holds, and puts
 * a file into attachments/ — with the functions the desktop app calls (src/main/bundleFolder.ts, src/shared/bundle.ts),
 * so the rules are the same.
 *
 *   node scripts/bundle.mjs pack PROJECT_FILE [BUNDLE] [--documents] [--dry-run]
 *   node scripts/bundle.mjs unpack BUNDLE FOLDER [--dry-run]
 *   node scripts/bundle.mjs list PROJECT_FILE|BUNDLE
 *   node scripts/bundle.mjs attach PROJECT_FILE FILE
 *
 *   pack     the project's folder as a bundle: the project file and the entries file as they are on disk, byte for
 *            byte, and every file of attachments/ that is named as an attachment is (<sha256>.<ext>), also one no
 *            entry names. BUNDLE: where to write it (default: beside the project file, named after it). It replaces
 *            a bundle that is there, and no other file. --documents: with the folder's documents/ as it is (write it
 *            first: node scripts/export-documents.mjs PROJECT_FILE <folder>/documents). Nothing else of the folder
 *            goes in: never a key, the settings or the window's own marks.
 *   unpack   the bundle into FOLDER when that is empty or not there yet, else into a new folder inside it, named
 *            after the project. Nothing is written over a file that is there. What the zip holds besides a project
 *            is named and not written.
 *   list     what a project's folder or a bundle holds: the project file and the entries file with their SHA-256,
 *            and every attachment with the entries that name it and whether its file is there (present, missing,
 *            damaged: its bytes are not what its name says). Files no entry names are listed too. Nothing is written.
 *   attach   stores FILE in the project's attachments/ under the hash of its bytes, and prints what an entry then
 *            names: { "action": "attach", "args": ["E3", { "hash": …, "type": …, "name": … }] } for
 *            scripts/edit-design.mjs. A data sheet (PDF), a photo (JPEG, PNG, WebP, GIF, HEIC) or a text file.
 *
 * The result is one JSON object on stdout. Exit code 0: done (or, with --dry-run, would be done); 1: refused, nothing
 * written; 2: wrong use of the command.
 *
 * As a module: import { packProject, unpackBundleFile, listBundle, attachFile } from './scripts/bundle.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
// the app's TypeScript sources, with every import form they use (scripts/lib/app.mjs)
import { app, packageVersion } from './lib/app.mjs'

const { BundleRefusal, attachmentReport, bundleBytes, bundleFileName, isZip, namedAttachments } = await app('shared/bundle.ts')
const { addAttachment, packProjectFolder, readBundleFile, readProjectFolder, unpackFolderFor, unpackInto } = await app('main/bundleFolder.ts')
const { designPathFor } = await app('main/designFile.ts')
const { safeWriteFile, writeTarget } = await app('main/safeWrite.ts')

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const fileOf = (f) => (f ? { file: f.name, bytes: f.bytes.length, sha256: sha256(f.bytes) } : null)

class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** A refusal of the layout's rules, in a sentence (the window says the same from its own words) */
const REFUSED = {
  notZip: (d) => `Not a bundle: the file is no zip file${d ? ` (${d})` : ''}.`,
  noProject: () => 'Not a bundle: the zip file holds no project file (one *.abrichten.json at its top).',
  severalProjects: (d) => `Not a bundle: the zip file holds several project files (${d}); a bundle is one project.`,
  tooLarge: (d) => `Too large for a bundle (${d} bytes): a bundle is packed and read in memory.`,
  unsafeName: (d) => `A name the layout of a project does not have: ${d}`,
  twice: (d) => `The same file twice: ${d}`,
  folderNotEmpty: (d) => `Nothing is written over what is there: ${d}`,
  overProject: (d) => `A bundle is never written over a file of the project itself: ${d}`,
  noFolder: (d) => `Not a folder: ${d}`
}

/** What is to be said of the parts: the files with their hashes, each attachment's standing, and what is left out */
function describe(parts, report, leftOut) {
  return {
    project: fileOf(parts.project),
    entries: fileOf(parts.entries),
    attachments: report.named.map((a) => ({ file: a.file, ...(a.name ? { name: a.name } : {}), type: a.type, entries: a.entries, state: a.state, ...(a.size !== undefined ? { bytes: a.size } : {}) })),
    // kept, and named: a file in attachments/ that no entry names
    unnamed: report.unnamed.map((f) => ({ file: f.name, bytes: f.size })),
    documents: parts.documents.length,
    bytes: bundleBytes(parts),
    leftOut
  }
}

/** A run that never throws for a refusal: { ok: false, error: { code, message, details } } */
async function run(result, op) {
  try {
    await op()
    result.ok = true
  } catch (err) {
    if (err instanceof BundleRefusal) result.error = { code: err.code, message: REFUSED[err.code]?.(err.detail) ?? err.message }
    else if (err instanceof Refusal) result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    else if (err?.code === 'ENOENT') result.error = { code: 'not-found', message: `No such file: ${err.path ?? ''}` }
    else throw err
  }
  return result
}

/**
 * Packs the folder of `projectFile` into a bundle at `out` (default: beside the project file, named after it).
 * `documents`: with the folder's documents/. Never throws for a refused run.
 */
export function packProject(projectFile, out = null, { documents = false, dryRun = false } = {}) {
  const projectPath = resolve(projectFile)
  const result = { ok: false, command: 'pack', dryRun, version: packageVersion, file: projectPath }
  return run(result, async () => {
    const bundle = resolve(out ?? join(dirname(projectPath), bundleFileName(basename(projectPath))))
    result.bundle = bundle
    const packed = await packProjectFolder(projectPath, documents ? 'folder' : null)
    Object.assign(result, describe(packed.parts, packed.report, packed.leftOut))
    result.bundleBytes = packed.bytes.length
    result.bundleSha256 = sha256(packed.bytes)
    // never over a file of the project, and over another file only when that is a bundle
    const target = await writeTarget(bundle)
    if (target === await writeTarget(projectPath) || target === await writeTarget(designPathFor(projectPath))) throw new BundleRefusal('overProject', basename(bundle))
    const there = await readFile(target).catch((err) => { if (err.code === 'ENOENT') return null; throw err })
    if (there && !isZip(there)) throw new Refusal('not-a-bundle', `${bundle} is there and is no bundle; it is not replaced.`)
    if (dryRun) { result.written = false; return }
    await safeWriteFile(bundle, packed.bytes)
    result.written = true
  })
}

/** Unpacks the bundle into `folder`, by the rule of the desktop app's "Open". Never throws for a refused run */
export function unpackBundleFile(bundleFile, folder, { dryRun = false } = {}) {
  const bundle = resolve(bundleFile)
  const result = { ok: false, command: 'unpack', dryRun, version: packageVersion, bundle }
  return run(result, async () => {
    const reading = await readBundleFile(bundle)
    if (!reading) throw new BundleRefusal('notZip')
    const into = await unpackFolderFor(resolve(folder), reading.project.name)
    result.folder = into
    result.file = join(into, reading.project.name)
    const files = reading.attachments.map((a) => ({ name: a.name, size: a.bytes.length, hash: sha256(a.bytes) }))
    Object.assign(result, describe(reading, attachmentReport(namedAttachments(parsed(reading.entries)), files), reading.leftOut))
    if (dryRun) { result.written = false; return }
    result.files = (await unpackInto(reading, into)).written
    result.written = true
  })
}

/** An entries file's JSON, or null when there is none or it does not read (said by whoever reads the entries) */
function parsed(entries) {
  if (!entries) return null
  try { return JSON.parse(Buffer.from(entries.bytes).toString('utf8')) } catch { return null }
}

/** What a project's folder (by its project file) or a bundle holds. Never throws for a refused run */
export function listBundle(path) {
  const file = resolve(path)
  const result = { ok: false, command: 'list', version: packageVersion }
  return run(result, async () => {
    if (!(await stat(file)).isFile()) throw new Refusal('not-a-file', `${file} is not a file.`)
    const reading = await readBundleFile(file)
    if (reading) {
      result.bundle = file
      const files = reading.attachments.map((a) => ({ name: a.name, size: a.bytes.length, hash: sha256(a.bytes) }))
      Object.assign(result, describe(reading, attachmentReport(namedAttachments(parsed(reading.entries)), files), reading.leftOut))
    } else {
      result.file = file
      const folder = await readProjectFolder(file, 'folder')
      Object.assign(result, describe(folder.parts, folder.report, folder.leftOut))
    }
  })
}

/** Stores `file` in the attachments/ of the project at `projectFile`. Never throws for a refused run */
export function attachFile(projectFile, file) {
  const projectPath = resolve(projectFile)
  const result = { ok: false, command: 'attach', version: packageVersion, file: projectPath }
  return run(result, async () => {
    if (!(await stat(projectPath)).isFile()) throw new Refusal('not-a-file', `${projectPath} is not a file.`)
    const name = basename(resolve(file))
    let added
    try {
      added = await addAttachment(projectPath, name, await readFile(resolve(file)))
    } catch (err) {
      if (/abrichten:attachment-type/.test(err?.message ?? '')) throw new Refusal('type', `${name}: not a kind of file an entry takes (a PDF, a picture as JPEG, PNG, WebP, GIF or HEIC, or a text file).`)
      throw err
    }
    result.attachment = { file: added.file, bytes: added.size }
    // what an entry then names, as scripts/edit-design.mjs takes it
    result.names = { hash: added.hash, type: added.type, name }
  })
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = [
  'Usage: node scripts/bundle.mjs pack PROJECT_FILE [BUNDLE] [--documents] [--dry-run]',
  '       node scripts/bundle.mjs unpack BUNDLE FOLDER [--dry-run]',
  '       node scripts/bundle.mjs list PROJECT_FILE|BUNDLE',
  '       node scripts/bundle.mjs attach PROJECT_FILE FILE'
].join('\n')

function usage(why) {
  process.stderr.write(`${why ? `${why}\n` : ''}${USAGE}\n`)
  return 2
}

async function main(argv) {
  const flags = { documents: false, dryRun: false }
  const rest = []
  for (const a of argv) {
    if (a === '--documents') flags.documents = true
    else if (a === '--dry-run') flags.dryRun = true
    else if (a.startsWith('--')) return usage(`unknown option ${a}`)
    else rest.push(a)
  }
  const [command, ...args] = rest
  let result
  if (command === 'pack' && (args.length === 1 || args.length === 2)) result = await packProject(args[0], args[1] ?? null, flags)
  else if (command === 'unpack' && args.length === 2 && !flags.documents) result = await unpackBundleFile(args[0], args[1], flags)
  else if (command === 'list' && args.length === 1 && !flags.documents && !flags.dryRun) result = await listBundle(args[0])
  else if (command === 'attach' && args.length === 2 && !flags.documents && !flags.dryRun) result = await attachFile(args[0], args[1])
  else return usage()
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
