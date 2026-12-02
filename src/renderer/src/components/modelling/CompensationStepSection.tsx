import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { compensationAtStep, compensationNoteText } from '../../utils/compensation'
import { boardIn, compensationGroups, partsMark, stepLine, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { useTexts } from '../../hooks/useTexts'
import { StepLineList } from '../panels/StepLines'

/**
 * Where compensation is planned (decision 0153), in the step panel of the assembly workspace: the parts the shown step
 * installs that take up a tolerance (a foot, a shim, a levelling strip), those that take up the same as one line with
 * their count and their chips ("15 parts compensate: … – shim, height −7 / +7 mm"), and what is wrong with the key
 * dimensions checked at the step that name a compensating part (not marked, another axis, beyond its range), each a
 * line with the warning's marker (decisions 0322, 0323). Reads only.
 */
export function CompensationStepSection({ stepId }: { stepId: string }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const tr = t as unknown as Translate
  // the parts' notes and the key dimensions' names in the window's language (spec 13)
  const tx = useTexts()
  const { parts, warnings } = compensationAtStep(project, stepId)
  if (parts.length === 0 && warnings.length === 0) return null
  const lines: StepLine[] = [
    ...compensationGroups(parts.map((p) => ({ id: p.board.id, compensation: p.board.compensation! })), tr, lang, { tx, board: boardIn(project) })
      .map((g) => stepLine('adjust', undefined, t('modelling.comp.atStepCount', { count: g.ids.length }), `${partsMark(g.ids)} – ${g.text}`)),
    ...warnings.map((n) => stepLine('adjust', 'warning', undefined, compensationNoteText(n, tr, lang, (id) => partsMark([id]), tx)))
  ]
  return (
    <section className="space-y-1" data-testid="assembly-step-compensation">
      <h3 className="section-label text-chrome-hint">{t('modelling.comp.stepTitle')}</h3>
      <StepLineList lines={lines} />
      <p className="text-meta text-chrome-hint pl-4">{t('modelling.comp.stepHint')}</p>
    </section>
  )
}
