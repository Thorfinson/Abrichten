import type { PartNote, PartNotes } from '../utils/partNotes'
import type { StepLine } from '../utils/assemblyInstructions'
import { NOT_OK_KINDS, type DesignReport, type EntryReport, type PartResult } from './designChecks'
import { atStepText, checkText, reasonText, whyText, type DesignWords } from './designText'
import { partTitleOf } from './designRefs'
import { formatValue } from '../utils/units'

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
  return `${p.partId ? partTitleOf(w.index, p.partId) : w.t('design.why.noPart')} – ${resultWords({ ...p, step: undefined }, w)}`
}

/** The kinds of "not OK yet" of these entries, one line per kind with the entries: "ungeprüft: E1, E3" */
function notOkLines(entries: EntryReport[], w: DesignWords): PartNote['notOk'] {
  return NOT_OK_KINDS.flatMap((kind) => {
    const ids = entries.filter((r) => r.notOk.includes(kind)).map((r) => r.entry.id)
    return ids.length ? [{ kind, text: `${w.t(`design.notOk.${kind}`)}: ${ids.join(', ')}` }] : []
  })
}

/** Per part the module names: its check list and what is not OK yet (only parts it says something about) */
export function partNotes(report: DesignReport, w: DesignWords): PartNotes {
  const out = new Map<string, PartNote>()
  for (const [partId, all] of report.byPart) {
    const live = all.filter((r) => !r.superseded)
    const checks = live.filter((r) => r.entry.kind === 'requirement' && r.entry.check).flatMap((r) =>
      r.results.filter((p) => p.partId === partId).map((p) => ({
        entry: r.entry.id, text: `${r.entry.id} ${r.entry.statement}`, result: p.result, resultText: resultWords(p, w)
      })))
    const notOk = notOkLines(live, w)
    if (checks.length || notOk.length) out.set(partId, { checks, notOk })
  }
  return out
}

/**
 * What the module says at an assembly step (by its id): per entry in use that names the step, its statement and
 * status, what its criterion asks and the result on each part as built after the step, and why it is not OK yet.
 * Not met, unknown and not OK ask for attention.
 */
export function stepNoteLines(report: DesignReport, stepId: string, w: DesignWords): StepLine[] {
  const t = w.t
  return (report.byStep.get(stepId) ?? []).filter((r) => !r.superseded).flatMap((r) => {
    const e = r.entry
    const head = `${e.id} ${e.statement} (${t(`design.kind.${e.kind}`)}, ${t(`design.status.${e.status}`)})`
    const results = r.results.filter((p) => p.step === stepId).map((p) => ({
      warn: p.result !== 'met',
      text: `${e.check ? checkText(e.check, w) : ''}: ${resultAtStep(p, w)}`
    }))
    const reasons = r.reasons.map((x) => ({ warn: true, text: `${t(`design.notOk.${x.kind}`)}: ${reasonText(x, w)}` }))
    return [{ warn: r.notOk.length > 0 || r.result === 'notMet' || r.result === 'unknown', text: head }, ...results, ...reasons]
  })
}
