/*
 * The project as one bundle (docs/specs/11-assistant-and-bundle.md part 9; decisions 0354, 0355): what the main
 * process, the preload, the renderer and scripts/bundle.mjs share about it. A project is a folder with one layout,
 *
 *   <name>.abrichten.json            the project file
 *   <name>.abrichten.entwurf.json    its entries (optional; src/shared/designFile.ts)
 *   attachments/<sha256>.<ext>       the files a person added for the entries to rest on (optional)
 *   documents/                       printed documents, generated (optional; never read back), and the
 *                                    conversations with the assistant a person saved (kept; never read back)
 *
 * and the same folder as one zip file is the bundle, <name>.abrichten.zip. The desktop app works on the folder; the
 * web page opens and downloads the zip. This file holds the layout's rules, each once: the names, what is an
 * attachment, what a bundle may hold, how one is packed and read, and what is said about the attachments of a
 * project. Nothing here may use Node or the DOM; the zip library (fflate) is loaded only when a bundle is packed or
 * read.
 */
import { designFileName } from './designFile'
import type { FileObservation } from './projectFile'

/** What a bundle's name ends in: how the app tells its own zip from any other in a dialog. Its content decides (isZip) */
export const BUNDLE_EXT = '.abrichten.zip'
/** The folder of the files the entries rest on, in a project folder and in a bundle */
export const ATTACHMENTS_DIR = 'attachments'
/** The folder of the generated documents, in a project folder and in a bundle */
export const DOCUMENTS_DIR = 'documents'
/** From this size on (its unpacked content, in bytes) the web page warns: it holds a bundle in memory. 100 MB, in the
 *  decimal megabytes a file manager shows */
export const BUNDLE_WARN_BYTES = 100_000_000
/** Above this size (unpacked) a bundle is neither read nor written: it is packed and read in memory */
export const BUNDLE_MAX_BYTES = 1_000_000_000

/** The bundle's name for a project file's name: "Musterküche.abrichten.json" → "Musterküche.abrichten.zip" */
export function bundleFileName(projectFileName: string): string {
  return `${projectFileName.replace(/\.json$/i, '').replace(/\.abrichten$/i, '')}${BUNDLE_EXT}`
}

/** A zip file by its first bytes (a local file header, or the end record of an empty one), whatever it is named */
export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
}

// ── Attachments ────────────────────────────────────────────────────────────────

/**
 * What a person can add to an entry: a data sheet, a photo, a note. The media type an entry names, and the ending of
 * the file in attachments/. A fixed list of documents and pictures, nothing a system would run.
 */
export const ATTACHMENT_TYPES: Readonly<Record<string, string>> = Object.freeze({
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'text/plain': 'txt'
})
/** The endings a chosen file may have, and the type each stands for */
const TYPE_OF_ENDING: Readonly<Record<string, string>> = Object.freeze({
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', heif: 'image/heic', txt: 'text/plain'
})
/** The endings a person may choose, for a file dialog and for the sentence that refuses another */
export const ATTACHMENT_ENDINGS: readonly string[] = Object.freeze(Object.keys(TYPE_OF_ENDING))

const HASH = /^[0-9a-f]{64}$/
/** A SHA-256 as an entry and a file name write it: 64 hex digits, lower case */
export const isAttachmentHash = (v: unknown): v is string => typeof v === 'string' && HASH.test(v)
const has = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key)
export const isAttachmentType = (v: unknown): v is string => typeof v === 'string' && has(ATTACHMENT_TYPES, v)

/** The media type of a file a person adds, by the ending of its name; null: not a kind of file an entry takes */
export function attachmentTypeOf(fileName: string): string | null {
  const ending = /\.([A-Za-z0-9]+)$/.exec(fileName)?.[1].toLowerCase()
  return ending && has(TYPE_OF_ENDING, ending) ? TYPE_OF_ENDING[ending] : null
}

