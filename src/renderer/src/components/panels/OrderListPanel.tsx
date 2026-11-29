import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { useNumberField } from '../../hooks/useNumberField'
import { orderCsvRows, orderLineCells, orderList, orderNotes, orderPrintParts, orderSections, DEFAULT_ORDER_SETTINGS, ORDER_GROUPS, type OrderGroup, type OrderText } from '../../utils/orderList'
import { PART_ORIGINS, type PartOrigin } from '../../types/furniture'
import { csvCell, escapeHtml } from '../../utils/textSafety'
import { printHtml } from '../../utils/printHtml'
import { exportFile } from '../../services/exportFile'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import type { FastenerRow } from '../../utils/usage'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { markCsv, markFileName, withReleaseMark } from '../../utils/releaseText'

const NUM = `${TD_CLASS} text-right font-mono tabular-nums`

/**
 * The order list (spec 04, utils/orderList): hardware grouped by article number with its accessories, the sheets
 * and bars of the sheet layout and the bar plan, fasteners and parts bought ready, each with unit, quantity and
 * price where the app has one ("no price" otherwise). The sheet size and the stock bar length are typed here, as
 * in the sheet layout and the cut list. Print and CSV come from the same cells. A reading panel: open in both
 * workspaces, it changes nothing.
 */
