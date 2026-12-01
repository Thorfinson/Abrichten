import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { CommitInput } from '../ui/CommitInput'
import { FIELD_CLASS, LABEL_CLASS, CHECK_CLASS, segmentClass } from '../ui/Dialog'
import { numberFieldValue } from '../../utils/units'
import { barSummary, resolvedWorkshop, sheetSummary, workshopNumberOk, type WorkshopNumber } from '../../utils/workshopSettings'
import type { WorkshopSettings } from '../../types/furniture'
import { WorkshopTolerancesLine } from './WorkshopTolerancesLine'

/*
 * The workshop's settings (decision 0265, utils/workshopSettings): one set, kept in the project. Each half is edited
 * where its plan is read (decision 0383): the sheet — size, kerf, rotation, grain — in the sheet layout, the bars —
 * length, kerf, trim — in the bar plan (WorkshopSettingsFields). Every other output that lays out sheets or bars shows
 * them in one line, each half with the way to its place (WorkshopSettingsLine). They change in the design and the
 * manufacturing workspace, and are read only in the assembly workspace (decision 0320).
 *
 * How exactly the workshop holds a size is no setting of this set (Project.tolerances, decision 0226) and is edited with
 * the key dimensions. Both editors state it in one line with the way there (WorkshopTolerancesLine, decision 0395).
 */

const SHEET_PRESETS = [
  { label: 'standard', w: 2800, h: 2070 },
  { label: 'euro', w: 2440, h: 1220 },
  { label: 'small', w: 1220, h: 610 }
] as const

/** The project's settings and the one action that changes them; refused (and greyed) where they are read only */
function useWorkshopSettings(): { settings: WorkshopSettings | undefined; set: (patch: Partial<WorkshopSettings>) => void; locked: boolean } {
  const settings = useProjectStore((s) => s.project.workshopSettings)
  // the lock's answer for this one field (store/designLock.ts): read only in the assembly workspace, changed in the
  // manufacturing workspace too, where a change after a release makes the outputs a draft again (decision 0320)
  const locked = useDesignLocked('workshopSettings')
  const set = (patch: Partial<WorkshopSettings>): void => {
    if (locked) return
    useProjectStore.getState().setWorkshopSettings({ ...useProjectStore.getState().project.workshopSettings, ...patch })
  }
  return { settings, set, locked }
}

/**
 * The editor of one half of the settings, in the output that is laid out by it: the sheet (size, kerf, rotation, grain)
 * in the sheet layout, the bars (length, kerf, trim at each end) in the bar plan. `rotationDisablesGrain`: of the sheet,
 * the grain's choice means nothing while every part may turn.
 */
