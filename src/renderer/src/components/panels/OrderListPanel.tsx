import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { useNumberField } from '../../hooks/useNumberField'
import { orderLineCells, orderList, orderNotes, orderSections, DEFAULT_ORDER_SETTINGS } from '../../utils/orderList'
import { printHtml } from '../../utils/printHtml'
import { exportFile } from '../../services/exportFile'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { orderListCsv, orderListFileName, orderListPrintHtml, orderText, type OrderContext, type OrderFields } from '../../utils/orderListDocument'
import { ConsumableFields } from '../modelling/ConsumableFields'
import { StockOnHandFields } from './StockOnHandFields'
import { usePartNotes } from '../../design/DesignMarks'
import { STATE_CLASSES } from '../../utils/stateColors'

const NUM = `${TD_CLASS} text-right font-mono tabular-nums`
/** A line's state in the one palette of states (utils/stateColors): open is a warning, unknown is unknown, an estimate is not checked */
const STATE_CLASS = { ready: STATE_CLASSES.ok.text, open: STATE_CLASSES.warning.text, unknown: STATE_CLASSES.unknown.text, estimate: STATE_CLASSES.notChecked.text } as const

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
  // what the optional design module says about the parts: a line whose part has an entry not OK yet is not ready (decision 0204)
  const partNotes = usePartNotes()
  const list = useMemo(() => (show && fieldsOk ? orderList(project, {
    ...DEFAULT_ORDER_SETTINGS, sheetWidthMm: sheetW.value!, sheetHeightMm: sheetH.value!, kerfMm: kerf.value!,
    bars: { ...DEFAULT_ORDER_SETTINGS.bars, stockMm: bar.value! }, groupBy
  }, lang, partNotes ?? undefined) : null), [show, fieldsOk, project, sheetW.value, sheetH.value, kerf.value, bar.value, lang, groupBy, partNotes])
  // draft or released for cutting (decision 0080): on the screen, the print and the CSV
  const release = useReleaseMark(show)

  if (!show) return null

  // the words, the CSV and the print: one builder for the window and a script (utils/orderListDocument)
  const text = orderText(t, lang)
  const money = text.money
  const fields: OrderFields = { sheetW: sheetW.text, sheetH: sheetH.text, kerf: kerf.text, bar: bar.text }
  const ctx = (): OrderContext => ({ t, lang, release, csvDelimiter: getCsvDelimiter() })

  const handleCsv = (): void => {
    if (!list) return
    void exportFile(orderListCsv(list, fields, ctx()), orderListFileName(project, 'csv', { t, release }), 'text/csv')
  }
  const handlePrint = (): void => {
    if (!list) return
    printHtml(orderListPrintHtml(project, list, fields, ctx()))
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
        {/* how the consumables are estimated (decision 0155): guide values unless the project states its own */}
        <ConsumableFields />
        {/* what of the materials is on hand, set against the need (decision 0203) */}
        {list && <StockOnHandFields lines={list.lines} text={text} />}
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
                  <th className={TH_CLASS}>{t('order.col.state')}</th>
                </tr>
              </thead>
              {orderSections(list, text).map(({ id, title, lines }) => {
                return (
                  <tbody key={id} data-testid={`order-section-${id}`}>
                    <tr className="bg-chrome-surface/60"><th colSpan={7} scope="rowgroup" className="border-b border-chrome-border px-2 py-1 text-left font-semibold">{title}</th></tr>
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
                          <td className={`${TD_CLASS} ${l.state ? STATE_CLASS[l.state.state] : ''}`} data-testid="order-state" data-state={l.state?.state}>{c.state}</td>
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