export function OrderListPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const show = useUIStore((s) => s.showOrderListPanel)
  const setShow = useUIStore((s) => s.setShowOrderListPanel)
  const project = useProjectStore((s) => s.project)
  const sheetW = useNumberField(DEFAULT_ORDER_SETTINGS.sheetWidthMm)
  const sheetH = useNumberField(DEFAULT_ORDER_SETTINGS.sheetHeightMm)
  const kerf = useNumberField(DEFAULT_ORDER_SETTINGS.kerfMm)
  const bar = useNumberField(DEFAULT_ORDER_SETTINGS.bars.stockMm)

  // an empty or zero field lays out nothing (and says so), never a silent default
  const fieldsOk = (sheetW.value ?? 0) > 0 && (sheetH.value ?? 0) > 0 && kerf.value !== null && kerf.value >= 0 && (bar.value ?? 0) > 0
  // the headings: what the lines are, or where the parts come from (decision 0135)
  const [groupBy, setGroupBy] = useState<'kind' | 'origin'>('kind')
  const list = useMemo(() => (show && fieldsOk ? orderList(project, {
    ...DEFAULT_ORDER_SETTINGS, sheetWidthMm: sheetW.value!, sheetHeightMm: sheetH.value!, kerfMm: kerf.value!,
    bars: { ...DEFAULT_ORDER_SETTINGS.bars, stockMm: bar.value! }, groupBy
  }, lang) : null), [show, fieldsOk, project, sheetW.value, sheetH.value, kerf.value, bar.value, lang, groupBy])
  // draft or released for cutting (decision 0080): on the screen, the print and the CSV
  const release = useReleaseMark(show)

  if (!show) return null

  const cur = t('cost.currency')
  const money = (v: number): string => `${cur}${v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const mm = (v: number): string => v.toLocaleString(lang, { maximumFractionDigits: 1, useGrouping: false })
  const fastener = (f: FastenerRow): string => [
    t(`joints.f_${f.type}`), f.headType ? t(`montage.head_${f.headType}`) : '', `${mm(f.diameter)} × ${mm(f.length)}`, f.material ? t(`cutting.fmat_${f.material}`) : ''
  ].filter(Boolean).join(' ')
  const text: OrderText = {
    group: Object.fromEntries(ORDER_GROUPS.map((g) => [g, t(`order.group.${g}`)])) as Record<OrderGroup, string>,
    unit: (u) => u.kind === 'piece' ? t('order.unit.piece')
      : u.kind === 'sheet' ? t('order.unit.sheet', { w: mm(u.widthMm), h: mm(u.heightMm), t: mm(u.thicknessMm) })
        : u.kind === 'area' ? t('order.unit.area', { t: mm(u.thicknessMm) })
          : u.kind === 'cut' ? t('order.unit.cut', { l: mm(u.lengthMm), w: mm(u.widthMm), t: mm(u.thicknessMm) })
            : t('order.unit.bar', { l: mm(u.lengthMm), w: mm(u.widthMm), t: mm(u.thicknessMm) }),
    // where the parts come from (decision 0135), a supplier's cut order, stock on hand
    origin: Object.fromEntries(PART_ORIGINS.map((o) => [o, t(`origin.${o}`)])) as Record<PartOrigin, string>,
    supplier: (name) => t('order.supplier', { name }),
    supplierNone: t('order.supplierNone'),
    fromStock: t('order.fromStock'),
    money,
    noPrice: t('cost.noPrice'),
    missing: t('cost.hardwareMissing'),
    guide: t('dlg.guidePrice'),
    forItems: (names) => t('order.forItems', { names }),
    alsoNames: (names) => t('order.alsoNames', { names }),
    notCounted: (n) => t('order.notCounted', { count: n }),
    rounded: (exact) => t('order.rounded', { exact: exact.toLocaleString(lang) }),
    fastener,
    notes: {
      noPrice: t('order.note.noPrice'), missing: t('order.note.missing'), mixedPrice: t('order.note.mixedPrice'), guidePrice: t('dlg.guidePriceNote'),
      sheetPrice: t('order.note.sheetPrice'), barNoPrice: t('order.note.barNoPrice'), unplaced: t('order.note.unplaced'), tooLong: t('order.note.tooLong'),
      rounded: t('order.note.rounded'), notListed: t('order.note.notListed'),
      supplierCut: t('order.note.supplierCut'), survey: t('order.note.survey'), stock: t('order.note.stock'), areaPrice: t('order.note.areaPrice')
    }
  }
  const settingsLine = t('order.settingsLine', { w: sheetW.text, h: sheetH.text, kerf: kerf.text, bar: bar.text })

  const handleCsv = (): void => {
    if (!list) return
    const rows = orderCsvRows(list, text, {
      group: t('order.col.group'), articleNo: t('hardware.articleNo'), name: t('hardware.name'), qty: t('order.col.qty'),
      unit: t('order.col.unit'), unitPrice: t('order.col.unitPrice'), total: t('cost.total')
    }, t('order.totalKnown'))
    const sep = getCsvDelimiter()
    const csv = markCsv([...rows, [settingsLine]].map((r) => r.map(csvCell).join(sep)).join('\n'), release)
    void exportFile(csv, markFileName(`${project.name}_order.csv`, release, t), 'text/csv')
  }
  const handlePrint = (): void => {
    if (!list) return
    const { body, notes } = orderPrintParts(list, text)
    printHtml(withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(project.name)} - ${escapeHtml(t('order.title'))}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f0f0}td.r{text-align:right;white-space:nowrap}tr.g td{font-weight:bold;background:#f7f7f7}tfoot td{font-weight:bold;background:#e8f0fe}p{color:#666;font-size:10px}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(project.name)} — ${escapeHtml(t('order.title'))}</h1><p>${escapeHtml(settingsLine)}</p>
<table><thead><tr><th>${escapeHtml(t('hardware.articleNo'))}</th><th>${escapeHtml(t('hardware.name'))}</th><th>${escapeHtml(t('order.col.qty'))}</th>
<th>${escapeHtml(t('order.col.unit'))}</th><th>${escapeHtml(t('order.col.unitPrice'))}</th><th>${escapeHtml(t('cost.total'))}</th></tr></thead>
<tbody>${body}</tbody><tfoot><tr><td colspan="5">${escapeHtml(t('order.totalKnown'))}</td><td>${escapeHtml(money(list.total))}</td></tr></tfoot></table>${notes}</body></html>`, release))
  }

  const field = (label: string, f: typeof sheetW, unit: string) => (
    <label>
      <span className={LABEL_CLASS}>{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" min={0} value={f.text} onChange={f.onChange} aria-invalid={f.value === null || undefined} className={`${FIELD_CLASS} w-20 text-right`} />
        <span className="text-xs text-chrome-hint">{unit}</span>
      </span>
    </label>
  )

  return (
    <Dialog
      title={t('order.title')}
      titleId="order-list-title"
      onClose={() => setShow(false)}
      className="w-[900px]"
      footer={<>
        <div className="mr-auto flex items-baseline gap-3">
          <span className="text-sm font-semibold text-chrome-secondary">{t('order.totalKnown')}</span>
          <span className="font-mono text-lg font-bold tabular-nums" data-testid="order-total">{list ? money(list.total) : '—'}</span>
        </div>
        <Button onClick={handleCsv} disabled={!list || list.lines.length === 0}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!list || list.lines.length === 0}>{lang === 'de' ? 'PDF drucken' : 'Print PDF'}</Button>
        <Button onClick={() => setShow(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} className="-mx-4 -mt-4 mb-4" />
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-4 rounded border border-chrome-border bg-chrome-deep/60 p-3">
          {field(t('nesting.sheetWidth'), sheetW, 'mm')}
          {field(t('nesting.sheetHeight'), sheetH, 'mm')}
          {field(t('nesting.sawKerf'), kerf, 'mm')}
          {field(t('order.barLength'), bar, 'mm')}
          <label>
            <span className={LABEL_CLASS}>{t('order.groupBy')}</span>
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'kind' | 'origin')} className={FIELD_CLASS} data-testid="order-group-by">
              <option value="kind">{t('order.groupByKind')}</option>
              <option value="origin">{t('order.groupByOrigin')}</option>
            </select>
          </label>
          <p className="basis-full text-[11px] text-chrome-muted">{t('order.settingsHint')}</p>
        </div>
        {!list ? <p className="text-xs text-danger-text">{t('nesting.fieldEmpty')}</p>
          : list.lines.length === 0 ? <p className="text-xs italic text-chrome-hint">{t('order.empty')}</p> : (
            <table className="w-full border-collapse text-xs" data-testid="order-table">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{t('hardware.articleNo')}</th>
                  <th className={TH_CLASS}>{t('hardware.name')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('order.col.qty')}</th>
                  <th className={TH_CLASS}>{t('order.col.unit')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('order.col.unitPrice')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cost.total')}</th>
                </tr>
              </thead>
              {orderSections(list, text).map(({ id, title, lines }) => {
                return (
                  <tbody key={id} data-testid={`order-section-${id}`}>
                    <tr className="bg-chrome-surface/60"><th colSpan={6} scope="rowgroup" className="border-b border-chrome-border px-2 py-1 text-left font-semibold">{title}</th></tr>
                    {lines.map((l) => {
                      const c = orderLineCells(l, text)
                      return (
                        <tr key={l.key} className="hover:bg-chrome-surface/40" data-testid={`order-line-${l.group}`}>
                          <td className={`${TD_CLASS} font-mono`}>{c.articleNo || '—'}</td>
                          <td className={TD_CLASS}>{c.name}</td>
                          <td className={NUM}>{c.qty}</td>
                          <td className={TD_CLASS}>{c.unit}</td>
                          <td className={`${NUM} ${l.unitPrice === undefined ? 'italic text-danger-text' : ''}`}>{c.unitPrice}</td>
                          <td className={`${NUM} ${l.total === undefined ? 'italic text-danger-text' : ''}`}>{c.total}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                )
              })}
            </table>
          )}
        {list && (
          <div className="space-y-1 text-[11px] text-chrome-muted" data-testid="order-notes">
            {orderNotes(list, text).map((n, i) => <p key={i}>{n}</p>)}
          </div>
        )}
      </div>
    </Dialog>
  )
}
