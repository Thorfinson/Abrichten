import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { SEVERITIES, SEVERITY_STATE, findingCounts, findingsOf } from '../../utils/findings'
import { needsAttention, stateCounts } from '../../utils/findingStates'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useFindings } from './useFindings'
import { openFindingDetail } from './findingJump'

/** How many of a part's findings the card names itself; the rest are counted, and all are in the list */
const SHOWN = 3

/**
 * The selected part's own findings, in the properties card (decisions 0180, 0233): the way back from a part to what
 * the checks say about it. It reads the one list of findings (useFindings), so it says what the list says: how many
 * ask for attention by severity, the worst few in the checks' own words (a click opens the view of the check), how
 * many the person accepted, and "Show in the list" for all of them. While a check is not worked out yet the section
 * says so, and never reads as "nothing found".
 */
export function PartFindingsSection({ boardId }: { boardId: string }) {
  const { t } = useTranslation()
  const openList = useUIStore((s) => s.setShowFindingsPanel)
  const list = useFindings()
  const mine = list ? findingsOf(list.findings, boardId) : []
  const loud = mine.filter(needsAttention)
  const counts = findingCounts(loud)
  const accepted = stateCounts(mine).accepted
  const pending = !list || list.pending.length > 0
  return (
    <div className="px-3 py-1" data-testid="card-findings" data-count={loud.length} data-pending={pending || undefined}>
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-[9px] font-bold text-white/30 uppercase tracking-widest flex-1">{t('findings.title')}</span>
        {SEVERITIES.filter((s) => counts[s] > 0).map((s) => (
          <span key={s} className={`font-mono text-[9px] px-1 rounded ${STATE_CLASSES[SEVERITY_STATE[s]].bg} ${STATE_CLASSES[SEVERITY_STATE[s]].soft}`}
            title={t(`findings.severity.${s}`)} data-testid="card-findings-count" data-severity={s}>{counts[s]}</span>
        ))}
      </div>
      {loud.slice(0, SHOWN).map((f) => (
        <button key={f.key} type="button" onClick={() => openFindingDetail(f)} title={t(`findings.detail.${f.detail.view}`)} data-testid="card-finding" data-severity={f.severity}
          className={`block w-full text-left text-[10px] mb-0.5 rounded px-1 -mx-1 hover:bg-white/10 ${STATE_CLASSES[SEVERITY_STATE[f.severity]].soft}`}>
          <span className="text-white/45">{t(`findings.kind.${f.kind}`)}{f.state === 'seen' ? ` · ${t('findings.state.seen')}` : ''}: </span>{f.text}
        </button>
      ))}
      {list && loud.length === 0 && !pending && <div className="text-[10px] text-white/40" data-testid="card-findings-none">{t('findings.card.none')}</div>}
      {pending && <div className={`text-[10px] ${STATE_CLASSES.unknown.soft}`} data-testid="card-findings-pending">{list ? t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') }) : t('findings.hudPending')}</div>}
      {accepted > 0 && <div className="text-[10px] text-white/40" data-testid="card-findings-accepted">{t('findings.card.accepted', { count: accepted })}</div>}
      {mine.length > 0 && (
        <button type="button" onClick={() => openList(true, boardId)} data-testid="card-findings-open"
          className="mt-0.5 text-[10px] text-white/55 hover:text-white underline decoration-white/25">
          {loud.length > SHOWN ? t('findings.card.more', { count: loud.length - SHOWN }) : t('findings.card.open')}
        </button>
      )}
    </div>
  )
}
