import { designFileName, type DesignObservation } from '../../../shared/designFile'
import type { ElectronAPI, FileRevision } from '../../../shared/projectFile'
import {
  BUNDLE_MAX_BYTES, BUNDLE_WARN_BYTES, BundleRefusal, attachmentFileName, attachmentTypeOf, bundleFileName, isConversationFile, isSafeName, isZip, keptDocuments, packBundle, unpackBundle,
  type AttachmentAdded, type AttachmentFile, type BundleObservation
} from '../../../shared/bundle'

/*
 * Files on the web page (decision 0240, services/webPage.ts). The desktop app's main process holds the project file,
 * and the window asks it first (services/projectFile.ts). A browser has no main process, so on the web page this
 * module stands in its place, as window.electronAPI, with the part of the bridge a browser can keep:
 *  - "Open" reads a file the person chooses, inside the browser; nothing is sent anywhere. It takes a project file,
 *    or a bundle: the project's folder as one zip file, with its entries and its attachments (src/shared/bundle.ts,
 *    decision 0354);
 *  - the published example is fetched from the page's own folder (examples/<name>/), with its entries file;
 *  - both are opened as the desktop app opens a file: observed first, then accepted by token, then loaded, with the
 *    load report (services/projectFile.ts openFile);
 *  - a project of one's own — a file or a bundle opened, or a project saved from this tab — can have entries written
 *    and files attached: they are held here, in the tab, until "Save" hands them over (decision 0356). The entries
 *    of the published example are shown and never written;
 *  - a conversation with the assistant that the person saves is held here too, as a text file of documents/
 *    (decision 0362), and so is one that came with an opened bundle; the generated documents of a bundle are not kept;
 *  - "Save" is a download: the project file while there is nothing else, and the bundle as soon as there are entries,
 *    attachments or saved conversations (saved). The page that asks does the download; nothing here leaves the page.
 * It leaves out what a browser cannot do: saving into a file, noticing a change on disk, remembering the last file.
 * Without those members the window falls back by itself, as it does in the end-to-end harness. The page keeps
 * nothing: what is held here is in the page's memory and ends with the tab.
 *
 * Nothing here imports the app or touches the DOM while loading: the unit tests run it in Node with stand-ins.
 */

/** The project file of a published example, relative to the page */
export const examplePath = (name: string): string => `examples/${name}/${name}.abrichten.json`

/** The held file is the example published beside the page: shown, and its entries never written */
export const isExampleTarget = (target: string | null | undefined): boolean => !!target?.startsWith('web:example:')

/** A file the person chose: its text, the bytes of a bundle, or why it was not read */
export type PickedFile =
  | { name: string; text: string; modifiedAt: number }
  | { name: string; bytes: Uint8Array; modifiedAt: number }
  | { name: string; reason: string }

export interface WebFilesDeps {
  /** The examples published beside the page (the mark of index.html, services/webPage.ts) */
  examples: readonly string[]
  /** A file of the page's own folder by its path relative to the page: its text, null when it is not there. Throws when it cannot be read */
  read: (path: string) => Promise<string | null>
  /** Lets the person choose a file; null: none chosen */
  pick: () => Promise<PickedFile | null>
  /** sha256 (hex) of a text's UTF-8 bytes */
  hash: (text: string) => Promise<string>
  /** sha256 (hex) of bytes; without it, of the bytes read as the text they are (the tests' stand-in) */
  hashBytes?: (bytes: Uint8Array) => Promise<string>
  /** The example the page was opened with (?example=<name>), or null */
  startExample: string | null
  /** The app's words */
  t: (key: string, values?: Record<string, string>) => string
  /** From this size on the page warns (src/shared/bundle.ts BUNDLE_WARN_BYTES) */
  warnBytes?: number
}

/** What the tab holds of the project beside its model, and what "Save" would hand over */
export interface WebHeld {
  /** A project of one's own is held: its entries can be written and files attached. Not the published example */
  own: boolean
  /** It has entries, in the tab */
  entries: boolean
  /** The files of attachments/, in the tab */
  attachments: number
  /** The conversations with the assistant saved into documents/, in the tab */
  documents: number
  /** What "Save" downloads now: the project file alone, or the bundle */
  saves: 'file' | 'bundle'
  /** Entries, attachments or saved conversations changed in the tab since the project was opened or saved */
  unsaved: boolean
  /** The bytes held: the project file as opened or saved, the entries, the attachments */
  bytes: number
  /** The page warns: a bundle of this size is held in memory */
  large: boolean
}

