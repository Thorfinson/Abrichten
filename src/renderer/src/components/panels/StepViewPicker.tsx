import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import type { AssemblyPlan } from '../../utils/assemblySteps'
import { renderStepPicture } from '../../utils/assemblySnapshots'
import { STEP_VIEW_PRESETS, stepViewPreset, type StepViewPreset } from '../../utils/stepView'
import type { Project } from '../../types/furniture'

const SELECT = 'flex-1 min-w-0 text-[10px] bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none'
const OPTION = 'bg-gray-800 text-white'

/**
 * A step's own picture view (decision 0184): where the printed instruction and the workshop binder look at the step from,
 * and what they frame. "The fixed view" removes it. The picture can be drawn here as the print draws it. Part of the
 * assembly plan: the assembly workspace changes it (store setAssemblyStepView).
 */
export function StepViewPicker({ project, plan, index }: { project: Project; plan: AssemblyPlan; index: number }) {
  const { t } = useTranslation()
  const step = plan.steps[index]?.step
  const [picture, setPicture] = useState<{ key: string; src: string | null } | null>(null)
  if (!step) return null
  const preset = stepViewPreset(step.view)
  const key = `${step.id}|${JSON.stringify(step.view ?? null)}|${project.updatedAt}`
  const setView = (name: string, frame = step.view?.frame): void => {
    const store = useProjectStore.getState()
    if (name === 'fixed') { store.setAssemblyStepView(step.id, null); return }
    const from = name === 'custom' ? step.view?.from : STEP_VIEW_PRESETS[name as StepViewPreset]
    if (from) store.setAssemblyStepView(step.id, { from, ...(frame === 'step' ? { frame } : {}) })
  }
  return (
    <section data-testid="assembly-step-view">
      <h3 className="text-[9px] font-bold text-white/35 uppercase tracking-widest mb-1">{t('montage.view.title')}</h3>
      <div className="flex items-center gap-1.5 text-[10px] text-white/60">
        <label className="shrink-0" htmlFor={`step-view-${step.id}`}>{t('montage.view.from')}</label>
        <select id={`step-view-${step.id}`} className={SELECT} value={preset} onChange={(e) => setView(e.target.value)} data-testid="assembly-step-view-from">
          <option value="fixed" className={OPTION}>{t('montage.view.fixed')}</option>
          {(Object.keys(STEP_VIEW_PRESETS) as StepViewPreset[]).map((p) => <option key={p} value={p} className={OPTION}>{t(`montage.view.${p}`)}</option>)}
          {preset === 'custom' && <option value="custom" className={OPTION}>{t('montage.view.custom')}</option>}
        </select>
      </div>
      {step.view && (
        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-white/60">
          <label className="shrink-0" htmlFor={`step-frame-${step.id}`}>{t('montage.view.frame')}</label>
          <select id={`step-frame-${step.id}`} className={SELECT} value={step.view.frame ?? 'model'} onChange={(e) => setView(preset, e.target.value as 'model' | 'step')} data-testid="assembly-step-view-frame">
            <option value="model" className={OPTION}>{t('montage.view.frameModel')}</option>
            <option value="step" className={OPTION}>{t('montage.view.frameStep')}</option>
          </select>
        </div>
      )}
      <p className="mt-1 text-[9px] text-white/35">{t('montage.view.hint')}</p>
      <button type="button" className="mt-1 text-[10px] px-2 py-0.5 rounded bg-white/8 text-white/75 hover:bg-white/15"
        onClick={() => setPicture({ key, src: renderStepPicture(project, plan, index) ?? null })} data-testid="assembly-step-view-draw">
        {t('montage.grip.pictureShow')}
      </button>
      {picture?.key === key && (picture.src
        ? <img src={picture.src} alt={t('montage.view.title')} className="mt-1 w-full rounded border border-white/10 bg-white" data-testid="assembly-step-view-picture" />
        : <p className="mt-1 text-[10px] text-white/45">{t('montage.grip.pictureNone')}</p>)}
    </section>
  )
}
