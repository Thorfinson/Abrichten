import { orderLineCells, type OrderCells, type OrderLine, type OrderText, type OrderUnit } from './orderList'
import { shortPartName } from './partRef'
import { formatPlain } from './units'
import { profileText } from './pieces'
import { partNoteChipItems, type ChipItem } from './stateChipItems'
import type { PartNotesInput } from './partNotes'

type T = (key: string, options?: Record<string, unknown>) => string

/*
 * A line of the order list on the screen (decision 0331): one line — the item's short name, with the size of a sheet,
 * a bar or a cut part after it; the unit alone in the unit column; a price that is not there said once. The whole
 * description (the print's name cell, with its remarks) unfolds under the line. Pure, free of React, so a unit test can
 * import it (tests/unit/order-rows.test.mjs). The print and the CSV do not read this: they keep the cells of
 * utils/orderList orderLineCells, the unit with its size and "no price" in both price columns.
 */

/** The longest short name of a line, characters: what one line of the list's name column holds */
export const ORDER_NAME_MAX = 56

/** A length in mm as the list writes it: one decimal at most, no grouping ("2800", "6,5") */
const mm = (v: number, lang: string): string => formatPlain(v, lang, { digits: 1, grouping: false })

/** The size a unit is ordered in — "2800 × 2070 × 18 mm" for a sheet, "4000 × 45 × 45 mm" for a bar or a cut part,
 *  "4000 mm, L 30 × 30 × 3 mm" for a profile, "600 × 600 × 550 mm" for a bought part as it is drawn, "18 mm" for m² of a
 *  thickness — or '' for a piece of hardware and an amount, which have none */
export function unitSize(u: OrderUnit, lang: string): string {
  switch (u.kind) {
    case 'sheet': return `${mm(u.widthMm, lang)} × ${mm(u.heightMm, lang)} × ${mm(u.thicknessMm, lang)} mm`
    case 'bar': case 'cut': return u.profile
      ? `${mm(u.lengthMm, lang)} mm, ${profileText(u.widthMm, u.thicknessMm, u.profile, (v) => mm(v, lang))} mm`
      : `${mm(u.lengthMm, lang)} × ${mm(u.widthMm, lang)} × ${mm(u.thicknessMm, lang)} mm`
    case 'piece': return u.sizeMm ? `${u.sizeMm.map((v) => mm(v, lang)).join(' × ')} mm` : ''
    case 'area': return `${mm(u.thicknessMm, lang)} mm`
    default: return ''
  }
}

/** The unit alone, without its size: "sheet", "bar", "part", "m²", "piece", "kg" */
export const unitWord = (u: OrderUnit, t: T): string => (u.kind === 'amount' ? t(`modelling.consumable.unit_${u.unit}`) : t(`order.unitOnly.${u.kind}`))

export interface OrderRowView {
  /** the line on the screen: the item's short name — without its remarks in brackets, cut at a word — and the size
   *  it is ordered in, where its unit has one ("Musterplatte · 2800 × 2070 × 18 mm") */
  name: string
  /** the quantity in the reader's numbers ("1,24" m² in German); the print and the CSV keep the number */
  qty: string
  /** the unit alone */
  unit: string
  /** the whole description, as the print's name cell has it: what unfolds under the line */
  full: string
  /** the unit as the print has it, with its size */
  fullUnit: string
  /** the unit price, or once what stands for a price that is not there ("no price", "from stock"); the total, or '' */
  unitPrice: string
  total: string
  /** the line has a price */
  priced: boolean
  /** the print's cells, for what the screen takes as it is (the article number, the quantity) */
  cells: OrderCells
}

/** A line as the screen shows it; `noPrice`: the screen's words for a price that is not there */
export function orderRowView(l: OrderLine, x: OrderText, t: T, lang: string, noPrice: string): OrderRowView {
  const cells = orderLineCells(l, x)
  const what = l.fastener ? x.fastener(l.fastener) : l.consumable && x.consumable ? x.consumable(l.consumable) : l.name
  const size = unitSize(l.unit, lang)
  const priced = l.unitPrice !== undefined
  return {
    name: [shortPartName(what, ORDER_NAME_MAX), size].filter(Boolean).join(' · '),
    qty: formatPlain(cells.qty, lang, { digits: 3, grouping: false }),
    unit: unitWord(l.unit, t),
    full: cells.name,
    fullUnit: cells.unit,
    unitPrice: priced ? cells.unitPrice : l.group === 'stock' ? x.fromStock ?? noPrice : noPrice,
    total: l.total !== undefined ? cells.total : '',
    priced,
    cells
  }
}

/** What an open line waits for, as items of a state marker (utils/stateChipItems): the reasons the list knows of
 *  (a site survey, parts in no count, an item not known, stock that is short), then the design module's entries on its
 *  parts, each once by its id */
export function orderOpenItems(l: Pick<OrderLine, 'state' | 'partIds'>, notes: PartNotesInput | null | undefined, t: T): ChipItem[] {
  const s = l.state
  if (!s || s.state !== 'open') return []
  return [
    ...s.why.filter((w) => w !== 'entries').map((w): ChipItem => ({ text: t(`order.state.why.${w}`), state: 'warning' })),
    ...(l.partIds ?? []).flatMap((id) => partNoteChipItems(notes?.notes.get(id), (k) => t(`design.notOk.${k}`)))
  ]
}

/** The line waits for an entry of the design module (its state says so, utils/orderList lineState) */
export const orderLineHasEntries = (l: Pick<OrderLine, 'state'>): boolean => l.state?.state === 'open' && l.state.why.includes('entries')
