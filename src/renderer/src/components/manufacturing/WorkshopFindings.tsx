import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { STATE_CLASSES } from '../../utils/stateColors'
import { SEVERITY_STATE, type Finding } from '../../utils/findings'
import { openFindingDetail, showFindingPart } from '../findings/findingJump'

/*
 * The findings the workshop acts on, as the manufacturing workspace's column shows them (decisions 0180, 0182): of the
 * one list of findings those of the workshop's kinds that need attention (workshopKinds workshopFindings), worst
 * first, the first few with the way to their part and to the view of their check, and the way to the whole list. A
 * section of its own, so how the findings are listed can change without the workspace's layout
 * (components/manufacturing/ManufacturingWorkspace).
 */

/** How many of them the column lists; the rest are in the list of findings */
const SHOWN = 8

/**
 * The column's section "Findings for the workshop". `pending`: the list of findings has not run yet — said so, never
 * "none". `findings`: the workshop's findings, worst first as the list gives them.
 */
export function WorkshopFindings({ findings, pending }: { findings: Finding[]; pending: boolean }) {
  const { t } = useTranslation()
  const showAll = useUIStore((s) => s.setShowFindingsPanel)
  const row = (f: Finding) => {
    const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
    return (
      <li key={f.key} className="flex items-start gap-1.5" data-testid="manufacturing-finding" data-kind={f.kind} data-severity={f.severity}>
        <span aria-hidden="true" className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
        <button type="button" className="flex-1 min-w-0 text-left text-chrome-secondary hover:text-chrome-text break-words" onClick={() => showFindingPart(f)}>{f.text}</button>
        <button type="button" className="shrink-0 text-chrome-muted hover:text-chrome-text" onClick={() => openFindingDetail(f)} title={t(`findings.detail.${f.detail.view}`)}>{t('findings.toDetail')}</button>
      </li>
    )
  }
  return (
    <section className="px-3 mt-3 mb-3" data-testid="manufacturing-findings">
      <h3 className="section-label text-chrome-hint mb-1">{t('manufacturing.findings')}</h3>
      {pending ? <p className="text-chrome-hint">{t('findings.hudPending')}</p>
        : findings.length === 0 ? <p className="text-chrome-hint">{t('manufacturing.findingsNone')}</p>
        : <ul className="space-y-1">{findings.slice(0, SHOWN).map(row)}</ul>}
      {findings.length > SHOWN && <p className="mt-1 text-chrome-hint">{t('manufacturing.more', { count: findings.length - SHOWN })}</p>}
      <button type="button" onClick={() => showAll(true)} className="mt-1.5 rounded px-2 py-0.5 bg-chrome-surface hover:bg-chrome-hover text-meta">
        {t('manufacturing.allFindings')}
      </button>
    </section>
  )
}
