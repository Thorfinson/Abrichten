import { useTranslation } from 'react-i18next'
import { SEVERITIES, SEVERITY_STATE, type Severity } from '../../utils/findings'
import type { SeverityCounts } from '../../utils/findingGroups'
import { STATE_CLASSES } from '../../utils/stateColors'
import { StateDot } from '../panels/StepLines'

/*
 * How the findings say a state (decisions 0323, 0334): by the marker the step panel uses (components/panels/StepLines
 * StateDot) — a dot in the state's colour, with the state's word for a screen reader and on hover. A row of the list
 * of findings, a group's counts and a filter all take it from here, so a state looks the same in the findings as in a
 * step. A sentence is never painted in a state's colour.
 */

/**
 * A severity's dot. What is only for the record (info) has the calm grey of "checked, nothing found"; a finding the
 * person accepted has a hollow dot, whatever its severity: it is left as it is and no longer asks for attention.
 */
export function SeverityDot({ severity, accepted = false, className = '' }: { severity: Severity; accepted?: boolean; className?: string }) {
  const { t } = useTranslation()
  const word = t(`findings.severity.${severity}`)
  if (accepted) {
    const title = `${word} · ${t('findings.state.accepted')}`
    return <span className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full border border-chrome-muted ${className}`} role="img" aria-label={title} title={title} data-state-dot="accepted" />
  }
  if (severity === 'info') {
    return <span className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full ${STATE_CLASSES[SEVERITY_STATE.info].dot} ${className}`} role="img" aria-label={word} title={word} data-state-dot="info" />
  }
  return <StateDot state={severity} className={className} />
}

/**
 * How many findings of each severity, as dots with numbers: "● 12 ● 4 ● 40". A severity without a finding is left
 * out, so a row never shows a 0 — and a check that is still being worked out says that in words beside it.
 */
export function SeverityCountsView({ counts, testId = 'findings-count' }: { counts: SeverityCounts; testId?: string }) {
  const { t } = useTranslation()
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {SEVERITIES.filter((s) => counts[s] > 0).map((s) => {
        const said = `${counts[s]} ${t(`findings.severity.${s}`)}`
        return (
          <span key={s} className="inline-flex items-center gap-1" role="img" aria-label={said} title={said} data-testid={testId} data-severity={s} data-count={counts[s]}>
            <SeverityDot severity={s} />
            <span className="font-mono text-meta tabular-nums text-chrome-secondary">{counts[s]}</span>
          </span>
        )
      })}
    </span>
  )
}
