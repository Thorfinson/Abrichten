import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, SECTION_LABEL_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { materials as builtinMaterials } from '../../data/materials'
import type { Material, MaterialCategory } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { formatNumber, numberFieldValue, parseNumberList } from '../../utils/units'
import { isDimension } from '../../utils/validateProject'
import { askRemoval } from '../../services/confirmRemoval'
import { gradeApplies } from '../../utils/materialGrades'
import { materialList, type MaterialEntry } from '../../utils/materialList'
import { StockFormFields } from './StockFormFields'
import { MaterialGradeFields } from '../modelling/MaterialGradeFields'
import { localName } from '../../utils/localName'
import { CATEGORY_LOOKS, LOOK_NAMES, isLookName } from '../../utils/realisticLooks'

const CATEGORIES: MaterialCategory[] = ['solid_wood', 'panel', 'stone', 'glass', 'metal']

interface FormState {
  name: string
  nameEn: string
  category: MaterialCategory
  density: string
  eModul: string
  bendingStrength: string
  /** Across the grain (Material.eModulAcross, bendingStrengthAcross): both or neither; empty = one value, as before */
  eModulAcross: string
  bendingStrengthAcross: string
  thicknesses: string
  color: string
  grain: boolean
  /** The look it names for the realistic view (Material.look); empty: the look of its category */
  look: string
}

/** Thicknesses as the panel shows them everywhere: the language's decimals, ";" between them ("6,5; 9; 12") */
const thicknessList = (list: readonly number[], lang: string): string => list.map((n) => formatNumber(n, 'mm', lang)).join('; ')

/**
 * The form for a material, or for a new one. A new material starts without density, E-modulus and bending strength:
 * the structural check computes with what is entered and with no stand-in (a strength of 80 N/mm², compact laminate,
 * was the old default). A value that is not given (0, from a file) shows as an empty field.
 */
function formDefaults(lang: 'de' | 'en', mat?: Partial<Material>): FormState {
  const given = (v: number | undefined): string => (typeof v === 'number' && v > 0 ? String(v) : '')
  return {
    name:            mat?.name ?? '',
    nameEn:          mat?.nameEn ?? '',
    category:        mat?.category ?? 'panel',
    density:         given(mat?.density),
    eModul:          given(mat?.eModul),
    bendingStrength: given(mat?.bendingStrength),
    eModulAcross:    given(mat?.eModulAcross),
    bendingStrengthAcross: given(mat?.bendingStrengthAcross),
    // thicknesses with ";" between them and the decimal comma of the language: "18,5; 22"
    thicknesses:     thicknessList(mat?.defaultThickness ?? [18, 22, 25], lang),
    color:           mat?.color ?? '#C8A882',
    grain:           mat?.grain ?? false,
    look:            mat?.look ?? ''
  }
}

/** The standard thicknesses as typed ("18,5; 22"): the one list rule (utils/units parseNumberList), each entry a
 *  size the file check takes (isDimension, as on loading); `bad` is the first entry that is none, as typed. */
const parseThicknesses = (raw: string): { values: number[]; bad: string | null } => parseNumberList(raw, isDimension)

/**
 * The project's and the catalogue's materials in one list of one row style (utils/materialList): what the project uses
 * and what is open first — a timber whose strength is not known leads, in the colour of what is not known — the other
 * catalogue materials folded. How a material is bought and its grade show as lines when the project states them or one
 * is open; otherwise one control per row opens them.
 */
