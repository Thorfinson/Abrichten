import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { compensationAtStep, compensationNoteText, compensationText } from '../../utils/compensation'
import { usePartTitle } from './ToolDialog'
import { STATE_CLASSES } from '../../utils/stateColors'

/**
 * Where compensation is planned (decision 0153), in the step panel of the assembly workspace: the parts the shown step
 * installs that take up a tolerance (a foot, a shim, a levelling strip), with how much, and what is wrong with the key
 * dimensions checked at the step that name a compensating part (not marked, another axis, beyond its range). Reads only.
 */
export function CompensationStepSection({ stepId }: { stepId: string }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const title = usePartTitle()
  const tr = (k: string, v?: Record<string, unknown>): string => t(k, v ?? {})
  const { parts, warnings } = compensationAtStep(project, stepId)
  if (parts.length === 0 && warnings.length === 0) return null
  return (
    <section data-testid="assembly-step-compensation">
      <h3 className="text-[9px] font-bold uppercase tracking-widest text-white/50 mb-1">{t('modelling.comp.stepTitle')}</h3>
      <ul className="space-y-0.5 text-[10px]">
        {parts.map((p) => (
          <li key={p.board.id} className="text-white/70">{t('modelling.comp.atStep', { part: title(p.board.id), range: compensationText(p.board.compensation!, tr, lang) })}</li>
        ))}
        {warnings.map((n) => <li key={`w-${n.check.dim.id}`} className={STATE_CLASSES.warning.soft} data-warn>{compensationNoteText(n, tr, lang, title)}</li>)}
      </ul>
      <p className="mt-1 text-[9px] text-white/35">{t('modelling.comp.stepHint')}</p>
    </section>
  )
}
