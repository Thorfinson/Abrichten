import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import type { Finding, FindingKind } from '../../utils/findings'
import { FindingTree, type TreeGroup } from '../findings/FindingTree'
import { openGroupAt, workshopGroups } from './workshopKinds'
import { outputNameKey } from './workshopOutputs'

/*
 * The findings the workshop acts on, as the manufacturing workspace's column shows them (decisions 0180, 0182, 0335):
 * of the one list of findings those of the workshop's kinds that need attention (workshopKinds workshopFindings), by
 * the output they concern, in the order of the column's outputs and under the output's one name (workshopOutputs) —
 * each group with how many findings of each severity it has, folded, but for the worst one while it is short. A
 * finding is one line, the same row as in the list of
 * findings (components/findings/FindingRow): its dot, its parts as chips, its sentence cut at the end; a click shows
 * its part and opens the row, "Open" goes to the view of its check. The groups say how many there are, so nothing is
 * left out as "and N more"; the total stands in the heading, and the whole list is one click away. A section of its
 * own, so how the findings are listed can change without the workspace's layout
 * (components/manufacturing/ManufacturingWorkspace).
 */

/**
 * The column's section "Findings for the workshop". `pending`: the list of findings has not run yet — said so, never
 * "none". `findings`: the workshop's findings, worst first as the list gives them. `pendingKinds`: the checks of the
 * list that are not worked out yet for the model as it is — a group of one of them says so in its row.
 */
export function WorkshopFindings({ findings, pending, pendingKinds }: { findings: Finding[]; pending: boolean; pendingKinds?: readonly FindingKind[] }) {
  const { t } = useTranslation()
  const showAll = useUIStore((s) => s.setShowFindingsPanel)
  const groups = useMemo((): TreeGroup[] => workshopGroups(findings, pendingKinds).map((g) => ({
    ...g, label: g.output ? t(outputNameKey(g.output)) : t(`findings.kind.${g.kind!}`)
  })), [findings, pendingKinds, t])
  // folded except the worst group, and that one only while it is short: the column stays an index
  const openAt = useMemo(() => openGroupAt(groups), [groups])
  const groupOpen = useCallback((_g: TreeGroup, i: number) => i === openAt, [openAt])
  const present = useCallback(() => findings.map((f) => f.key), [findings])
  return (
    <section className="mt-3 mb-3" data-testid="manufacturing-findings">
      <h3 className="px-3 mb-1 flex items-baseline gap-2">
        <span className="section-label text-chrome-hint flex-1">{t('manufacturing.findings')}</span>
        {/* how many there are in all: a finding that concerns two outputs is counted once */}
        {!pending && findings.length > 0 && (
          <span className="font-mono text-meta tabular-nums text-chrome-muted" title={t('findings.count', { count: findings.length })} data-testid="manufacturing-findings-total">{findings.length}</span>
        )}
      </h3>
      {pending ? <p className="px-3 text-chrome-hint">{t('findings.hudPending')}</p>
        : groups.length === 0 ? <p className="px-3 text-chrome-hint">{t('manufacturing.findingsNone')}</p>
        : <FindingTree label={t('manufacturing.findings')} groups={groups} groupOpen={groupOpen} lines={1} present={present}
            testId="manufacturing-finding-groups" groupTestId="manufacturing-finding-group" findingTestId="manufacturing-finding" />}
      <button type="button" onClick={() => showAll(true)} className="ml-3 mt-1.5 rounded px-2 py-0.5 bg-chrome-surface hover:bg-chrome-hover text-meta">
        {t('manufacturing.allFindings')}
      </button>
    </section>
  )
}
