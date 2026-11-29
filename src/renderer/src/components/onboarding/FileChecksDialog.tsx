import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { Dialog, Button } from '../ui/Dialog'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { crossCheckLines, crossCheckOutputs, DEFAULT_CROSS_CHECK_SETTINGS } from '../../utils/outputCrossCheck'
import { impactLines, impactReport } from '../../utils/impactReport'

/**
 * The outputs checked against each other, and what the unsaved changes do to the outputs and the checks (decision
 * 0172), in words, one line each; it stays until it is closed and can be copied. The same functions as
 * scripts/check-project.mjs (utils/outputCrossCheck, utils/impactReport). Opened from the command palette.
 */
export const useFileChecks = create<{ open: 'cross' | 'impact' | null; show: (which: 'cross' | 'impact') => void; close: () => void }>((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null })
}))

export function FileChecksDialog() {
  const { t, i18n } = useTranslation()
  const open = useFileChecks((s) => s.open)
  const show = useFileChecks((s) => s.show)
  const close = useFileChecks((s) => s.close)
  const project = useProjectStore((s) => s.project)
  const saved = useProjectStore((s) => s.savedProject)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const tt = (key: string, options?: Record<string, unknown>): string => t(key, options ?? {}) as string

  const lines = useMemo(() => {
    if (!open) return null
    if (open === 'cross') {
      const report = crossCheckOutputs(project, tt, lang)
      return [report.differences ? tt('crossCheck.differences', { count: report.differences }) : tt('crossCheck.allSame'), ...crossCheckLines(report, tt)]
    }
    if (!saved) return [tt('fileChecks.noSaved')]
    return impactLines(impactReport(saved, project, tt, lang, { payloadKg }), tt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project, saved, lang, payloadKg])

  if (!open || !lines) return null
  const o = DEFAULT_CROSS_CHECK_SETTINGS.order
  const intro = open === 'cross'
    ? tt('fileChecks.crossIntro', { w: o.sheetWidthMm, h: o.sheetHeightMm, kerf: o.kerfMm, bar: o.bars.stockMm })
    : tt('fileChecks.impactIntro', { kg: payloadKg })
  const copy = () => { navigator.clipboard?.writeText([intro, ...lines].join('\n')).catch(() => {}) }
  return (
    <div className="relative z-[60]" data-testid="file-checks">
      <Dialog
        title={tt('fileChecks.title')}
        onClose={close}
        footer={
          <>
            <Button onClick={() => show(open === 'cross' ? 'impact' : 'cross')}>{tt(open === 'cross' ? 'fileChecks.impactTab' : 'fileChecks.crossTab')}</Button>
            <Button onClick={copy}>{tt('fileChecks.copy')}</Button>
            <Button variant="primary" onClick={close}>{tt('fileChecks.close')}</Button>
          </>
        }
      >
        <p className="text-xs text-chrome-secondary mb-2">{intro}</p>
        <ul className="text-xs space-y-0.5 select-text" data-testid="file-checks-lines">
          {lines.map((l, i) => <li key={i} className={l.startsWith('  ') ? 'pl-4 text-chrome-secondary' : ''}>{l.trim()}</li>)}
        </ul>
      </Dialog>
    </div>
  )
}
