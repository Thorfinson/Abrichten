import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { printHtml } from '../../utils/printHtml'
import { parseNumber } from '../../utils/units'
import { PLAN_VIEWS, VIEW_FRAME, depthRange, planSetHtml, planSetSpecs, sheetTitle, type PlanView } from '../../utils/planSet'
import { changeNames, changeText, changesSinceLastSet, withPrintedSet } from '../../utils/planSetLog'
import { revisionText } from '../../utils/documentSet'
import { usePlanSetSections } from '../../utils/planSetSettings'
import { releaseMarkOf } from '../../utils/releaseText'
import { useReleaseMark } from '../release/ReleaseMark'
import { useOutputWords } from '../manufacturing/outputWords'
import { useTexts } from '../../hooks/useTexts'
import { printTextsOf } from '../../utils/textMarks'

/**
 * The plan set (story #9 of the fork, utils/planSet, decision 0103): the parts that count from the front, the side
 * and above, and the sections asked for here, with dimension chains, as SVG sheets. The preview shows the set as it
 * would print now, with its revision line; printing records the set in the project's change list (store
 * recordPlanSet), so the next set says what changed since. A reading panel otherwise: it changes no part, and it is
 * open in both workspaces.
 * The sheets are in the outputs' language (spec 13, decision 0433), chosen in the frame's header; the panel's own
 * controls, its sections and its revision line are in the window's.
 */
export function PlanSetPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  // the sheets' language and words (the outputs'), apart from the panel's own (the window's)
  const out = useOutputWords()
  // the project's texts in the window's language, for the panel's own lines
  const tx = useTexts()
  const show = useUIStore((s) => s.showPlanSetPanel)
  const setShow = useUIStore((s) => s.setShowPlanSetPanel)
  const project = useProjectStore((s) => s.project)
  const sections = usePlanSetSections((s) => s.sections)
  const setSections = usePlanSetSections((s) => s.set)
  const [view, setView] = useState<PlanView>('front')
  const [at, setAt] = useState('')
  const [bad, setBad] = useState(false)

  const specs = useMemo(() => planSetSpecs(sections), [sections])
  // the revision this set would get if printed now: its number, the fingerprint and what changed since the last
  const pending = useMemo(() => (show ? withPrintedSet(project, new Date().toISOString()).revisions.at(-1)! : null), [show, project])
  const since = useMemo(() => (show ? changesSinceLastSet(project) : null), [show, project])
  // draft or released for cutting (decision 0080): on the screen, on every sheet and on every printed page
  const release = useReleaseMark(show)
  // the mark on the sheets, in their words (the band above them says it in the window's)
  const printRelease = useMemo(() => (show ? releaseMarkOf(project, out.t, out.lang) : release), [show, project, out.t, out.lang, release])
  if (!show || !pending) return null

  // the revision line as a script writes it too (utils/documentSet revisionText): in the window's words in the panel,
  // in the sheets' on paper; its parts by their labels and names in the same language (decision 0428)
  const names = changeNames(project, tx)
  const line = (r: typeof pending, printed: boolean): string => revisionText(r, printed, t, lang, names)
  const sheetLine = (r: typeof pending, printed: boolean, p: typeof project = project): string => revisionText(r, printed, out.t, out.lang, changeNames(p, printTextsOf(p, out.lang)))
  const html = planSetHtml(project, specs, { t: out.t, lang: out.lang, release: printRelease, revision: sheetLine(pending, false) })
  const range = depthRange(project, view)

  const addSection = (): void => {
    const v = at.trim() === '' && range ? (range[0] + range[1]) / 2 : parseNumber(at)
    if (v === null || !Number.isFinite(v)) { setBad(true); return }
    setBad(false)
    setSections([...sections, { view, section: Math.round(v * 10) / 10 }])
    setAt('')
  }
  const print = (): void => {
    // a set on paper is a revision: recorded first, so the sheets carry its number (store recordPlanSet)
    useProjectStore.getState().recordPlanSet()
    const now = useProjectStore.getState().project
    const r = now.planSets?.revisions.at(-1)
    // recording a printed set does not void a release (decision 0085): the mark is read from the project as printed
    printHtml(planSetHtml(now, specs, { t: out.t, lang: out.lang, release: releaseMarkOf(now, out.t, out.lang), revision: r ? sheetLine(r, true, now) : sheetLine(pending, false, now) }))
  }

  return (
    <OutputFrame
      title={t('planSet.title')}
      titleId="plan-set-title"
      onClose={() => setShow(false)}
      languageSwitch
      size="xl" tall
      bodyClassName="flex min-h-0 flex-col gap-2 bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" data-testid="plan-set-revision">{line(pending, false)}</span>
        <Button variant="primary" onClick={print}>{t('planSet.print')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} className="-mx-3 -mt-3" />
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label><span className={LABEL_CLASS}>{t('planSet.sectionFrom')}</span>
          <select className={FIELD_CLASS} value={view} onChange={(e) => setView(e.target.value as PlanView)} aria-label={t('planSet.sectionFrom')}>
            {PLAN_VIEWS.map((v) => <option key={v} value={v}>{t(`planSet.from.${v}`)}</option>)}
          </select></label>
        <label><span className={LABEL_CLASS}>{t('planSet.sectionAt', { axis: VIEW_FRAME[view].d })}</span>
          <input className={FIELD_CLASS} value={at} onChange={(e) => setAt(e.target.value)} inputMode="decimal"
            placeholder={range ? t('planSet.sectionRange', { from: Math.round(range[0]), to: Math.round(range[1]) }) : ''}
            aria-label={t('planSet.sectionAt', { axis: VIEW_FRAME[view].d })} aria-invalid={bad || undefined} /></label>
        <Button size="sm" onClick={addSection} data-testid="plan-set-add-section">{t('planSet.addSection')}</Button>
        {bad && <span className="text-danger" role="alert">{t('planSet.badSection')}</span>}
        <ul className="ml-2 flex flex-wrap gap-1" data-testid="plan-set-sections">
          {sections.map((s, i) => (
            <li key={`${s.view}-${s.section}-${i}`} className="flex items-center gap-1 rounded border border-chrome-border px-1.5 py-0.5">
              {sheetTitle(s, t, lang)}
              <button type="button" className="text-chrome-muted hover:text-danger" aria-label={t('planSet.removeSection', { title: sheetTitle(s, t, lang) })}
                onClick={() => setSections(sections.filter((_, k) => k !== i))}>✕</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="text-xs text-chrome-secondary" data-testid="plan-set-changes">
        {since === null ? t('planSet.noSetYet') : since.length === 0 ? t('planSet.noChanges') : `${t('planSet.changesSince', { n: pending.n - 1 })} ${since.map((c) => changeText(c, t, names)).join('; ')}`}
      </div>
      {/* sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus in the dialog */}
      <iframe title={t('planSet.preview')} sandbox="" srcDoc={html} tabIndex={-1}
        className="min-h-0 w-full flex-1 rounded border border-chrome-border bg-white" />
    </OutputFrame>
  )
}
