import type { Project } from '../../types/furniture'
import type { CrossCheckFinding } from '../../utils/findings'
import { crossCheckOutputs, crossCheckSameText, crossDifferenceText, type CrossCheckReport } from '../../utils/outputCrossCheck'
import { activeAssemblies } from '../../utils/activeParts'
import { partLabels, partTitle } from '../../utils/partLabel'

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

/** A report of the cross-checks as items of the findings list */
export function crossCheckFindings(report: CrossCheckReport, project: Pick<Project, 'assemblies'>, t: T): CrossCheckFinding[] {
  // a difference names its part by label and name (utils/partLabel partTitle): back to the id where that is one part
  const labels = partLabels(project.assemblies)
  const byTitle = new Map<string, string[]>()
  for (const b of activeAssemblies(project).flatMap((a) => a.boards)) {
    const title = partTitle(labels.get(b.id), b.name)
    byTitle.set(title, [...(byTitle.get(title) ?? []), b.id])
  }
  const out: CrossCheckFinding[] = []
  for (const c of report.checks) {
    if (!c.differences.length) {
      out.push({ key: c.id, state: 'ok', partIds: [], text: crossCheckSameText(c, t) })
      continue
    }
    for (const d of c.differences) {
      const ids = byTitle.get(d.part) ?? []
      // the key names the part by its id where the difference names one part (a title changes with a rename), and never
      // the difference's place in the check's list; two of one check about the same part get a count (utils/findings)
      out.push({ key: `${c.id}:${d.what}:${ids.length === 1 ? ids[0] : d.part}`, state: 'differs', partIds: ids.length === 1 ? ids : [], text: crossDifferenceText(c, d, t) })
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
