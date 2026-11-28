import { useTranslation } from 'react-i18next'
import { designCounts } from './designChecks'
import { useDesignReport } from './designUi'
import { designShown, useDesignStore } from './useDesignStore'

/**
 * The design module's light in the HUD, next to the room's: shown only when the project has an entries file
 * beside it (decision 0070). It counts the entries in use that are not OK yet (amber, never green for them)
 * and opens the entries panel. A file that cannot be used lights amber with "!".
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
  const warn = status !== 'loaded' || (c?.notOk ?? 0) > 0
  return (
    <button
      onClick={() => setShowPanel(true)}
      title={title}
      data-testid="hud-design"
      data-not-ok={c ? String(c.notOk) : undefined}
      className={`h-5 flex items-center gap-1 px-1.5 rounded text-[10px] font-semibold uppercase tracking-wide cursor-pointer transition-colors ${
        warn ? 'text-amber-400 hover:bg-chrome-surface' : 'text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface'
      }`}
    >
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${warn ? 'bg-amber-400' : 'border border-chrome-hint'}`} />
      {t('design.label')}
      {status !== 'loaded' && <span className="font-mono">!</span>}
      {c && c.notOk > 0 && <span className="font-mono tabular-nums" data-testid="hud-design-count">{c.notOk}</span>}
    </button>
  )
}
