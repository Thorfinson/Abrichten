import { PART_ORIGINS, type PartOrigin, type Project } from '../types/furniture'
import { ORDER_GROUPS, orderCsvRows, orderPrintParts, orderTotalIncomplete, orderTotalText, type OrderGroup, type OrderList, type OrderText } from './orderList'
import { fastenerRowText, roundedText } from './usage'
import { csvCell, escapeHtml } from './textSafety'
import { markCsv, markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
import { documentTally, documentTitle, listTextsHtml, listTextsLines, sayAgain, type ListTexts, type T } from './cutListDocument'
import { consumableText } from './consumables'
import { gradeText } from './materialGrades'
import { STATE_COLORS } from './stateColors'
import { formatMoney } from './units'
import { profileText } from './pieces'

/**
 * The order list as documents (spec 04, utils/orderList): CSV and print, for the order list panel
 * (components/panels/OrderListPanel.tsx) and a script (scripts/export-documents.mjs). The same cells and words in the
 * window and the script, with the sheet size, kerf and bar length it was made for, and the release mark.
 */

export interface OrderContext {
  t: T
  lang: 'de' | 'en'
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
  /** The resolver of the document the list is printed in (spec 13): the list's texts are said again through it, and its
   *  head line is what it counted; missing: the list's own (OrderList.tally) */
  tx?: ListTexts
}

/** The sizes the list was made for, as a script gives them or as the list holds them (orderFieldsOf) */
export interface OrderFields { sheetW: string; sheetH: string; kerf: string; bar: string }

/** The sizes a list was made for, from its settings: the project's workshop settings in the window (decision 0265) */
export const orderFieldsOf = (list: Pick<OrderList, 'settings'>): OrderFields => ({
  sheetW: String(list.settings.sheetWidthMm), sheetH: String(list.settings.sheetHeightMm), kerf: String(list.settings.kerfMm), bar: String(list.settings.bars.stockMm)
})

/** The words of the order list in the UI language */
export function orderText(t: T, lang: 'de' | 'en'): OrderText {
  const money = (v: number): string => formatMoney(v, lang)
  const mm = (v: number): string => v.toLocaleString(lang, { maximumFractionDigits: 1, useGrouping: false })
  return {
    group: Object.fromEntries(ORDER_GROUPS.map((g) => [g, t(`order.group.${g}`)])) as Record<OrderGroup, string>,
    unit: (u) => u.kind === 'piece' ? (u.sizeMm ? t('order.unit.pieceSize', { l: mm(u.sizeMm[0]), w: mm(u.sizeMm[1]), t: mm(u.sizeMm[2]) }) : t('order.unit.piece'))
      : u.kind === 'sheet' ? t('order.unit.sheet', { w: mm(u.widthMm), h: mm(u.heightMm), t: mm(u.thicknessMm) })
        : u.kind === 'area' ? t('order.unit.area', { t: mm(u.thicknessMm) })
          // a length of a profile by its section, a body drawn as plates by its outer sizes (decision 0472)
          : u.kind === 'cut' ? u.profile ? t('order.unit.cutProfile', { l: mm(u.lengthMm), section: profileText(u.widthMm, u.thicknessMm, u.profile, mm) })
            : t(u.plates ? 'order.unit.cutBody' : 'order.unit.cut', { l: mm(u.lengthMm), w: mm(u.widthMm), t: mm(u.thicknessMm) })
            // a consumable's amount (utils/consumables, decision 0155): kg, l, cartridges
            : u.kind === 'amount' ? t(`modelling.consumable.unit_${u.unit}`)
              : u.profile ? t('order.unit.barProfile', { l: mm(u.lengthMm), section: profileText(u.widthMm, u.thicknessMm, u.profile, mm) })
                : t('order.unit.bar', { l: mm(u.lengthMm), w: mm(u.widthMm), t: mm(u.thicknessMm) }),
    // consumables estimated from the model, and screws and nails by the box (decision 0155)
    consumable: (c) => consumableText(c, t, lang),
    box: (b) => t('modelling.consumable.box', { count: b.count, per: b.per }) + (b.guide ? ` (${t('modelling.consumable.guide')})` : ''),
    // where the parts come from (decision 0135), a supplier's cut order, stock on hand
    origin: Object.fromEntries(PART_ORIGINS.map((o) => [o, t(`origin.${o}`)])) as Record<PartOrigin, string>,
    supplier: (name) => t('order.supplier', { name }),
    supplierNone: t('order.supplierNone'),
    fromStock: t('order.fromStock'),
    // a bar bought rough (decision 0202): the line orders the raw section and names the finished one
    // … and a sheet planed to thickness (decision 0205): the finished thickness, and what each part is cut out larger by
    rough: (r) => r.widthMm === undefined
      ? [r.allowanceMm ? t('order.roughSheet', { t: mm(r.thicknessMm) }) : '', r.allowanceMm ? t('stock.allowanceShort', { mm: mm(r.allowanceMm) }) : '',
        r.lengthAllowanceMm ? t('stock.trimShort', { mm: mm(r.lengthAllowanceMm) }) : ''].filter(Boolean).join(', ')
      : [t('order.rough', { w: mm(r.widthMm), t: mm(r.thicknessMm) }), r.allowanceMm ? t('stock.allowanceShort', { mm: mm(r.allowanceMm) }) : '',
        r.lengthAllowanceMm ? t('stock.lengthAllowanceShort', { mm: mm(r.lengthAllowanceMm) }) : ''].filter(Boolean).join(', '),
    // stock on hand set against the need (decision 0203): on the bought line, and on the line of the parts from stock
    onHand: (need, onHand) => t('order.onHand', { need: need.toLocaleString(lang), onHand: onHand.toLocaleString(lang) }),
    inStock: (onHand, short) => [t('order.inStock', { onHand: onHand.toLocaleString(lang) }), short ? t('order.stockShort', { short: short.toLocaleString(lang) }) : ''].filter(Boolean).join(', '),
    // whether a line can be ordered as it stands, and what it waits for (decision 0204); a one-off material
    state: (s) => s.state === 'open' ? t('order.state.open', { why: [...s.why.filter((w) => w !== 'entries').map((w) => t(`order.state.why.${w}`)), ...(s.entries ?? [])].join('; ') })
      : s.state === 'unknown' ? t('order.state.unknown', { problem: s.problem ?? '' }) : t(`order.state.${s.state}`),
    oneOff: t('order.oneOff'),
    // the foot note names only what really is not in the list
    notListed: (items) => t('order.notListedOf', { what: items.map((i) => t(`order.notListedItem.${i.what}`, { count: i.count ?? 1 })).join(', ') }),
    // a graded solid wood is ordered as graded (decision 0154): the class and the source of the grading
    grade: (g) => t('order.grade', { grade: gradeText(g, t) }),
    money,
    // a sum with a line without a price is a lower bound, never a total (decision 0267)
    atLeast: (m) => t('order.totalAtLeast', { total: m }),
    noPrice: t('cost.noPrice'),
    missing: t('cost.hardwareMissing'),
    guide: t('dlg.guidePrice'),
    forItems: (names) => t('order.forItems', { names }),
    alsoNames: (names) => t('order.alsoNames', { names }),
    notCounted: (n) => t('order.notCounted', { count: n }),
    plates: (n) => t('order.plates', { count: n }),
    rounded: (exact) => roundedText(exact, t, lang),
    // a fastener in the words the instruction's cover says it with too (utils/usage, decision 0392)
    fastener: (f) => fastenerRowText(f, t, lang),
    notes: {
      noPrice: t('order.note.noPrice'), missing: t('order.note.missing'), mixedPrice: t('order.note.mixedPrice'), guidePrice: t('dlg.guidePriceNote'),
      sheetPrice: t('order.note.sheetPrice'), barNoPrice: t('order.note.barNoPrice'), unplaced: t('order.note.unplaced'), tooLong: t('order.note.tooLong'),
      rounded: t('order.note.rounded'), notListed: t('order.note.notListed'),
      supplierCut: t('order.note.supplierCut'), survey: t('order.note.survey'), stock: t('order.note.stock'), stockCut: t('order.note.stockCut'), rough: t('order.note.rough'), areaPrice: t('order.note.areaPrice'),
      onHand: t('order.note.onHand'), stockShort: t('order.note.stockShort'), state: t('order.note.state'), oneOff: t('order.note.oneOff'), roughSheet: t('order.note.roughSheet'),
      consumable: t('modelling.consumable.note'), onePiece: t('order.note.onePiece'), sameKind: t('order.note.sameKind')
    }
  }
}

/** "Platten 2800 × 2070 mm, Schnittfuge 3 mm; Stangen 4000 mm": what the list was made for */
export const orderSettingsLine = (t: T, f: OrderFields): string => t('order.settingsLine', { w: f.sheetW, h: f.sheetH, kerf: f.kerf, bar: f.bar })

/** "Modellstand 0a1b2c3d4e5f60 – …": the model the list was made from, and that it holds for that state only */
export const orderModelLine = (t: T, list: Pick<OrderList, 'model'>): string => t('order.model', { hash: list.model })

/** The order list as CSV: header, lines, total, notes, the sizes it was made for and its model state; the release mark below */
export function orderListCsv(list: OrderList, fields: OrderFields, ctx: OrderContext): string {
  const { t } = ctx
  const rows = orderCsvRows(list, orderText(t, ctx.lang), {
    group: t('order.col.group'), articleNo: t('hardware.articleNo'), name: t('hardware.name'), qty: t('order.col.qty'),
    unit: t('order.col.unit'), unitPrice: t('order.col.unitPrice'), total: t('cost.total'), state: t('order.col.state')
  }, t('order.totalKnown'))
  // what the list said in the other language and what no person read (decision 0425)
  const texts = listTextsLines(documentTally(() => list.said, list.tally, ctx.tx), t)
  const textRows = texts.head ? [[''], [texts.head], ...(texts.foot ? [[texts.foot]] : [])] : []
  return markCsv([...rows, [orderSettingsLine(t, fields)], [orderModelLine(t, list)], ...textRows].map((r) => r.map(csvCell).join(ctx.csvDelimiter)).join('\n'), ctx.release)
}

/**
 * What the printed order list holds below its title, as a fragment: the sizes it was made for, the model state it holds
 * for, the table of the lines under their headings with the sum, and the notes. The one place this is put together
 * (decisions 0110, 0391): the order list's own print (orderListPrintHtml) and the workshop binder's order list section
 * (utils/binder) are this fragment, so a line — a fastener with its head, size and material, its pieces and its box —
 * reads the same in both. Every text escaped. A document that is not the order list's own print styles the cells with
 * orderListBodyStyle.
 */
export function orderListBodyHtml(list: OrderList, fields: OrderFields, ctx: Pick<OrderContext, 't' | 'lang' | 'tx'>): string {
  const { t } = ctx
  // the document it stands in counts the list's texts (once, whatever else of it said them)
  if (ctx.tx) sayAgain(list.said, ctx.tx)
  const text = orderText(t, ctx.lang)
  const { body, notes } = orderPrintParts(list, text)
  return `<p>${escapeHtml(orderSettingsLine(t, fields))}</p><p data-order-model>${escapeHtml(orderModelLine(t, list))}</p>
<table><thead><tr><th>${escapeHtml(t('hardware.articleNo'))}</th><th>${escapeHtml(t('hardware.name'))}</th><th>${escapeHtml(t('order.col.qty'))}</th>
<th>${escapeHtml(t('order.col.unit'))}</th><th>${escapeHtml(t('order.col.unitPrice'))}</th><th>${escapeHtml(t('cost.total'))}</th><th>${escapeHtml(t('order.col.state'))}</th></tr></thead>
<tbody>${body}</tbody><tfoot><tr><td colspan="5">${escapeHtml(t('order.totalKnown'))}</td><td${orderTotalIncomplete(list) ? ' class="u" data-incomplete' : ''}>${escapeHtml(orderTotalText(list, text))}</td><td></td></tr></tfoot></table>${notes}`
}

/**
 * How the cells of orderListBodyHtml are set inside another document — the workshop binder — whose own style sets the
 * tables, the type and the headings: numbers to the right, a state that is not "ready" in bold, a sum that is only a
 * lower bound in the colour of "not known", the heading row of a group, the sum's row, and the lines around the table
 * in grey. `scope`: the selector of the box the fragment stands in there, so no other table of that document is touched.
 */
export const orderListBodyStyle = (scope: string): string => [
  'td{vertical-align:top}', 'td.r{text-align:right;white-space:nowrap}', 'td.o{font-weight:bold}', `tfoot td.u{color:${STATE_COLORS.unknown.print}}`,
  'tr.g td{font-weight:bold;background:#f7f7f7}', 'tfoot td{font-weight:bold;background:#e8f0fe}', 'p{color:#666}'
].map((rule) => `${scope} ${rule}`).join('')

/** The printed order list (utils/printHtml), with the release mark on top and at the foot of every page */
export function orderListPrintHtml(project: Pick<Project, 'name' | 'translations' | 'textLanguage'>, list: OrderList, fields: OrderFields, ctx: OrderContext): string {
  const { t } = ctx
  // the project's name in the list's language, counted with its texts in the head line (decision 0425)
  const title = documentTitle(project, ctx.lang, () => list.said, list.tally, ctx.tx)
  const texts = listTextsHtml(title.tally, t)
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(title.name)} - ${escapeHtml(t('order.title'))}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f0f0f0}td.r{text-align:right;white-space:nowrap}td.o{font-weight:bold}tfoot td.u{color:${STATE_COLORS.unknown.print}}tr.g td{font-weight:bold;background:#f7f7f7}tfoot td{font-weight:bold;background:#e8f0fe}p{color:#666;font-size:10px}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(title.name)} — ${escapeHtml(t('order.title'))}</h1>${texts.head}${orderListBodyHtml(list, fields, ctx)}${texts.foot}</body></html>`, ctx.release)
}

/** "Regal_order_Entwurf.csv", as the window suggests it */
export const orderListFileName = (project: Pick<Project, 'name'>, ext: 'csv' | 'html', ctx: { t: T; release: ReleaseMark }): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}_order.${ext}`, ctx.release, ctx.t)
