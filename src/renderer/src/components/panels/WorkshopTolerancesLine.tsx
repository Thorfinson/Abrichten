import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { tolerancesLine } from '../../utils/toleranceChains'
import { openWorkshopTolerances } from './KeyDimensionsPanel'

/**
 * The workshop's tolerances in one line, read only, beside the workshop settings of the sheet layout and the bar plan
 * (decision 0395): "Toleranzen der Werkstatt: Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage ± 1 mm — ändern", or
 * that none are stated. How exactly the workshop holds a size (Project.tolerances, decision 0226) is looked for beside
 * the sheet and the bars; it keeps its one place, the foot of the key dimensions, whose chains it is taken with, and
 * this line leads there: "ändern" closes the panel it stands in (`onLeave`) and opens the key dimensions at that block.
 *
 * It holds no field. The tolerances are design: they change in the design workspace only, and the manufacturing
 * workspace changes the workshop settings and nothing else of the design (decision 0320) — there and in the assembly
 * workspace the block it leads to is greyed, and the "ändern" says so before the click.
 */
export function WorkshopTolerancesLine({ onLeave, className = '' }: { onLeave: () => void; className?: string }) {
  const { t, i18n } = useTranslation()
  const tolerances = useProjectStore((s) => s.project.tolerances)
  const locked = useDesignLocked('tolerances')
  const { readOnly } = useDesignHint()
  const text = tolerancesLine(tolerances, t, i18n.language)
  const stated = text !== t('keyDims.tolerances.line.none')
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 text-xs text-chrome-secondary ${className}`} data-testid="workshop-tolerances-line" data-stated={stated || undefined}>
      <span className="text-chrome-muted">{t('keyDims.tolerances.line.label')}:</span>
      <span className="flex flex-wrap items-baseline">
        <span className={stated ? 'font-mono tabular-nums text-chrome-text' : 'text-chrome-text'} data-testid="workshop-tolerances-text">{text}</span>
        <button type="button" title={[t('keyDims.tolerances.line.changeTitle'), ...(locked ? [readOnly] : [])].join(' – ')}
          aria-label={`${t('workshop.change')}: ${t('keyDims.tolerances.line.label')}`} data-testid="workshop-change-tolerances"
          onClick={() => { onLeave(); openWorkshopTolerances() }}
          className="rounded px-1.5 py-0.5 text-xs font-medium text-info underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-action">
          — {t('workshop.change')}
        </button>
      </span>
    </p>
  )
}
