import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS } from '../ui/Dialog'
import { orderLineCells, orderList, orderNotes, orderSections, orderSettingsOf, orderTotalIncomplete, orderTotalText, type OrderLine } from '../../utils/orderList'
import { WorkshopSettingsLine } from './WorkshopSettingsFields'
import { printHtml } from '../../utils/printHtml'
import { exportFile } from '../../services/exportFile'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { orderFieldsOf, orderListCsv, orderListFileName, orderListPrintHtml, orderText, type OrderContext, type OrderFields } from '../../utils/orderListDocument'
import { ConsumableFields } from '../modelling/ConsumableFields'
import { StockOnHandFields } from './StockOnHandFields'
import { useEntryTitle, usePartNotes } from '../../design/DesignMarks'
import { STATE_CLASSES } from '../../utils/stateColors'
import { partNoteChipItems, type ChipItem } from '../../utils/stateChipItems'
import type { PartNotesInput } from '../../utils/partNotes'
import { StateChip } from '../ui/StateChip'

const NUM = `${TD_CLASS} text-right font-mono tabular-nums`
/** A price the list does not have: not known, never a fault and never €0,00 (decision 0267) */
const NO_PRICE = `italic ${STATE_CLASSES.unknown.soft}`

/**
 * A line's state (decision 0204) in the one palette of states: ready in the calm grey, an estimate as not checked; open
 * and unknown as one state chip (decision 0266) — what the line waits for and the design module's entries on its parts,
 * each once, with their titles, in the tooltip and on a click.
 */
function LineState({ line, notes, titleOf }: { line: OrderLine; notes: PartNotesInput | null; titleOf: (id: string) => string | undefined }) {
  const { t } = useTranslation()
  const s = line.state
  if (!s) return null
  if (s.state === 'ready') return <span className={STATE_CLASSES.ok.text}>{t('order.state.ready')}</span>
  if (s.state === 'estimate') return <span className={STATE_CLASSES.notChecked.text}>{t('order.state.estimate')}</span>
  if (s.state === 'unknown') return <StateChip items={[{ text: s.problem ?? '', state: 'unknown' }]} state="unknown" word={t('order.chip.unknown')} heading={t('order.chip.heading')} testId="order-state-chip" />
  const items: ChipItem[] = [
    ...s.why.filter((w) => w !== 'entries').map((w): ChipItem => ({ text: t(`order.state.why.${w}`), state: 'warning' })),
    ...(line.partIds ?? []).flatMap((id) => partNoteChipItems(notes?.notes.get(id), (k) => t(`design.notOk.${k}`)))
  ]
  return <StateChip items={items} state="warning" word={t('cutting.open')} titleOf={titleOf} heading={t('order.chip.heading')} testId="order-state-chip" />
}

/**
 * The order list (spec 04, utils/orderList): hardware grouped by article number with its accessories, the sheets
 * and bars of the sheet layout and the bar plan, fasteners and parts bought ready, each with unit, quantity and
 * price where the app has one ("no price" otherwise). The sheet size, the kerf and the stock bar length are the project's
 * workshop settings (decision 0265), shown in one line and edited in the sheet layout. Print and CSV come from the same
 * cells. A reading panel: open in both workspaces, it changes nothing.
 */