/** The name of an attachment's file in attachments/: its hash and the ending of its type */
export function attachmentFileName(hash: string, type: string): string {
  if (!isAttachmentHash(hash) || !isAttachmentType(type)) throw new Error(`not an attachment: ${hash} ${type}`)
  return `${hash}.${ATTACHMENT_TYPES[type]}`
}

/** What a file name in attachments/ says: the hash and the type; null when it is not named as an attachment is */
export function attachmentOfFileName(name: string): { hash: string; type: string } | null {
  const m = /^([0-9a-f]{64})\.([a-z0-9]+)$/.exec(name)
  const type = m && Object.keys(ATTACHMENT_TYPES).find((t) => ATTACHMENT_TYPES[t] === m[2])
  return m && type ? { hash: m[1], type } : null
}

/** An attachment as an entry names it (design/designModel.ts DesignAttachment), with the entry */
export interface NamedAttachment { entry: string; hash: string; type: string; name?: string }

/** A file in attachments/: its name, its size, and the SHA-256 of its bytes (null: it could not be read) */
export interface AttachmentFile { name: string; size: number; hash: string | null }

/**
 * The attachments an entries file names, read from its JSON as it is (also one with problems: what it names is still
 * named). An entry that names none, or a file that is no entries file, gives none.
 */
export function namedAttachments(design: unknown): NamedAttachment[] {
  const entries = (design as { entries?: unknown } | null)?.entries
  if (!Array.isArray(entries)) return []
  const out: NamedAttachment[] = []
  for (const e of entries as { id?: unknown; attachments?: unknown }[]) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !Array.isArray(e.attachments)) continue
    for (const a of e.attachments as { hash?: unknown; type?: unknown; name?: unknown }[]) {
      if (!a || typeof a !== 'object' || !isAttachmentHash(a.hash) || !isAttachmentType(a.type)) continue
      out.push({ entry: e.id, hash: a.hash, type: a.type, ...(typeof a.name === 'string' && a.name ? { name: a.name } : {}) })
    }
  }
  return out
}

/** One attachment the entries name, with the entries that name it and whether its file is there */
export interface AttachmentStanding {
  file: string
  hash: string
  type: string
  /** the name it was added under, as the first entry that gives one has it */
  name?: string
  entries: string[]
  /** present: the file is there and its bytes have the hash; missing: no such file; damaged: a file of that name
   *  whose bytes have another hash, or that cannot be read */
  state: 'present' | 'missing' | 'damaged'
  size?: number
}

export interface AttachmentReport {
  /** what the entries name, in the order named */
  named: AttachmentStanding[]
  /** files named as an attachment is that no entry names: kept, and named */
  unnamed: AttachmentFile[]
  /** files in attachments/ that are not named as an attachment is: left where they are, never part of a bundle */
  foreign: AttachmentFile[]
}

/**
 * What is to be said about a project's attachments (decision 0355): the entries name them, the folder holds them, and
 * the two are held against each other. Nothing is dropped and nothing is assumed: an attachment an entry names and the
 * folder lacks is missing, one whose bytes are not what its name says is damaged, and a file no entry names is kept
 * and named. The one rule for the window, the main process and scripts/bundle.mjs.
 */
export function attachmentReport(named: readonly NamedAttachment[], files: readonly AttachmentFile[]): AttachmentReport {
  const byName = new Map(files.map((f) => [f.name, f]))
  const standing = new Map<string, AttachmentStanding>()
  for (const a of named) {
    const file = attachmentFileName(a.hash, a.type)
    const known = standing.get(file)
    if (known) {
      if (!known.entries.includes(a.entry)) known.entries.push(a.entry)
      if (!known.name && a.name) known.name = a.name
      continue
    }
    const there = byName.get(file)
    standing.set(file, {
      file, hash: a.hash, type: a.type, ...(a.name ? { name: a.name } : {}), entries: [a.entry],
      state: !there ? 'missing' : there.hash === a.hash ? 'present' : 'damaged',
      ...(there ? { size: there.size } : {})
    })
  }
  const unnamed: AttachmentFile[] = []
  const foreign: AttachmentFile[] = []
  for (const f of files) {
    if (!attachmentOfFileName(f.name)) foreign.push(f)
    else if (!standing.has(f.name)) unnamed.push(f)
  }
  return { named: Array.from(standing.values()), unnamed, foreign }
}