export function WorkshopSettingsFields({ show, rotationDisablesGrain = false }: { show: 'sheet' | 'bars'; rotationDisablesGrain?: boolean }) {
  const { t } = useTranslation()
  const { settings, set, locked } = useWorkshopSettings()
  const { readOnly } = useDesignHint()
  const r = resolvedWorkshop(settings)
  const lockTitle = locked ? readOnly : undefined

  // a typed value is taken on Enter or when the field is left; one that is no number or out of bounds is not taken, and
  // the field shows the size that holds again (never a silent 0)
  const numberField = (key: WorkshopNumber, label: string, width = 'w-24') => (
    <label title={lockTitle}>
      <span className={LABEL_CLASS}>{label}</span>
      <CommitInput type="number" min={0} value={r[key]} disabled={locked} data-testid={`workshop-${key}`}
        onCommit={(text) => { const v = numberFieldValue(text); if (workshopNumberOk(key, v)) set({ [key]: v }) }}
        className={`${FIELD_CLASS} ${width} text-right`} />
    </label>
  )
  const isPreset = SHEET_PRESETS.some((p) => p.w === r.sheetWidthMm && p.h === r.sheetHeightMm)

  return (
    <section className="flex shrink-0 flex-wrap items-end gap-x-4 gap-y-2 border-b border-chrome-border px-4 py-3" aria-label={t('workshop.title')} data-testid="workshop-settings">
      {show === 'sheet' && <fieldset className="flex flex-wrap items-end gap-x-4 gap-y-2" disabled={locked}>
        <legend className="sr-only">{t('workshop.sheet')}</legend>
        <div>
          <span className={LABEL_CLASS}>{t('dlg.sheetPreset')}</span>
          <div className="flex gap-1">
            {SHEET_PRESETS.map((p) => (
              <button key={p.label} type="button" aria-pressed={r.sheetWidthMm === p.w && r.sheetHeightMm === p.h} title={lockTitle}
                onClick={() => set({ sheetWidthMm: p.w, sheetHeightMm: p.h })} className={segmentClass(r.sheetWidthMm === p.w && r.sheetHeightMm === p.h)}>
                {t(`nesting.presets.${p.label}`)}
              </button>
            ))}
            {!isPreset && <span className={segmentClass(true)} aria-current="true">{t('nesting.presets.custom')}</span>}
          </div>
        </div>
        {numberField('sheetWidthMm', t('nesting.sheetWidth'))}
        {numberField('sheetHeightMm', t('nesting.sheetHeight'))}
        {numberField('sheetKerfMm', t('workshop.kerf'), 'w-16')}
        <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-xs text-chrome-secondary" title={lockTitle ?? t('nesting.allowRotationTitle')}>
          <input type="checkbox" checked={r.allowRotation} onChange={(e) => set({ allowRotation: e.target.checked })} className={CHECK_CLASS} />
          {t('nesting.allowRotation')}
        </label>
        <div title={lockTitle ?? t('nesting.sheetGrainTitle')}>
          {/* label and select side by side, so the options' words do not become part of the label */}
          <label htmlFor="nesting-sheet-grain" className={LABEL_CLASS}>{t('nesting.sheetGrain')}</label>
          <select id="nesting-sheet-grain" value={r.sheetGrain} onChange={(e) => set({ sheetGrain: e.target.value as 'width' | 'height' })} className={FIELD_CLASS}
            disabled={locked || rotationDisablesGrain}>
            <option value="width">{t('nesting.sheetGrainWidth')}</option>
            <option value="height">{t('nesting.sheetGrainHeight')}</option>
          </select>
        </div>
      </fieldset>}
      {show === 'bars' && <fieldset className="flex flex-wrap items-end gap-x-4 gap-y-2" disabled={locked}>
        <legend className="sr-only">{t('workshop.bars')}</legend>
        {numberField('barStockMm', t('workshop.barStock'))}
        {numberField('barKerfMm', t('workshop.kerf'), 'w-16')}
        {numberField('barTrimMm', t('workshop.barTrim'), 'w-16')}
      </fieldset>}
      <p className="basis-full text-meta text-chrome-muted" data-testid="workshop-saved">{locked ? readOnly : t(show === 'sheet' ? 'workshop.savedSheet' : 'workshop.savedBars')}</p>
      {/* the workshop's tolerances, looked for here: stated in one line, changed with the key dimensions (decision 0395) */}
      <WorkshopTolerancesLine className="basis-full" onLeave={() => (show === 'sheet' ? useUIStore.getState().setShowNestingPanel(false) : useUIStore.getState().setShowBarPlanPanel(false))} />
    </section>
  )
}

/**
 * The settings in one line, read only, where an output lays out sheets or bars by them: "Platte 2800 × 2070 mm ·
 * Schnittfuge 3 mm — ändern · Stange 4000 mm · … — ändern". Each half has its own "ändern", which closes this panel and
 * opens the place that half is edited in: the sheet layout for the sheet, the bar plan for the bars (decision 0383).
 * `show`: the sheet, the bars or both.
 */
export function WorkshopSettingsLine({ show = 'all', onLeave, className = '' }: { show?: 'all' | 'sheet' | 'bars'; onLeave: () => void; className?: string }) {
  const { t, i18n } = useTranslation()
  const settings = useProjectStore((s) => s.project.workshopSettings)
  const ui = useUIStore.getState
  const halves = [
    ...(show !== 'bars' ? [{ id: 'sheet', what: t('workshop.sheet'), text: sheetSummary(settings, t, i18n.language), title: t('workshop.changeSheetTitle'), testId: 'workshop-change', open: () => ui().setShowNestingPanel(true) }] : []),
    ...(show !== 'sheet' ? [{ id: 'bars', what: t('workshop.bars'), text: barSummary(settings, t, i18n.language), title: t('workshop.changeBarsTitle'), testId: 'workshop-change-bars', open: () => ui().setShowBarPlanPanel(true) }] : [])
  ]
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 text-xs text-chrome-secondary ${className}`} data-testid="workshop-line">
      <span className="text-chrome-muted">{t('workshop.summaryLabel')}:</span>
      {halves.map((h) => (
        <span key={h.id} className="flex flex-wrap items-baseline" data-testid={`workshop-line-${h.id}`}>
          <span className="font-mono tabular-nums text-chrome-text">{h.text}</span>
          {/* the two "change" are told apart by what they change, for a screen reader and for speech */}
          <button type="button" title={h.title} aria-label={`${t('workshop.change')}: ${h.what}`} data-testid={h.testId}
            onClick={() => { onLeave(); h.open() }}
            className="rounded px-1.5 py-0.5 text-xs font-medium text-info underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-action">
            — {t('workshop.change')}
          </button>
        </span>
      ))}
    </p>
  )
}