export function OrderListPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const show = useUIStore((s) => s.showOrderListPanel)
  const setShow = useUIStore((s) => s.setShowOrderListPanel)
  const project = useProjectStore((s) => s.project)
  // the headings: what the lines are, or where the parts come from (decision 0135)
  const [groupBy, setGroupBy] = useState<'kind' | 'origin'>('kind')
  // what the optional design module says about the parts: a line whose part has an entry not OK yet is not ready (decision 0204)
  const partNotes = usePartNotes()
  // an entry's title by its id, for the state chips
  const titleOf = useEntryTitle()
  // the consumables and the stock on hand: one line, opened by one "ändern"
  const [more, setMore] = useState(false)
  const consumables = useProjectStore((s) => s.project.consumables)
  const stockOnHand = useProjectStore((s) => s.project.stockOnHand)
  // the sheets and bars as the sheet layout and the bar plan lay them out: the project's workshop settings (decision 0265)
  const list = useMemo(() => (show ? orderList(project, orderSettingsOf(project, groupBy), lang, partNotes ?? undefined) : null), [show, project, lang, groupBy, partNotes])
  // draft or released for cutting (decision 0080): on the screen, the print and the CSV
  const release = useReleaseMark(show)

  if (!show || !list) return null

  // the words, the CSV and the print: one builder for the window and a script (utils/orderListDocument)
  const text = orderText(t, lang)
  const fields: OrderFields = orderFieldsOf(list)
  const incomplete = orderTotalIncomplete(list)
  // the screen leaves out the article number column while no line has one (print and CSV keep it)
  const articleNos = list.lines.some((l) => l.articleNo)
  const ctx = (): OrderContext => ({ t, lang, release, csvDelimiter: getCsvDelimiter() })

  const handleCsv = (): void => {
    if (!list) return
    void exportFile(orderListCsv(list, fields, ctx()), orderListFileName(project, 'csv', { t, release }), 'text/csv')
  }
  const handlePrint = (): void => {
    if (!list) return
    printHtml(orderListPrintHtml(project, list, fields, ctx()))
  }


  return (
    <Dialog
      title={t('order.title')}
      titleId="order-list-title"
      onClose={() => setShow(false)}
      className="w-[900px]"
      footer={<>
        <div className="mr-auto flex items-baseline gap-3">
          <span className="text-sm font-semibold text-chrome-secondary">{t('order.totalKnown')}</span>
          {/* a sum with a line without a price is a lower bound, in the colour of "not known" (decision 0267) */}
          <span className={`font-mono text-lg font-bold tabular-nums ${incomplete ? STATE_CLASSES.unknown.soft : ''}`} data-testid="order-total"
            data-incomplete={incomplete || undefined} title={incomplete ? t('order.note.noPrice') : undefined}>{orderTotalText(list, text)}</span>
        </div>
        <Button onClick={handleCsv} disabled={!list || list.lines.length === 0}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!list || list.lines.length === 0}>{t('cutting.printPdf')}</Button>
        <Button onClick={() => setShow(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} className="-mx-4 -mt-4 mb-4" />
      <div className="space-y-4">
        {/* what the list is made with, in two lines: the workshop settings (decision 0265), and the consumables' rates and the
            stock on hand behind one "ändern" (decisions 0155, 0203) */}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1" title={t('order.settingsHint')}>
            <WorkshopSettingsLine onLeave={() => setShow(false)} className="mr-auto" />
            <label className="flex items-center gap-1.5 text-xs text-chrome-muted">
              {t('order.groupBy')}
              <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'kind' | 'origin')} className={FIELD_CLASS} data-testid="order-group-by">
                <option value="kind">{t('order.groupByKind')}</option>
                <option value="origin">{t('order.groupByOrigin')}</option>
              </select>
            </label>
          </div>
          <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-chrome-secondary" data-testid="order-more">
            <span className="text-chrome-muted">{t('modelling.consumable.title')}:</span>
            <span>{consumables ? t('order.more.ownRates') : t('order.more.guideRates')}</span>
            <span className="text-chrome-muted">· {t('order.hand.title')}:</span>
            <span>{stockOnHand?.length ? t('order.more.onHand', { count: stockOnHand.length }) : t('order.hand.none')}</span>
            <button type="button" aria-expanded={more} onClick={() => setMore(!more)}
              className="rounded px-1.5 py-0.5 text-xs font-medium text-info underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-action">
              — {more ? t('order.more.close') : t('workshop.change')}
            </button>
          </p>
          {more && <>
            {/* how the consumables are estimated (decision 0155): guide values unless the project states its own */}
            <ConsumableFields />
            {/* what of the materials is on hand, set against the need (decision 0203) */}
            <StockOnHandFields lines={list.lines} text={text} />
          </>}
        </div>
        {list.lines.length === 0 ? <p className="text-xs italic text-chrome-hint">{t('order.empty')}</p> : (
            <table className="w-full border-collapse text-xs" data-testid="order-table">
              <thead>
                <tr>
                  {articleNos && <th className={TH_CLASS}>{t('hardware.articleNo')}</th>}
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
                    <tr className="bg-chrome-surface/60"><th colSpan={articleNos ? 7 : 6} scope="rowgroup" className="border-b border-chrome-border px-2 py-1 text-left font-semibold">{title}</th></tr>
                    {lines.map((l) => {
                      const c = orderLineCells(l, text)
                      return (
                        <tr key={l.key} className="hover:bg-chrome-surface/40" data-testid={`order-line-${l.group}`}>
                          {articleNos && <td className={`${TD_CLASS} font-mono`} data-col="articleNo">{c.articleNo || '—'}</td>}
                          <td className={TD_CLASS} data-col="name">{c.name}</td>
                          <td className={NUM} data-col="qty">{c.qty}</td>
                          <td className={TD_CLASS} data-col="unit">{c.unit}</td>
                          <td className={`${NUM} ${l.unitPrice === undefined ? NO_PRICE : ''}`} data-col="unitPrice">{c.unitPrice}</td>
                          <td className={`${NUM} ${l.total === undefined ? NO_PRICE : ''}`} data-col="total">{c.total}</td>
                          <td className={`${TD_CLASS} whitespace-nowrap`} data-testid="order-state" data-state={l.state?.state} data-col="state">
                            <LineState line={l} notes={partNotes} titleOf={titleOf} />
                          </td>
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