export function MaterialsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'

  const showMaterialsPanel = useUIStore((s) => s.showMaterialsPanel)
  const setShowMaterialsPanel = useUIStore((s) => s.setShowMaterialsPanel)

  const project = useProjectStore((s) => s.project)
  const customMaterials = project.customMaterials ?? []
  const addCustomMaterial = useProjectStore((s) => s.addCustomMaterial)
  const updateCustomMaterial = useProjectStore((s) => s.updateCustomMaterial)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [form, setForm] = useState<FormState>(formDefaults(lang))
  const [error, setError] = useState('')
  const [showMore, setShowMore] = useState(false)

  // a tool of the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  if (locked || !showMaterialsPanel) return null

  const handleClose = () => {
    setShowMaterialsPanel(false)
    setEditingId(null)
    setIsCreating(false)
    setError('')
  }

  const startCreate = () => {
    setForm(formDefaults(lang))
    setIsCreating(true)
    setEditingId(null)
    setError('')
  }

  const startEdit = (mat: Material) => {
    setForm(formDefaults(lang, mat))
    setEditingId(mat.id)
    setIsCreating(false)
    setError('')
  }

  const cancelForm = () => {
    setIsCreating(false)
    setEditingId(null)
    setError('')
  }

  const positive = (raw: string): number | null => {
    const n = numberFieldValue(raw)
    return n !== null && n > 0 ? n : null
  }
  const validateForm = (): boolean => {
    if (!form.name.trim()) { setError(t('materials.form.nameMissing')); return false }
    const list = parseThicknesses(form.thicknesses)
    if (list.bad !== null) { setError(t('materials.thicknessBad', { text: list.bad })); return false }
    if (list.values.length === 0) { setError(t('materials.form.thicknessMissing')); return false }
    // no stand-in values: what the structural check computes with is what was entered
    if ([form.density, form.eModul, form.bendingStrength].some((v) => positive(v) === null)) { setError(t('materials.staticValuesMissing')); return false }
    // across the grain: both values or neither, and a material with values across has a direction (decision 0060)
    const across = [form.eModulAcross, form.bendingStrengthAcross]
    if (across.some((v) => v.trim() !== '') && across.some((v) => positive(v) === null)) { setError(t('materials.acrossBoth')); return false }
    if (across.every((v) => positive(v) !== null) && !form.grain) { setError(t('materials.acrossNeedsGrain')); return false }
    setError('')
    return true
  }

  const buildMaterial = (): Omit<Material, 'id'> => ({
    name:            form.name.trim(),
    nameEn:          form.nameEn.trim() || form.name.trim(),
    category:        form.category,
    density:         positive(form.density) ?? 0,
    eModul:          positive(form.eModul) ?? 0,
    bendingStrength: positive(form.bendingStrength) ?? 0,
    // empty: one value, the material as before (an edit that clears them removes them)
    eModulAcross:    positive(form.eModulAcross) ?? undefined,
    bendingStrengthAcross: positive(form.bendingStrengthAcross) ?? undefined,
    defaultThickness: parseThicknesses(form.thicknesses).values,
    color:           form.color,
    grain:           form.grain,
    // empty: the look of its category (an edit that clears it removes the field)
    look:            form.look || undefined
  })

  const handleCreate = () => {
    if (!validateForm()) return
    addCustomMaterial(buildMaterial())
    setIsCreating(false)
    setError('')
  }

  const handleUpdate = () => {
    if (!validateForm() || !editingId) return
    updateCustomMaterial(editingId, buildMaterial())
    setEditingId(null)
    setError('')
  }

  const setF = (key: keyof FormState, val: any) => setForm((f) => ({ ...f, [key]: val }))

  const field = `${FIELD_CLASS} w-full`
  const list = materialList(project, builtinMaterials)

  const MaterialForm = (
    <div className="flex flex-col gap-2.5 rounded border border-action/50 bg-chrome-deep/60 p-3" data-testid="material-form">
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.name')}</span>
          <input
            className={field}
            value={form.name}
            onChange={(e) => setF('name', e.target.value)}
            placeholder={t('materials.form.namePlaceholder')}
          />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.nameEn')}</span>
          <input
            className={field}
            value={form.nameEn}
            onChange={(e) => setF('nameEn', e.target.value)}
            placeholder="e.g. Special Particleboard"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.category')}</span>
          <select
            className={field}
            value={form.category}
            onChange={(e) => setF('category', e.target.value as MaterialCategory)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{t(`materials.category.${c}`)}</option>
            ))}
          </select>
        </label>
        <div>
          <span className={LABEL_CLASS}>{t('materials.form.color')}</span>
          <div className="flex items-center gap-1">
            <input
              type="color"
              value={form.color}
              aria-label={t('materials.form.color')}
              onChange={(e) => setF('color', e.target.value)}
              className="h-7 w-8 cursor-pointer rounded border border-chrome-border bg-chrome-deep p-0.5"
            />
            <input
              className={`${FIELD_CLASS} min-w-0 flex-1 font-mono`}
              value={form.color}
              aria-label={t('materials.form.colorHex')}
              onChange={(e) => setF('color', e.target.value)}
              maxLength={7}
            />
          </div>
        </div>
        <div className="flex items-end pb-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-chrome-secondary">
            <input
              type="checkbox"
              checked={form.grain}
              onChange={(e) => setF('grain', e.target.checked)}
              className={CHECK_CLASS}
            />
            {t('materials.form.grain')}
          </label>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.density')}</span>
          <input type="number" min={0} className={field} value={form.density} placeholder={t('materials.fromDatasheet')} data-testid="material-density" onChange={(e) => setF('density', e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.eModul')}</span>
          <input type="number" min={0} className={field} value={form.eModul} placeholder={t('materials.fromDatasheet')} data-testid="material-emodul" onChange={(e) => setF('eModul', e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('materials.form.strength')}</span>
          <input type="number" min={0} className={field} value={form.bendingStrength} placeholder={t('materials.fromDatasheet')} data-testid="material-strength" onChange={(e) => setF('bendingStrength', e.target.value)} />
        </label>
      </div>
      <p className="text-[11px] text-chrome-muted">{t('materials.staticValuesHint')}</p>

      <div className="grid grid-cols-3 gap-2">
        <label>
          <span className={LABEL_CLASS}>{t('materials.eModulAcross')}</span>
          <input type="number" min={0} className={field} value={form.eModulAcross} placeholder={t('materials.acrossEmpty')} data-testid="material-emodul-across" onChange={(e) => setF('eModulAcross', e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>{t('materials.bendingStrengthAcross')}</span>
          <input type="number" min={0} className={field} value={form.bendingStrengthAcross} placeholder={t('materials.acrossEmpty')} data-testid="material-strength-across" onChange={(e) => setF('bendingStrengthAcross', e.target.value)} />
        </label>
      </div>
      <p className="text-[11px] text-chrome-muted">{t('materials.acrossHint')}</p>

      {/* the look of the realistic view (spec 12): by category, or a named one; a name this build does not know stays */}
      <label>
        <span className={LABEL_CLASS}>{t('materials.form.look')}</span>
        <select className={field} value={form.look} data-testid="material-look" onChange={(e) => setF('look', e.target.value)}>
          <option value="">{t('materials.form.lookByCategory', { name: t(`look.name.${CATEGORY_LOOKS[form.category](form.grain)}`) })}</option>
          {LOOK_NAMES.map((name) => <option key={name} value={name}>{t(`look.name.${name}`)}</option>)}
          {form.look && !isLookName(form.look) && <option value={form.look}>{t('materials.form.lookUnknown', { name: form.look })}</option>}
        </select>
      </label>

      <label>
        <span className={LABEL_CLASS}>{t('materials.thicknesses')}</span>
        <input
          className={field}
          value={form.thicknesses}
          data-testid="material-thicknesses"
          onChange={(e) => setF('thicknesses', e.target.value)}
          placeholder="18; 22; 25"
        />
      </label>

      {error && <p role="alert" className="text-xs text-danger">{error}</p>}

      <div className="flex justify-end gap-2 pt-1">
        <Button size="sm" onClick={cancelForm}>{t('materials.form.cancel')}</Button>
        <Button size="sm" variant="primary" onClick={editingId ? handleUpdate : handleCreate}>
          {editingId ? t('materials.form.save') : t('materials.form.add')}
        </Button>
      </div>
    </div>
  )

  const row = (e: MaterialEntry) => (editingId === e.material.id
    ? <div key={e.material.id}>{MaterialForm}</div>
    : <MaterialRow key={e.material.id} entry={e} lang={lang} onEdit={() => startEdit(e.material)} />)

  return (
    <Dialog
      title={t('materials.title')}
      titleId="materials-title"
      onClose={handleClose}
      size="lg"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {t('materials.footer', { own: customMaterials.length, builtin: builtinMaterials.length })}
        </span>
        <Button onClick={handleClose}>{t('ui.close')}</Button>
      </>}
    >
      <div className="flex flex-col gap-3">
        {/* adding is a step of the list, not the dialog's main action: at the top of the list, secondary */}
        <div className="flex items-center justify-between gap-3">
          <h3 className={SECTION_LABEL_CLASS}>{t('materials.shownHead')} ({list.shown.length})</h3>
          <Button size="sm" onClick={startCreate} disabled={isCreating} data-testid="material-new">+ {t('materials.new')}</Button>
        </div>
        {isCreating && MaterialForm}

        <div className="flex flex-col" data-testid="materials-shown">{list.shown.map(row)}</div>

        {list.more.length > 0 && (
          <section>
            <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore} data-testid="materials-more"
              className="flex items-center gap-1.5 rounded px-1 py-0.5 text-xs text-chrome-secondary outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action">
              <span aria-hidden="true">{showMore ? '▾' : '▸'}</span>
              {t('materials.more', { count: list.more.length })}
            </button>
            {showMore && <div className="mt-1 flex flex-col" data-testid="materials-more-list">{list.more.map(row)}</div>}
          </section>
        )}
      </div>
    </Dialog>
  )
}

/**
 * One material, the same row for the project's own and the catalogue's: a swatch, its name, its kind and thicknesses,
 * and its actions. How it is bought and its grade are lines below it when the project states them or the grade is open
 * (an unknown strength leads there, in the colour of what is not known); else one control opens them.
 */
function MaterialRow({ entry, lang, onEdit }: { entry: MaterialEntry; lang: 'de' | 'en'; onEdit: () => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const m = entry.material
  const name = localName(m, lang)
  const lines = entry.stated || entry.open || open
  const wood = gradeApplies(m)
  return (
    <div className="border-b border-chrome-border py-1" data-testid={`material-row-${m.id}`} data-open={entry.open || undefined} data-used={entry.used || undefined}>
      <div className="flex min-h-7 items-center gap-2 px-1 text-xs">
        <div className="h-3.5 w-3.5 shrink-0 rounded-sm border border-chrome-divider" style={{ background: m.color }} />
        <span className="min-w-0 truncate text-chrome-text">{name}</span>
        {entry.custom && <span className="shrink-0 rounded bg-chrome-surface px-1 text-[11px] text-chrome-secondary">{t('materials.own')}</span>}
        <span className="shrink-0 text-chrome-muted">{t(`materials.category.${m.category}`)}</span>
        <span className="shrink-0 whitespace-nowrap font-mono text-chrome-hint" data-testid="material-thicknesses-shown">{thicknessList(m.defaultThickness, lang)} mm</span>
        <span className="flex-1" />
        {!lines && (
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)} title={t('materials.supplyTitle')} data-testid="material-supply">
            {wood ? t('materials.supply') : t('materials.supplyOnly')}
          </Button>
        )}
        {entry.custom && <>
          <Button variant="ghost" size="sm" onClick={onEdit}>{t('materials.edit')}</Button>
          <Button variant="danger" size="sm" onClick={() => askRemoval('material', m.id, name)}>{t('materials.delete')}</Button>
        </>}
      </div>
      {lines && <>
        {/* its grade first when open: what leaves parts unchecked leads (decision 0154) */}
        {entry.open && <MaterialGradeFields material={m} />}
        {/* how it is bought: sheets, bars, pieces, m², a supplier's cut (decision 0134) */}
        <StockFormFields material={m} />
        {/* its grade: a strength class with its source, or unknown (decision 0154) */}
        {!entry.open && <MaterialGradeFields material={m} />}
      </>}
    </div>
  )
}
