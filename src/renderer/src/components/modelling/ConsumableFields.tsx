import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { CONSUMABLE_BOUNDS, CONSUMABLE_GUIDE, consumableRates } from '../../utils/consumables'
import { numberFieldValue, formatPlain } from '../../utils/units'
import type { ConsumableSettings } from '../../types/furniture'

const KEYS = Object.keys(CONSUMABLE_GUIDE) as (keyof ConsumableSettings)[]

/**
 * How the order list estimates the consumables (decision 0155): glue per m², a finish per m² and coat and its coats, a
 * bead per m, screws and nails per box — a field left empty takes the guide value, which the list then says. Stored in
 * the project (Project.consumables). In the assembly workspace only shown.
 */
export function ConsumableFields() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const consumables = useProjectStore((s) => s.project.consumables)
  const setConsumables = useProjectStore((s) => s.setConsumables)
  const locked = useDesignLocked()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const { rates, guide } = consumableRates({ consumables })
  const summary = KEYS.map((k) => `${t(`modelling.consumable.field.${k}`)} ${formatPlain(rates[k], lang, { digits: 3 })}${guide[k] ? '*' : ''}`).join(' · ')
  const start = (): void => { setRows(Object.fromEntries(KEYS.map((k) => [k, consumables?.[k] === undefined ? '' : String(consumables[k])]))); setError(''); setOpen(true) }
  const save = (): void => {
    const out: ConsumableSettings = {}
    for (const k of KEYS) {
      const text = rows[k]?.trim() ?? ''
      if (!text) continue
      const n = numberFieldValue(text)
      const [lo, hi] = CONSUMABLE_BOUNDS[k]
      if (n === null || n < lo || n > hi) { setError(t('modelling.consumable.bad', { field: t(`modelling.consumable.field.${k}`), lo, hi })); return }
      out[k] = n
    }
    setConsumables(Object.keys(out).length ? out : null)
    setOpen(false)
  }
  return (
    <div className="rounded border border-chrome-border bg-chrome-deep/60 p-3 text-[11px] text-chrome-muted" data-testid="consumable-fields">
      {!open ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-chrome-secondary">{t('modelling.consumable.title')}:</span>
          <span data-testid="consumable-summary">{summary}</span>
          {KEYS.some((k) => guide[k]) && <span>(* {t('modelling.consumable.guide')})</span>}
          {!locked && <Button variant="ghost" size="sm" onClick={start} data-testid="consumable-edit">{t('modelling.consumable.edit')}</Button>}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          {KEYS.map((k) => (
            <label key={k} className="flex flex-col">
              <span className={LABEL_CLASS}>{t(`modelling.consumable.field.${k}`)}</span>
              <input type="number" min={0} value={rows[k] ?? ''} onChange={(e) => setRows((r) => ({ ...r, [k]: e.target.value }))} placeholder={String(CONSUMABLE_GUIDE[k])}
                aria-label={t(`modelling.consumable.field.${k}`)} className={`${FIELD_CLASS} w-20 text-right`} data-testid={`consumable-${k}`} />
            </label>
          ))}
          <Button size="sm" onClick={() => setOpen(false)}>{t('stock.cancel')}</Button>
          <Button size="sm" variant="primary" onClick={save} data-testid="consumable-save">{t('stock.save')}</Button>
          <p className="basis-full text-chrome-hint">{t('modelling.consumable.hint')}</p>
          {error && <p role="alert" className="basis-full text-danger-text">{error}</p>}
        </div>
      )}
    </div>
  )
}
