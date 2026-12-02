import i18n from '../../i18n'
import { useProjectStore } from '../../store/useProjectStore'
import { defaultDocumentSettings, documentSet, type DocumentSetContext } from '../../utils/documentSet'
import { findingsOfProject } from '../../utils/findingsDocument'
import { findingsNow } from '../../utils/findingStates'
import { designFindingsOf } from '../findings/designFindingList'
import { useDesignStore, designShown } from '../../design/useDesignStore'
import { designReport } from '../../design/designChecks'
import { modelIndex } from '../../design/designRefs'
import { designStepLines, partNotesInput } from '../../design/designOutputs'
import { decisionsLogMarkdown } from '../../design/decisionsLog'
import { DECISIONS_LOG_FILE } from '../../../../shared/designFile'
import type { BundleDocument } from '../../../../shared/bundle'
import { outputLang, outputT } from '../manufacturing/outputWords'
import { uiLang } from '../../utils/localName'

/*
 * The documents of a bundle's documents/ (decision 0357), generated in the window when the person asks for them: the
 * set the export command writes (utils/documentSet.ts documentSet, the one builder of every workshop document,
 * decision 0110), for the window's project with the start settings of the panels, and with what the entries beside the
 * project say, read as the command reads them (scripts/export-documents.mjs designInput): the check lists per part, the
 * lines at a step, the entries not OK yet in the list of findings, and the decisions log. The instruction's pictures
 * are the line pictures. Nothing here is read back from a bundle: the documents are made from the model, each time.
 * In the outputs' language (spec 13, decision 0446): the one chosen in an output's frame, else the window's — the words
 * of every document and every text a person wrote, as the export command's --lang makes them.
 * It runs every check and takes a moment; it is loaded only when a bundle with documents is asked for.
 */
export function bundleDocuments(): BundleDocument[] {
  const project = useProjectStore.getState().project
  const design = useDesignStore.getState()
  const lang = outputLang(uiLang(i18n.language))
  // the app's words in that language, for every builder: each takes them with the values it gives
  const t = outputT(lang)
  const settings = defaultDocumentSettings(project)
  let ctx: DocumentSetContext = { t, lang }
  if (designShown(design)) {
    const read = { status: design.status, name: design.name, reason: design.reason }
    // an entry that points at a finding is read against the findings as they are, worked out only when one asks
    const pointsAtFinding = design.design?.entries.some((e) => (e.links ?? []).some((l) => l.kind === 'finding'))
    const findings = pointsAtFinding ? findingsNow(findingsOfProject(project, t, lang, settings.findings, null), project) : null
    const report = design.design ? designReport(design.design, project, findings) : null
    const words = { t, lang, unit: project.displayUnit, index: modelIndex(project, findings) } as const
    ctx = {
      ...ctx,
      notes: partNotesInput(read, report, words) ?? undefined,
      designSteps: designStepLines(read, report, words) ?? undefined,
      decisionsLog: design.design
        ? { file: DECISIONS_LOG_FILE, content: decisionsLogMarkdown(design.design, words, { provenance: true, name: design.name ?? '' }) }
        : { none: `${design.name ?? ''} beside the project cannot be used (${design.status})` },
      designFindings: report ? designFindingsOf(report, words) : null
    }
  }
  return documentSet(project, settings, ctx).files.map((f) => ({ name: f.file, content: f.content }))
}
