import { useTranslation } from 'react-i18next'
import { designCounts, NOT_OK_KINDS } from './designChecks'
import { NOT_OK_STATE, useDesignReport } from './designUi'
import { designShown, useDesignStore } from './useDesignStore'
import { worstState, type UiState } from '../utils/stateColors'
import { lightClass, lightDot } from '../components/overlays/hudLight'

/**
 * The design module's light in the HUD, next to the room's: shown only when the project has an entries file
 * beside it (decision 0070). It counts the entries in use that are not OK yet and opens the entries panel. It looks
 * like every other light (components/overlays/hudLight): coloured by the worst kind it counts — a contradiction
 * critical, outdated a warning, unsure not known, never checked not checked (decision 0274) — never green for them.
 * A file that cannot be used lights as a warning with "!".
 */
export function DesignHudPill() {
  const { t } = useTranslation()
  const shown = useDesignStore(designShown)
  const status = useDesignStore((s) => s.status)
  const name = useDesignStore((s) => s.name) ?? ''
  const setShowPanel = useDesignStore((s) => s.setShowPanel)
  const report = useDesignReport()
  if (!shown) return null
  const c = report ? designCounts(report) : null
  const title = [t('design.hud.title', { name }), c ? t('design.hud.summary', c) : t('design.panel.problems', { name })].join('\n')
  // per state, how many entries in use are not OK in that way
  const byState: Partial<Record<UiState, number>> = {}
  for (const r of report?.entries ?? []) {
    if (r.superseded) continue
    for (const k of NOT_OK_KINDS) if (r.notOk.includes(k)) byState[NOT_OK_STATE[k]] = (byState[NOT_OK_STATE[k]] ?? 0) + 1
  }
  const state: UiState | null = status !== 'loaded' ? 'warning' : (c?.notOk ?? 0) > 0 ? worstState(byState) : null
  return (
    <button
      onClick={() => setShowPanel(true)}
      title={title}
      data-testid="hud-design"
      data-not-ok={c ? String(c.notOk) : undefined}
      data-state={state ?? 'ok'}
      className={`rounded ${lightClass(state, false)}`}
    >
      <span aria-hidden="true" className={lightDot(state, false)} />
      {t('design.label')}
      {status !== 'loaded' && <span className="font-mono">!</span>}
      {c && c.notOk > 0 && <span className="font-mono tabular-nums" data-testid="hud-design-count">{c.notOk}</span>}
    </button>
  )
}
