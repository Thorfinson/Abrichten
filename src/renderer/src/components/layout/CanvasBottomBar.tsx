import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { ContextHUD } from '../overlays/ContextHUD'
import { StaticLegend } from '../overlays/StaticLegend'
import { BAR_INSET_PX, TIMELINE_BAND_PX } from './layoutRules'

/**
 * One bar along the bottom of the canvas (decision 0286) in place of boxes placed each on its own: the HUD at the left,
 * the statics legend in the middle with a width it never passes and a body that scrolls. Neither covers the other:
 * where both do not fit side by side, the legend moves to a line above the HUD. The bar ends left of the floating
 * properties card or of the right column laid over the canvas (`reserveRight`), and in the assembly workspace it stands
 * above the step timeline, which keeps its own place (components/panels/AssemblyWorkspace AssemblyTimeline).
 */
export function CanvasBottomBar({ reserveRight }: { reserveRight: number }) {
  const { t } = useTranslation()
  const assembly = useUIStore((s) => s.workspace === 'assembly')
  const legend = useUIStore((s) => s.showStaticOverlay)
  return (
    <div
      role="region"
      aria-label={t('layout.hud.bar')}
      data-testid="canvas-bottom-bar"
      className="pointer-events-none absolute z-hud flex flex-wrap-reverse items-end gap-2 select-none"
      style={{ left: BAR_INSET_PX, right: BAR_INSET_PX + reserveRight, bottom: assembly ? TIMELINE_BAND_PX : BAR_INSET_PX }}
    >
      <ContextHUD />
      {legend && (
        <div className="flex-1 min-w-[240px] max-w-full flex justify-center items-end" data-testid="canvas-bottom-bar-legend">
          <StaticLegend />
        </div>
      )}
    </div>
  )
}
