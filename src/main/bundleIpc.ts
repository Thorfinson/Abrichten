import type { OpenDialogOptions, OpenDialogReturnValue, SaveDialogOptions, SaveDialogReturnValue } from 'electron'
import { basename, dirname, join } from 'path'
import { safeWriteFile, writeTarget } from './safeWrite'
import { designPathFor } from './designFile'
import { addAttachment, attachmentPath, listAttachments, packProjectFolder, readAttachment, readBundleFile, saveConversationFile, unpackFolderFor, unpackInto } from './bundleFolder'
import { BundleRefusal, attachmentOfFileName, bundleFileName, type BundleDocument, type BundleObservation, type BundleSaved } from '../shared/bundle'
import type { FileObservation } from '../shared/projectFile'

/*
 * The bundle and the attachments in the desktop app (spec 11 part 9; decisions 0354, 0355): the channels the window
 * calls (src/preload/bundle.ts, src/shared/bundle.ts BundleAPI), and opening a bundle. As for the entries file, every
 * call is for the project file the window holds, which the page names by its resolved target: the page never names
 * a path, and what it asks for is found beside that file (src/main/bundleFolder.ts).
 *  - A bundle chosen in the open dialog is unpacked into a folder the person chooses; its project file is then opened
 *    as any project file is, and the app works on the folder.
 *  - "Save as bundle" packs the held project's folder as it is on disk: the project file and the entries file byte
 *    for byte, the attachments, and the documents the window generated when it was asked to. Nothing else can be in a
 *    bundle: no key, no settings, none of the window's own marks.
 * What Electron brings is handed in, so the unit tests run this file with stand-ins.
 */

export interface BundleIpcDeps<E> {
  /** ipcMain.handle */
  // any: as ipcMain.handle types its listener
  handle: (channel: string, listener: (event: E, ...args: any[]) => unknown) => void
  /** The project file the window of this event holds (src/main/lastFile.ts binding); throws for a sender that is not
   *  the project window's own page */
  held: (event: E) => { path: string; target: string } | null
  saveDialog: (options: SaveDialogOptions) => Promise<SaveDialogReturnValue>
  openDialog: (options: OpenDialogOptions) => Promise<OpenDialogReturnValue>
  /** shell.openPath: the system's program for a file; '' when it opened, else why not */
  openPath: (path: string) => Promise<string>
  /** shell.trashItem: into the system's bin */
  trash: (path: string) => Promise<void>
  /** the dialogs' language follows the system, as the close dialog's does */
  german: () => boolean
}

/** The window asked for a file other than the one it holds */
const NO_PROJECT = 'abrichten:design-no-project'

export function registerBundleIpc<E>(deps: BundleIpcDeps<E>): {
  /** The file chosen in the open dialog, as read: a bundle is unpacked first; null: no folder was chosen */
  open: (path: string, observe: (path: string) => Promise<FileObservation>) => Promise<BundleObservation | null>
} {
  const pathFor = (event: E, projectTarget: string): string => {
    const held = deps.held(event)
    if (!held || held.target !== projectTarget) throw new Error(NO_PROJECT)
    return held.path
  }

  deps.handle('attachment:list', (event: E, projectTarget: string) => {
    const held = deps.held(event)
    return !held || held.target !== projectTarget ? [] : listAttachments(held.path)
  })
  deps.handle('attachment:add', (event: E, projectTarget: string, name: string, bytes: Uint8Array) =>
    addAttachment(pathFor(event, projectTarget), String(name), bytes))
  deps.handle('attachment:read', (event: E, projectTarget: string, file: string) => readAttachment(pathFor(event, projectTarget), file))
  deps.handle('attachment:open', async (event: E, projectTarget: string, file: string) => {
    // only a file that is named as an attachment is: a document or a picture, never something a system would run
    if (!attachmentOfFileName(file)) throw new BundleRefusal('unsafeName', String(file))
    const failed = await deps.openPath(attachmentPath(pathFor(event, projectTarget), file))
    if (failed) throw new Error(failed)
  })
  deps.handle('attachment:remove', (event: E, projectTarget: string, file: string) => deps.trash(attachmentPath(pathFor(event, projectTarget), file)))

  // a conversation with the assistant, saved on request as a text file in documents/ (decision 0362)
  deps.handle('document:save', (event: E, projectTarget: string, name: string, text: string) => saveConversationFile(pathFor(event, projectTarget), String(name), String(text)))

  deps.handle('bundle:save', async (event: E, projectTarget: string, documents: BundleDocument[] | null): Promise<BundleSaved | null> => {
    const path = pathFor(event, projectTarget)
    const packed = await packProjectFolder(path, documents ? documents.map((d) => ({ name: String(d.name), bytes: Buffer.from(String(d.content), 'utf8') })) : null)
    const { canceled, filePath } = await deps.saveDialog({
      defaultPath: join(dirname(path), bundleFileName(basename(path))),
      filters: [{ name: deps.german() ? 'Abrichten Bündel' : 'Abrichten bundle', extensions: ['abrichten.zip', 'zip'] }]
    })
    if (canceled || !filePath) return null
    // never over a file of the project itself: the window would lose its file to a zip
    const target = await writeTarget(filePath)
    if (target === projectTarget || target === await writeTarget(designPathFor(path))) throw new BundleRefusal('overProject', basename(filePath))
    await safeWriteFile(filePath, packed.bytes)
    return {
      path: filePath, bytes: packed.bytes.length, entries: packed.parts.entries !== null,
      attachments: packed.parts.attachments.length, documents: packed.parts.documents.length,
      missing: packed.report.named.filter((a) => a.state !== 'present').map((a) => a.name ?? a.file), leftOut: packed.leftOut
    }
  })

  return {
    async open(path, observe) {
      let reading
      try {
        reading = await readBundleFile(path)
      } catch (err) {
        if (err instanceof BundleRefusal) return { kind: 'unavailable', path, reason: err.message }
        // not readable at all: said by the opening of a project file, in its words
        return observe(path)
      }
      if (!reading) return observe(path)
      const de = deps.german()
      const { canceled, filePaths } = await deps.openDialog({
        title: de ? 'Bündel entpacken nach …' : 'Unpack the bundle into …',
        buttonLabel: de ? 'Hierhin entpacken' : 'Unpack here',
        defaultPath: dirname(path),
        properties: ['openDirectory', 'createDirectory', 'promptToCreate']
      })
      if (canceled || filePaths.length === 0) return null
      let unpacked
      try {
        unpacked = await unpackInto(reading, await unpackFolderFor(filePaths[0], reading.project.name))
      } catch (err) {
        if (err instanceof BundleRefusal) return { kind: 'unavailable', path, reason: err.message }
        throw err
      }
      const seen = await observe(unpacked.projectPath)
      return seen.kind === 'file' ? { ...seen, bundle: { folder: unpacked.folder, leftOut: reading.leftOut } } : seen
    }
  }
}
