import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import { STRENGTH_CLASSES, UNKNOWN_GRADE, strengthClassById } from '../../data/materials'
import { gradeApplies, gradeText } from '../../utils/materialGrades'
import { STATE_CLASSES } from '../../utils/stateColors'
import type { Material } from '../../types/furniture'

/**
 * The grade of a solid wood, catalogue or project alike (decision 0154): a strength class of EN 338 with who graded it,
 * or "unknown" for old or ungraded stock. The statics computes the material with its class's values; "unknown" leaves
 * its parts not checked. Without a grade the material's own values, as before. Nothing for other categories.
 * An unknown grade leads with what it means, in the colour of what is not known (decision 0181): not the grey of "no grade".
 */
// design-lock-ok: shown only inside MaterialsPanel, which the assembly workspace leaves out
export function MaterialGradeFields({ material }: { material: Material }) {
  const { t } = useTranslation()
  const grade = useProjectStore((s) => s.project.materialGrades?.[material.id])
  const setMaterialGrade = useProjectStore((s) => s.setMaterialGrade)
  const [open, setOpen] = useState(false)
  const [cls, setCls] = useState('')
  const [source, setSource] = useState('')
  if (!gradeApplies(material)) return null
  const c = grade ? strengthClassById(grade.strengthClass) : undefined
  const values = c ? t('modelling.grade.values', { fm: c.bendingStrength, e: c.eModul, rho: c.density }) : grade ? t('modelling.grade.notChecked') : ''
  const start = (): void => { setCls(grade?.strengthClass ?? ''); setSource(grade?.source ?? ''); setOpen(true) }
  const save = (): void => { setMaterialGrade(material.id, cls ? { strengthClass: cls, ...(source.trim() ? { source: source.trim() } : {}) } : null); setOpen(false) }

  return (
    <div className="pl-6 text-[11px] text-chrome-muted" data-testid={`grade-${material.id}`}>
      {!open ? (
        <div className="flex items-center gap-2">
          {grade?.strengthClass === UNKNOWN_GRADE
            ? <span data-testid="grade-summary" data-state="unknown" className={STATE_CLASSES.unknown.soft}>
                <span className="font-semibold">{t('modelling.grade.unknownLead')}</span>
                {grade.source ? <> · {t('modelling.grade.unknownSource', { source: grade.source })}</> : null}
              </span>
            : <span data-testid="grade-summary">{grade ? t('modelling.grade.stated', { grade: gradeText(grade, t), values }) : t('modelling.grade.none')}</span>}
          <Button variant="ghost" size="sm" onClick={start} data-testid="grade-edit">{t('modelling.grade.edit')}</Button>
        </div>
      ) : (
        <div className="my-1 flex flex-wrap items-center gap-1 rounded border border-chrome-border p-2" data-testid="grade-form">
          <select value={cls} onChange={(e) => setCls(e.target.value)} className={FIELD_CLASS} aria-label={t('modelling.grade.class')} data-testid="grade-class">
            <option value="">{t('modelling.grade.own')}</option>
            {STRENGTH_CLASSES.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}
            <option value={UNKNOWN_GRADE}>{t('modelling.grade.unknown')}</option>
          </select>
          <input value={source} onChange={(e) => setSource(e.target.value)} className={`${FIELD_CLASS} w-48`} placeholder={t('modelling.grade.source')} aria-label={t('modelling.grade.source')} data-testid="grade-source" />
          <span className="flex-1" />
          <Button size="sm" onClick={() => setOpen(false)}>{t('stock.cancel')}</Button>
          <Button size="sm" variant="primary" onClick={save} data-testid="grade-save">{t('stock.save')}</Button>
          <p className="basis-full text-chrome-hint">{t('modelling.grade.hint')}</p>
        </div>
      )}
    </div>
  )
}
