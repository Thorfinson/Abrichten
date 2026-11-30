import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useModellingStore } from '../../store/useModellingStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { ToolDialog } from './ToolDialog'
import { hardwareUsers, materialUsers } from '../../utils/replaceItem'
import { getMaterialById, materials } from '../../data/materials'
import { hardwareById, hardwareItems } from '../../data/hardware'
import { localName } from '../../utils/localName'

/**
 * Replace before delete (decision 0156): a material or hardware item that parts use is deleted only after every user is
 * moved to another item — every part in every assembly, ticked or not, and what the project keeps by its id (a price,
 * stock forms, a grade, a bridged gap), all said here. A hardware item may instead be taken off the parts. One change,
 * one undo step; without a replacement the item stays.
 */
export function ReplaceItemDialog() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const replaceMaterial = useProjectStore((s) => s.replaceMaterial)
  const replaceHardware = useProjectStore((s) => s.replaceHardware)
  const request = useModellingStore((s) => s.replace)
  const close = useModellingStore((s) => s.close)
  const locked = useDesignLocked()
  const isMaterial = request?.kind === 'material'
  // the candidates, the same category first, without the item itself
  const own = project.customMaterials ?? []
  const self = request ? (isMaterial ? getMaterialById(request.id, own) : hardwareById(request.id, project.customHardware)) : undefined
  const same = (category: string): number => (category === self?.category ? 1 : 0)
  const materialChoices = [...own, ...materials.filter((m) => !own.some((c) => c.id === m.id))].filter((m) => m.id !== request?.id)
    .sort((x, y) => same(y.category) - same(x.category))
  const hardwareChoices = [...(project.customHardware ?? []), ...hardwareItems.filter((h) => !project.customHardware?.some((c) => c.id === h.id))].filter((h) => h.id !== request?.id)
    .sort((x, y) => same(y.category) - same(x.category))
  const [to, setTo] = useState<string>(isMaterial ? materialChoices[0]?.id ?? '' : hardwareChoices[0]?.id ?? '')
  if (!request) return null
  const users = isMaterial ? materialUsers(project, request.id) : hardwareUsers(project, request.id)
  const notCounting = users.parts.filter((p) => !p.counts).length
  const kept = [users.price && t('modelling.replace.price'), users.stock && t('modelling.replace.stock'), users.grade && t('modelling.replace.grade'), users.bridges && t('modelling.replace.bridges')].filter(Boolean)
  const apply = (): void => {
    if (locked) return
    if (isMaterial) { if (to) replaceMaterial(request.id, to, true) }
    else replaceHardware(request.id, to || null, true)
    close()
  }
  const label = (x: { name: string; nameEn: string }): string => localName(x, lang)

  return (
    <ToolDialog title={t(isMaterial ? 'modelling.replace.titleMaterial' : 'modelling.replace.titleHardware', { name: request.name })} testId="modelling-replace" size="md" footer={<>
      <Button onClick={close}>{t('modelling.replace.keep')}</Button>
      <Button variant="primary" onClick={apply} disabled={locked || (isMaterial && !to)} data-testid="replace-apply">{t('modelling.replace.apply')}</Button>
    </>}>
      <p className="mb-2 text-xs" data-testid="replace-users">
        {t(isMaterial ? 'modelling.replace.usersMaterial' : 'modelling.replace.usersHardware', { count: users.parts.length, pieces: users.pieces })}
        {notCounting > 0 && ` ${t('modelling.replace.notCounting', { count: notCounting })}`}
      </p>
      {kept.length > 0 && <p className="mb-2 text-xs text-chrome-muted">{t('modelling.replace.kept', { list: kept.join(', ') })}</p>}
      <label className="flex flex-col">
        <span className={LABEL_CLASS}>{t('modelling.replace.with')}</span>
        <select value={to} onChange={(e) => setTo(e.target.value)} className={FIELD_CLASS} aria-label={t('modelling.replace.with')} data-testid="replace-with">
          {isMaterial ? materialChoices.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>) : <>
            <option value="">{t('modelling.replace.takeOff')}</option>
            {hardwareChoices.map((h) => <option key={h.id} value={h.id}>{label(h)}</option>)}
          </>}
        </select>
      </label>
      <p className="mt-3 text-[11px] text-chrome-muted">{t('modelling.replace.hint')}</p>
    </ToolDialog>
  )
}
