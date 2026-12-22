import type { Project } from '../types/furniture'
import { staticInputs } from './activeParts'
import { simulateStatics } from '../services/static-sim'
import { DEFAULT_PAYLOAD_KG } from '../services/static-calc'
import type { OutsideLoad } from './stability'
import { collectDrillings, type RowSettings } from './drillings'
import { buildStates } from './buildStates'
import { insertionPaths } from './insertionPaths'
import { reachProblems } from './drillingReach'
import { insertionBySuggestedOrder } from './insertionSuggested'
import { partLabelsIn, partTitle } from './partLabel'
import { collectFindings, findingsPrintHtml, type DesignFinding, type Finding, type FindingList, type FindingSources, type FindingWords, type T } from './findings'
import { markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
import { textsOf, type Texts } from './texts'
import { printTextsOf, type PrintTexts } from './textMarks'
import { isPrintTexts, saidText } from './saidText'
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
 *
 * A script's list and the document are in one language (spec 13, decision 0434): the checks' words in it, and every
 * text a person wrote as a print in it says it (utils/textMarks printTextsOf) — in that language, else the other's with
 * its tag ("[DE]"), "†" where no person read it —, under a head line that counts them, with a foot note for "†".
 */

/** What the checks of the list are run for besides the project: the payload per shelf of the statics view */
export interface FindingsSettings {
  /** kg on every part that takes a payload, as the statics view starts (store/useUIStore staticLoadKg) */
  payloadKg: number
}
export const DEFAULT_FINDINGS_SETTINGS: FindingsSettings = { payloadKg: DEFAULT_PAYLOAD_KG }

/**
 * The words of the list for a project in a language: a part by its label and name, and every text a person wrote,
 * through `tx` (utils/saidText) — the window's form (a name with its tag and "†"), or a print's (said as the print
 * says it, and counted). Missing: the resolver of `lang`. A part's name is said when the list first names the part, so
 * a print counts only what it names.
 */
export function findingWords(project: Project, t: T, lang: 'de' | 'en', tx: Texts = textsOf(project, lang), heard?: FindingWords['heard']): FindingWords {
  const labels = partLabelsIn(project.assemblies, tx)
  const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const names = new Map<string, string>()
  const part = (id: string): string => {
    // noting what each finding said (heard): a part's name is said again for each, so a finding notes it too
    let name = heard ? undefined : names.get(id)
    if (name === undefined) {
      const b = boards.get(id)
      // part-name-ok: partTitle puts the label in front
      name = b ? partTitle(labels.get(id), saidText(tx, 'board', b, 'name')) : id
      names.set(id, name)
    }
    return name
  }
  return { t, lang, unit: project.displayUnit, part, tx, ...(heard ? { heard } : {}) }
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

/** The print resolver a list of findingsOfProject said its texts through: the document prints that list with it, so its
 *  head line counts what the list said */
const saidBy = new WeakMap<FindingList, PrintTexts>()

/**
 * The whole list of a project, every check worked out (a script's list; the window's is components/findings/useFindings),
 * in `lang`: the project's texts as a print in that language says them (`tx`, utils/textMarks printTextsOf, unless
 * another resolver is handed in).
 */
export function findingsOfProject(project: Project, t: T, lang: 'de' | 'en', s: FindingsSettings, design: DesignFinding[] | null, tx: Texts = printTextsOf(project, lang)): FindingList {
  const list = collectFindings(project, findingWords(project, t, lang, tx), findingSources(project, t, lang, s, design))
  if (isPrintTexts(tx)) saidBy.set(list, tx)
  return list
}

/** A finding as its check gives it, without where a person stands with it (utils/findingStates applyStates) */
export function withoutNote(f: Finding): Finding {
  const { state: _state, acceptance: _acceptance, changed: _changed, ...asChecked } = f
  return asChecked
}

/**
 * The list as a page to print, with the release mark on top and at the foot of every page: `shown` of the list's
 * findings (the window's filters of the checks), or all of them. The page says what the checks find and nothing of
 * where a person stands with a finding — seen, accepted by an entry: the window's list comes with that laid over it,
 * and it is taken off here, so the window and the export command print the same finding the same way. An acceptance
 * is an entry of the design module (decision 0233) and stands in the project's decisions log; this document does not
 * carry it.
 *
 * In `ctx.lang`: the project's name, the parts and the texts of the findings as the print's resolver says them (`tx`:
 * the one the list was said through — findingsOfProject's, or the caller's —, so the head line counts what the page
 * says; the list's findings must be said in the same language).
 */
export function findingsHtml(project: Project, list: FindingList, shown: readonly Finding[], ctx: { t: T; lang: 'de' | 'en'; release: ReleaseMark; tx?: PrintTexts }): string {
  const known = saidBy.get(list)
  const tx = ctx.tx ?? (known && known.lang === ctx.lang ? known : printTextsOf(project, ctx.lang))
  return withReleaseMark(findingsPrintHtml(saidText(tx, 'project', project, 'name'), list, shown.map(withoutNote), findingWords(project, ctx.t, ctx.lang, tx)), ctx.release)
}

/** "Regal_findings_Entwurf.html", as the set names it */
export const findingsFileName = (project: Pick<Project, 'name'>, ctx: { t: T; release: ReleaseMark }): string =>
  // text-ok: a file name, as the set names its files: the same in both languages
  markFileName(`${project.name}_findings.html`, ctx.release, ctx.t)
