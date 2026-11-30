import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { WorkshopSettingsFields } from './WorkshopSettingsFields'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { printHtml } from '../../utils/printHtml'
import { exportFile } from '../../services/exportFile'
import { useReleaseMark } from '../release/ReleaseMark'
import { workshopOf } from '../../utils/workshopSettings'
import { BAR_MAX_WIDTH_MM } from '../../utils/barCutting'
import { lengthFormat } from '../../utils/cutListDocument'
// the plan and its words, the same on the screen, in the print and in the CSV (utils/barPlanDocument)
import { barGroupSummary, barGroupTitle, barLengths, barNames, barPartIds, barPlan, barPlanCsv, barPlanFileName, barTooLongText } from '../../utils/barPlanDocument'
import { barPlanPrintHtml } from '../../utils/documentSet'
import { currentRowSettings } from '../../utils/drillingRows'
import { STATE_CLASSES } from '../../utils/stateColors'

/**
 * The bar plan, a workshop output of its own (decision 0383): the parts cut from bar stock — battens, rails, square
 * timber, a profile — per material and section on stock bars, with what is left of each bar and the parts longer than
 * a bar. The bars are the project's workshop settings (decision 0265) and are edited here, where the plan is read:
 * a change lays the plan out anew at once. Print and CSV come from the plan's own builder, which a script calls too
 * (utils/barPlanDocument, utils/documentSet barPlanPrintHtml). Docked beside the model in the manufacturing workspace a
 * bar's row names the parts of its pieces (data-part-id): a click shows them in the model, and a part chosen there
 * marks its bar (decision 0328). A reading panel otherwise: it changes no part.
 */
export function BarPlanPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const show = useUIStore((s) => s.showBarPlanPanel)
  const setShow = useUIStore((s) => s.setShowBarPlanPanel)
  const [exportToast, setExportToast] = useState<string | null>(null)
  // draft or released for cutting (decision 0080): on the screen, the print and the CSV
  const release = useReleaseMark(show)
  // the plan as printed and exported: one builder for the window and a script
  const plan = useMemo(() => (show ? barPlan(project, workshopOf(project).bars, t) : null), [show, project, t])

  if (!show || !plan) return null
  const f = lengthFormat(project, lang)
  const empty = plan.groups.length === 0
  const barCount = plan.groups.reduce((n, g) => n + g.bars.length, 0)
  const tooLong = plan.groups.reduce((n, g) => n + g.tooLong.length, 0)

  const handlePrint = (): void => printHtml(barPlanPrintHtml(project, { t, lang, release, date: new Date(), rows: currentRowSettings() }))
  const handleExportCsv = (): void => {
    const csv = barPlanCsv(project, plan, { t, lang, release, csvDelimiter: getCsvDelimiter() })
    const filename = barPlanFileName(project, 'csv', { t, release })
    // a failure is said in the status bar (services/exportFile.ts); the toast only when the file was written
    void exportFile(csv, filename, 'text/csv;charset=utf-8;').then((done) => {
      if (!done) return
      setExportToast(t('cutting.exported', { file: filename }))
      setTimeout(() => setExportToast(null), 3000)
    })
  }

  return (
    <OutputFrame
      title={t('cutting.barPlan')}
      titleId="bar-plan-title"
      onClose={() => setShow(false)}
      size="lg"
      bodyClassName="flex flex-col"
      headerExtra={<>
        {/* a file written: said calmly, it is no state */}
        {exportToast && <span role="status" className="rounded bg-chrome-surface px-2 py-0.5 text-xs font-medium text-chrome-text">{exportToast}</span>}
        {/* what the plan leaves out or cannot tell apart, as the cut list says it */}
        {plan.hiddenCount > 0 && (
          <span className="rounded bg-accent-dim/60 px-2 py-0.5 text-xs font-medium text-accent-text" data-testid="bar-plan-hidden">
            {t('cutting.hiddenExcluded', { count: plan.hiddenCount })}
          </span>
        )}
        {plan.doubled.length > 0 && (
          <span className={`rounded border px-2 py-0.5 text-xs font-medium ${STATE_CLASSES.critical.border} ${STATE_CLASSES.critical.bg} ${STATE_CLASSES.critical.soft}`}
            title={t('partLabel.doubledList', { words: plan.doubled.join(', ') })}>
            ⚠ {t('partLabel.doubledShort', { words: plan.doubled.join(', ') })}
          </span>
        )}
      </>}
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" data-testid="bar-plan-total">
          {t('cutting.total')}: <span className="font-mono text-chrome-text">{plan.pieces}</span> {t('cutting.barPiecesWord', { count: plan.pieces })}
          {' · '}<span className="font-mono text-chrome-text">{barCount}</span> {t('cutting.barBarsWord', { count: barCount })}
          {tooLong > 0 && <> · <span className="font-mono text-chrome-text">{tooLong}</span> {t('crossCheck.tooLong')}</>}
        </span>
        <Button onClick={handleExportCsv} disabled={empty}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={empty}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} />
      {/* The bars of the workshop settings, kept in the project (decision 0265): edited here, where the plan is read */}
      <WorkshopSettingsFields show="bars" />

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-4" data-testid="bar-plan">
        {/* what counts as bar stock, and how the bars are filled; the sizes' unit is said in the columns' heads */}
        <p className="py-2 text-meta text-chrome-muted" data-testid="bar-plan-hint">{t('cutting.barHint', { width: BAR_MAX_WIDTH_MM / 10 })}</p>
        {empty && <p className="pt-2 text-sm italic text-chrome-hint" data-testid="bar-plan-empty">{t('binder.noBars')}</p>}
        {plan.groups.map((g) => (
          <section key={`${g.fromStock ? 'stock:' : ''}${g.materialId}-${g.width}-${g.thickness}`} className="mb-4" data-testid="bar-group">
            <h3 className="mb-1 text-xs">
              <span className="font-semibold text-chrome-text">{barGroupTitle(g, f)}</span>
              <span className="font-normal text-chrome-muted"> — {barGroupSummary(g, plan.bars, f, t)}</span>
            </h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${TH_CLASS} w-14 text-right`}>{t('cutting.barNr')}</th>
                  <th className={TH_CLASS}>{t('cutting.barPieces', { unit: f.unit })}</th>
                  <th className={`${TH_CLASS} w-24 text-right`}>{t('cutting.barRest', { unit: f.unit })}</th>
                </tr>
              </thead>
              <tbody>
                {g.bars.map((b, i) => (
                  // a bar's row names the parts of its pieces: docked, a click shows them in the model
                  <tr key={i} data-testid="bar-row" data-part-id={barPartIds(b).join(' ') || undefined} className="hover:bg-chrome-surface/40">
                    <td className={`${TD_CLASS} text-right font-mono text-chrome-muted`}>{i + 1}</td>
                    <td className={TD_CLASS}>
                      <div className="font-mono text-chrome-text">{barLengths(b, f)}</div>
                      <div className="text-meta text-chrome-muted">{barNames(b)}</div>
                    </td>
                    <td className={`${TD_CLASS} text-right font-mono`}>{f.fmt(b.restMm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* longer than a bar: it is on none, and the order list does not count it — to be joined or bought longer */}
            {g.tooLong.length > 0 && <p className={`mt-1 text-xs ${STATE_CLASSES.critical.soft}`} data-testid="bar-too-long">⚠ {barTooLongText(g, f, t)}</p>}
          </section>
        ))}
      </div>
    </OutputFrame>
  )
}
