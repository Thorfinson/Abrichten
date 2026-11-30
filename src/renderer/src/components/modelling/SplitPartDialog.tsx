import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useNumberField } from '../../hooks/useNumberField'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { NumField, ToolDialog, useAxisWords, usePartTitle } from './ToolDialog'
import { splitPlan, type SplitItem } from '../../utils/splitPart'
import { boardFace } from '../../utils/boardFace'
import { roomAxisOfDim } from '../../utils/machiningFace'
import { boardBox } from '../../utils/snap'
import type { JointType } from '../../types/furniture'
import { STATE_CLASSES } from '../../utils/stateColors'
import { formatPlain } from '../../utils/units'

const JOIN_TYPES: JointType[] = ['glued', 'butt', 'dowel', 'biscuit', 'screw']

/**
 * Split a part (decision 0151): the selected part cut across one of the room axes along its face, at a place, with a
 * joint gap; the preview says where its cutouts, machining, joints and key dimensions go. "Split" is one change.
 */
export function SplitPartDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const splitBoard = useProjectStore((s) => s.splitBoard)
  const close = useModellingStore((s) => s.close)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const assemblyId = useUIStore((s) => s.selectedAssemblyId)
  const locked = useDesignLocked()
  const axisWords = useAxisWords()
  const title = usePartTitle()
  const board = selected.length === 1 ? project.assemblies.find((a) => a.id === assemblyId)?.boards.find((b) => b.id === selected[0]) : undefined
  // the room axes along the part's face (a part is not split through its thickness)
  const axes = useMemo(() => {
    if (!board) return []
    const f = boardFace(board)
    return [f.uAxis, f.vAxis].map((d) => roomAxisOfDim(board, d).room)
  }, [board])
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>(axes[0] ?? 'x')
  const box = board ? boardBox(board) : null
  const at = useNumberField(box ? Math.round((box.min[axis] + box.max[axis]) / 2) : 0)
  const gap = useNumberField(0)
  const [join, setJoin] = useState<JointType | ''>('')
  const options = at.value === null || gap.value === null || gap.value < 0 ? null : { axis, at: at.value, gap: gap.value, ...(join && gap.value === 0 ? { joinWith: join } : {}) }
  const plan = board && options ? splitPlan(project, board.id, options) : null

  if (!board || !assemblyId) {
    return <ToolDialog title={t('modelling.split.title')} testId="modelling-split" size="md" footer={<Button onClick={close}>{t('ui.close')}</Button>}>
      <p className="text-xs text-chrome-muted">{t('modelling.hub.needsOne')}</p>
    </ToolDialog>
  }
  const apply = (): void => {
    if (!options || locked) return
    const id = splitBoard(assemblyId, board.id, options)
    if (id) { useUIStore.getState().setExportStatus(t('modelling.split.done', { part: title(board.id) })); close() }
  }
  const mm = (v: number): string => formatPlain(v, lang)
  const item = (kind: 'cutout' | 'machining', x: SplitItem): string =>
    `${t(`modelling.split.${kind}`, { n: x.n })}: ${t(`modelling.split.to.${x.to}`)}${x.warn ? ` – ${t(`modelling.split.warn.${x.warn}`)}` : ''}`
  const size = (b: { width: number; height: number; depth: number }): string => { const f = boardFace(b); return `${mm(f.u)} × ${mm(f.v)} mm` }

  return (
    <ToolDialog title={t('modelling.split.title')} testId="modelling-split" footer={<>
      <span className="mr-auto text-xs text-chrome-muted">{title(board.id)}</span>
      <Button onClick={close}>{t('ui.close')}</Button>
      <Button variant="primary" onClick={apply} disabled={locked || !plan || 'problem' in plan} data-testid="split-apply">{t('modelling.split.apply')}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.split.hint')}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.split.axis')}</span>
          <select value={axis} onChange={(e) => { const a = e.target.value as 'x' | 'y' | 'z'; setAxis(a); if (box) at.set(Math.round((box.min[a] + box.max[a]) / 2)) }} className={FIELD_CLASS} aria-label={t('modelling.split.axis')} data-testid="split-axis">
            {axes.map((a) => <option key={a} value={a}>{axisWords[a]}</option>)}
          </select>
        </label>
        <NumField label={t('modelling.split.at')} field={at} testId="split-at" />
        <NumField label={t('modelling.split.gap')} field={gap} testId="split-gap" />
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.split.join')}</span>
          <select value={join} onChange={(e) => setJoin(e.target.value as JointType | '')} disabled={gap.value !== 0} className={FIELD_CLASS} aria-label={t('modelling.split.join')}>
            <option value="">{t('modelling.split.joinNone')}</option>
            {JOIN_TYPES.map((j) => <option key={j} value={j}>{t(`joints.${j}`)}</option>)}
          </select>
        </label>
      </div>
      {box && <p className="mb-2 text-[11px] text-chrome-hint">{t('modelling.split.range', { axis: axisWords[axis], from: mm(box.min[axis]), to: mm(box.max[axis]) })}</p>}
      {!plan ? <p className="text-xs text-danger-text">{t('modelling.fieldEmpty')}</p> : 'problem' in plan ? (
        <p className={`text-xs ${STATE_CLASSES.warning.soft}`} data-testid="split-problem">{t(`modelling.split.problem.${plan.problem}`)}</p>
      ) : (
        <ul className="space-y-0.5 text-xs" data-testid="split-preview">
          <li>{t('modelling.split.pieces', { first: size(plan.first), second: size(plan.second) })}</li>
          {plan.cutouts.map((c) => <li key={`c${c.n}`} className={c.warn ? STATE_CLASSES.warning.soft : ''}>{item('cutout', c)}</li>)}
          {plan.machining.map((m) => <li key={`m${m.n}`} className={m.warn ? STATE_CLASSES.warning.soft : ''}>{item('machining', m)}</li>)}
          {plan.joints.map((j) => {
            const joint = project.assemblies.flatMap((a) => a.joints).find((x) => x.id === j.jointId)
            const partner = joint ? (joint.boardA === board.id ? joint.boardB : joint.boardA) : ''
            return <li key={j.jointId} className={j.to === 'neither' ? STATE_CLASSES.warning.soft : ''}>{t(`modelling.split.joint.${j.to}`, { part: title(partner) })}{j.stated && j.to === 'both' ? ` – ${t('modelling.split.stated')}` : ''}</li>
          })}
          {plan.firstKeeps.map((k) => <li key={k} className="text-chrome-muted">{t(`modelling.split.keeps.${k}`)}</li>)}
          {plan.keyDims.length > 0 && <li>{t('modelling.split.keyDims', { count: plan.keyDims.length })}</li>}
          {plan.formulaDropped && <li className={STATE_CLASSES.warning.soft}>{t('modelling.plane.formula', { formula: plan.formulaDropped })}</li>}
        </ul>
      )}
    </ToolDialog>
  )
}
