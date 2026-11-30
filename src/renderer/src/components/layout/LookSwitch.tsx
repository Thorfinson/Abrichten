import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { VIEW_LOOKS, realisticOffered } from '../../utils/viewLook'
import { IconButton } from '../ui/Dialog'

/**
 * The switch between the two looks of the 3D view, in the view bar beside the view tabs (spec 12, decision 0369):
 * "Working" and "Realistic". It is there only where the realistic look is offered — the 3D view shown alone, outside
 * the assembly workspace (utils/viewLook realisticOffered) — and changes how the model is drawn, nothing else.
 *
 * It takes the room the bar has left between the tabs and the layout switch, and measures that room itself (a
 * container of its own): with room for the two words it is a switch of two; in a narrow model area — 360 px beside an
 * output docked in the manufacturing workspace — it is one button with an icon, pressed while the look is realistic.
 */
export function LookSwitch() {
  const { t } = useTranslation()
  const offered = useUIStore(realisticOffered)
  const look = useUIStore((s) => s.viewLook)
  const setViewLook = useUIStore((s) => s.setViewLook)
  if (!offered) return null
  const realistic = look === 'realistic'
  return (
    <div className="@container flex min-w-0 flex-1 items-center pl-1" data-testid="look">
      <div role="group" aria-label={t('look.label')} data-testid="look-switch" className="ml-2 hidden shrink-0 items-center gap-0.5 rounded-md border border-chrome-divider bg-chrome-deep p-0.5 @min-[13rem]:flex">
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
      {/* no room for the words: one button, named, that switches the realistic look on and off */}
      <IconButton
        label={t('look.realistic')}
        aria-pressed={realistic}
        data-testid="look-toggle"
        onClick={() => setViewLook(realistic ? 'working' : 'realistic')}
        className={`shrink-0 @min-[13rem]:hidden ${realistic ? 'bg-action! text-action-text!' : ''}`}
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {/* a lit ball on the floor: the piece as it will look */}
          <circle cx="12" cy="11" r="7" />
          <path d="M8.5 9.5a4 4 0 0 1 3-2.5" />
          <path d="M5 21h14" />
        </svg>
      </IconButton>
    </div>
  )
}
