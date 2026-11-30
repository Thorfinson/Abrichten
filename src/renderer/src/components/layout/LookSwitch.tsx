import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { VIEW_LOOKS, realisticOffered } from '../../utils/viewLook'

/**
 * The switch between the two looks of the 3D view, in the view bar beside the view tabs (spec 12, decision 0369):
 * "Working" and "Realistic". It is there only where the realistic look is offered — the 3D view shown alone, outside
 * the assembly workspace (utils/viewLook realisticOffered) — and changes how the model is drawn, nothing else.
 */
export function LookSwitch() {
  const { t } = useTranslation()
  const offered = useUIStore(realisticOffered)
  const look = useUIStore((s) => s.viewLook)
  const setViewLook = useUIStore((s) => s.setViewLook)
  if (!offered) return null
  return (
    <div role="group" aria-label={t('look.label')} data-testid="look-switch" className="ml-3 flex shrink-0 items-center gap-0.5 self-center rounded-md border border-chrome-divider bg-chrome-deep p-0.5">
      {VIEW_LOOKS.map((l) => {
        const on = l === look
        return (
          <button
            key={l}
            type="button"
            aria-pressed={on}
            data-testid={`look-${l}`}
            title={t(l === 'realistic' ? 'look.realisticHint' : 'look.workingHint')}
            onClick={() => setViewLook(l)}
            className={`h-5 rounded px-2 text-meta font-medium whitespace-nowrap transition-colors ${
              on ? 'bg-chrome-bg text-chrome-text' : 'text-chrome-muted hover:bg-chrome-surface hover:text-chrome-text'
            }`}
          >
            {t(l === 'realistic' ? 'look.realistic' : 'look.working')}
          </button>
        )
      })}
    </div>
  )
}
