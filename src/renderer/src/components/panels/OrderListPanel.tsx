import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, FIELD_SM_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { Icon } from '../layout/Icon'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { useOutputWords } from '../manufacturing/outputWords'
import { listTextsLines } from '../../utils/cutListDocument'
import { printTextsOf } from '../../utils/textMarks'
import { orderList, orderNotes, orderSections, orderSettingsOf, orderTotalIncomplete, orderTotalText, type OrderLine } from '../../utils/orderList'
import { orderLineHasEntries, orderOpenItems, orderRowView } from '../../utils/orderRows'
import { WorkshopSettingsLine } from './WorkshopSettingsFields'
import { printHtml } from '../../utils/printHtml'
import { exportFile } from '../../services/exportFile'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { useReleaseMark } from '../release/ReleaseMark'
import { orderFieldsOf, orderListCsv, orderListFileName, orderListPrintHtml, orderText, type OrderContext, type OrderFields } from '../../utils/orderListDocument'
import { ConsumableFields } from '../modelling/ConsumableFields'
import { StockOnHandFields } from './StockOnHandFields'
import { useEntryTitle, usePartNotes } from '../../design/DesignMarks'
import { STATE_CLASSES } from '../../utils/stateColors'
import { chipLineText, chipLines, chipState, type ChipLine } from '../../utils/stateChipItems'
import { CountMark, Dot, OneLine, ROW_NUM, ROW_TD, ROW_TH } from './ListParts'
import { StateDot } from './StepLines'

/** A price the list does not have: not known, never a fault and never €0,00 (decision 0267) */
const NO_PRICE = `italic ${STATE_CLASSES.unknown.soft}`

/**
 * A line's state (decision 0204) in the one palette of states, as a marker (decisions 0323, 0331): ready in the calm
 * grey and an estimate as not checked, in a word; open as the state's dot and the number of things the line waits for —
 * what the list knows of and the design module's entries on its parts, each once, with their titles as tooltip and, when
 * the line is unfolded, as lines under it; unknown where the entries cannot be read.
 */
function LineState({ line, waits, open, onToggle, t }: { line: OrderLine; waits: ChipLine[]; open: boolean; onToggle: () => void; t: (key: string, o?: Record<string, unknown>) => string }) {
  const s = line.state
  if (!s) return null
  if (s.state === 'ready') return <span className={STATE_CLASSES.ok.text}>{t('order.state.ready')}</span>
  if (s.state === 'estimate') return <span className={STATE_CLASSES.notChecked.text}>{t('order.state.estimate')}</span>
  if (s.state === 'unknown') return <span className="inline-flex items-center gap-1 text-chrome-secondary" title={s.problem}><StateDot state="unknown" />{t('order.chip.unknown')}</span>
  return <CountMark count={waits.length} state={chipState(waits, 'warning')} label={t('order.waitsFor', { count: waits.length })}
    title={[t('order.chip.heading'), ...waits.map(chipLineText)].join('\n')} open={open} onToggle={onToggle} testId="order-state-count" />
}

/**
 * The order list (spec 04, utils/orderList): hardware grouped by article number with its accessories, the sheets
 * and bars of the sheet layout and the bar plan, fasteners and parts bought ready, each with unit, quantity and
 * price where the app has one. On the screen a line is one line (decision 0331, utils/orderRows): the item's short
 * name with the size it is ordered in, the unit alone, a missing price said once, its state as a marker; the whole
 * description and what the line waits for unfold under it. The sheet size, the kerf and the stock bar length are the
 * project's workshop settings (decision 0265), shown in one line and edited in the sheet layout. Print and CSV keep
 * every cell as it was. A reading panel: open in both workspaces, it changes nothing. The list — its heads, lines, sums
 * and notes — is in the outputs' language (outputWords, spec 13), as it prints; the controls around it in the window's.
 */
