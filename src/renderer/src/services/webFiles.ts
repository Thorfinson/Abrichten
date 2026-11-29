import { designFileName, type DesignObservation } from '../../../shared/designFile'
import type { ElectronAPI, FileObservation, FileRevision } from '../../../shared/projectFile'

/*
 * Files on the web page (decision 0240, services/webPage.ts). The desktop app's main process holds the project file,
 * and the window asks it first (services/projectFile.ts). A browser has no main process, so on the web page this
 * module stands in its place, as window.electronAPI, with the part of the bridge a browser can keep:
 *  - "Open" reads a file the person chooses, inside the browser; nothing is sent anywhere;
 *  - the published example is fetched from the page's own folder (examples/<name>/), with its entries file;
 *  - both are opened as the desktop app opens a file: observed first, then accepted by token, then loaded, with the
 *    load report (services/projectFile.ts openFile);
 *  - the entries of the example are shown and never written: a browser page has no file to write them to.
 * It leaves out what a browser cannot do: saving into a file (the page hands the project over as a download,
 * services/projectFile.ts), noticing a change on disk, remembering the last file. Without those members the window
 * falls back by itself, as it does in the end-to-end harness.
 *
 * Nothing here imports the app or touches the DOM while loading: the unit tests run it in Node with stand-ins.
 */

/** The project file of a published example, relative to the page */
export const examplePath = (name: string): string => `examples/${name}/${name}.abrichten.json`

/** A file the person chose: its text, or why it was not read */
export type PickedFile =
  | { name: string; text: string; modifiedAt: number }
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
  /** The example the page was opened with (?example=<name>), or null */
  startExample: string | null
  /** The app's words */
  t: (key: string, values?: Record<string, string>) => string
}

/** What the web page offers in the place of the desktop app's bridge, and the one call of its own */
export interface WebFiles extends Pick<ElectronAPI, 'fileOpen' | 'startFile' | 'acceptFile' | 'withdrawFile' | 'detachFile' | 'designRead' | 'designWrite'> {
  /** The published example `name` as read now. Nothing is held until acceptFile */
  exampleFile: (name: string) => Promise<FileObservation>
}

/** A file as observed: its revision, and the entries beside it */
interface Seen { token: string; revision: FileRevision; entries: DesignObservation }

const reasonOf = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export function createWebFiles({ examples, read, pick, hash, startExample, t }: WebFilesDeps): WebFiles {
  let count = 0
  /** The file last observed: only its token is accepted, as only the revision last read is on the desktop */
  let last: Seen | null = null
  /** The file the window holds, and the one it held before (for a withdrawn accept) */
  let held: Seen | null = null
  let before: Seen | null = null
  let start = startExample

  async function observe(path: string, target: string, content: string, modifiedAt: number, entries: DesignObservation): Promise<FileObservation> {
    const revision = { path, target, hash: await hash(content) }
    last = { token: `web:${++count}`, revision, entries }
    return { kind: 'file', token: last.token, revision, content, modifiedAt }
  }

  async function exampleFile(name: string): Promise<FileObservation> {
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
    let entries: DesignObservation
    try {
      const text = await read(`examples/${name}/${entriesName}`)
      entries = text === null ? { kind: 'none', name: entriesName } : { kind: 'file', name: entriesName, hash: await hash(text), content: text }
    } catch (err) {
      entries = { kind: 'unavailable', name: entriesName, reason: reasonOf(err) }
    }
    return observe(path, `web:example:${name}`, content, 0, entries)
  }

  return {
    exampleFile,

    async fileOpen() {
      const file = await pick()
      if (!file) return null
      if ('reason' in file) return { kind: 'unavailable', path: file.name, reason: file.reason }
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
      return held.revision
    },

    async withdrawFile(token) {
      if (held?.token === token) held = before
    },

    async detachFile() {
      held = null
      before = null
    },

    async designRead(projectTarget, knownHash) {
      if (!held || held.revision.target !== projectTarget) return { kind: 'noProject' }
      const entries = held.entries
      if (entries.kind === 'file' && knownHash && knownHash === entries.hash) return { kind: 'same', name: entries.name, hash: entries.hash }
      return entries
    },

    async designWrite() {
      throw new Error(t('webPage.entriesNotWritten'))
    }
  }
}

/** A project file is far below this (utils/changedFile.ts MAX_FILE_CHARS); a larger one is not read into the page */
const MAX_FILE_BYTES = 50_000_000

/** The chosen file's text, read inside the browser as the main process reads a file: UTF-8 only, a byte order mark kept */
async function readPicked(file: File): Promise<PickedFile> {
  if (file.size > MAX_FILE_BYTES) return { name: file.name, reason: 'file too large' }
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
    return { name: file.name, text, modifiedAt: file.lastModified }
  } catch {
    return { name: file.name, reason: 'not UTF-8' }
  }
}

/** The browser's own file dialog; the file is read by the page and goes nowhere */
function pickFile(doc: Document): Promise<PickedFile | null> {
  return new Promise((done) => {
    const input = doc.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.hidden = true
    // in the document while the dialog is open, so the element and its events are not collected with it
    const finish = (result: Promise<PickedFile | null>): void => { input.remove(); void result.then(done) }
    input.addEventListener('change', () => finish(input.files?.[0] ? readPicked(input.files[0]) : Promise.resolve(null)))
    input.addEventListener('cancel', () => finish(Promise.resolve(null)))
    doc.body.append(input)
    input.click()
  })
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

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
