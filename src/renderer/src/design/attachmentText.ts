import type { Translate } from '../services/contactText'
import { ATTACHMENT_TYPES, attachmentOfFileName, type AttachmentReport, type AttachmentStanding } from '../../../shared/bundle'

export { bytesText } from '../utils/bytesText'

/*
 * The attachments of a project in words (decision 0355), the same for the window and for a script: the words stay in
 * the i18n files (design.attachment.*). No plural keys, as in designText.ts. Nothing here reads a folder or a store.
 */

/** A type as a short word: "PDF", "JPG" */
export const typeWord = (type: string): string => (ATTACHMENT_TYPES[type] ?? '').toUpperCase()

/** A file of attachments/ that no entry gives a name: its type and the start of its hash ("PDF 3f2a9c1b…") */
export function fileWord(fileName: string): string {
  const a = attachmentOfFileName(fileName)
  return a ? `${typeWord(a.type)} ${a.hash.slice(0, 8)}…` : fileName
}

/** An attachment an entry names, as it is shown: the name it was added under, else its type and the start of its hash */
export const attachmentTitle = (a: Pick<AttachmentStanding, 'name' | 'file'>): string => a.name ?? fileWord(a.file)

/**
 * What a project's attachments have to say, one sentence each, the worst first: an attachment an entry names whose
 * file is missing, one whose file is not what the entry names, a file no entry names (kept), and a file in
 * attachments/ that is no attachment by its name (left where it is). Empty when everything is in its place.
 */
export function attachmentReportLines(report: AttachmentReport, t: Translate): string[] {
  const lines: string[] = []
  const withEntries = (a: AttachmentStanding): string => `${attachmentTitle(a)} (${a.entries.join(', ')})`
  const missing = report.named.filter((a) => a.state === 'missing')
  const damaged = report.named.filter((a) => a.state === 'damaged')
  if (missing.length) lines.push(t('design.attachment.said.missing', { names: missing.map(withEntries).join('; ') }))
  if (damaged.length) lines.push(t('design.attachment.said.damaged', { names: damaged.map(withEntries).join('; ') }))
  if (report.unnamed.length) lines.push(t('design.attachment.said.unnamed', { names: report.unnamed.map((f) => fileWord(f.name)).join('; ') }))
  if (report.foreign.length) lines.push(t('design.attachment.said.foreign', { names: report.foreign.map((f) => f.name).join('; ') }))
  return lines
}
