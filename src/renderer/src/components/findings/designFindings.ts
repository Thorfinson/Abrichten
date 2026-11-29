import { useMemo } from 'react'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignWords } from '../../design/designUi'
import { useDesignStore } from '../../design/useDesignStore'
import { reasonText, type DesignWords } from '../../design/designText'
import { designReport, type DesignReport } from '../../design/designChecks'
import type { DesignFinding } from '../../utils/findings'

/**
 * The design module in the list of findings (decision 0180): the entries in use that are not OK yet, handed to the list
 * as its own type (utils/findings DesignFinding), so the list never reads the module (decision 0070). Null without an
 * entries file. The one other place the list reaches the module: opening an entry in its panel.
 */
export function designFindingsOf(report: DesignReport, words: DesignWords): DesignFinding[] {
  const partsOf = new Map<string, string[]>()
  for (const [partId, entries] of report.byPart) for (const e of entries) partsOf.set(e.entry.id, [...(partsOf.get(e.entry.id) ?? []), partId])
  return report.entries.filter((e) => !e.superseded && e.notOk.length > 0).map((e) => ({
    entryId: e.entry.id,
    kinds: [...e.notOk],
    partIds: partsOf.get(e.entry.id) ?? [],
    text: [`${e.entry.id}: ${e.entry.statement}`, ...(e.reasons[0] ? [reasonText(e.reasons[0], words)] : [])].join(' – ')
  }))
}

/** The entries not OK yet, as findings, worked out when the entries or the model change; null without an entries file */
export function useDesignFindings(): DesignFinding[] | null {
  const design = useDesignStore((s) => s.design)
  const project = useProjectStore((s) => s.project)
  const words = useDesignWords()
  return useMemo(() => (design ? designFindingsOf(designReport(design, project), words) : null), [design, project, words.lang]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Opens a design entry in the entries panel */
export function openDesignEntry(entryId: string): void {
  useDesignStore.getState().setShowPanel(true, entryId)
}
