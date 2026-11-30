import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/Dialog'
import { STATE_CLASSES } from '../utils/stateColors'
import { attachmentFileName, attachmentReport, namedAttachments, type AttachmentReport } from '../../../shared/bundle'
import { ATTACHMENT_ACCEPT, attachPicked, canOpenAttachment, detachInWindow, openAttachment, removeAttachmentFile, saveAttachment } from './attachmentActions'
import { attachmentTitle, bytesText, fileWord, typeWord } from './attachmentText'
import type { DesignEntry } from './designModel'
import { useDesignStore } from './useDesignStore'

/*
 * The files an entry rests on, in the entries panel (decision 0355): listed with the entry, each to open (the desktop
 * app) or to save as the file it is, and to take from the entry; a file is added from a file dialog. Above the entries
 * the panel says what the attachments have to say as a whole: a file an entry names that is missing or is not the one
 * named, and the files no entry names, which are kept until a person deletes them here.
 */

const NONE: AttachmentReport = { named: [], unnamed: [], foreign: [] }

/** The entries' attachments held against the files as last listed; nothing while they are not listed */
export function useAttachmentReport(): AttachmentReport {
  const design = useDesignStore((s) => s.design)
  const files = useDesignStore((s) => s.attachments)
  return useMemo(() => (files ? attachmentReport(namedAttachments(design), files) : NONE), [design, files])
}

const LINK = 'underline decoration-dotted underline-offset-2 hover:text-chrome-text'

/** One entry's attachments, and the button that adds a file to it. `writable`: the entry may be changed here */
export function EntryAttachments({ entry, writable, report }: { entry: DesignEntry; writable: boolean; report: AttachmentReport }) {
  const { t, i18n } = useTranslation()
  const input = useRef<HTMLInputElement | null>(null)
  const listed = useDesignStore((s) => s.attachments !== null)
  const attachments = entry.attachments ?? []
  if (!attachments.length && !(writable && listed)) return null
  return (
    <div className="mt-0.5" data-testid="design-attachments">
      {attachments.length > 0 && <span className="text-chrome-muted">{t('design.attachment.label')}: </span>}
      {attachments.map((a) => {
        const file = attachmentFileName(a.hash, a.type)
        const standing = report.named.find((x) => x.file === file)
        // not listed yet reads as not known, never as missing
        const state = standing?.state ?? 'present'
        const title = attachmentTitle({ name: a.name, file })
        return (
          <span key={a.hash} className={`mr-3 ${state === 'present' ? '' : STATE_CLASSES.warning.soft}`} data-testid="design-attachment" data-hash={a.hash} data-type={a.type} data-state={standing ? state : 'unknown'}>
            {title} <span className="text-chrome-muted">({[typeWord(a.type), standing?.size !== undefined ? bytesText(standing.size, i18n.language) : ''].filter(Boolean).join(', ')})</span>
            {state !== 'present' && <span data-testid="design-attachment-state"> – {t(`design.attachment.state.${state}`)}</span>}
            {state === 'present' && standing && canOpenAttachment() && (
              <button type="button" className={`ml-1.5 ${LINK}`} onClick={() => { void openAttachment(a) }} data-testid="design-attachment-open">{t('design.attachment.open')}</button>
            )}
            {standing && state !== 'missing' && (
              <button type="button" className={`ml-1.5 ${LINK}`} onClick={() => { void saveAttachment(file, a.name) }} data-testid="design-attachment-save">{t('design.attachment.save')}</button>
            )}
            {writable && (
              <button type="button" className="ml-1 text-chrome-muted hover:text-chrome-text" onClick={() => { void detachInWindow(entry.id, a.hash) }}
                aria-label={t('design.attachment.detach', { name: title })} title={t('design.attachment.detach', { name: title })} data-testid="design-attachment-detach">✕</button>
            )}
          </span>
        )
      })}
      {writable && listed && (
        <>
          <input ref={input} type="file" accept={ATTACHMENT_ACCEPT} className="hidden" data-testid="design-attach-file"
            onChange={(ev) => { const file = ev.target.files?.[0]; ev.target.value = ''; void attachPicked(entry.id, file) }} />
          <Button size="sm" onClick={() => input.current?.click()} title={t('design.attachment.addTitle')} data-testid="design-attach">{t('design.attachment.add')}</Button>
        </>
      )}
    </div>
  )
}

/** What the attachments have to say as a whole, above the entries: missing, not the file named, named by no entry */
export function AttachmentNotices({ writable, report }: { writable: boolean; report: AttachmentReport }) {
  const { t, i18n } = useTranslation()
  const notOk = report.named.filter((a) => a.state !== 'present')
  if (!notOk.length && !report.unnamed.length && !report.foreign.length) return null
  const warn = `text-xs ${STATE_CLASSES.warning.soft}`
  return (
    <div className="mt-2 space-y-1" data-testid="design-attachment-notices">
      {notOk.length > 0 && (
        <ul className={warn} data-testid="design-attachments-missing">
          {notOk.map((a) => (
            <li key={a.file} data-file={a.file} data-state={a.state}>
              {attachmentTitle(a)} ({a.entries.join(', ')}) – {t(`design.attachment.state.${a.state}`)}
            </li>
          ))}
        </ul>
      )}
      {report.unnamed.length > 0 && (
        <div className="text-xs text-chrome-muted" data-testid="design-attachments-unnamed">
          <p>{t('design.attachment.unnamed')}</p>
          <ul className="mt-0.5">
            {report.unnamed.map((f) => (
              <li key={f.name} data-file={f.name}>
                {fileWord(f.name)} <span>({bytesText(f.size, i18n.language)})</span>
                <button type="button" className={`ml-1.5 ${LINK}`} onClick={() => { void saveAttachment(f.name) }} data-testid="design-attachment-save">{t('design.attachment.save')}</button>
                {writable && (
                  <button type="button" className={`ml-1.5 ${LINK}`} onClick={() => { void removeAttachmentFile(f.name) }} title={t('design.attachment.removeTitle')} data-testid="design-attachment-remove">{t('design.attachment.remove')}</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {report.foreign.length > 0 && (
        <p className="text-xs text-chrome-muted" data-testid="design-attachments-foreign">{t('design.attachment.said.foreign', { names: report.foreign.map((f) => f.name).join('; ') })}</p>
      )}
    </div>
  )
}