/** What "Save" downloads, and the file the tab then holds */
export interface WebSaved {
  revision: FileRevision
  /** the download's name: the project file's, or the bundle's */
  name: string
  /** the bundle's bytes; null: the project file alone, as the text given */
  bytes: Uint8Array | null
}

/** What the web page offers in the place of the desktop app's bridge, and the calls of its own */
export interface WebFiles extends Pick<ElectronAPI, 'startFile' | 'acceptFile' | 'withdrawFile' | 'detachFile' | 'designRead' | 'designWrite'>,
  Required<Pick<ElectronAPI, 'attachmentList' | 'attachmentAdd' | 'attachmentRead' | 'attachmentRemove' | 'documentSave'>> {
  /** "Open": the chosen project file as read, or the project file of the chosen bundle. Nothing is held until acceptFile */
  fileOpen: () => Promise<BundleObservation | null>
  /** The published example `name` as read now. Nothing is held until acceptFile */
  exampleFile: (name: string) => Promise<BundleObservation>
  /**
   * "Save": the project as `data` under `fileName`, with the entries and attachments the tab holds: the bundle when
   * there are any, else the project file alone. The tab then holds what was saved, as a project of one's own.
   */
  save: (fileName: string, data: string) => Promise<WebSaved>
  /** What the tab holds now; the same object until it changes */
  state: () => WebHeld
  /** Told whenever state() changes; returns the unsubscribe */
  subscribe: (listener: () => void) => () => void
}

/** The entries of a held file: none, the file's text, or why it could not be read */
type HeldEntries = Extract<DesignObservation, { kind: 'none' | 'file' | 'unavailable' }>

/** A file as observed: its revision, the entries beside it and the attachments, as the tab holds them */
interface Seen {
  token: string
  revision: FileRevision
  entries: HeldEntries
  /** the files of attachments/ by name */
  attachments: Map<string, { bytes: Uint8Array; hash: string }>
  /** the conversations saved into documents/, by name (src/shared/bundle.ts keptDocuments) */
  documents: Map<string, Uint8Array>
  /** the size of the project file as opened or saved */
  projectBytes: number
  /** the entries and attachments as opened or saved (markOf): what differs from it is unsaved */
  saved: string
}

const NOTHING: WebHeld = Object.freeze({ own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false })

const reasonOf = (err: unknown): string => (err instanceof Error ? err.message : String(err))
const encode = (text: string): Uint8Array => new TextEncoder().encode(text)
/** A file's text, read as the main process reads a file: UTF-8 only, a byte order mark kept; null: not UTF-8 */
function decode(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}
/** The entries, the attachments and the saved conversations of a held file, as one word: what tells a change since it
 *  was opened or saved */
const markOf = (s: Pick<Seen, 'entries' | 'attachments' | 'documents'>): string =>
  `${s.entries.kind === 'file' ? s.entries.hash : ''}|${Array.from(s.attachments.keys()).sort().join(',')}|${Array.from(s.documents.keys()).sort().join(',')}`

