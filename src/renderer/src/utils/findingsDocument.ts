import type { Project } from '../types/furniture'
import { staticInputs } from './activeParts'
import { simulateStatics } from '../services/static-sim'
import type { OutsideLoad } from './stability'
import { collectDrillings, type RowSettings } from './drillings'
import { buildStates } from './buildStates'
import { insertionPaths } from './insertionPaths'
import { reachProblems } from './drillingReach'
import { insertionBySuggestedOrder } from './insertionSuggested'
import { partLabels, partTitle } from './partLabel'
import { collectFindings, findingsPrintHtml, type DesignFinding, type Finding, type FindingList, type FindingSources, type FindingWords, type T } from './findings'
import { markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
// the one reading of the cross-checks as items of the list (decision 0180); it reads utils only
import { readCrossChecks } from '../components/findings/crossCheckSource'

/**
 * The list of findings as a workshop document (utils/findings, decision 0180): the one list of what every check finds,
 * printed with the project's release mark like every other workshop document (utils/releaseText), for the findings
 * panel (components/findings/FindingsPanel.tsx) and a script (scripts/export-documents.mjs, the kind `findings`). The
 * window prints what its filters show; the set holds every finding. The same list from the same inputs gives the same
 * bytes in both.
 *
 * The window works the checks out in stages, a moment after the last change (components/findings/useFindings); a
 * script has no stages, so findingSources runs them all at once: the statics for a payload per shelf, the drilling
 * list, the checks of every assembly step (without planned steps: whether every part can be put in along the suggested
 * order), and the cross-checks of the outputs. What the design module says comes
 * from the caller, as the list's own type.
 */

/** What the checks of the list are run for besides the project: the payload per shelf of the statics view */
export interface FindingsSettings {
  /** kg on every part that takes a payload, as the statics view starts (store/useUIStore staticLoadKg) */
  payloadKg: number
}
export const DEFAULT_FINDINGS_SETTINGS: FindingsSettings = { payloadKg: 20 }

/** The words of the list for a project: a part by its label and name */
export function findingWords(project: Project, t: T, lang: 'de' | 'en'): FindingWords {
  const labels = partLabels(project.assemblies)
  // part-name-ok: partTitle puts the label in front
  const names = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)]))
  return { t, lang, unit: project.displayUnit, part: (id) => names.get(id) ?? id }
}

/**
 * Every result the list reads that costs a run, worked out from the project: the statics with the project's graded
 * materials (utils/activeParts staticInputs), the drilling list, the assembly checks of every step (none planned:
 * null, not there), the cross-checks of the outputs. `design`: the entries not OK yet, or null without an entries file.
 */
export function findingSources(project: Project, t: T, lang: 'de' | 'en', s: FindingsSettings & { outsideLoad?: OutsideLoad; rows?: RowSettings }, design: DesignFinding[] | null): FindingSources {
  const { boards, options } = staticInputs(project)
  const hasSteps = (project.assemblySteps?.length ?? 0) > 0
  return {
    statics: simulateStatics(boards, { payloadKg: s.payloadKg, ...options, ...(s.outsideLoad ? { outsideLoad: s.outsideLoad } : {}) }),
    drillings: s.rows ? collectDrillings(project, s.rows) : collectDrillings(project),
    steps: hasSteps ? { states: buildStates(project), insertion: insertionPaths(project), reach: reachProblems(project) } : null,
    crossChecks: readCrossChecks(project, t, lang),
    // no steps planned: the suggested order is asked whether every part can be put in
    suggested: hasSteps ? null : insertionBySuggestedOrder(project)?.problems ?? null,
    design
  }
}

/** The whole list of a project, every check worked out (a script's list; the window's is components/findings/useFindings) */
export function findingsOfProject(project: Project, t: T, lang: 'de' | 'en', s: FindingsSettings, design: DesignFinding[] | null): FindingList {
  return collectFindings(project, findingWords(project, t, lang), findingSources(project, t, lang, s, design))
}

/** A finding as its check gives it, without where a person stands with it (utils/findingNotes applyNotes) */
export function withoutNote(f: Finding): Finding {
  const { state: _state, note: _note, changed: _changed, ...asChecked } = f
  return asChecked
}

/**
 * The list as a page to print, with the release mark on top and at the foot of every page: `shown` of the list's
 * findings (the window's filters of the checks), or all of them. The page says what the checks find and nothing of
 * what a person noted on a finding — seen, accepted with a reason: the window's list comes with those notes laid over
 * it, and they are taken off here, so the window and the export command print the same finding the same way. A note
 * is kept in the project file for now and is to move into the entries file (known defect E42); until then no document
 * carries it (decision 0213).
 */
export function findingsHtml(project: Project, list: FindingList, shown: readonly Finding[], ctx: { t: T; lang: 'de' | 'en'; release: ReleaseMark }): string {
  return withReleaseMark(findingsPrintHtml(project.name, list, shown.map(withoutNote), findingWords(project, ctx.t, ctx.lang)), ctx.release)
}

/** "Regal_findings_Entwurf.html", as the set names it */
export const findingsFileName = (project: Pick<Project, 'name'>, ctx: { t: T; release: ReleaseMark }): string =>
  markFileName(`${project.name}_findings.html`, ctx.release, ctx.t)
