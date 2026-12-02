import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useNumberField } from '../../hooks/useNumberField'
import { Button, FIELD_CLASS, LABEL_CLASS, TD_CLASS, TH_CLASS } from '../ui/Dialog'
import { NumField, ToolDialog, useAxisWords, usePartTitle } from './ToolDialog'
import { planeEditPlan, planChangesNothing, type PartEdit, type PlaneEditOptions } from '../../utils/bulkEdit'
import { keyDimName } from '../../utils/keyDims'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { STATE_CLASSES } from '../../utils/stateColors'
import { formatPlain } from '../../utils/units'

const mm = (v: number, lang: string): string => formatPlain(v, lang)

/**
 * Bulk edit by a plane (decision 0150): a plane across a room axis at a place, a distance; the preview lists every part
 * that moves, stretches or stays though it crosses the plane, with what keeps its place on it, the joints that follow or
 * lose their contact, and the key dimensions that change; "Apply" makes it one change (one undo step).
 */
export function PlaneEditDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const editByPlane = useProjectStore((s) => s.editByPlane)
  const close = useModellingStore((s) => s.close)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)
  const locked = useDesignLocked()
  const axisWords = useAxisWords()
  const title = usePartTitle()
  const tx = useTexts()
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>('y')
  const [side, setSide] = useState<'+' | '-'>('+')
  const [scope, setScope] = useState<'all' | 'assembly'>('all')
  const at = useNumberField(700)
  const by = useNumberField(15)
  const assembly = project.assemblies.find((a) => a.id === selectedAssemblyId)
  const options: PlaneEditOptions | null = at.value === null || by.value === null ? null
    : { axis, at: at.value, by: by.value, side, ...(scope === 'assembly' && assembly ? { boardIds: assembly.boards.map((b) => b.id) } : {}) }
  const plan = useMemo(() => (options ? planeEditPlan(project, options) : null), [project, options?.axis, options?.at, options?.by, options?.side, options?.boardIds?.join()])   // eslint-disable-line react-hooks/exhaustive-deps

  const apply = (): void => {
    if (!options || locked) return
    const n = editByPlane(options)
    if (n > 0) { useUIStore.getState().setExportStatus(t('modelling.plane.done', { count: n })); close() }
  }

  const change = (p: PartEdit): string => p.kind === 'move' ? t('modelling.plane.moves', { by: mm(side === '+' ? (by.value ?? 0) : -(by.value ?? 0), lang), axis: axisWords[axis] })
    : p.kind === 'stretch' ? t('modelling.plane.stretches', { dim: t(`board.${p.size!.dim}`), from: mm(p.size!.from, lang), to: mm(p.size!.to, lang) })
      : t(`modelling.plane.blocked.${p.reason}`)
  const notes = (p: PartEdit): string[] => [
    ...(p.formulaDropped ? [t('modelling.plane.formula', { formula: p.formulaDropped })] : []),
    ...p.cutouts.filter((c) => c.warn).map((c) => t(`modelling.plane.cutout.${c.warn}`, { n: c.n })),
    ...p.cutouts.filter((c) => !c.warn && c.follows === 'moves').map((c) => t('modelling.plane.cutout.moves', { n: c.n })),
    ...p.machining.filter((m) => m.follows === 'moves' || m.follows === 'keeps').map((m) => t(`modelling.plane.machining.${m.follows}`, { n: m.n })),
    ...(p.loadsRemoved ? [t('modelling.plane.loadsRemoved', { count: p.loadsRemoved })] : [])
  ]
  const lost = plan?.joints.filter((j) => j.lost) ?? []
  const stated = plan?.joints.filter((j) => j.stated) ?? []
  const jointName = (id: string): string => {
    const j = project.assemblies.flatMap((a) => a.joints).find((x) => x.id === id)
    return j ? `${title(j.boardA)} – ${title(j.boardB)}` : id
  }

  return (
    <ToolDialog title={t('modelling.plane.title')} testId="modelling-plane" size="lg" footer={<>
      <span className="mr-auto text-xs text-chrome-muted">{t('modelling.plane.undo')}</span>
      <Button onClick={close}>{t('ui.close')}</Button>
      <Button variant="primary" onClick={apply} disabled={locked || !plan || planChangesNothing(plan)} data-testid="plane-apply">{t('modelling.plane.apply')}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.plane.hint')}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.plane.axis')}</span>
          <select value={axis} onChange={(e) => setAxis(e.target.value as 'x' | 'y' | 'z')} className={FIELD_CLASS} aria-label={t('modelling.plane.axis')} data-testid="plane-axis">
            {(['y', 'x', 'z'] as const).map((a) => <option key={a} value={a}>{axisWords[a]}</option>)}
          </select>
        </label>
        <NumField label={t('modelling.plane.at')} field={at} testId="plane-at" />
        <NumField label={t('modelling.plane.by')} field={by} testId="plane-by" />
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.plane.side')}</span>
          <select value={side} onChange={(e) => setSide(e.target.value as '+' | '-')} className={FIELD_CLASS} aria-label={t('modelling.plane.side')}>
            <option value="+">{t(`modelling.plane.sidePlus.${axis}`)}</option>
            <option value="-">{t(`modelling.plane.sideMinus.${axis}`)}</option>
          </select>
        </label>
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.plane.scope')}</span>
          <select value={scope} onChange={(e) => setScope(e.target.value as 'all' | 'assembly')} className={FIELD_CLASS} aria-label={t('modelling.plane.scope')}>
            <option value="all">{t('modelling.plane.scopeAll')}</option>
            {assembly && <option value="assembly">{t('modelling.plane.scopeAssembly', { name: plainShown(tx.shown('assembly', assembly, 'name')) })}</option>}
          </select>
        </label>
      </div>
      {!plan ? <p className="text-xs text-danger-text">{t('modelling.fieldEmpty')}</p> : plan.parts.length === 0 ? (
        <p className="text-xs italic text-chrome-hint" data-testid="plane-nothing">{t('modelling.plane.nothing')}</p>
      ) : (
        <table className="w-full border-collapse text-xs" data-testid="plane-preview">
          <thead><tr><th className={TH_CLASS}>{t('modelling.part')}</th><th className={TH_CLASS}>{t('modelling.plane.change')}</th><th className={TH_CLASS}>{t('modelling.plane.notes')}</th></tr></thead>
          <tbody>
            {plan.parts.map((p) => (
              <tr key={p.boardId} data-testid={`plane-row-${p.kind}`}>
                <td className={TD_CLASS}>{title(p.boardId)}</td>
                <td className={`${TD_CLASS} ${p.kind === 'blocked' ? STATE_CLASSES.warning.soft : ''}`}>{change(p)}</td>
                <td className={TD_CLASS}>{notes(p).map((n, i) => <div key={i} className={STATE_CLASSES.warning.soft}>{n}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {plan && (
        <div className="mt-2 space-y-1 text-[11px] text-chrome-muted" data-testid="plane-summary">
          {lost.map((j) => <p key={j.jointId} className={STATE_CLASSES.warning.soft}>{t('modelling.plane.jointLost', { joint: jointName(j.jointId) })}</p>)}
          {stated.map((j) => <p key={j.jointId}>{t('modelling.plane.jointStated', { joint: jointName(j.jointId), from: j.stated!.map((f) => t(`modelling.plane.end.${f}`)).join(', ') })}</p>)}
          {plan.joints.length > 0 && <p>{t('modelling.plane.joints', { count: plan.joints.length })}</p>}
          {plan.keyDims.map((k) => <p key={k.n}>{t('modelling.plane.keyDim', { k: `K${k.n}`, name: keyDimName({ dim: k.dim, from: k.from }, lang), before: k.before === null ? '–' : mm(k.before, lang), after: k.after === null ? '–' : mm(k.after, lang) })}</p>)}
          {plan.leftOut > 0 && <p>{t('modelling.plane.leftOut', { count: plan.leftOut })}</p>}
        </div>
      )}
    </ToolDialog>
  )
}
