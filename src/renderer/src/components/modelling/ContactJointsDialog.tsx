import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useNumberField } from '../../hooks/useNumberField'
import { Button, CHECK_CLASS, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { NumField, ToolDialog, useAxisWords, usePartTitle } from './ToolDialog'
import { contactProposals, piecesAlong, proposedJoint, type FastenerRule } from '../../utils/jointsFromContacts'
import type { FastenerType, JointType } from '../../types/furniture'
import { STATE_CLASSES } from '../../utils/stateColors'

const JOINT_TYPES: JointType[] = ['screw', 'glued', 'dowel', 'biscuit', 'butt', 'pocket_screw', 'bed', 'loose']
const FASTENERS: FastenerType[] = ['wood_screw', 'confirmat', 'dowel_pin', 'biscuit', 'nail', 'pocket_screw']

/**
 * Joints from contacts (decision 0151): the touching pairs without a joint, among the selected parts (two or more) or
 * all parts that count, proposed with a chosen joint type and fasteners. Nothing is added until "Add" for the ticked
 * proposals: one change, one undo step.
 */
export function ContactJointsDialog() {
  const { t } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const addJoints = useProjectStore((s) => s.addJoints)
  const close = useModellingStore((s) => s.close)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const locked = useDesignLocked()
  const title = usePartTitle()
  const axisWords = useAxisWords()
  const [scope, setScope] = useState<'selection' | 'all'>(selected.length >= 2 ? 'selection' : 'all')
  const [type, setType] = useState<JointType>('screw')
  const [fastener, setFastener] = useState<FastenerType | ''>('wood_screw')
  const diameter = useNumberField(4), length = useNumberField(40), spacing = useNumberField(150)
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const { proposals, turned } = useMemo(() => contactProposals(project, scope === 'selection' ? selected : undefined), [project, scope, selected])
  const rule: FastenerRule | undefined = fastener && diameter.value && length.value && spacing.value ? { type: fastener, diameter: diameter.value, length: length.value, spacingMm: spacing.value, min: 2 } : undefined
  const fieldsOk = !fastener || !!rule
  const key = (p: { a: string; b: string }): string => `${p.a}|${p.b}`
  const chosen = proposals.filter((p) => !skip.has(key(p)))

  const apply = (): void => {
    if (locked || !fieldsOk || chosen.length === 0) return
    const boards = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    const ids = addJoints(chosen.map((p) => proposedJoint(p, boards, type, rule)))
    if (ids.length) { useUIStore.getState().setExportStatus(t('modelling.contacts.done', { count: ids.length })); close() }
  }
  const toggle = (k: string): void => setSkip((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  return (
    <ToolDialog title={t('modelling.contacts.title')} testId="modelling-contacts" className="w-[760px]" footer={<>
      <span className="mr-auto text-xs text-chrome-muted">{t('modelling.contacts.count', { count: chosen.length, total: proposals.length })}</span>
      <Button onClick={close}>{t('ui.close')}</Button>
      <Button variant="primary" onClick={apply} disabled={locked || !fieldsOk || chosen.length === 0} data-testid="contacts-apply">{t('modelling.contacts.apply', { count: chosen.length })}</Button>
    </>}>
      <p className="mb-3 text-[11px] text-chrome-muted">{t('modelling.contacts.hint')}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.contacts.scope')}</span>
          <select value={scope} onChange={(e) => setScope(e.target.value as 'selection' | 'all')} className={FIELD_CLASS} aria-label={t('modelling.contacts.scope')}>
            <option value="all">{t('modelling.contacts.scopeAll')}</option>
            {selected.length >= 2 && <option value="selection">{t('modelling.contacts.scopeSelection', { count: selected.length })}</option>}
          </select>
        </label>
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.contacts.type')}</span>
          <select value={type} onChange={(e) => setType(e.target.value as JointType)} className={FIELD_CLASS} aria-label={t('modelling.contacts.type')} data-testid="contacts-type">
            {JOINT_TYPES.map((j) => <option key={j} value={j}>{t(`joints.${j}`)}</option>)}
          </select>
        </label>
        <label className="flex flex-col"><span className={LABEL_CLASS}>{t('modelling.contacts.fastener')}</span>
          <select value={fastener} onChange={(e) => setFastener(e.target.value as FastenerType | '')} className={FIELD_CLASS} aria-label={t('modelling.contacts.fastener')} data-testid="contacts-fastener">
            <option value="">{t('modelling.contacts.noFastener')}</option>
            {FASTENERS.map((f) => <option key={f} value={f}>{t(`joints.f_${f}`)}</option>)}
          </select>
        </label>
        {fastener && <>
          <NumField label={t('modelling.contacts.diameter')} field={diameter} className="w-16" />
          <NumField label={t('modelling.contacts.length')} field={length} className="w-16" />
          <NumField label={t('modelling.contacts.spacing')} field={spacing} className="w-20" />
        </>}
      </div>
      {!fieldsOk && <p className="mb-2 text-xs text-danger-text">{t('modelling.fieldEmpty')}</p>}
      {proposals.length === 0 ? <p className="text-xs italic text-chrome-hint" data-testid="contacts-none">{t('modelling.contacts.none')}</p> : (
        <ul className="space-y-0.5 text-xs" data-testid="contacts-list">
          {proposals.map((p) => (
            <li key={key(p)}>
              <label className="flex items-center gap-2">
                <input type="checkbox" className={CHECK_CLASS} checked={!skip.has(key(p))} onChange={() => toggle(key(p))} data-testid="contacts-row" />
                <span>{title(p.a)} – {title(p.b)}</span>
                <span className="text-chrome-hint">{t('modelling.contacts.contact', { length: p.length, width: p.width, axis: axisWords[p.normal] })}</span>
                {rule && <span className="text-chrome-muted">· {piecesAlong(rule, p.length)} × {t(`joints.f_${rule.type}`)}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      {turned > 0 && <p className={`mt-2 text-[11px] ${STATE_CLASSES.notChecked.soft}`}>{t('modelling.contacts.turned', { count: turned })}</p>}
    </ToolDialog>
  )
}
