import { useState } from 'react'
import { create } from 'zustand'
import { useTranslation } from 'react-i18next'
import { Dialog, Button, CHECK_CLASS } from '../ui/Dialog'
import { useUnsaved } from '../../hooks/useUnsavedChanges'
import { useUIStore } from '../../store/useUIStore'
import { bundleRefusalText } from '../../services/bundleWords'
import { fileNameOf, ipcErrorReason, refusalOf } from '../../utils/changedFile'
import { bytesText } from '../../utils/bytesText'
import { STATE_CLASSES } from '../../utils/stateColors'
import { designFileName } from '../../../../shared/designFile'
import { bundleFileName, type BundleDocument } from '../../../../shared/bundle'

/*
 * "Save as bundle" in the desktop app (decision 0357): the folder of the held project file as one zip file
 * (src/shared/bundle.ts, src/main/bundleIpc.ts) — the project file as it is on disk, byte for byte, its entries and
 * the files attached to them, and the workshop documents only when the person ticks them, generated then by the one
 * builder of every document (./bundleDocuments, loaded when asked for). It needs a project file the window holds, and
 * nothing unsaved: what is packed is what is on disk. Never in a bundle: a key, the settings, the window's own marks.
 * On the web page there is no such command: "Save" itself hands over the bundle there (services/webFiles.ts).
 */

export const useSaveBundle = create<{ open: boolean; show: () => void; close: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  close: () => set({ open: false })
}))

/** Whether this window can write a bundle of a folder: the desktop app's bridge */
export const canSaveBundle = (): boolean => !!window.electronAPI?.bundleSave

export function SaveBundleDialog() {
  const open = useSaveBundle((s) => s.open)
  return open ? <SaveBundle /> : null
}

function SaveBundle() {
  const { t, i18n } = useTranslation()
  const close = useSaveBundle((s) => s.close)
  const held = useUIStore((s) => s.projectFile)
  const unsaved = useUnsaved()
  const [documents, setDocuments] = useState(false)
  const [working, setWorking] = useState<'' | 'documents' | 'packing'>('')
  const name = held ? fileNameOf(held.path) : ''
  const why = !held ? t('bundle.save.needsFile') : unsaved ? t('bundle.save.unsaved') : null

  const save = async (): Promise<void> => {
    const api = window.electronAPI
    if (!held || !api?.bundleSave) return
    const say = (msg: string): void => useUIStore.getState().setExportStatus(msg)
    try {
      let docs: BundleDocument[] | null = null
      if (documents) {
        setWorking('documents')
        // let the dialog say that it works before the checks run on the window's thread
        await new Promise((done) => setTimeout(done, 30))
        docs = (await import('./bundleDocuments')).bundleDocuments()
      }
      setWorking('packing')
      const saved = await api.bundleSave(held.target, docs)
      if (!saved) return   // dialog cancelled
      say([
        t('bundle.save.saved', { path: saved.path, size: bytesText(saved.bytes, i18n.language) }),
        saved.missing.length ? t('bundle.save.missing', { names: saved.missing.join('; ') }) : '',
        saved.leftOut.length ? t('bundle.save.leftOut', { names: saved.leftOut.join('; ') }) : ''
      ].filter(Boolean).join(' '))
      close()
    } catch (err) {
      console.error('Saving the bundle failed:', err)
      // a file, folder or disk that may not be written is refused before anything is written, each in its own sentence
      const refused = refusalOf(err)
      say(t('bundle.save.failed', { reason: refused ? t(refused.key, { name: refused.name, folder: refused.folder }) : bundleRefusalText(err) ?? ipcErrorReason(err) }))
    } finally {
      setWorking('')
    }
  }

  return (
    <Dialog
      title={t('bundle.save.title')}
      titleId="save-bundle-title"
      onClose={close}
      size="sm"
      footer={<>
        {working && <span className="mr-auto text-xs text-chrome-muted" data-testid="save-bundle-working">{t(working === 'documents' ? 'bundle.save.workingDocuments' : 'bundle.save.working')}</span>}
        <Button onClick={close}>{t('ui.close')}</Button>
        <Button variant="primary" disabled={!!why || !!working} onClick={() => { void save() }} data-testid="save-bundle-go">{t('bundle.save.go')}</Button>
      </>}
    >
      <p className="text-xs text-chrome-secondary">{t('bundle.save.intro')}</p>
      {why
        ? <p className={`mt-2 text-xs ${STATE_CLASSES.warning.soft}`} data-testid="save-bundle-why">{why}</p>
        : <p className="mt-2 text-xs" data-testid="save-bundle-holds">{t('bundle.save.holds', { bundle: bundleFileName(name), project: name, entries: designFileName(name) })}</p>}
      <label className="mt-3 flex items-start gap-2 text-xs" title={t('bundle.save.documentsTitle')}>
        <input type="checkbox" className={`mt-0.5 ${CHECK_CLASS}`} checked={documents} disabled={!!why || !!working} onChange={(e) => setDocuments(e.target.checked)} data-testid="save-bundle-documents" />
        <span>{t('bundle.save.documents')}</span>
      </label>
      <p className="mt-3 text-xs text-chrome-muted" data-testid="save-bundle-never">{t('bundle.save.never')}</p>
    </Dialog>
  )
}