export function createWebFiles({ examples, read, pick, hash, hashBytes, startExample, t, warnBytes = BUNDLE_WARN_BYTES }: WebFilesDeps): WebFiles {
  let count = 0
  /** The file last observed: only its token is accepted, as only the revision last read is on the desktop */
  let last: Seen | null = null
  /** The file the window holds, and the one it held before (for a withdrawn accept) */
  let held: Seen | null = null
  let before: Seen | null = null
  let start = startExample
  const bytesHash = hashBytes ?? ((bytes: Uint8Array) => hash(new TextDecoder().decode(bytes)))

  const listeners = new Set<() => void>()
  let current: WebHeld = NOTHING
  /** The state again, after anything that can change it */
  function changed(): void {
    let next: WebHeld = NOTHING
    if (held) {
      const entries = held.entries.kind === 'file'
      const own = !isExampleTarget(held.revision.target)
      // the entries by their characters: near enough their bytes for a size to warn at
      let bytes = held.projectBytes + (held.entries.kind === 'file' ? held.entries.content.length : 0)
      held.attachments.forEach((a) => { bytes += a.bytes.length })
      held.documents.forEach((d) => { bytes += d.length })
      next = {
        own, entries, attachments: held.attachments.size, documents: held.documents.size, saves: entries || held.attachments.size > 0 || held.documents.size > 0 ? 'bundle' : 'file',
        unsaved: own && markOf(held) !== held.saved, bytes, large: bytes > warnBytes
      }
    }
    if (JSON.stringify(next) === JSON.stringify(current)) return
    current = next
    listeners.forEach((listener) => listener())
  }

  async function observe(path: string, target: string, content: string, modifiedAt: number, entries: HeldEntries, attachments: Seen['attachments'] = new Map(), documents: Seen['documents'] = new Map()): Promise<BundleObservation & { kind: 'file' }> {
    const revision = { path, target, hash: await hash(content) }
    const seen: Seen = { token: `web:${++count}`, revision, entries, attachments, documents, projectBytes: encode(content).length, saved: '' }
    seen.saved = markOf(seen)
    last = seen
    return { kind: 'file', token: seen.token, revision, content, modifiedAt }
  }

  async function exampleFile(name: string): Promise<BundleObservation> {
    // shown as the held file: its name, and the example as its folder
    const path = `${name}/${name}.abrichten.json`
    if (!examples.includes(name)) return { kind: 'unavailable', path, reason: t('webPage.exampleNotPublished', { name }) }
    let content: string | null
    try {
      content = await read(examplePath(name))
    } catch (err) {
      return { kind: 'unavailable', path, reason: reasonOf(err) }
    }
    if (content === null) return { kind: 'unavailable', path, reason: t('webPage.exampleMissing', { name }) }
    // the entries beside it, read once with the project: the published folder does not change under the page
    const entriesName = designFileName(`${name}.abrichten.json`)
    let entries: HeldEntries
    try {
      const text = await read(`examples/${name}/${entriesName}`)
      entries = text === null ? { kind: 'none', name: entriesName } : { kind: 'file', name: entriesName, hash: await hash(text), content: text }
    } catch (err) {
      entries = { kind: 'unavailable', name: entriesName, reason: reasonOf(err) }
    }
    return observe(path, `web:example:${name}`, content, 0, entries)
  }

  /** A bundle the person chose: its project file as observed, its entries and attachments with it */
  async function openBundle(file: { name: string; bytes: Uint8Array; modifiedAt: number }): Promise<BundleObservation> {
    let reading
    try {
      reading = await unpackBundle(file.bytes)
    } catch (err) {
      return { kind: 'unavailable', path: file.name, reason: reasonOf(err) }
    }
    const content = decode(reading.project.bytes)
    if (content === null) return { kind: 'unavailable', path: reading.project.name, reason: 'not UTF-8' }
    const entriesName = designFileName(reading.project.name)
    let entries: HeldEntries = { kind: 'none', name: entriesName }
    if (reading.entries) {
      const text = decode(reading.entries.bytes)
      entries = text === null ? { kind: 'unavailable', name: entriesName, reason: 'not UTF-8' } : { kind: 'file', name: entriesName, hash: await hash(text), content: text }
    }
    const attachments: Seen['attachments'] = new Map()
    for (const a of reading.attachments) attachments.set(a.name, { bytes: a.bytes, hash: await bytesHash(a.bytes) })
    // a conversation a person saved cannot be made again: it stays with the project, in the tab (decision 0362)
    const kept = keptDocuments(reading.documents)
    const documents: Seen['documents'] = new Map(kept.map((d) => [d.name, d.bytes]))
    const seen = await observe(reading.project.name, `web:file:${reading.project.name}`, content, file.modifiedAt, entries, attachments, documents)
    // generated documents are never read back, and the page does not keep them: said, with what is no part of a project
    const notKept = reading.documents.length - kept.length
    return { ...seen, bundle: { leftOut: reading.leftOut, ...(notKept ? { documentsNotKept: notKept } : {}) } }
  }

  /** The held file, when it is the one the window names; else the bridge's refusal for a file it does not hold */
  function heldFor(projectTarget: string): Seen {
    if (!held || held.revision.target !== projectTarget) throw new Error('abrichten:design-no-project')
    return held
  }
  /** As heldFor, for a write: the published example is shown and never changed, said in the app's words */
  function ownFor(projectTarget: string): Seen {
    const seen = heldFor(projectTarget)
    if (isExampleTarget(projectTarget)) throw new Error(t('webPage.entriesNotWritten'))
    return seen
  }

  return {
    exampleFile,

    async fileOpen() {
      const file = await pick()
      if (!file) return null
      if ('reason' in file) return { kind: 'unavailable', path: file.name, reason: file.reason }
      if ('bytes' in file) return openBundle(file)
      // a browser gives a page the chosen file only, never the folder it lies in: the entries beside it stay unread
      return observe(file.name, `web:file:${file.name}`, file.text, file.modifiedAt, { kind: 'none', name: designFileName(file.name) })
    },

    async startFile() {
      const name = start
      start = null
      return name === null ? null : exampleFile(name)
    },

    async acceptFile(token) {
      // the same refusal as the main process gives for a revision that is gone (utils/changedFile.ts conflictOf)
      if (!last || last.token !== token) throw new Error(`abrichten:project-file-changed ${last?.revision.path ?? ''}`)
      before = held
      held = last
      changed()
      return held.revision
    },

    async withdrawFile(token) {
      if (held?.token === token) held = before
      changed()
    },

    async detachFile() {
      held = null
      before = null
      changed()
    },

    async designRead(projectTarget, knownHash) {
      if (!held || held.revision.target !== projectTarget) return { kind: 'noProject' }
      const entries = held.entries
      if (entries.kind === 'file' && knownHash && knownHash === entries.hash) return { kind: 'same', name: entries.name, hash: entries.hash }
      return entries
    },

    async designWrite(projectTarget, content, expectedHash) {
      const seen = ownFor(projectTarget)
      // only over the version the writer read (none expected: none there), as the main process writes the entries file
      const now = seen.entries.kind === 'file' ? seen.entries.hash : null
      if (seen.entries.kind === 'unavailable' || now !== expectedHash) throw new Error(`abrichten:project-file-changed ${seen.entries.name}`)
      const written = { kind: 'file' as const, name: seen.entries.name, hash: await hash(content), content }
      seen.entries = written
      changed()
      return { name: written.name, hash: written.hash }
    },

    async attachmentList(projectTarget): Promise<AttachmentFile[]> {
      if (!held || held.revision.target !== projectTarget) return []
      const files = held.attachments
      return Array.from(files.keys()).sort().map((file) => ({ name: file, size: files.get(file)!.bytes.length, hash: files.get(file)!.hash }))
    },

    async attachmentAdd(projectTarget, name, bytes): Promise<AttachmentAdded> {
      const seen = ownFor(projectTarget)
      const type = attachmentTypeOf(name)
      if (!type) throw new Error(`abrichten:attachment-type ${name}`)
      const fileHash = await bytesHash(bytes)
      const file = attachmentFileName(fileHash, type)
      // the tab holds every byte: more than a bundle may have is not taken
      if (!seen.attachments.has(file) && current.bytes + bytes.length > BUNDLE_MAX_BYTES) throw new BundleRefusal('tooLarge', String(current.bytes + bytes.length))
      // the same bytes twice are one file
      if (!seen.attachments.has(file)) seen.attachments.set(file, { bytes, hash: fileHash })
      changed()
      return { hash: fileHash, type, file, size: bytes.length }
    },

    async attachmentRead(projectTarget, file) {
      return heldFor(projectTarget).attachments.get(file)?.bytes ?? null
    },

    async attachmentRemove(projectTarget, file) {
      ownFor(projectTarget).attachments.delete(file)
      changed()
    },

    async documentSave(projectTarget, name, text) {
      const seen = ownFor(projectTarget)
      if (typeof name !== 'string' || !isConversationFile(name)) throw new BundleRefusal('unsafeName', String(name))
      const bytes = encode(String(text))
      if (current.bytes + bytes.length > BUNDLE_MAX_BYTES) throw new BundleRefusal('tooLarge', String(current.bytes + bytes.length))
      // never over one that is there: a second one of the same second gets a count
      const stem = name.replace(/(?:-[1-9]\d?)?\.txt$/, '')
      let file = `${stem}.txt`
      for (let n = 2; seen.documents.has(file); n++) file = `${stem}-${n}.txt`
      seen.documents.set(file, bytes)
      changed()
      return { file }
    },

    async save(fileName, data) {
      if (!isSafeName(fileName)) throw new BundleRefusal('unsafeName', fileName)
      const from = held
      const entriesName = designFileName(fileName)
      // the entries go with the project under its name now; entries that cannot be read are not handed on as entries
      const entries: HeldEntries = from?.entries.kind === 'file' ? { ...from.entries, name: entriesName } : { kind: 'none', name: entriesName }
      const attachments: Seen['attachments'] = new Map(from?.attachments ?? [])
      const documents: Seen['documents'] = new Map(from?.documents ?? [])
      const project = encode(data)
      let bytes: Uint8Array | null = null
      if (entries.kind === 'file' || attachments.size > 0 || documents.size > 0) {
        bytes = await packBundle({
          project: { name: fileName, bytes: project },
          entries: entries.kind === 'file' ? { name: entriesName, bytes: encode(entries.content) } : null,
          attachments: Array.from(attachments, ([name, a]) => ({ name, bytes: a.bytes })),
          documents: Array.from(documents, ([name, d]) => ({ name, bytes: d }))
        })
      }
      // packed without a refusal: the tab holds what was saved, as a project of one's own
      const revision = { path: fileName, target: `web:file:${fileName}`, hash: await hash(data) }
      const seen: Seen = { token: `web:${++count}`, revision, entries, attachments, documents, projectBytes: project.length, saved: '' }
      seen.saved = markOf(seen)
      last = seen
      held = seen
      before = null
      changed()
      return { revision, name: bytes ? bundleFileName(fileName) : fileName, bytes }
    },

    state: () => current,

    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    }
  }
}

