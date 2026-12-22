import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, LABEL_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { printHtml } from '../../utils/printHtml'
import { BINDER_SECTIONS, BINDER_SECTION_TITLE, DEFAULT_SECTIONS, binderHtml, type BinderOptions, type BinderSection } from '../../utils/binder'
import { useReleaseMark } from '../release/ReleaseMark'
import { rowSettings, useRowFields } from '../../utils/drillingRows'
import { changeNames, withPrintedSet, type ChangeNames } from '../../utils/planSetLog'
import { binderOptions, revisionText } from '../../utils/documentSet'
import { usePlanSetSections } from '../../utils/planSetSettings'
import { releaseMarkOf } from '../../utils/releaseText'
import { printTextsOf } from '../../utils/textMarks'
import { workshopOf } from '../../utils/workshopSettings'
import { WorkshopSettingsLine } from './WorkshopSettingsFields'
import { planAssembly } from '../../utils/assemblySteps'
import { renderAssemblySnapshots } from '../../utils/assemblySnapshots'
import { usePartNotes } from '../../design/DesignMarks'
import type { Project } from '../../types/furniture'
import { useOutputWords } from '../manufacturing/outputWords'

/**
 * The workshop binder (utils/binder, decision 0104): the workshop's documents in one print, each section on pages of
 * its own so it can be printed alone, every page with the project's name, its number and the release mark of the
 * project (utils/releaseText, the same words as every workshop output). The sheet layout, the bar plan and the order
 * list take the project's workshop settings (decision 0265), shown in one line and edited in the sheet layout and the
 * bar plan; the drilling rows and the plan set's sections are those of their panels. Printing draws the assembly
 * pictures and, with the plan set, records its revision (store recordPlanSet). A reading panel otherwise: open in both
 * workspaces, it changes no part.
 * The binder is in the outputs' language (spec 13, decision 0433), chosen in the frame's header: its words, every
 * section's, and the project's texts; the panel's own controls are in the window's.
 */
export function BinderPanel() {
  const { t } = useTranslation()
  // the binder's language and words (the outputs'), apart from the panel's own (the window's)
  const { lang, t: bt } = useOutputWords()
  const show = useUIStore((s) => s.showBinderPanel)
  const setShow = useUIStore((s) => s.setShowBinderPanel)
  const project = useProjectStore((s) => s.project)
  const rowFields = useRowFields()
  const planSections = usePlanSetSections((s) => s.sections)
  // the loads set in the statics view: what the binder's first page says of the piece's strength is worked out for them
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const outsideLoad = useUIStore((s) => s.staticOutsideLoad)
  const [sections, setSections] = useState<BinderSection[]>(DEFAULT_SECTIONS)
  // draft or released (decision 0080): in the dialog's bar and on every page, one reading for both
  const release = useReleaseMark(show)
  // the check list per part of the optional design module, as the cut list's and the order list's own panels read it:
  // the binder's cut list section carries it, and a line of its order list waits for an entry (decision 0391); null
  // without an entries file
  const notes = usePartNotes()

  // the binder's options from the fields, as a script makes them from its settings (utils/documentSet binderOptions)
  const options = (p: Project, revision: string): BinderOptions => binderOptions(p, {
    sections, date: new Date(),
    // the project's workshop settings, as the sheet layout, the bar plan and the order list use them (decision 0265)
    ...workshopOf(p),
    rows: rowSettings(rowFields), planSections, revision, load: { payloadKg, outsideLoad }, ...(notes ? { notes } : {})
  }, bt, lang)
  // the revision line's parts by their labels and names in the binder's language (decision 0428)
  const names = (p: Project): ChangeNames => changeNames(p, printTextsOf(p, lang))
  const pendingLine = (p: Project): string => revisionText(withPrintedSet(p, new Date().toISOString()).revisions.at(-1)!, false, bt, lang, names(p))
  // the release mark on the binder's pages, in its words (the band above it says it in the window's)
  const html = useMemo(
    () => (show ? binderHtml(project, options(project, pendingLine(project)), { t: bt, lang, release: releaseMarkOf(project, bt, lang) }) : ''),
    [show, project, sections, rowFields, planSections, lang, bt, notes, payloadKg, outsideLoad] // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!show) return null

  const toggle = (s: BinderSection): void => setSections((list) => (list.includes(s) ? list.filter((x) => x !== s) : BINDER_SECTIONS.filter((x) => x === s || list.includes(x))))

  const print = (): void => {
    let p = useProjectStore.getState().project
    let revision = pendingLine(p)
    if (sections.includes('planSet')) {
      // a plan set on paper is a revision: recorded first, so its sheets carry the number (store recordPlanSet)
      useProjectStore.getState().recordPlanSet()
      p = useProjectStore.getState().project
      const r = p.planSets?.revisions.at(-1)
      if (r) revision = revisionText(r, true, bt, lang, names(p))
    }
    const images = sections.includes('assembly') ? renderAssemblySnapshots(p, planAssembly(p)) : undefined
    // recording the plan set does not void a release (decision 0085): the mark is read from the project as printed
    printHtml(binderHtml(p, { ...options(p, revision), images }, { t: bt, lang, release: releaseMarkOf(p, bt, lang) }))
  }

  return (
    <OutputFrame
      title={t('binder.title')}
      titleId="binder-title"
      onClose={() => setShow(false)}
      size="xl" tall
      bodyClassName="flex min-h-0 flex-col bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('binder.picturesNote')}</span>
        <Button variant="primary" onClick={print} disabled={sections.length === 0}>{t('binder.print')}</Button>
      </>}
    >
      {/* draft or released for cutting (decision 0080), with the way to the release gate, as every output dialog has it;
          docked, the workspace's band says it (decision 0329) */}
      <OutputReleaseMark mark={release} className="-mx-3 -mt-3 mb-3" />
      <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex w-60 shrink-0 flex-col gap-2 overflow-y-auto text-xs" data-testid="binder-options">
        <fieldset>
          <legend className={LABEL_CLASS}>{t('binder.sections')}</legend>
          {BINDER_SECTIONS.map((s) => (
            <div key={s} className="group flex items-center gap-1.5 py-0.5">
              <label className="flex flex-1 items-center gap-1.5">
                <input type="checkbox" className={CHECK_CLASS} checked={sections.includes(s)} onChange={() => toggle(s)} />
                {t(BINDER_SECTION_TITLE[s])}
              </label>
              {/* a real button, quiet until the row is pointed at or focused */}
              <Button size="sm" variant="ghost" className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setSections([s])}
                aria-label={`${t(BINDER_SECTION_TITLE[s])}: ${t('binder.only')}`}>{t('binder.only')}</Button>
            </div>
          ))}
          <div className="mt-1 flex gap-1">
            <Button size="sm" onClick={() => setSections([...BINDER_SECTIONS])}>{t('binder.all')}</Button>
            <Button size="sm" onClick={() => setSections([])}>{t('binder.none')}</Button>
          </div>
        </fieldset>
        <WorkshopSettingsLine onLeave={() => setShow(false)} />
        <p className="text-chrome-muted">{t('binder.pages')}</p>
      </div>
      {/* sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus in the dialog */}
      <iframe title={t('binder.preview')} sandbox="" srcDoc={html} tabIndex={-1}
        className="min-h-0 min-w-0 flex-1 rounded border border-chrome-border bg-white" />
      </div>
    </OutputFrame>
  )
}
