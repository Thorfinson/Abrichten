import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { inOneUndoStep } from '../../store/undoStep'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import { STRENGTH_CLASSES, UNKNOWN_GRADE, strengthClassById } from '../../data/materials'
import { gradeApplies, gradeText } from '../../utils/materialGrades'
import { STATE_CLASSES } from '../../utils/stateColors'
import { plainShown } from '../../utils/textMarks'
import { useTexts } from '../../hooks/useTexts'
import { useDraftTexts } from '../../hooks/useDraftTexts'
import { TextField } from '../ui/TextField'
import type { Material, MaterialGrade, Project } from '../../types/furniture'

/**
 * The grade of a solid wood, catalogue or project alike (decision 0154): a strength class of EN 338 with who graded it,
 * or "unknown" for old or ungraded stock. The statics computes the material with its class's values; "unknown" leaves
 * its parts not checked. Without a grade the material's own values, as before. Nothing for other categories.
 * An unknown grade leads with what it means, in the colour of what is not known (decision 0181): not the grey of "no grade".
 * Who graded it is a text of the project (spec 13): shown in the window's language, written there, the other language
 * behind its chip; what is typed waits for "Save", which writes class and source as one change.
 */
// design-lock-ok: shown only inside MaterialsPanel, which the assembly workspace leaves out
export function MaterialGradeFields({ material }: { material: Material }) {
  const { t } = useTranslation()
  const grades = useProjectStore((s) => s.project.materialGrades)
  const translations = useProjectStore((s) => s.project.translations)
  const grade = grades?.[material.id]
  const setMaterialGrade = useProjectStore((s) => s.setMaterialGrade)
  const tx = useTexts()
  const [open, setOpen] = useState(false)
  const [cls, setCls] = useState('')
  // the source as the file holds it, for a project that states no language for its texts (the field's own draft); read
  // at the moment of saving, as the field commits on blur right before the click on "Save" is handled
  const [source, setSourceState] = useState('')
  const sourceNow = useRef('')
  const setSource = (text: string): void => { sourceNow.current = text; setSourceState(text) }
  const path = `materialGrades.${material.id}.source`
  // the project's grades with the one being edited, holding the source the dialog writes beside it
  const base = useMemo((): Pick<Project, 'materialGrades' | 'translations'> => {
    // text-ok: the draft holds the field as the dialog writes it
    const { source: _stored, ...kept } = grade ?? { strengthClass: '' }
    const edited: MaterialGrade = { ...kept, strengthClass: cls || UNKNOWN_GRADE, ...(source.trim() ? { source: source.trim() } : {}) }
    return { materialGrades: { ...(grades ?? {}), [material.id]: edited }, ...(translations ? { translations } : {}) }
  }, [grades, grade, translations, material.id, cls, source])
  const draft = useDraftTexts('project', base)
  if (!gradeApplies(material)) return null
  const c = grade ? strengthClassById(grade.strengthClass) : undefined
  const values = c ? t('modelling.grade.values', { fm: c.bendingStrength, e: c.eModul, rho: c.density }) : grade ? t('modelling.grade.notChecked') : ''
  // who graded it, in the window's language with its tag where it has none there
  const stored: Pick<Project, 'materialGrades' | 'translations'> = { materialGrades: grades, translations }
  const shownSource = grade ? plainShown(tx.shown('project', stored, path)) : ''
  // text-ok: the draft starts from the field as written (a project that states no language writes it so)
  const start = (): void => { setCls(grade?.strengthClass ?? ''); setSource(grade?.source ?? ''); draft.clear(); setOpen(true) }
  const save = (): void => {
    inOneUndoStep(() => {
      const said = sourceNow.current.trim()
      setMaterialGrade(material.id, cls ? { strengthClass: cls, ...(said ? { source: said } : {}) } : null)
      if (cls) draft.save({ project: true })
    })
    setOpen(false)
  }

  return (
    <div className="pl-6 text-[11px] text-chrome-muted" data-testid={`grade-${material.id}`}>
      {!open ? (
        <div className="flex items-center gap-2">
          {grade?.strengthClass === UNKNOWN_GRADE
            ? <span data-testid="grade-summary" data-state="unknown" className={STATE_CLASSES.unknown.soft}>
                <span className="font-semibold">{t('modelling.grade.unknownLead')}</span>
                {shownSource ? <> · {t('modelling.grade.unknownSource', { source: shownSource })}</> : null}
              </span>
            : <span data-testid="grade-summary">{grade ? t('modelling.grade.stated', { grade: gradeText(grade, t, shownSource), values }) : t('modelling.grade.none')}</span>}
          <Button variant="ghost" size="sm" onClick={start} data-testid="grade-edit">{t('modelling.grade.edit')}</Button>
        </div>
      ) : (
        <div className="my-1 flex flex-wrap items-center gap-1 rounded border border-chrome-border p-2" data-testid="grade-form">
          <select value={cls} onChange={(e) => setCls(e.target.value)} className={FIELD_CLASS} aria-label={t('modelling.grade.class')} data-testid="grade-class">
            <option value="">{t('modelling.grade.own')}</option>
            {STRENGTH_CLASSES.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}
            <option value={UNKNOWN_GRADE}>{t('modelling.grade.unknown')}</option>
          </select>
          <div className="w-48">
            <TextField target={{ project: true }} owner={draft.owner} path={path} actions={draft.actions} testId="grade-source"
              onPlain={setSource} placeholder={t('modelling.grade.source')} label={t('modelling.grade.source')} className={`${FIELD_CLASS} w-full`} />
          </div>
          <span className="flex-1" />
          <Button size="sm" onClick={() => { draft.clear(); setOpen(false) }}>{t('stock.cancel')}</Button>
          <Button size="sm" variant="primary" onClick={save} data-testid="grade-save">{t('stock.save')}</Button>
          <p className="basis-full text-chrome-hint">{t('modelling.grade.hint')}</p>
        </div>
      )}
    </div>
  )
}
