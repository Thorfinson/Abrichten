import { useTranslation } from 'react-i18next'
import { BAR_MAX_WIDTH_MM, type BarGroup, type BarSettings } from '../../utils/barCutting'
import { TH_CLASS, TD_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { WorkshopSettingsLine } from './WorkshopSettingsFields'
// the words of the bar plan, the same on the screen, in the print and in the CSV (utils/cutListDocument)
import { barGroupSummary, barGroupTitle, barLengths, barNames, barTooLongText, type LengthFormat } from '../../utils/cutListDocument'

export type { LengthFormat }

interface BarCutPlanProps {
  groups: BarGroup[]
  settings: BarSettings
  format: LengthFormat
  /** Leaving the cut list for the sheet layout, where the bar length, kerf and trim are edited (decision 0265) */
  onLeave: () => void
}

/** The cut plan for bar stock in the cut list: per section the bars with their pieces and what is left. The bars are the
 *  project's workshop settings, shown in one line (WorkshopSettingsLine). */
export function BarCutPlan({ groups, settings, format: f, onLeave }: BarCutPlanProps) {
  const { t } = useTranslation()
  if (groups.length === 0) return null
  return (
    <section className="mt-5" data-testid="bar-plan">
      <h3 className={`${SECTION_LABEL_CLASS} mb-1.5`}>{t('cutting.barPlan')}</h3>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <WorkshopSettingsLine show="bars" onLeave={onLeave} />
        <span className="text-[11px] text-chrome-muted">{t('cutting.barHint', { width: BAR_MAX_WIDTH_MM / 10 })}</span>
      </div>
      {groups.map((g) => (
        <div key={`${g.materialId}-${g.width}-${g.thickness}`} className="mb-3" data-testid="bar-group">
          <div className="mb-1 text-xs">
            <span className="font-semibold text-chrome-text">{barGroupTitle(g, f)}</span>
            <span className="text-chrome-muted"> — {barGroupSummary(g, settings, f, t)}</span>
          </div>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className={`${TH_CLASS} w-14 text-right`}>{t('cutting.barNr')}</th>
                <th className={TH_CLASS}>{t('cutting.barPieces', { unit: f.unit })}</th>
                <th className={`${TH_CLASS} w-24 text-right`}>{t('cutting.barRest', { unit: f.unit })}</th>
              </tr>
            </thead>
            <tbody>
              {g.bars.map((b, i) => (
                <tr key={i} data-testid="bar-row" className="hover:bg-chrome-surface/40">
                  <td className={`${TD_CLASS} text-right font-mono text-chrome-muted`}>{i + 1}</td>
                  <td className={TD_CLASS}>
                    <div className="font-mono text-chrome-text">{barLengths(b, f)}</div>
                    <div className="text-[11px] text-chrome-muted">{barNames(b)}</div>
                  </td>
                  <td className={`${TD_CLASS} text-right font-mono`}>{f.fmt(b.restMm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {g.tooLong.length > 0 && <p className="mt-1 text-xs text-danger-text">{barTooLongText(g, f, t)}</p>}
        </div>
      ))}
    </section>
  )
}