/**
 * The files of attachments/ an entry may name now, by name: each named as an attachment is, with bytes that have the
 * hash its name says. What the design action `attach` is written against (design/designModel.ts DesignContext).
 */
export function soundAttachmentNames(files: readonly AttachmentFile[]): Set<string> {
  const names = new Set<string>()
  for (const f of files) if (attachmentOfFileName(f.name)?.hash === f.hash) names.add(f.name)
  return names
}

/** Whether a report has anything to say: an attachment missing or damaged, a file no entry names, a file that is none */
export const reportSaysSomething = (r: AttachmentReport): boolean =>
  r.unnamed.length > 0 || r.foreign.length > 0 || r.named.some((a) => a.state !== 'present')

// ── Documents that are kept ────────────────────────────────────────────────────

/**
 * A conversation with the assistant that a person saved into the project (spec 11 part 8, decision 0362): one text
 * file in documents/, named by the time it was saved. Unlike the generated documents it cannot be made again from
 * the model, so it is kept: packing a folder takes it as it lies there, and the web page holds it in the tab and hands
 * it over with "Save". Like every file of documents/ it is never read back by the app: what a conversation found
 * counts only once it is an entry.
 */
const CONVERSATION_FILE = /^assistant-conversation-\d{4}-\d{2}-\d{2}-\d{6}(?:-[1-9]\d?)?\.txt$/
export const isConversationFile = (name: string): boolean => CONVERSATION_FILE.test(name)

/** The name of a saved conversation in documents/: the day and time it was saved (local); `n` tells a second one of the same second apart */
export function conversationFileName(at: Date, n = 1): string {
  const two = (v: number): string => String(v).padStart(2, '0')
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `assistant-conversation-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}${n > 1 ? `-${n}` : ''}.txt`
}

/** Of the files of documents/, those that are kept as they are: the saved conversations. The rest is generated */
export const keptDocuments = <F extends { name: string }>(documents: readonly F[]): F[] => documents.filter((d) => isConversationFile(d.name))

// ── What a bundle holds ────────────────────────────────────────────────────────

/** A file of a bundle: its name (or its path under documents/, with forward slashes) and its bytes */
export interface BundleFile { name: string; bytes: Uint8Array }

/** The files of a project, in the layout: what a bundle is packed from and read into */
export interface BundleParts {
  project: BundleFile
  /** the entries file beside it, named by designFileName; null: none */
  entries: BundleFile | null
  /** the files of attachments/, each named <sha256>.<ext> */
  attachments: BundleFile[]
  /** the files of documents/, by their path below it */
  documents: BundleFile[]
}

/** A bundle as read: its parts, and every member of the zip that is none of them, by name. Those are not taken */
export interface BundleReading extends BundleParts {
  leftOut: string[]
}

/** Why a bundle is not packed or not read: `code` is its word (i18n bundle.refused.<code>), `detail` what it names */
export class BundleRefusal extends Error {
  readonly code: BundleRefusalCode
  readonly detail: string
  constructor(code: BundleRefusalCode, detail = '') {
    super(`${BUNDLE_REFUSED_MARK}${code}${detail ? ` ${detail}` : ''}`)
    this.name = 'BundleRefusal'
    this.code = code
    this.detail = detail
  }
}
export type BundleRefusalCode = 'notZip' | 'noProject' | 'severalProjects' | 'tooLarge' | 'unsafeName' | 'twice' | 'folderNotEmpty' | 'overProject' | 'noFolder'
const BUNDLE_REFUSED_MARK = 'abrichten:bundle-'

