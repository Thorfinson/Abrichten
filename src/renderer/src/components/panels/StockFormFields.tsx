import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { Button, FIELD_CLASS } from '../ui/Dialog'
import { STOCK_KINDS, type Material, type StockForm, type StockKind } from '../../types/furniture'
import { statesStock, stockFormsOf, MAX_ALLOWANCE_MM, MAX_LENGTH_ALLOWANCE_MM, MAX_STOCK_MM } from '../../utils/stockForms'
import { formatNumber, numberFieldValue } from '../../utils/units'

/** One form as typed */
interface Row { kind: StockKind; length: string; width: string; supplier: string; allowance: string; lengthAllowance: string; oneOff: boolean }
/** A form as the fields show it, in the language's decimals (the parser reads either) */
const rowOf = (f: StockForm, lang: string): Row => {
  const n = (v: number | undefined): string => (v ? formatNumber(v, 'mm', lang) : '')
  return { kind: f.kind, length: n(f.lengthMm), width: n(f.widthMm), supplier: f.supplier ?? '', allowance: n(f.allowanceMm), lengthAllowance: n(f.lengthAllowanceMm), oneOff: !!f.oneOff }
}

/**
 * How a material is bought (decision 0134), for catalogue and project materials alike, stored in the project
 * (Project.materialStock): sheets of a size, bars of a length, by the piece, by the m², cut by a supplier. Without one
 * the material is bought as its category says. A size left empty takes the panel's. Bars may be bought rough: a
 * planing allowance on the section and an allowance in length per piece (decision 0202). A form may say that the
 * material cannot be bought again (one-off, decision 0204).
 */
