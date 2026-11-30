import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useNumberField } from '../../hooks/useNumberField'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { NumField, ToolDialog, usePartTitle } from './ToolDialog'
import { notchAroundPlan, type NotchOptions } from '../../utils/notchAround'
import { EDGE_KEYS, edgeRoomNames, type EdgeKey } from '../../utils/faceDrawing'
import { faceAxesInRoom, placementOf } from '../../utils/cutoutPlace'
import type { BoardCutout } from '../../types/furniture'
import { STATE_CLASSES } from '../../utils/stateColors'
import { formatPlain } from '../../utils/units'

/**
 * Notch around a part (decision 0151): of the two selected parts, one gets a notch around the other with air on every
 * side, open towards a chosen edge (named in the room) or the nearest one, or a closed hole; the preview gives its size
 * and its distances from the edges it is measured from, as the cutout editor shows them.
 */
export function NotchAroundDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const notchAround = useProjectStore((s) => s.notchAround)
  const close = useModellingStore((s) => s.close)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const locked = useDesignLocked()
  const title = usePartTitle()
  const [hostIndex, setHostIndex] = useState(0)
  const [openTo, setOpenTo] = useState<NotchOptions['openTo']>('nearest')
  const [purpose, setPurpose] = useState('')
  const clearance = useNumberField(2)
  const boards = project.assemblies.flatMap((a) => a.boards.map((b) => ({ b, assemblyId: a.id })))
  const pair = selected.length === 2 ? selected.map((id) => boards.find((x) => x.b.id === id)) : []
  const host = pair[hostIndex], other = pair[1 - hostIndex]

  if (!host || !other) {
    return <ToolDialog title={t('modelling.notch.title')} testId="modelling-notch" size="md" footer={<Button onClick={close}>{t('ui.close')}</Button>}>
      <p className="text-xs text-chrome-muted">{t('modelling.hub.needsTwo')}</p>
    </ToolDialog>
  }
  const options: NotchOptions | null = clearance.value === null || clearance.value < 0 ? null : { clearance: clearance.value, openTo, ...(purpose.trim() ? { purpose: purpose.trim() } : {}) }
  const plan = options ? notchAroundPlan(host.b, other.b, options) : null
  const names = edgeRoomNames(host.b)
  const apply = (): void => {
    if (!options || locked) return
    const id = notchAround(host.assemblyId, host.b.id, other.b.id, options)
    if (id) { useUIStore.getState().setExportStatus(t('modelling.notch.done', { part: title(host.b.id) })); close() }
  }
  const mm = (v: number): string => formatPlain(v, lang)
  const place = (): string => {
    if (!plan || 'problem' in plan) return ''
    const p = placementOf(host.b, { id: '', ...plan.face, uFrom: plan.cutout.uFrom, vFrom: plan.cutout.vFrom } as BoardCutout)
    const { u, v } = faceAxesInRoom(host.b)
    return t('modelling.notch.place', {
      w: mm(plan.face.width), d: mm(plan.face.depth),
      u: mm(p.uDist), uEdge: t(`cutout.edge.${p.uFrom === 'min' ? u.minEdge : u.maxEdge}`),
      v: mm(p.vDist), vEdge: t(`cutout.edge.${p.vFrom === 'min' ? v.minEdge : v.maxEdge}`)
    })
  }

  return (
    <ToolDialog title={t('modelling.notch.title')} testId="modelling-notch" footer={<>
      <Button onClick={close}>{t('ui.close')}</Button>
      <Button variant="primary" onClick={apply} disabled={locked || !plan || 'problem' in plan} data-testid="notch-apply">{t('modelling.notch.apply')}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.notch.hint')}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.notch.host')}</span>
          <select value={hostIndex} onChange={(e) => setHostIndex(e.target.value === '1' ? 1 : 0)} className={FIELD_CLASS} aria-label={t('modelling.notch.host')} data-testid="notch-host">
            {pair.map((x, i) => x && <option key={x.b.id} value={i}>{title(x.b.id)}</option>)}
          </select>
        </label>
        <NumField label={t('modelling.notch.clearance')} field={clearance} testId="notch-clearance" />
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.notch.openTo')}</span>
          <select value={openTo} onChange={(e) => setOpenTo(e.target.value as NotchOptions['openTo'])} className={FIELD_CLASS} aria-label={t('modelling.notch.openTo')} data-testid="notch-open">
            <option value="nearest">{t('modelling.notch.nearest')}</option>
            {EDGE_KEYS.map((k: EdgeKey) => <option key={k} value={k}>{`${k.toUpperCase()} ${t(`cutout.edge.${names[k]}`)}`}</option>)}
            <option value="closed">{t('modelling.notch.closed')}</option>
          </select>
        </label>
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.notch.purpose')}</span>
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className={`${FIELD_CLASS} w-40`} aria-label={t('modelling.notch.purpose')} />
        </label>
      </div>
      <p className="mb-2 text-[11px] text-chrome-hint">{t('modelling.notch.around', { part: title(other.b.id) })}</p>
      {!plan ? <p className="text-xs text-danger-text">{t('modelling.fieldEmpty')}</p> : 'problem' in plan ? (
        <p className={`text-xs ${STATE_CLASSES.warning.soft}`} data-testid="notch-problem">{t(`modelling.notch.problem.${plan.problem}`)}</p>
      ) : (
        <p className="text-xs" data-testid="notch-preview">
          {plan.edge ? t('modelling.notch.openEdge', { edge: `${plan.edge.toUpperCase()} ${t(`cutout.edge.${names[plan.edge]}`)}` }) : t('modelling.notch.hole')} · {place()}
        </p>
      )}
    </ToolDialog>
  )
}
