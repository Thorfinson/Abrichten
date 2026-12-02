import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PartNotesInput } from '../utils/partNotes'
import type { StepLine } from '../utils/assemblyInstructions'
import { designStepLines, partNotesInput, resultAtStep } from './designOutputs'
import { NotOkMarks, StatusChip, resultTone, worstNotOk, NOT_OK_STATE, RESULT_SIGN, useDesignReport, useDesignWords } from './designUi'
import { STATE_CLASSES } from '../utils/stateColors'
import { checkText, reasonText } from './designText'
import { designShown, useDesignStore } from './useDesignStore'
import { EntryText, useEntryLangs } from './EntryText'
import { entryPrint } from './entryTexts'

/*
 * The design module in the outputs that list parts and in the assembly workspace (spec 06 item 5, spec 09 part 4):
 * the notes per part the cut list and the shop drawings put into their builders (utils/partNotes), the lines a printed
 * step page carries, and the section of the step panel for the entries that name the shown step. Each is null, or
 * shows nothing, without an entries file beside the project file: then nothing changes.
 */

/** What the cut list and the shop drawings get: the notes per part, or a sentence why there are none; null: no module */
export function usePartNotes(): PartNotesInput | null {
  const { t } = useTranslation()
  const shown = useDesignStore(designShown)
  const status = useDesignStore((s) => s.status)
  const name = useDesignStore((s) => s.name) ?? ''
  const reason = useDesignStore((s) => s.reason) ?? ''
  const report = useDesignReport()
  const words = useDesignWords()
  // the rule the export command reads the entries file with too (designOutputs partNotesInput)
  return useMemo(() => partNotesInput({ status, name, reason }, report, words),
    [shown, status, name, reason, report, words.lang, words.unit, words.index, t]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** An entry's statement by its id, in the window's language as a print says it (decision 0423), for the state chips of
 *  the cut list and the order list (components/ui/StateChip titleOf); undefined for an id the entries file does not
 *  hold, or without one */
export function useEntryTitle(): (id: string) => string | undefined {
  const design = useDesignStore((s) => s.design)
  const { lang, tl } = useEntryLangs()
  return useMemo(() => {
    const byId = new Map((design?.entries ?? []).map((e) => [e.id, entryPrint(e, 'statement', lang, tl)]))
    return (id: string) => byId.get(id)
  }, [design, lang, tl])
}

/** The lines a printed step page carries for the entries that name the step (by its id); null: no module */
export function useDesignStepLines(): ((stepId: string) => StepLine[]) | null {
  const status = useDesignStore((s) => s.status)
  const report = useDesignReport()
  const words = useDesignWords()
  return designStepLines({ status }, report, words)
}

/** The entries that name the shown step, in the step panel: checked as built after it. Nothing without entries. */
export function DesignStepSection({ stepId }: { stepId: string }) {
  const { t } = useTranslation()
  const shown = useDesignStore(designShown)
  const setShowPanel = useDesignStore((s) => s.setShowPanel)
  const report = useDesignReport()
  const words = useDesignWords()
  if (!shown || !report) return null
  const live = (report.byStep.get(stepId) ?? []).filter((r) => !r.superseded)
  if (!live.length) return null
  return (
    <section data-testid="assembly-step-design">
      <h3 className="section-label text-chrome-hint mb-1">{t('design.step.title')}</h3>
      {live.map((r) => (
        <button key={r.entry.id} type="button" onClick={() => setShowPanel(true, r.entry.id)}
          className="block w-full text-left rounded px-1 -mx-1 py-0.5 hover:bg-white/10 text-meta"
          data-testid="assembly-step-design-entry" data-id={r.entry.id} data-not-ok={r.notOk.join(' ')} data-result={r.result ?? ''}>
          <span className="flex items-start gap-1">
            <span className="font-mono text-chrome-hint shrink-0">{r.entry.id}</span>
            <span className="flex-1 min-w-0 text-white/80 break-words"><EntryText holder={r.entry} path="statement" testId="assembly-step-design-statement" /></span>
            <StatusChip status={r.entry.status} t={words.t} />
            <NotOkMarks kinds={r.notOk} t={words.t} />
          </span>
          {r.entry.check && r.results.filter((p) => p.step === stepId).map((p, i) => (
            <span key={i} className="block text-meta pl-1 text-chrome-secondary" data-testid="assembly-step-design-result" data-result={p.result}>
              {/* state-marker-ok: the result's sign, one character; the sentence stays in the body colour (decision 0323) */}
              <span className={resultTone(p.result)}>{RESULT_SIGN[p.result]}</span> {checkText(r.entry.check!, words)} · {resultAtStep(p, words)}
            </span>
          ))}
          {r.reasons.length > 0 && (
            <span className="block text-meta pl-1 break-words text-chrome-secondary">
              <span aria-hidden="true" className={`inline-block w-1.5 h-1.5 mr-1 rounded-full align-middle ${STATE_CLASSES[NOT_OK_STATE[worstNotOk(r.notOk) ?? 'unchecked']].dot}`} />
              {r.reasons.map((x) => reasonText(x, words)).join(' · ')}
            </span>
          )}
        </button>
      ))}
    </section>
  )
}
