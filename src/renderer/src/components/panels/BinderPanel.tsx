import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { printHtml } from '../../utils/printHtml'
import { parseNumber } from '../../utils/units'
import { BINDER_SECTIONS, DEFAULT_SECTIONS, binderHtml, type BinderOptions, type BinderSection } from '../../utils/binder'
import { workshopOutput } from '../../utils/machiningOutput'
import { rowSettings, useRowFields } from '../../utils/drillingRows'
import { planSetSpecs } from '../../utils/planSet'
import { revisionLine, withPrintedSet } from '../../utils/planSetLog'
import { usePlanSetSections } from '../../utils/planSetSettings'
import { releaseMarkOf } from '../../utils/releaseText'
import { DEFAULT_ORDER_SETTINGS } from '../../utils/orderList'
import { DEFAULT_BAR_SETTINGS } from '../../utils/barCutting'
import { planAssembly } from '../../utils/assemblySteps'
import { renderAssemblySnapshots } from '../../utils/assemblySnapshots'
import type { Project } from '../../types/furniture'

/** A typed size as a number, NaN when it is none (the binder then says the layout is not made) */
const num = (text: string): number => parseNumber(text) ?? Number.NaN

/**
 * The workshop binder (utils/binder, decision 0104): the workshop's documents in one print, each section on pages of
 * its own so it can be printed alone, every page with the project's name, its number and the release mark of the
 * project (utils/releaseText, the same words as every workshop output). The sheet layout and the bar plan take their sizes here; the drilling rows and the plan set's
 * sections are those of their panels. Printing draws the assembly pictures and, with the plan set, records its
 * revision (store recordPlanSet). A reading panel otherwise: open in both workspaces, it changes no part.
 */
export function BinderPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const tr = (k: string, p?: Record<string, unknown>): string => t(k, p ?? {})
  const show = useUIStore((s) => s.showBinderPanel)
  const setShow = useUIStore((s) => s.setShowBinderPanel)
  const project = useProjectStore((s) => s.project)
  const rowFields = useRowFields()
  const planSections = usePlanSetSections((s) => s.sections)
  const [sections, setSections] = useState<BinderSection[]>(DEFAULT_SECTIONS)
  const [sheetW, setSheetW] = useState(String(DEFAULT_ORDER_SETTINGS.sheetWidthMm))
  const [sheetH, setSheetH] = useState(String(DEFAULT_ORDER_SETTINGS.sheetHeightMm))
  const [kerf, setKerf] = useState(String(DEFAULT_ORDER_SETTINGS.kerfMm))
  const [stock, setStock] = useState(String(DEFAULT_BAR_SETTINGS.stockMm))

  const options = (p: Project, revision: string): BinderOptions => ({
    sections, date: new Date(),
    sheet: { widthMm: num(sheetW), heightMm: num(sheetH), kerfMm: num(kerf) },
    bars: { ...DEFAULT_BAR_SETTINGS, stockMm: num(stock) },
    workshop: workshopOutput(p, t, lang, rowSettings(rowFields)),
    planSheets: planSetSpecs(planSections),
    planRevision: revision
  })
  const pendingLine = (p: Project): string => {
    const r = withPrintedSet(p, new Date().toISOString()).revisions.at(-1)!
    return `${revisionLine(r, t, lang, r.n === 1)} (${t('planSet.notPrinted')})`
  }
  const html = useMemo(
    () => (show ? binderHtml(project, options(project, pendingLine(project)), { t, lang, release: releaseMarkOf(project, tr, lang) }) : ''),
    [show, project, sections, sheetW, sheetH, kerf, stock, rowFields, planSections, lang] // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!show) return null

  const fieldsBad = [sheetW, sheetH, kerf, stock].some((v) => !Number.isFinite(num(v)))
  const toggle = (s: BinderSection): void => setSections((list) => (list.includes(s) ? list.filter((x) => x !== s) : BINDER_SECTIONS.filter((x) => x === s || list.includes(x))))

  const print = (): void => {
    let p = useProjectStore.getState().project
    let revision = pendingLine(p)
    if (sections.includes('planSet')) {
      // a plan set on paper is a revision: recorded first, so its sheets carry the number (store recordPlanSet)
      useProjectStore.getState().recordPlanSet()
      p = useProjectStore.getState().project
      const r = p.planSets?.revisions.at(-1)
      if (r) revision = revisionLine(r, t, lang, r.n === 1)
    }
    const images = sections.includes('assembly') ? renderAssemblySnapshots(p, planAssembly(p)) : undefined
    // recording the plan set does not void a release (decision 0085): the mark is read from the project as printed
    printHtml(binderHtml(p, { ...options(p, revision), images }, { t, lang, release: releaseMarkOf(p, tr, lang) }))
  }

  return (
    <Dialog
      title={t('binder.title')}
      titleId="binder-title"
      onClose={() => setShow(false)}
      className="h-[88vh] w-[1100px]"
      bodyClassName="flex min-h-0 gap-3 bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('binder.picturesNote')}</span>
        <Button variant="primary" onClick={print} disabled={sections.length === 0}>{t('binder.print')}</Button>
        <Button onClick={() => setShow(false)}>{t('ui.close')}</Button>
      </>}
    >
      <div className="flex w-60 shrink-0 flex-col gap-2 overflow-y-auto text-xs" data-testid="binder-options">
        <fieldset>
          <legend className={LABEL_CLASS}>{t('binder.sections')}</legend>
          {BINDER_SECTIONS.map((s) => (
            <div key={s} className="flex items-center gap-1.5 py-0.5">
              <label className="flex flex-1 items-center gap-1.5">
                <input type="checkbox" className={CHECK_CLASS} checked={sections.includes(s)} onChange={() => toggle(s)} />
                {t(`binder.section.${s}`)}
              </label>
              <button type="button" className="text-[10px] text-chrome-muted hover:text-chrome-text" onClick={() => setSections([s])}
                aria-label={`${t(`binder.section.${s}`)}: ${t('binder.only')}`}>{t('binder.only')}</button>
            </div>
          ))}
          <button type="button" className="mt-1 text-[11px] text-chrome-muted hover:text-chrome-text" onClick={() => setSections([...BINDER_SECTIONS])}>{t('binder.all')}</button>
        </fieldset>
        <label><span className={LABEL_CLASS}>{t('binder.sheetW')}</span><input className={FIELD_CLASS} value={sheetW} onChange={(e) => setSheetW(e.target.value)} inputMode="decimal" /></label>
        <label><span className={LABEL_CLASS}>{t('binder.sheetH')}</span><input className={FIELD_CLASS} value={sheetH} onChange={(e) => setSheetH(e.target.value)} inputMode="decimal" /></label>
        <label><span className={LABEL_CLASS}>{t('binder.kerf')}</span><input className={FIELD_CLASS} value={kerf} onChange={(e) => setKerf(e.target.value)} inputMode="decimal" /></label>
        <label><span className={LABEL_CLASS}>{t('binder.barStockLen')}</span><input className={FIELD_CLASS} value={stock} onChange={(e) => setStock(e.target.value)} inputMode="decimal" /></label>
        {fieldsBad && <p className="text-danger" role="alert">{t('binder.fieldBad')}</p>}
        <p className="text-chrome-muted">{t('binder.pages')}</p>
      </div>
      {/* sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus in the dialog */}
      <iframe title={t('binder.preview')} sandbox="" srcDoc={html} tabIndex={-1}
        className="min-h-0 min-w-0 flex-1 rounded border border-chrome-border bg-white" />
    </Dialog>
  )
}
