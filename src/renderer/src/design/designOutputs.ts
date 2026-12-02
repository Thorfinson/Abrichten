import type { PartNote, PartNotes, PartNotesInput } from '../utils/partNotes'
import { stepLine, type StepLine } from '../utils/assemblyInstructions'
import { NOT_OK_KINDS, type DesignReport, type EntryReport, type PartResult } from './designChecks'
import { atStepText, checkText, reasonText, whyText, type DesignWords } from './designText'
import { partTitleOf } from './designRefs'
import { formatValue } from '../utils/units'
import { designShown, type DesignStatus } from './useDesignStore'
import { textLanguageOf } from './designModel'
import { entryPrint } from './entryTexts'

/*
 * What the design module hands to the outputs that list parts (spec 06 item 5, spec 09 part 4), in the outputs' own
 * form (utils/partNotes): per part its check list — every requirement with a criterion that names it, with the
 * criterion's result on it in the model (met, not met, unknown; at a step when the entry names one) — and what is not
 * OK yet about the entries that name it, per kind. And what it says at an assembly step: the entries that name the
 * step, checked as built after it. Superseded entries are never used. Nothing here is stored.
 */

/** A result in words, without the part (the note is the part's): "nicht erfüllt (16 mm)", "unbekannt (…) nach Schritt 3" */
function resultWords(p: PartResult, w: DesignWords): string {
  const detail = [p.value !== undefined ? formatValue(p.value, w.unit, w.lang) : '', p.why ? whyText(p.why, w.t) : ''].filter(Boolean).join(', ')
  return [w.t(`design.result.${p.result}`) + (detail ? ` (${detail})` : ''), atStepText(p.step, w)].filter(Boolean).join(' ')
}

/** A result at the step shown, with its part: "Küche 4 Boden – nicht erfüllt (nach diesem Schritt noch nicht eingebaut)" */
export function resultAtStep(p: PartResult, w: DesignWords): string {
  return `${p.partId ? partTitleOf(w.index, p.partId, w.lang) : w.t('design.why.noPart')} – ${resultWords({ ...p, step: undefined }, w)}`
}

/** The kinds of "not OK yet" of these entries, one line per kind with the entries: "ungeprüft: E1, E3" */
function notOkLines(entries: EntryReport[], w: DesignWords): PartNote['notOk'] {
  return NOT_OK_KINDS.flatMap((kind) => {
    const ids = entries.filter((r) => r.notOk.includes(kind)).map((r) => r.entry.id)
    return ids.length ? [{ kind, text: `${w.t(`design.notOk.${kind}`)}: ${ids.join(', ')}`, ids }] : []
  })
}

/** Per part the module names: its check list and what is not OK yet (only parts it says something about) */
export function partNotes(report: DesignReport, w: DesignWords): PartNotes {
  const out = new Map<string, PartNote>()
  // an entry's statement in the words' language, as a print says it (decision 0423)
  const tl = textLanguageOf(w.index.project)
  for (const [partId, all] of report.byPart) {
    const live = all.filter((r) => !r.superseded)
    const checks = live.filter((r) => r.entry.kind === 'requirement' && r.entry.check).flatMap((r) =>
      r.results.filter((p) => p.partId === partId).map((p) => ({
        entry: r.entry.id, text: `${r.entry.id} ${entryPrint(r.entry, 'statement', w.lang, tl)}`, result: p.result, resultText: resultWords(p, w)
      })))
    const notOk = notOkLines(live, w)
    if (checks.length || notOk.length) out.set(partId, { checks, notOk })
  }
  return out
}

/**
 * What the module says at an assembly step (by its id): per entry in use that names the step, its statement and
 * status, what its criterion asks and the result on each part as built after the step, and why it is not OK yet.
 * Not met is critical, unknown not known, and not OK yet asks for attention; each line is the module's own words (it
 * names its parts itself).
 */
export function stepNoteLines(report: DesignReport, stepId: string, w: DesignWords): StepLine[] {
  const t = w.t
  const tl = textLanguageOf(w.index.project)
  return (report.byStep.get(stepId) ?? []).filter((r) => !r.superseded).flatMap((r) => {
    const e = r.entry
    const head = `${e.id} ${entryPrint(e, 'statement', w.lang, tl)} (${t(`design.kind.${e.kind}`)}, ${t(`design.status.${e.status}`)})`
    const results = r.results.filter((p) => p.step === stepId).map((p) => stepLine('design', p.result === 'notMet' ? 'critical' : p.result === 'unknown' ? 'unknown' : undefined, undefined,
      `${e.check ? checkText(e.check, w) : ''}: ${resultAtStep(p, w)}`))
    const reasons = r.reasons.map((x) => stepLine('design', 'warning', t(`design.notOk.${x.kind}`), reasonText(x, w)))
    return [stepLine('design', r.notOk.length > 0 || r.result === 'notMet' || r.result === 'unknown' ? 'warning' : undefined, undefined, head), ...results, ...reasons]
  })
}

/** What was read of the entries file beside the project file (design/useDesignStore): by the window, or by a script */
export interface DesignRead {
  status: DesignStatus
  /** the entries file's name, for the words */
  name: string | null
  /** why it cannot be read (status unavailable) */
  reason: string | null
}

/**
 * What the outputs that list parts get from the module: the notes per part, or — the file is there but has problems or
 * cannot be read — no notes and a sentence why, said where they would be; null without an entries file, and then
 * nothing changes. One rule for the window (DesignMarks usePartNotes) and the export command
 * (scripts/export-documents.mjs), so both write the same lists.
 */
export function partNotesInput(read: DesignRead, report: DesignReport | null, w: DesignWords): PartNotesInput | null {
  if (!designShown(read)) return null
  if (read.status !== 'loaded' || !report) {
    const name = read.name ?? ''
    return { notes: new Map(), problem: read.status === 'invalid' ? w.t('design.list.problems', { name }) : w.t('design.list.unavailable', { name, reason: read.reason ?? '' }) }
  }
  return { notes: partNotes(report, w) }
}

/** The lines a printed step page carries for the entries that name the step (by its id); null without a usable file.
 *  For the step panel's print (DesignMarks useDesignStepLines) and the export command's instruction alike. */
export function designStepLines(read: Pick<DesignRead, 'status'>, report: DesignReport | null, w: DesignWords): ((stepId: string) => StepLine[]) | null {
  if (!designShown(read) || !report) return null
  return (stepId) => stepNoteLines(report, stepId, w)
}
