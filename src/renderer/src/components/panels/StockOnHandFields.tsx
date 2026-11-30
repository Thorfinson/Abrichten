import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { numberFieldValue, formatQuantity } from '../../utils/units'
import { getMaterialById } from '../../data/materials'
import { MAX_ON_HAND, stockKey, type StockId } from '../../utils/stockForms'
import type { OrderLine, OrderText } from '../../utils/orderList'
import type { StockOnHand } from '../../types/furniture'
import { localName } from '../../utils/localName'

/**
 * What of the materials is on hand, as quantities (Project.stockOnHand, decision 0203): one field per kind of sheet,
 * bar or m² the order list has a line for, and one per quantity stated before that no line uses any more (so it can
 * be taken out). The order list sets a quantity against the need and orders the rest. Stored in the project; in the
 * workspaces that read the design only shown.
 */
export function StockOnHandFields({ lines, text }: { lines: OrderLine[]; text: OrderText }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const stated = useProjectStore((s) => s.project.stockOnHand)
  const customMaterials = useProjectStore((s) => s.project.customMaterials)
  const setStockOnHand = useProjectStore((s) => s.setStockOnHand)
  const locked = useDesignLocked()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  // what a quantity can be stated for: the list's sheets, bars and m², then what was stated and has no line now
  const things = new Map<string, { id: StockId; name: string }>()
  for (const l of lines) if (l.stockId && !things.has(stockKey(l.stockId))) things.set(stockKey(l.stockId), { id: l.stockId, name: `${l.name}, ${text.unit(l.unit)}` })
  for (const e of stated ?? []) {
    if (things.has(stockKey(e))) continue
    const m = getMaterialById(e.materialId, customMaterials)
    const size = e.kind === 'bar' ? `${e.widthMm} × ${e.thicknessMm} mm` : `${e.thicknessMm} mm`
    things.set(stockKey(e), { id: e, name: `${m ? localName(m, lang) : e.materialId}, ${size} (${t('order.hand.noLine')})` })
  }
  if (things.size === 0) return null

  const qtyOf = (key: string): number | undefined => stated?.find((e) => stockKey(e) === key)?.qty
  const unit = (id: StockId): string => t(`order.hand.unit.${id.kind}`)
  const summary = [...things].flatMap(([key, x]) => { const q = qtyOf(key); return q === undefined ? [] : [`${x.name}: ${formatQuantity(q, unit(x.id), lang, { digits: 3 })}`] })

  const start = (): void => { setRows(Object.fromEntries([...things.keys()].map((k) => [k, qtyOf(k) === undefined ? '' : String(qtyOf(k))]))); setError(''); setOpen(true) }
  const save = (): void => {
    const out: StockOnHand[] = []
    for (const [key, x] of things) {
      const typed = rows[key]?.trim() ?? ''
      if (!typed) continue
      const n = numberFieldValue(typed)
      if (n === null || n <= 0 || n > MAX_ON_HAND || (x.id.kind !== 'area' && !Number.isInteger(n))) { setError(t('order.hand.bad', { name: x.name })); return }
      out.push({ ...x.id, qty: n })
    }
    setStockOnHand(out.length ? out : null)
    setOpen(false)
  }

  return (
    <div className="rounded border border-chrome-border bg-chrome-deep/60 p-3 text-[11px] text-chrome-muted" data-testid="stock-on-hand">
      {!open ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-chrome-secondary">{t('order.hand.title')}:</span>
          <span data-testid="stock-on-hand-summary">{summary.length ? summary.join(' · ') : t('order.hand.none')}</span>
          {!locked && <Button variant="ghost" size="sm" onClick={start} data-testid="stock-on-hand-edit">{t('order.hand.edit')}</Button>}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          {[...things].map(([key, x]) => (
            <label key={key} className="flex flex-col">
              <span className={LABEL_CLASS}>{x.name}</span>
              <span className="flex items-center gap-1">
                <input value={rows[key] ?? ''} onChange={(e) => setRows((r) => ({ ...r, [key]: e.target.value }))} inputMode="decimal"
                  aria-label={t('order.hand.field', { name: x.name })} className={`${FIELD_CLASS} w-20 text-right`} data-testid={`stock-on-hand-${key}`} />
                <span className="text-chrome-hint">{unit(x.id)}</span>
              </span>
            </label>
          ))}
          <Button size="sm" onClick={() => setOpen(false)}>{t('stock.cancel')}</Button>
          <Button size="sm" variant="primary" onClick={save} data-testid="stock-on-hand-save">{t('stock.save')}</Button>
          <p className="basis-full text-chrome-hint">{t('order.hand.hint')}</p>
          {error && <p role="alert" className="basis-full text-danger-text">{error}</p>}
        </div>
      )}
    </div>
  )
}