export function OrderListPanel() {
  const { t } = useTranslation()
  const { lang, t: ot } = useOutputWords()
  const show = useUIStore((s) => s.showOrderListPanel)
  const setShow = useUIStore((s) => s.setShowOrderListPanel)
  const project = useProjectStore((s) => s.project)
  // the headings: what the lines are, or where the parts come from (decision 0135)
  const [groupBy, setGroupBy] = useState<'kind' | 'origin'>('kind')
  // what the optional design module says about the parts: a line whose part has an entry not OK yet is not ready (decision 0204)
  const partNotes = usePartNotes()
  // an entry's title by its id, for what a line waits for
  const titleOf = useEntryTitle()
  // the consumables and the stock on hand: one line, opened by one "ändern"
  const [more, setMore] = useState(false)
  // the lines unfolded to their whole description, and only the lines that wait for a design entry (a view of the
  // screen: the print and the CSV hold every line)
  const [openLines, setOpenLines] = useState<ReadonlySet<string>>(new Set())
  const [entriesOnly, setEntriesOnly] = useState(false)
  const consumables = useProjectStore((s) => s.project.consumables)
  const stockOnHand = useProjectStore((s) => s.project.stockOnHand)
  // the sheets and bars as the sheet layout and the bar plan lay them out: the project's workshop settings (decision 0265)
  // each name as the print says it, in the list's language (with its tag or "†")
  const list = useMemo(() => (show ? orderList(project, orderSettingsOf(project, groupBy), lang, partNotes ?? undefined, printTextsOf(project, lang)) : null), [show, project, lang, groupBy, partNotes])
  // draft or released for cutting (decision 0080): on the screen, the print and the CSV, in the list's language
  const release = useReleaseMark(show, lang)

  if (!show || !list) return null

  // the words, the CSV and the print: one builder for the window and a script (utils/orderListDocument)
  const text = orderText(ot, lang)
  const fields: OrderFields = orderFieldsOf(list)
  // what the list says in the other language and what no person read, as its print says it (spec 13)
  const textsLine = listTextsLines(list.tally, ot)
  const incomplete = orderTotalIncomplete(list)
  // the screen leaves out the article number column while no line has one (print and CSV keep it)
  const articleNos = list.lines.some((l) => l.articleNo)
  const columns = articleNos ? 7 : 6
  const ctx = (): OrderContext => ({ t: ot, lang, release, csvDelimiter: getCsvDelimiter() })
  // how many lines wait for an entry of the design module: said once above the table, with the filter for them
  const withEntries = list.lines.filter(orderLineHasEntries).length
  const toggleLine = (key: string): void => setOpenLines((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next })

  const handleCsv = (): void => {
    if (!list) return
    void exportFile(orderListCsv(list, fields, ctx()), orderListFileName(project, 'csv', { t: ot, release }), 'text/csv')
  }
  const handlePrint = (): void => {
    if (!list) return
    printHtml(orderListPrintHtml(project, list, fields, ctx()))
  }


  return (
    <OutputFrame
      title={t('order.title')}
      titleId="order-list-title"
      onClose={() => setShow(false)}
      size="lg"
      languageSwitch
      footer={<>
        <div className="mr-auto flex items-baseline gap-3">
          <span className="text-sm font-semibold text-chrome-secondary">{ot('order.totalKnown')}</span>
          {/* a sum with a line without a price is a lower bound, in the colour of "not known" (decision 0267) */}
          <span className={`font-mono text-lg font-bold tabular-nums ${incomplete ? STATE_CLASSES.unknown.soft : ''}`} data-testid="order-total"
            data-incomplete={incomplete || undefined} title={incomplete ? ot('order.note.noPrice') : undefined}>{orderTotalText(list, text)}</span>
        </div>
        <Button onClick={handleCsv} disabled={!list || list.lines.length === 0}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!list || list.lines.length === 0}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} className="-mx-4 -mt-4 mb-3" />
      <div className="space-y-2">
        {/* what the list is made with, in two lines: the workshop settings (decision 0265), and the consumables' rates and the
            stock on hand behind one "ändern" (decisions 0155, 0203) */}
        <div className="space-y-1">
          <div title={t('order.settingsHint')}>
            <WorkshopSettingsLine onLeave={() => setShow(false)} />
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
        {/* the line above the table: what many lines share, said once (decision 0331) — how many of them wait for an
            entry of the design module, with the filter for them — and how the lines are grouped */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-chrome-secondary" data-testid="order-said-once">
          {withEntries > 0 && <>
            <span className="flex items-center gap-1.5" data-testid="order-design-summary" data-open={withEntries} data-of={list.lines.length}>
              <Dot state="unknown" />
              {ot('order.openSummary', { count: withEntries, total: list.lines.length })}
            </span>
            <label className="flex cursor-pointer select-none items-center gap-1.5" title={t('order.openOnlyTitle')}>
              <input type="checkbox" checked={entriesOnly} onChange={(e) => setEntriesOnly(e.target.checked)} className={CHECK_CLASS} data-testid="order-open-only" />
              {t('order.openOnly')}
            </label>
          </>}
          {/* the language of the list's texts and what it says in the other one, as its print's head line (spec 13) */}
          {textsLine.head && <span className="text-meta text-chrome-muted" data-testid="order-texts-line" data-lang={lang}>{textsLine.head}</span>}
          <label className="ml-auto flex items-center gap-1.5 text-chrome-muted">
            {t('order.groupBy')}
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'kind' | 'origin')} className={FIELD_SM_CLASS} data-testid="order-group-by">
              <option value="kind">{t('order.groupByKind')}</option>
              <option value="origin">{t('order.groupByOrigin')}</option>
            </select>
          </label>
        </div>
        {list.lines.length === 0 ? <p className="text-xs italic text-chrome-hint">{ot('order.empty')}</p> : (
            <table className="w-full border-collapse text-xs" data-testid="order-table">
              <thead className="sticky top-0 z-10">
                <tr>
                  {articleNos && <th className={ROW_TH}>{ot('hardware.articleNo')}</th>}
                  <th className={ROW_TH}>{ot('hardware.name')}</th>
                  <th className={`${ROW_TH} text-right`}>{ot('order.col.qty')}</th>
                  <th className={ROW_TH}>{ot('order.col.unit')}</th>
                  <th className={`${ROW_TH} text-right`}>{ot('order.col.unitPrice')}</th>
                  <th className={`${ROW_TH} text-right`}>{ot('cost.total')}</th>
                  <th className={ROW_TH}>{ot('order.col.state')}</th>
                </tr>
              </thead>
              {orderSections(list, text).map(({ id, title, lines }) => {
                const shown = entriesOnly ? lines.filter(orderLineHasEntries) : lines
                if (shown.length === 0) return null
                return (
                  <tbody key={id} data-testid={`order-section-${id}`}>
                    <tr className="bg-chrome-surface/60"><th colSpan={columns} scope="rowgroup" className="border-b border-chrome-border px-1.5 py-0.5 text-left font-semibold">{title}</th></tr>
                    {shown.map((l) => {
                      const v = orderRowView(l, text, ot, lang, ot('order.noPrice'))
                      const unfolded = openLines.has(l.key)
                      const waits = chipLines(orderOpenItems(l, partNotes, ot), titleOf)
                      return (
                        <tr key={l.key} className="align-top hover:bg-chrome-surface/40" data-testid={`order-line-${l.group}`} data-open={unfolded || undefined}>
                          {articleNos && <td className={`${ROW_TD} font-mono`} data-col="articleNo">{v.cells.articleNo}</td>}
                          {/* the item's short name on one line, with the size it is ordered in; its whole description — the
                              print's name cell — and what it waits for unfold under it, in the same cell */}
                          <td className={`${ROW_TD} w-full`} data-col="name">
                            <div className="flex w-0 min-w-full items-center gap-1">
                              <button type="button" aria-expanded={unfolded} aria-label={unfolded ? t('order.foldLine') : t('order.unfoldLine')} title={unfolded ? t('order.foldLine') : t('order.unfoldLine')}
                                onClick={() => toggleLine(l.key)} data-testid="order-unfold"
                                className="shrink-0 rounded text-chrome-muted outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action">
                                <Icon name={unfolded ? 'chevronDown' : 'chevronRight'} className="h-3 w-3" strokeWidth={2.25} />
                              </button>
                              {/* where the pane is narrow the name keeps its end: the size, where the lines of one material differ */}
                              <OneLine text={v.name} title={v.full} className="flex-1" testId="order-name" />
                            </div>
                            <div hidden={!unfolded} className="w-0 min-w-full space-y-0.5 whitespace-normal py-1 pl-4 text-meta leading-4 text-chrome-secondary" data-testid="order-detail">
                              <p className="break-words">{v.full}</p>
                              {v.fullUnit !== v.unit && <p className="text-chrome-muted">{ot('order.col.unit')}: {v.fullUnit}</p>}
                              {waits.length > 0 && (
                                <div data-testid="order-detail-waits">
                                  <p className="text-chrome-muted">{ot('order.chip.heading')}</p>
                                  {waits.map((w) => <p key={w.key} className="flex items-baseline gap-1.5"><Dot state={w.state ?? 'warning'} className="-translate-y-px" /><span className="min-w-0 flex-1 break-words">{chipLineText(w)}</span></p>)}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className={ROW_NUM} data-col="qty">{v.qty}</td>
                          <td className={ROW_TD} data-col="unit">{v.unit}</td>
                          {/* a price that is not there is said once, here; the total of such a line is empty (decision 0331) */}
                          <td className={`${ROW_NUM} ${v.priced ? '' : NO_PRICE}`} data-col="unitPrice">{v.unitPrice}</td>
                          <td className={ROW_NUM} data-col="total">{v.total}</td>
                          <td className={ROW_TD} data-testid="order-state" data-state={l.state?.state} data-col="state">
                            <LineState line={l} waits={waits} open={unfolded} onToggle={() => toggleLine(l.key)} t={ot} />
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
          <div className="space-y-1 text-meta text-chrome-muted" data-testid="order-notes">
            {orderNotes(list, text).map((n, i) => <p key={i}>{n}</p>)}
            {textsLine.foot && <p data-testid="order-texts-foot">{textsLine.foot}</p>}
          </div>
        )}
      </div>
    </OutputFrame>
  )
}
