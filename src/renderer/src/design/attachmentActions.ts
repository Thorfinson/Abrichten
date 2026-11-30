import i18n from '../i18n'
import { useUIStore } from '../store/useUIStore'
import { exportFile } from '../services/exportFile'
import { ipcErrorReason } from '../utils/changedFile'
import { ATTACHMENT_ENDINGS, attachmentFileName, attachmentOfFileName, attachmentTypeOf, bundleRefusalOf } from '../../../shared/bundle'
import { applyInWindow, notWritable, readAttachmentsNow } from './designSync'
import { bytesText, fileWord } from './attachmentText'
import type { DesignAttachment } from './designModel'

/*
 * The files an entry rests on, in the window (decision 0355): a data sheet, a photo. A file is stored first, through
 * the bridge, as attachments/<sha256>.<ext> beside the held project file (in the tab, on the web page); then the entry
 * names it by hash and type, through the action the script uses too (designModel.ts `attach`, via designSync.ts
 * applyInWindow). So an entry never names a file that is not there. Taking a file from an entry (`detach`) leaves the
 * file where it is: a file no entry names is kept and named, and deleted only on purpose (removeAttachmentFile).
 * Every refusal is said, and nothing is changed by it.
 *
 * How other code adds an attachment to an entry: attachInWindow(entryId, { name, bytes }).
 */

const ui = useUIStore.getState
const t = (key: string, params?: Record<string, string | number>): string => i18n.t(key, params)
const say = (msg: string): void => ui().setExportStatus(msg)

/** The endings a file dialog offers for an attachment (".pdf,.jpg,…") */
export const ATTACHMENT_ACCEPT = ATTACHMENT_ENDINGS.map((e) => `.${e}`).join(',')

/** Why a call of the bridge failed, in the app's words */
function failureText(err: unknown): string {
  const refused = bundleRefusalOf(err)
  if (refused) return t(`bundle.refused.${refused.code}`, { detail: refused.code === 'tooLarge' ? bytesText(Number(refused.detail) || 0, i18n.language) : refused.detail })
  return ipcErrorReason(err)
}

/**
 * Adds a file to an entry: its bytes are stored among the project's attachments, and the entry names them. `name`: the
 * file's name, which says its kind (a PDF, a picture, a text file) and is kept to show it. True when the entry names
 * the file; refused or failed: said, and the entry stays as it was.
 */
export async function attachInWindow(entryId: string, file: { name: string; bytes: Uint8Array }): Promise<boolean> {
  const why = notWritable()
  if (why) { say(t('design.refused.notWritable', { why })); return false }
  if (!attachmentTypeOf(file.name)) { say(t('design.attachment.typeRefused', { name: file.name, endings: ATTACHMENT_ENDINGS.join(', ') })); return false }
  const api = window.electronAPI
  const ref = ui().projectFile
  if (!api?.attachmentAdd || !ref) { say(t('design.refused.noProject')); return false }
  let added
  try {
    added = await api.attachmentAdd(ref.target, file.name, file.bytes)
  } catch (err) {
    console.error('Storing the attachment failed:', err)
    say(t('design.attachment.failed', { reason: failureText(err) }))
    return false
  }
  // the folder as it is now: what the action is written against
  await readAttachmentsNow()
  const attachment: DesignAttachment = { hash: added.hash, type: added.type, name: file.name }
  const written = await applyInWindow('attach', [entryId, attachment])
  // not named after all (refused): the file is there and no entry names it, which is then said
  void readAttachmentsNow()
  return written
}

/** Adds the file a person chose in a file field to an entry */
export async function attachPicked(entryId: string, picked: File | undefined | null): Promise<boolean> {
  if (!picked) return false
  return attachInWindow(entryId, { name: picked.name, bytes: new Uint8Array(await picked.arrayBuffer()) })
}

/** The entry no longer names the file; the file stays among the attachments, and that is said */
export async function detachInWindow(entryId: string, hash: string): Promise<boolean> {
  const written = await applyInWindow('detach', [entryId, hash])
  if (written) void readAttachmentsNow()
  return written
}

/** The bytes of a file of attachments/, or null with the reason said */
async function bytesOf(file: string): Promise<Uint8Array | null> {
  const api = window.electronAPI
  const ref = ui().projectFile
  if (!api?.attachmentRead || !ref) { say(t('design.refused.noProject')); return null }
  try {
    const bytes = await api.attachmentRead(ref.target, file)
    if (!bytes) say(t('design.attachment.failed', { reason: t('design.attachment.state.missing') }))
    return bytes
  } catch (err) {
    say(t('design.attachment.failed', { reason: failureText(err) }))
    return null
  }
}

/** Hands a file of attachments/ back as a file: a save dialog in the desktop app, a download on the web page */
export async function saveAttachment(file: string, name?: string): Promise<boolean> {
  const bytes = await bytesOf(file)
  if (!bytes) return false
  const type = attachmentOfFileName(file)?.type ?? 'application/octet-stream'
  return exportFile(bytes, name ?? file, type)
}

/** Whether this window can open an attachment with the system's program for it (the desktop app) */
export const canOpenAttachment = (): boolean => !!window.electronAPI?.attachmentOpen

/** Opens an attachment with the system's program for it; a failure is said */
export async function openAttachment(a: Pick<DesignAttachment, 'hash' | 'type'>): Promise<void> {
  const api = window.electronAPI
  const ref = ui().projectFile
  if (!api?.attachmentOpen || !ref) return
  try {
    await api.attachmentOpen(ref.target, attachmentFileName(a.hash, a.type))
  } catch (err) {
    say(t('design.attachment.failed', { reason: failureText(err) }))
  }
}

/**
 * Deletes a file of attachments/ that no entry names: into the system's bin in the desktop app, out of the tab on the
 * web page. On purpose only: the app itself never removes an attachment. True when it is gone.
 */
export async function removeAttachmentFile(file: string): Promise<boolean> {
  const why = notWritable()
  if (why) { say(t('design.refused.notWritable', { why })); return false }
  const api = window.electronAPI
  const ref = ui().projectFile
  if (!api?.attachmentRemove || !ref) { say(t('design.refused.noProject')); return false }
  try {
    await api.attachmentRemove(ref.target, file)
  } catch (err) {
    say(t('design.attachment.failed', { reason: failureText(err) }))
    return false
  }
  say(t('design.attachment.removed', { name: fileWord(file) }))
  await readAttachmentsNow()
  return true
}