// design-lock-ok: shown only inside MaterialsPanel, which the assembly workspace leaves out
export function StockFormFields({ material }: { material: Material }) {
  const { t, i18n } = useTranslation()
  const stock = useProjectStore((s) => s.project.materialStock)
  const setMaterialStock = useProjectStore((s) => s.setMaterialStock)
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const stated = statesStock(material.id, stock)
  const forms = stockFormsOf(material.id, material, stock)

  // sizes in the language's decimals ("2,5 mm")
  const mm = (v: number): string => formatNumber(v, 'mm', i18n.language)
  const words = (f: StockForm): string => [
    t(`stock.kind.${f.kind}`),
    f.kind === 'sheet' && (f.lengthMm || f.widthMm) ? `${f.lengthMm ? mm(f.lengthMm) : '…'} × ${f.widthMm ? mm(f.widthMm) : '…'} mm` : '',
    f.kind === 'bar' && f.lengthMm ? `${mm(f.lengthMm)} mm` : '',
    f.allowanceMm ? t('stock.allowanceShort', { mm: mm(f.allowanceMm) }) : '',
    f.kind === 'bar' && f.lengthAllowanceMm ? t('stock.lengthAllowanceShort', { mm: mm(f.lengthAllowanceMm) }) : '',
    f.kind === 'sheet' && f.lengthAllowanceMm ? t('stock.trimShort', { mm: mm(f.lengthAllowanceMm) }) : '',
    f.supplier ?? '',
    f.oneOff ? `(${t('stock.oneOff')})` : ''
  ].filter(Boolean).join(' ')

  const start = (): void => { setRows(forms.map((f) => rowOf(f, i18n.language))); setError(''); setOpen(true) }
  const set = (i: number, patch: Partial<Row>): void => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const save = (): void => {
    const out: StockForm[] = []
    for (const r of rows) {
      const size = (s: string, max = MAX_STOCK_MM): number | undefined | null => {
        if (s.trim() === '') return undefined
        const n = numberFieldValue(s)
        return n !== null && n > 0 && n <= max ? n : null
      }
      const length = size(r.length), width = size(r.width)
      if (length === null || width === null) { setError(t('stock.badSize', { max: MAX_STOCK_MM })); return }
      // a bar bought rough (decision 0202), a glued sheet planed to thickness (decision 0205)
      const rough = r.kind === 'bar' || r.kind === 'sheet'
      const allowance = rough ? size(r.allowance, MAX_ALLOWANCE_MM) : undefined
      const lengthAllowance = rough ? size(r.lengthAllowance, MAX_LENGTH_ALLOWANCE_MM) : undefined
      if (allowance === null || lengthAllowance === null) { setError(t('stock.badAllowance', { max: MAX_ALLOWANCE_MM, maxLength: MAX_LENGTH_ALLOWANCE_MM })); return }
      out.push({ kind: r.kind, ...(length !== undefined && (r.kind === 'sheet' || r.kind === 'bar') ? { lengthMm: length } : {}),
        ...(width !== undefined && r.kind === 'sheet' ? { widthMm: width } : {}),
        ...(allowance !== undefined ? { allowanceMm: allowance } : {}), ...(lengthAllowance !== undefined ? { lengthAllowanceMm: lengthAllowance } : {}),
        ...(r.supplier.trim() ? { supplier: r.supplier.trim() } : {}), ...(r.oneOff ? { oneOff: true } : {}) })
    }
    setMaterialStock(material.id, out)
    setOpen(false)
  }

  return (
    <div className="pl-6 text-[11px] text-chrome-muted" data-testid={`stock-${material.id}`}>
      {!open ? (
        <div className="flex items-center gap-2">
          <span data-testid="stock-summary">{t(stated ? 'stock.stated' : 'stock.byCategory', { forms: forms.map(words).join('; ') })}</span>
          <Button variant="ghost" size="sm" onClick={start} data-testid="stock-edit">{t('stock.edit')}</Button>
        </div>
      ) : (
        <div className="my-1 flex flex-col gap-1 rounded border border-chrome-border p-2" data-testid="stock-form">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1">
              <select value={r.kind} onChange={(e) => set(i, { kind: e.target.value as StockKind })} className={FIELD_CLASS} aria-label={t('stock.kindOf', { n: i + 1 })}>
                {STOCK_KINDS.map((k) => <option key={k} value={k}>{t(`stock.kind.${k}`)}</option>)}
              </select>
              {(r.kind === 'sheet' || r.kind === 'bar') && (
                <input value={r.length} onChange={(e) => set(i, { length: e.target.value })} className={`${FIELD_CLASS} w-20 text-right`} inputMode="decimal"
                  placeholder={t('stock.panelSize')} aria-label={t(r.kind === 'sheet' ? 'stock.sheetLength' : 'stock.barLength', { n: i + 1 })} />
              )}
              {r.kind === 'sheet' && (
                <input value={r.width} onChange={(e) => set(i, { width: e.target.value })} className={`${FIELD_CLASS} w-20 text-right`} inputMode="decimal"
                  placeholder={t('stock.panelSize')} aria-label={t('stock.sheetWidth', { n: i + 1 })} />
              )}
              {(r.kind === 'bar' || r.kind === 'sheet') && (
                <>
                  <input value={r.allowance} onChange={(e) => set(i, { allowance: e.target.value })} className={`${FIELD_CLASS} w-20 text-right`} inputMode="decimal"
                    placeholder={t('stock.allowance')} title={t(r.kind === 'bar' ? 'stock.allowanceTitle' : 'stock.sheetAllowanceTitle')} aria-label={t('stock.allowanceOf', { n: i + 1 })} />
                  <input value={r.lengthAllowance} onChange={(e) => set(i, { lengthAllowance: e.target.value })} className={`${FIELD_CLASS} w-20 text-right`} inputMode="decimal"
                    placeholder={t(r.kind === 'bar' ? 'stock.lengthAllowance' : 'stock.trim')} title={t(r.kind === 'bar' ? 'stock.lengthAllowanceTitle' : 'stock.trimTitle')}
                    aria-label={t(r.kind === 'bar' ? 'stock.lengthAllowanceOf' : 'stock.trimOf', { n: i + 1 })} />
                </>
              )}
              <input value={r.supplier} onChange={(e) => set(i, { supplier: e.target.value })} className={`${FIELD_CLASS} w-32`}
                placeholder={t('stock.supplier')} aria-label={t('stock.supplierOf', { n: i + 1 })} />
              <label className="flex items-center gap-1" title={t('stock.oneOffTitle')}>
                <input type="checkbox" checked={r.oneOff} onChange={(e) => set(i, { oneOff: e.target.checked })} aria-label={t('stock.oneOffOf', { n: i + 1 })} />
                {t('stock.oneOff')}
              </label>
              <Button variant="ghost" size="sm" onClick={() => setRows((x) => x.filter((_, k) => k !== i))} aria-label={t('stock.remove', { n: i + 1 })}>×</Button>
            </div>
          ))}
          <p className="text-chrome-hint">{t('stock.hint')}</p>
          {error && <p role="alert" className="text-danger">{error}</p>}
          <div className="flex gap-1">
            <Button size="sm" onClick={() => setRows((x) => [...x, { kind: 'sheet', length: '', width: '', supplier: '', allowance: '', lengthAllowance: '', oneOff: false }])} data-testid="stock-add">+ {t('stock.add')}</Button>
            <Button size="sm" onClick={() => { setMaterialStock(material.id, undefined); setOpen(false) }} data-testid="stock-reset">{t('stock.reset')}</Button>
            <span className="flex-1" />
            <Button size="sm" onClick={() => setOpen(false)}>{t('stock.cancel')}</Button>
            <Button size="sm" variant="primary" onClick={save} data-testid="stock-save">{t('stock.save')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
