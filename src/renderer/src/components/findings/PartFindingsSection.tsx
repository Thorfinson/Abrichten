import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { findingCounts, findingsOf, type Finding } from '../../utils/findings'
import type { FindingNode } from '../../utils/findingGroups'
import { needsAttention, stateCounts } from '../../utils/findingStates'
import { StateDot } from '../panels/StepLines'
import { useFindings } from './useFindings'
import { showFindingPart } from './findingJump'
import { SeverityCountsView } from './FindingMarks'
import { FindingTree } from './FindingTree'

/** How many of a part's findings the card names itself; the rest are counted, and all are in the list */
const SHOWN = 3

/**
 * The selected part's own findings, in the properties card (decisions 0180, 0233, 0334): the way back from a part to
 * what the checks say about it. It reads the one list of findings (useFindings), so it says what the list says: how
 * many ask for attention by severity, the worst few — each the same row as in the list of findings, two lines at most,
 * with its check named and without the part the card is about —, how many the person accepted, and "Show in the list"
 * for all of them. A click on a row opens it; a click on the opened row, or its "Open", goes to the view of the check. While a
 * check is not worked out yet the section says so, and never reads as "nothing found".
 */
export function PartFindingsSection({ boardId }: { boardId: string }) {
  const { t } = useTranslation()
  const openList = useUIStore((s) => s.setShowFindingsPanel)
  const list = useFindings()
  const mine = useMemo(() => (list ? findingsOf(list.findings, boardId) : []), [list, boardId])
  const loud = useMemo(() => mine.filter(needsAttention), [mine])
  const counts = findingCounts(loud)
  const accepted = stateCounts(mine).accepted
  const pending = !list || list.pending.length > 0
  const nodes = useMemo((): FindingNode[] => loud.slice(0, SHOWN).map((finding) => ({ type: 'finding', finding })), [loud])
  // the card's part stays the selected one; the finding's other parts are framed with it
  const show = useCallback((f: Finding) => { showFindingPart({ partIds: [boardId, ...f.partIds.filter((id) => id !== boardId)] }) }, [boardId])
  const present = useCallback(() => (list?.findings ?? []).map((f) => f.key), [list])
  return (
    <div className="py-1" data-testid="card-findings" data-count={loud.length} data-pending={pending || undefined}>
      <div className="flex items-center gap-1.5 mb-1 px-3">
        <span className="section-label text-chrome-hint flex-1">{t('findings.title')}</span>
        <SeverityCountsView counts={counts} testId="card-findings-count" />
      </div>
      {nodes.length > 0 && (
        <FindingTree label={t('findings.title')} nodes={nodes} lines={2} about={boardId} showCheck onShow={show} present={present}
          testId="card-finding-list" findingTestId="card-finding" />
      )}
      <div className="px-3">
        {list && loud.length === 0 && !pending && <div className="text-meta text-chrome-hint" data-testid="card-findings-none">{t('findings.card.none')}</div>}
        {pending && (
          <div className="flex items-baseline gap-1.5 text-meta text-chrome-muted" data-testid="card-findings-pending">
            <StateDot state="unknown" className="shrink-0 -translate-y-px" />
            <span>{list ? t('findings.pending', { kinds: list.pending.map((k) => t(`findings.kind.${k}`)).join(', ') }) : t('findings.hudPending')}</span>
          </div>
        )}
        {accepted > 0 && <div className="text-meta text-chrome-hint" data-testid="card-findings-accepted">{t('findings.card.accepted', { count: accepted })}</div>}
        {mine.length > 0 && (
          <button type="button" onClick={() => openList(true, boardId)} data-testid="card-findings-open"
            className="mt-0.5 text-meta text-white/55 hover:text-white underline decoration-white/25">
            {loud.length > SHOWN ? t('findings.card.more', { count: loud.length - SHOWN }) : t('findings.card.open')}
          </button>
        )}
      </div>
    </div>
  )
}
