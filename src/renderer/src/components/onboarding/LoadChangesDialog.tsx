import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { Dialog, Button } from '../ui/Dialog'

/**
 * What loading changed in the file, in words, one line per change (services/projectFile reportLoadChanges).
 * It stays until it is closed and can be copied: a toast that fades, or sits behind the startup question,
 * was easy to miss.
 */
export const useLoadReport = create<{ lines: string[] | null; format: string | null; show: (lines: string[], format?: string) => void; close: () => void }>((set) => ({
  lines: null,
  // the file's format, named whenever the report is shown (utils/loadChanges fileFormatLine, decision 0170)
  format: null,
  show: (lines, format) => set({ lines, format: format ?? null }),
  close: () => set({ lines: null, format: null })
}))

export function LoadChangesDialog() {
  const { t } = useTranslation()
  const lines = useLoadReport((s) => s.lines)
  const format = useLoadReport((s) => s.format)
  const close = useLoadReport((s) => s.close)
  if (!lines) return null
  const copy = () => { navigator.clipboard?.writeText([...(format ? [format] : []), ...lines].join('\n')).catch(() => {}) }
  return (
    <div className="relative z-[60]" data-testid="load-changes">
      <Dialog
        title={t('actions.loadChangesTitle', { count: lines.length })}
        onClose={close}
        footer={
          <>
            <Button onClick={copy}>{t('actions.loadChangesCopy')}</Button>
            <Button variant="primary" onClick={close}>{t('actions.loadChangesOk')}</Button>
          </>
        }
      >
        <p className="text-xs text-chrome-secondary mb-2">{t('actions.loadChangesIntro')}</p>
        {format && <p className="text-xs text-chrome-secondary mb-2 select-text" data-testid="load-changes-format">{format}</p>}
        <ul className="text-xs space-y-1 list-disc pl-4 select-text">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      </Dialog>
    </div>
  )
}
