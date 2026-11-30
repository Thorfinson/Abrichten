import { Fragment, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { Dialog, Button, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { crossCheckLines, crossCheckRows, crossCheckSettingsOf, crossCheckSettingsText, crossDifferenceText, outputName, type CrossCheckState } from '../../utils/outputCrossCheck'
import { impactLines, impactReport } from '../../utils/impactReport'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { useCrossCheckRun } from '../manufacturing/crossCheckRun'

/**
 * The outputs checked against each other, and what the unsaved changes do to the outputs and the checks (decision
 * 0172); it stays until it is closed and can be copied. The same functions as scripts/check-project.mjs
 * (utils/outputCrossCheck, utils/impactReport). Opened from the command palette and the manufacturing workspace.
 *
 * The cross-checks are a table (decision 0330): a row per check with the two outputs, what is compared, how many were
 * checked and the result with its state's dot, each difference in words below its check. They are made at the
 * project's workshop settings, which the dialog names. A run still being worked out reads "being checked", never
 * "the same"; "Copy" gives the report's text. The impact stays lines of words.
 */
export const useFileChecks = create<{ open: 'cross' | 'impact' | null; show: (which: 'cross' | 'impact') => void; close: () => void }>((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null })
}))

/** The state whose dot a result carries: the same is "nothing found" (grey, no proof), a difference is critical — one of
 *  the two outputs is wrong (decision 0180) —, a failed check is not known; one being worked out has no state yet */
const RESULT_STATE: Record<CrossCheckState, UiState> = { same: 'ok', differs: 'critical', pending: 'notChecked', unknown: 'unknown' }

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
  // one run for the project as it is now, shared with the manufacturing workspace's column
  const cross = useCrossCheckRun(open === 'cross')

  const impact = useMemo(() => {
    if (open !== 'impact') return null
    if (!saved) return [tt('fileChecks.noSaved')]
    return impactLines(impactReport(saved, project, tt, lang, { payloadKg }), tt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project, saved, lang, payloadKg])

  if (!open) return null
  const report = cross.report
  // the settings the outputs were made with: the report's, and the project's own while its run is being worked out
  const at = tt('fileChecks.crossAt', { settings: crossCheckSettingsText(report?.settings ?? crossCheckSettingsOf(project), tt, lang) })
  const summary = cross.pending ? tt('crossCheck.pending')
    : !report ? tt('findings.crossFailed', { why: cross.failed ?? '' })
    : report.differences ? tt('crossCheck.differences', { count: report.differences }) : tt('crossCheck.allSame')
  const summaryState: CrossCheckState = cross.pending ? 'pending' : !report ? 'unknown' : report.differences ? 'differs' : 'same'
  const intro = open === 'cross' ? tt('fileChecks.crossIntro') : tt('fileChecks.impactIntro', { kg: payloadKg })
  // the text: what the table says, in the report's lines (the same a script prints)
  const text = open === 'cross' ? [intro, at, summary, ...(report ? crossCheckLines(report, tt) : [])] : [intro, ...(impact ?? [])]
  const copy = () => { navigator.clipboard?.writeText(text.join('\n')).catch(() => {}) }
  const dot = (state: CrossCheckState) => <span aria-hidden="true" className={`mr-1.5 inline-block h-2 w-2 rounded-full ${STATE_CLASSES[RESULT_STATE[state]].dot} ${state === 'pending' ? 'animate-pulse' : ''}`} />
  const resultText = (state: CrossCheckState, differences: number): string =>
    state === 'same' ? tt('crossCheck.result.same') : state === 'differs' ? tt('crossCheck.result.differs', { count: differences })
      : state === 'pending' ? tt('crossCheck.result.pending') : tt('crossCheck.result.unknown')

  return (
    <div className="relative z-[60]" data-testid="file-checks">
      <Dialog
        title={tt('fileChecks.title')}
        onClose={close}
        size="lg"
        footer={
          <>
            <Button onClick={() => show(open === 'cross' ? 'impact' : 'cross')}>{tt(open === 'cross' ? 'fileChecks.impactTab' : 'fileChecks.crossTab')}</Button>
            <Button onClick={copy} data-testid="file-checks-copy">{tt('fileChecks.copy')}</Button>
            <Button variant="primary" onClick={close}>{tt('fileChecks.close')}</Button>
          </>
        }
      >
        <p className="text-xs text-chrome-secondary mb-2">{intro}</p>
        {open === 'cross' ? (
          <>
            {/* what the outputs were made with: the project's workshop settings (decision 0330) */}
            <p className="mb-2 text-xs text-chrome-secondary" data-testid="file-checks-settings">{at}</p>
            <p className="mb-2 text-xs font-medium text-chrome-text" role="status" data-testid="file-checks-summary" data-state={summaryState}>{dot(summaryState)}{summary}</p>
            <table className="w-full border-collapse text-xs" data-testid="file-checks-table">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{tt('crossCheck.col.a')}</th>
                  <th className={TH_CLASS}>{tt('crossCheck.col.b')}</th>
                  <th className={TH_CLASS}>{tt('crossCheck.col.what')}</th>
                  <th className={`${TH_CLASS} text-right`}>{tt('crossCheck.col.checked')}</th>
                  <th className={TH_CLASS}>{tt('crossCheck.col.result')}</th>
                </tr>
              </thead>
              <tbody>
                {/* a run being worked out reads "being checked" in every row, a check without a result "not known" (crossCheckRows) */}
                {crossCheckRows(report, cross.pending).map(({ check: done, state, ...c }) => {
                  return (
                    <Fragment key={c.id}>
                      <tr data-testid="file-check" data-check={c.id} data-state={state}>
                        <td className={`${TD_CLASS} whitespace-nowrap first-letter:uppercase`}>{outputName(c.a, tt)}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap first-letter:uppercase`}>{outputName(c.b, tt)}</td>
                        <td className={`${TD_CLASS} text-chrome-secondary`}>{tt(`crossCheck.check.${c.id}`)}</td>
                        <td className={`${TD_CLASS} text-right font-mono tabular-nums`} data-col="checked">{c.compared ?? '–'}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap ${state === 'differs' ? STATE_CLASSES.critical.soft : state === 'unknown' ? STATE_CLASSES.unknown.soft : ''}`} data-col="result">
                          {dot(state)}{resultText(state, done?.differences.length ?? 0)}
                        </td>
                      </tr>
                      {done?.differences.map((d, i) => (
                        <tr key={i} data-testid="file-check-difference" data-check={c.id}>
                          <td colSpan={5} className={`${TD_CLASS} pl-6 text-chrome-secondary`}>{crossDifferenceText(done, d, tt)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </>
        ) : (
          <ul className="text-xs space-y-0.5 select-text" data-testid="file-checks-lines">
            {(impact ?? []).map((l, i) => <li key={i} className={l.startsWith('  ') ? 'pl-4 text-chrome-secondary' : ''}>{l.trim()}</li>)}
          </ul>
        )}
      </Dialog>
    </div>
  )
}
