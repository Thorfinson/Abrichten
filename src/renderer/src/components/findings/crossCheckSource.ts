import type { Project } from '../../types/furniture'
import type { CrossCheckFinding } from '../../utils/findings'
import { crossCheckOutputs, crossCheckSameText, crossDifferenceText, type CrossCheckReport } from '../../utils/outputCrossCheck'
import { activeAssemblies } from '../../utils/activeParts'
import { partLabel, partLabelIn, partTitle } from '../../utils/partLabel'
import { plainShown, printTextsOf } from '../../utils/textMarks'
import { TEXT_LANGS, textsOf } from '../../utils/texts'

/**
 * The one reading of the cross-checks of the outputs for the list of findings and the manufacturing workspace
 * (decisions 0172, 0180, 0182). The checks themselves are utils/outputCrossCheck crossCheckOutputs: every output made
 * as the window and the export command make it and compared with the others (the same parts, sizes and counts); the
 * file checks dialog and scripts/check-project.mjs show the same report in full.
 *
 * Here the report becomes the list's own type: a check that agrees is one item "ok" (so the workspace can count what
 * agrees), every difference is its own item "differs" in the report's words, with the part where the difference names
 * one part. A check that throws is one item "unknown" with what it says — never "they agree".
 */

type T = (key: string, values?: Record<string, unknown>) => string

/**
 * Every way an output may name a part (label and name): as the file holds them, and in each language as the window
 * shows them and a print says them (spec 13) — so a difference names the same part, and gets the same key, whatever
 * language the outputs were made in.
 */
function partsByTitle(project: Pick<Project, 'assemblies' | 'textLanguage'>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  const note = (title: string, id: string): void => { const ids = out.get(title) ?? new Set<string>(); ids.add(id); out.set(title, ids) }
  const said = TEXT_LANGS.map((lang) => ({ tx: textsOf(project, lang), print: printTextsOf(project, lang) }))
  for (const a of activeAssemblies(project)) {
    for (const b of a.boards) {
      // text-ok: the title as the file holds it, the way an output not converted to a language names a part
      note(partTitle(partLabel(a, b), b.name), b.id)
      for (const { tx, print } of said) {
        const label = partLabelIn(a, b, tx)
        const shown = tx.shown('board', b, 'name')
        for (const name of [shown.text, plainShown(shown), print('board', b, 'name')]) note(partTitle(label, name), b.id)
      }
    }
  }
  return out
}

/** A report of the cross-checks as items of the findings list */
export function crossCheckFindings(report: CrossCheckReport, project: Pick<Project, 'assemblies' | 'textLanguage'>, t: T): CrossCheckFinding[] {
  // a difference names its part by label and name (utils/partLabel partTitle): back to the id where that is one part
  const byTitle = partsByTitle(project)
  const out: CrossCheckFinding[] = []
  for (const c of report.checks) {
    if (!c.differences.length) {
      out.push({ key: c.id, state: 'ok', partIds: [], text: crossCheckSameText(c, t) })
      continue
    }
    for (const d of c.differences) {
      // the part it is about by its id, from the cross-check (CrossDifference.partId), else found by its title
      const ids = d.partId ? [d.partId] : [...(byTitle.get(d.part) ?? [])]
      // the key names what differs by the cross-check's own key, which no language changes (CrossDifference.key: a part's
      // id, a group's or a line's key, decision 0425), else by the part's id where the title names one part, and never
      // the difference's place in the check's list; two of one check about the same thing get a count (utils/findings)
      const what = d.key ?? (ids.length === 1 ? ids[0] : d.part)
      out.push({ key: `${c.id}:${d.what}:${what}`, state: 'differs', partIds: ids.length === 1 ? ids : [], text: crossDifferenceText(c, d, t), ...(d.said?.length ? { said: d.said } : {}) })
    }
  }
  return out
}

/** The cross-checks of the project's outputs, as items of the findings list */
export function readCrossChecks(project: Project, t: T, lang: 'de' | 'en', check: (p: Project, t: T, lang: 'de' | 'en') => CrossCheckReport = crossCheckOutputs): CrossCheckFinding[] {
  try {
    return crossCheckFindings(check(project, t, lang), project, t)
  } catch (e) {
    return [{ key: 'failed', state: 'unknown', partIds: [], text: t('findings.crossFailed', { why: e instanceof Error ? e.message : String(e) }) }]
  }
}
