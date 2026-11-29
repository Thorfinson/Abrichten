import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { findingCounts } from '../../utils/findings'
import { needsAttention, stateCounts } from '../../utils/findingStates'
import { worstState } from '../../utils/stateColors'
import { lightClass, lightDot, UNKNOWN_COUNT } from '../overlays/hudLight'
import { useFindings } from './useFindings'

/**
 * The one light that counts every check (decision 0180): what is critical or a warning, and apart, in violet, what is
 * not known or not checked — never green for those; coloured by the worst it counts. A click opens the list of findings
 * (or closes it). Its tooltip names the counts and what was not worked out yet. A finding an entry of the design module
 * accepts is not counted (a seen one still is); the tooltip says how many are accepted, so none goes unseen (decision 0233).
 */
export function FindingsHudPill() {
  const { t } = useTranslation()
  const open = useUIStore((s) => s.showFindingsPanel)
  const setOpen = useUIStore((s) => s.setShowFindingsPanel)
  const list = useFindings()
  const c = list ? findingCounts(list.findings.filter(needsAttention)) : null
  const accepted = list ? stateCounts(list.findings).accepted : 0
  const loud = c ? c.critical + c.warning : 0
  const quiet = c ? c.unknown + c.notChecked : 0
  const state = c ? worstState(c) : null
  const title = !list ? t('findings.hudPending') : [
    loud + quiet ? t('findings.hudTitle', { critical: c!.critical, warning: c!.warning, unknown: quiet }) : t('findings.hudNone'),
    ...(accepted ? [t('findings.hudAccepted', { count: accepted })] : []),
    ...(list.pending.length ? [t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') })] : [])
  ].join('\n')
  return (
    <button
      role="switch"
      aria-checked={open}
      aria-label={t('findings.hudLabel')}
      onClick={() => setOpen(!open)}
      title={title}
      data-testid="hud-findings"
      data-state={state ?? 'pending'}
      data-warn={c && c.critical > 0 ? 'true' : undefined}
      data-accepted={accepted || undefined}
      className={`rounded ${lightClass(state === 'unknown' || state === 'notChecked' ? null : state, open)}`}
    >
      <span aria-hidden="true" className={lightDot(state === 'unknown' || state === 'notChecked' ? null : state, open)} />
      {t('findings.hudLabel')}
      {loud ? <span className="font-mono tabular-nums" data-testid="hud-findings-count">{loud}</span> : null}
      {quiet ? <span className={UNKNOWN_COUNT} data-testid="hud-findings-unknown">?{quiet}</span> : null}
    </button>
  )
}
