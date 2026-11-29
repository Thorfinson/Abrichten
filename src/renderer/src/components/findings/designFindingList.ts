import { reasonText, type DesignWords } from '../../design/designText'
import type { DesignReport } from '../../design/designChecks'
import type { DesignFinding } from '../../utils/findings'

/**
 * The design module's entries in use that are not OK yet, as the list of findings reads them (utils/findings
 * DesignFinding, decision 0180): the entry, its kinds of "not OK yet", the parts it names and one line in the module's
 * words. Without the window's hooks, so the window (./designFindings) and the export command
 * (scripts/export-documents.mjs, the findings document) read the same rule.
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
