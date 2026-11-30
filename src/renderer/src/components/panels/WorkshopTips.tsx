import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sourceLine, type WorkshopTip } from '../../utils/workshopTips'

/**
 * Workshop tips in their tiers (utils/workshopTips, decision 0185): `short`, one line each where the step or part is
 * shown; `hint`, the sentence for the moment the step comes up; each unfolds to the whole tip — what, why, and the
 * source with its kind, so a reader can check it. Nothing when there is no tip.
 */
export function WorkshopTips({ tips, tier, testId = 'workshop-tips' }: { tips: readonly WorkshopTip[]; tier: 'short' | 'hint'; testId?: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  if (!tips.length) return null
  return (
    <ul className="space-y-1 text-meta" data-testid={testId} data-tier={tier}>
      {tips.map((tip) => {
        const on = open === tip.id
        return (
          <li key={tip.id} data-tip={tip.id}>
            <button type="button" onClick={() => setOpen(on ? null : tip.id)} aria-expanded={on}
              title={on ? t('tips.less') : t('tips.more')}
              className="w-full text-left flex items-start gap-1 text-white/75 hover:text-white">
              <span aria-hidden="true" className="text-chrome-hint">{on ? '▾' : '▸'}</span>
              <span>{t(`tips.items.${tip.id}.${tier}`)}</span>
            </button>
            {on && (
              <dl className="mt-0.5 ml-3 space-y-0.5 text-white/60" data-testid="workshop-tip-detail">
                <div><dt className="inline text-chrome-hint">{t('tips.statement')}: </dt><dd className="inline">{t(`tips.items.${tip.id}.statement`)}</dd></div>
                <div><dt className="inline text-chrome-hint">{t('tips.reason')}: </dt><dd className="inline">{t(`tips.items.${tip.id}.reason`)}</dd></div>
                <div><dt className="inline text-chrome-hint">{t('tips.source')}: </dt><dd className="inline" data-testid="workshop-tip-source">{sourceLine(tip.source)} ({t(`tips.kind.${tip.source.kind}`)})</dd></div>
              </dl>
            )}
          </li>
        )
      })}
    </ul>
  )
}