/** A refusal as it comes back through the bridge, or in a reason: its code and what it names; null: none */
export function bundleRefusalOf(err: unknown): { code: BundleRefusalCode; detail: string } | null {
  const text = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const m = /abrichten:bundle-([A-Za-z]+)(?: ([\s\S]*))?$/.exec(text)
  return m ? { code: m[1] as BundleRefusalCode, detail: m[2] ?? '' } : null
}

const DEVICE_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i
/**
 * One name of a file or a folder that every system can hold and that leads nowhere: no separator, no control
 * character, none of the characters Windows forbids, no dot or blank at its end, not ".", "..", or a device's name.
 */
export function isSafeName(name: string): boolean {
  return name.length > 0 && name.length <= 200 && !/[\u0000-\u001f<>:"/\\|?*]/.test(name) && !/[. ]$/.test(name) &&
    name !== '.' && name !== '..' && !DEVICE_NAMES.test(name)
}

/** A project file by its name in a bundle's root: a JSON file that is no entries file */
const isProjectName = (name: string): boolean => /\.json$/i.test(name) && !/\.entwurf\.json$/i.test(name)

/** What a bundle is checked for before it is packed: the names of the layout, each once, and the size */
function checkParts(parts: BundleParts): void {
  const { project, entries, attachments, documents } = parts
  if (!isSafeName(project.name) || !isProjectName(project.name)) throw new BundleRefusal('unsafeName', project.name)
  if (entries && entries.name !== designFileName(project.name)) throw new BundleRefusal('unsafeName', entries.name)
  const seen = new Set<string>()
  const once = (path: string): void => {
    if (seen.has(path.toLowerCase())) throw new BundleRefusal('twice', path)
    seen.add(path.toLowerCase())
  }
  for (const a of attachments) {
    if (!attachmentOfFileName(a.name)) throw new BundleRefusal('unsafeName', `${ATTACHMENTS_DIR}/${a.name}`)
    once(`${ATTACHMENTS_DIR}/${a.name}`)
  }
  for (const d of documents) {
    if (!d.name.split('/').every(isSafeName)) throw new BundleRefusal('unsafeName', `${DOCUMENTS_DIR}/${d.name}`)
    once(`${DOCUMENTS_DIR}/${d.name}`)
  }
  const size = bundleBytes(parts)
  if (size > BUNDLE_MAX_BYTES) throw new BundleRefusal('tooLarge', String(size))
}

/** The bytes a bundle's parts have, unpacked */
export function bundleBytes(parts: Pick<BundleParts, 'project' | 'entries' | 'attachments' | 'documents'>): number {
  return parts.project.bytes.length + (parts.entries?.bytes.length ?? 0) +
    parts.attachments.reduce((n, a) => n + a.bytes.length, 0) + parts.documents.reduce((n, d) => n + d.bytes.length, 0)
}

/** The time every member of a bundle carries: none of its own. The same parts give the same bytes, on every machine */
const NO_TIME = new Date(1980, 0, 1, 0, 0, 0)

/**
 * The bundle of these parts, as the bytes of a zip file: the project file and the entries file as they are, byte for
 * byte, the attachments, the documents. Nothing else can be in it: a bundle holds the files of the layout only, so
 * never a key, the settings or the window's own marks. Text is deflated; an attachment is stored as it is (a PDF and
 * a photo are packed already). Refused (BundleRefusal): a name the layout does not have, a file twice, too large.
 */
export async function packBundle(parts: BundleParts): Promise<Uint8Array> {
  checkParts(parts)
  const { zipSync } = await import('fflate')
  const files: Record<string, [Uint8Array, { level: 0 | 6; mtime: Date }]> = {}
  const text = { level: 6, mtime: NO_TIME } as const
  const stored = { level: 0, mtime: NO_TIME } as const
  files[parts.project.name] = [parts.project.bytes, text]
  if (parts.entries) files[parts.entries.name] = [parts.entries.bytes, text]
  for (const a of [...parts.attachments].sort((x, y) => (x.name < y.name ? -1 : 1))) {
    files[`${ATTACHMENTS_DIR}/${a.name}`] = [a.bytes, attachmentOfFileName(a.name)?.type === 'text/plain' ? text : stored]
  }
  for (const d of [...parts.documents].sort((x, y) => (x.name < y.name ? -1 : 1))) files[`${DOCUMENTS_DIR}/${d.name}`] = [d.bytes, text]
  return zipSync(files)
}

/**
 * A bundle's parts, read from the bytes of a zip file. The project file is the one file of its root named
 * *.abrichten.json (where there is none: the one JSON file that is no entries file); a zip of the project's folder
 * itself (everything under one folder) reads the same. Only the files
 * of the layout are taken: the project file, the entries file named after it, the files of attachments/ named as an
 * attachment is, and what lies under documents/. Every other member is named in `leftOut` and not read: nothing is
 * passed over without a word. Refused (BundleRefusal): not a zip, no project file or several, a member twice, more
 * than BUNDLE_MAX_BYTES unpacked.
 */
export async function unpackBundle(bytes: Uint8Array): Promise<BundleReading> {
  if (!isZip(bytes)) throw new BundleRefusal('notZip')
  const { unzipSync } = await import('fflate')
  // first the members by name and size, without unpacking any: what the layout takes, and whether it fits
  const members: { name: string; path: string; size: number }[] = []
  try {
    unzipSync(bytes, { filter: (f) => { members.push({ name: f.name, path: f.name.split('\\').join('/'), size: f.originalSize }); return false } })
  } catch (err) {
    throw new BundleRefusal('notZip', err instanceof Error ? err.message : String(err))
  }
  const files = members.filter((m) => !m.path.endsWith('/'))
  // a zip of the folder itself: every file under the one folder of the root
  const tops = new Set(files.map((m) => m.path.split('/')[0]))
  const prefix = files.length > 0 && tops.size === 1 && files.every((m) => m.path.includes('/')) ? `${Array.from(tops)[0]}/` : ''
  const rel = (m: { path: string }): string => m.path.slice(prefix.length)
  // the file named as the app names a project file; where there is none, the one JSON file that is no entries file
  const atTop = files.filter((m) => !rel(m).includes('/') && isProjectName(rel(m)))
  const named = atTop.filter((m) => /\.abrichten\.json$/i.test(rel(m)))
  const projects = named.length ? named : atTop
  if (projects.length === 0) throw new BundleRefusal('noProject')
  if (projects.length > 1) throw new BundleRefusal('severalProjects', projects.map(rel).join(', '))
  const projectName = rel(projects[0])
  if (!isSafeName(projectName)) throw new BundleRefusal('unsafeName', projectName)
  const entriesName = designFileName(projectName)
  const kind = (m: { path: string }): 'project' | 'entries' | 'attachment' | 'document' | null => {
    const p = rel(m)
    if (p === projectName) return 'project'
    if (p === entriesName) return 'entries'
    const parts = p.split('/')
    if (parts[0] === ATTACHMENTS_DIR && parts.length === 2 && attachmentOfFileName(parts[1])) return 'attachment'
    if (parts[0] === DOCUMENTS_DIR && parts.length >= 2 && parts.slice(1).every(isSafeName)) return 'document'
    return null
  }
  const taken = files.filter((m) => kind(m) !== null)
  const seen = new Set<string>()
  for (const m of taken) {
    const key = rel(m).toLowerCase()
    if (seen.has(key)) throw new BundleRefusal('twice', rel(m))
    seen.add(key)
  }
  const size = taken.reduce((n, m) => n + m.size, 0)
  if (size > BUNDLE_MAX_BYTES) throw new BundleRefusal('tooLarge', String(size))
  const wanted = new Set(taken.map((m) => m.name))
  let data: Record<string, Uint8Array>
  try {
    data = unzipSync(bytes, { filter: (f) => wanted.has(f.name) })
  } catch (err) {
    throw new BundleRefusal('notZip', err instanceof Error ? err.message : String(err))
  }
  const reading: BundleReading = { project: { name: projectName, bytes: data[projects[0].name] }, entries: null, attachments: [], documents: [], leftOut: [] }
  for (const m of taken) {
    const k = kind(m)
    const p = rel(m)
    if (k === 'entries') reading.entries = { name: entriesName, bytes: data[m.name] }
    else if (k === 'attachment') reading.attachments.push({ name: p.slice(ATTACHMENTS_DIR.length + 1), bytes: data[m.name] })
    else if (k === 'document') reading.documents.push({ name: p.slice(DOCUMENTS_DIR.length + 1), bytes: data[m.name] })
  }
  reading.leftOut = files.filter((m) => kind(m) === null).map((m) => m.path).sort()
  return reading
}

// ── The bridge ─────────────────────────────────────────────────────────────────

/** A file stored as an attachment: what an entry then names (the design action `attach`) */
export interface AttachmentAdded { hash: string; type: string; file: string; size: number }

/** What a person learns when a bundle was opened: where it was unpacked (the desktop app), and what was not taken */
export interface BundleOpened {
  /** the folder the bundle was unpacked into; missing on the web page, which holds it in the tab */
  folder?: string
  /** the members of the zip that are no part of a project: named, not read */
  leftOut: string[]
  /** the generated files under documents/ that the web page did not keep (the desktop app unpacks them); the saved
   *  conversations it keeps (keptDocuments) */
  documentsNotKept?: number
}

/** A document for the bundle's documents/, as the window generated it */
export interface BundleDocument { name: string; content: string }

/** A bundle written by the desktop app: where, and what is in it */
export interface BundleSaved {
  path: string
  bytes: number
  entries: boolean
  attachments: number
  documents: number
  /** what the entries name and the folder lacks, and the files of attachments/ that are no attachments: not in it */
  missing: string[]
  leftOut: string[]
}

/**
 * The calls the bridge adds for the bundle and the attachments (src/main/bundleIpc.ts, src/preload/bundle.ts; on the
 * web page services/webFiles.ts, which holds them in the tab). As for the entries file, `projectTarget` is the
 * project file the window holds: the page names no path, and the answer is for that file only.
 */
export interface BundleAPI {
  /** The files in attachments/ beside the held project file, each with the hash of its bytes */
  attachmentList?: (projectTarget: string) => Promise<AttachmentFile[]>
  /** Stores these bytes as attachments/<sha256>.<ext>, the type by the ending of `name`; the same bytes twice are one file */
  attachmentAdd?: (projectTarget: string, name: string, bytes: Uint8Array) => Promise<AttachmentAdded>
  /** The bytes of a file in attachments/; null: not there */
  attachmentRead?: (projectTarget: string, file: string) => Promise<Uint8Array | null>
  /** Opens a file of attachments/ with the system's program for it (the desktop app only) */
  attachmentOpen?: (projectTarget: string, file: string) => Promise<void>
  /** Takes a file out of attachments/: into the system's bin in the desktop app, out of the tab on the web page */
  attachmentRemove?: (projectTarget: string, file: string) => Promise<void>
  /** "Save as bundle" (the desktop app): the held project's folder as one zip file, through a save dialog; null: cancelled */
  bundleSave?: (projectTarget: string, documents: BundleDocument[] | null) => Promise<BundleSaved | null>
  /** Stores a conversation with the assistant as documents/<name> (a name conversationFileName gives): a new file,
   *  never over one that is there; the name it was written under comes back */
  documentSave?: (projectTarget: string, name: string, text: string) => Promise<{ file: string }>
}

/** A project file as observed, with what opening it as a bundle has to say */
export type BundleObservation = FileObservation & { bundle?: BundleOpened }

declare module './projectFile' {
  // the bridge's calls for the bundle, beside those of the project file and the entries file
  interface ElectronAPI extends BundleAPI {}
}
