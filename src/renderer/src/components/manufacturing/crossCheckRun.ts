import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { useProjectStore } from '../../store/useProjectStore'
import type { Project } from '../../types/furniture'
import { crossCheckOutputs, type CrossCheckReport } from '../../utils/outputCrossCheck'

/*
 * One run of the cross-checks of the outputs (utils/outputCrossCheck, decisions 0172, 0330) per version of the project,
 * for everything in the window that shows them: the manufacturing workspace's column and the dialog that lists every
 * check. Made a moment after the last change, never at every step of a drag. Until the run for the project as it is
 * now is there the answer is "pending": whoever shows it says "being checked", never the result of the version before.
 */

interface Run {
  /** The project and the language the report was made for */
  project: Project | null
  lang: string
  report: CrossCheckReport | null
  /** The check itself failed: what it said. Not known, never "they agree". */
  failed: string | null
}
const useRuns = create<Run>(() => ({ project: null, lang: '', report: null, failed: null }))

/** How long the project rests before the outputs are made anew (ms) */
const SETTLE_MS = 300

export interface CrossCheckRun {
  /** The report for the project as it is now; null while it is being worked out, or when the check failed */
  report: CrossCheckReport | null
  /** What the check said when it could not be made */
  failed: string | null
  /** The run for the project as it is now is not there yet */
  pending: boolean
}

/** The cross-checks of the project as it is now; worked out only while `active` (something shows them) */
export function useCrossCheckRun(active: boolean): CrossCheckRun {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const project = useProjectStore((s) => s.project)
  const run = useRuns()
  useEffect(() => {
    if (!active) return
    const fresh = (): boolean => { const r = useRuns.getState(); return r.project === project && r.lang === lang }
    if (fresh()) return
    // the first run at once, a later one when the project has rested
    const timer = setTimeout(() => {
      if (fresh()) return
      try {
        useRuns.setState({ project, lang, report: crossCheckOutputs(project, (k, v) => t(k, v ?? {}), lang), failed: null })
      } catch (e) {
        useRuns.setState({ project, lang, report: null, failed: e instanceof Error ? e.message : String(e) })
      }
    }, useRuns.getState().project ? SETTLE_MS : 0)
    return () => clearTimeout(timer)
  }, [active, project, lang, t])
  const fresh = run.project === project && run.lang === lang
  return fresh ? { report: run.report, failed: run.failed, pending: false } : { report: null, failed: null, pending: true }
}
