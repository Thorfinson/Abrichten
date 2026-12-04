import { reasonText, type DesignWords } from '../../design/designText'
import type { DesignReport } from '../../design/designChecks'
import { acceptedFindings, textLanguageOf } from '../../design/designModel'
import { entryPrint } from '../../design/entryTexts'
import type { DesignFinding, FindingAcceptance } from '../../utils/findings'

/**
 * The design module's entries in use that are not OK yet, as the list of findings reads them (utils/findings
 * DesignFinding, decision 0180): the entry, its kinds of "not OK yet", the parts it names and one line in the module's
 * words — its statement in the words' language, as a print says it (decision 0423). Without the window's hooks, so the
 * window (./designFindings) and the export command (scripts/export-documents.mjs, the findings document) read the same
 * rule.
 */
export function designFindingsOf(report: DesignReport, words: DesignWords): DesignFinding[] {
  const partsOf = new Map<string, string[]>()
  for (const [partId, entries] of report.byPart) for (const e of entries) partsOf.set(e.entry.id, [...(partsOf.get(e.entry.id) ?? []), partId])
  const tl = textLanguageOf(words.index.project)
  return report.entries.filter((e) => !e.superseded && e.notOk.length > 0).map((e) => ({
    entryId: e.entry.id,
    kinds: [...e.notOk],
    partIds: partsOf.get(e.entry.id) ?? [],
    text: [`${e.entry.id}: ${entryPrint(e.entry, 'statement', words.lang, tl)}`, ...(e.reasons[0] ? [reasonText(e.reasons[0], words)] : [])].join(' – '),
    // what a print of the finding counts: the statement it says (E86)
    said: [{ kind: 'entry' as const, owner: e.entry, path: 'statement' }]
  }))
}

/**
 * The entries that accept a finding, as the list of findings reads them (utils/findings FindingAcceptance, decision
 * 0233): per finding's key the entry, its reason and the finding's mark as the entry has it. Which entries accept is
 * the module's rule (design/designModel acceptedFindings: a decision in force that gives its reason); whether an
 * acceptance holds for the finding as it is now is the list's (utils/findingStates applyStates). The same reader for
 * the window and for a script. With `words`, the reason in their language as a print says it (decision 0423); without,
 * as written.
 */
export function findingAcceptancesOf(report: DesignReport, words?: Pick<DesignWords, 'lang' | 'index'>): FindingAcceptance[] {
  const tl = words ? textLanguageOf(words.index.project) : undefined
  return report.entries.flatMap((r) => acceptedFindings(r.entry).map((l) => ({
    // text-ok: without words, the reason as the entry holds it (a script that reads the raw record)
    key: l.id, entryId: r.entry.id, reason: (words ? entryPrint(r.entry, 'reason', words.lang, tl) : r.entry.reason ?? '').trim(), ...(l.seen?.self ? { mark: l.seen.self } : {})
  })))
}