/** A project file is far below this (utils/changedFile.ts MAX_FILE_CHARS); a larger one is not read into the page */
const MAX_FILE_BYTES = 50_000_000

/**
 * The chosen file, read inside the browser: a bundle by its bytes (a zip file, whatever it is named), else a project
 * file's text, read as the main process reads a file: UTF-8 only, a byte order mark kept.
 */
async function readPicked(file: File): Promise<PickedFile> {
  // a bundle may be large, and is refused only above what one may hold; the page warns long before (WebHeld.large)
  if (file.size > BUNDLE_MAX_BYTES) return { name: file.name, reason: 'file too large' }
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (isZip(head)) return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), modifiedAt: file.lastModified }
  if (file.size > MAX_FILE_BYTES) return { name: file.name, reason: 'file too large' }
  const text = decode(new Uint8Array(await file.arrayBuffer()))
  return text === null ? { name: file.name, reason: 'not UTF-8' } : { name: file.name, text, modifiedAt: file.lastModified }
}

/** The browser's own file dialog; the file is read by the page and goes nowhere */
function pickFile(doc: Document): Promise<PickedFile | null> {
  return new Promise((done) => {
    const input = doc.createElement('input')
    input.type = 'file'
    input.accept = '.json,.zip,application/json,application/zip'
    input.hidden = true
    // in the document while the dialog is open, so the element and its events are not collected with it
    const finish = (result: Promise<PickedFile | null>): void => { input.remove(); void result.then(done) }
    input.addEventListener('change', () => finish(input.files?.[0] ? readPicked(input.files[0]) : Promise.resolve(null)))
    input.addEventListener('cancel', () => finish(Promise.resolve(null)))
    doc.body.append(input)
    input.click()
  })
}

const hex = (digest: ArrayBuffer): string => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
const sha256 = async (text: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const sha256Bytes = async (bytes: Uint8Array): Promise<string> => hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))

let installed: WebFiles | null = null

/** The web page's files, once installed; null in the desktop app and the end-to-end harness */
export const webFiles = (): WebFiles | null => installed

/**
 * The web page takes its files in the place of the desktop app's bridge (main.tsx, only on the web page). The
 * example named in the address (?example=<name>) is opened as the desktop app opens the file it is started with.
 */
export function installWebFiles(win: Window, page: Pick<WebFilesDeps, 'examples' | 'startExample'>, t: WebFilesDeps['t']): WebFiles {
  installed = createWebFiles({
    ...page,
    t,
    hash: sha256,
    hashBytes: sha256Bytes,
    pick: () => pickFile(win.document),
    read: async (path) => {
      // relative to the page, so the folder may lie under any path of a host; never from the browser's cache alone
      const res = await win.fetch(new URL(path, win.document.baseURI), { cache: 'no-cache' })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.text()
    }
  })
  win.electronAPI = installed
  return installed
}
