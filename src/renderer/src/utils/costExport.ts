import type { BoardRole } from '../types/furniture'
import type { RoleGroup } from './boardRole'
import type { HardwareCostRow } from './usage'
import { escapeHtml } from './textSafety'

// The cost list's print and CSV come from one table:
// before, each had its own copy of the lines, and the CSV showed a missing hardware item with empty price
// cells and without the note, while panel and print said "–" and "the total is too low". Now both are drawn
// from costLineCells and costNotes, so they cannot drift apart again.

export interface CostMaterialRow { materialId: string; role?: BoardRole; name: string; areaSqm: number; cost: number }
/** One line of print and CSV: material (with its price per m², whether that is a guide price, and
 *  `noPrice` when it has none at all) or hardware */
export type CostLine =
  | { kind: 'material'; row: CostMaterialRow; unitPrice: number; guide: boolean; noPrice?: boolean }
  | { kind: 'hardware'; row: HardwareCostRow }

/** What the cost list shows for a price it does not have (a missing hardware item, a material without a
 *  price): panel, print and CSV alike */
export const NO_PRICE = '–'

/** A line without a price: a material with neither an own nor a guide price, a hardware item that is missing or has
 *  none (utils/usage HardwareCostRow.noPrice). It adds nothing to the total, and the total says it is incomplete. */
export const lineHasNoPrice = (l: CostLine): boolean => (l.kind === 'material' ? !!l.noPrice : l.row.noPrice || l.row.missing)

/** What a total leaves out: the names of the materials and of the hardware items without a price, each once */
export interface CostGaps { materials: string[]; hardware: string[] }

/** The materials and hardware items of a table that have no price (decision 0272), each named once, although grouped
 *  by role one may stand on several lines */
export function costGaps(t: CostTable): CostGaps {
  const materials = new Map<string, string>(), hardware = new Map<string, string>()
  for (const l of lines(t)) {
    if (!lineHasNoPrice(l)) continue
    if (l.kind === 'material') materials.set(l.row.materialId, l.row.name)
    else hardware.set(l.row.hardwareId, l.row.name)
  }
  return { materials: [...materials.values()], hardware: [...hardware.values()] }
}

/** Whether a total is complete: every line has a price */
export const costComplete = (g: CostGaps): boolean => g.materials.length === 0 && g.hardware.length === 0

/** The total as it is shown, printed and exported: the amount, or, when a line has no price, the amount as a lower
 *  bound that says it is incomplete and what has no price ("mind. €926,51 – unvollständig (3 Materialien,
 *  2 Beschläge ohne Preis)"). A sum with a missing price is never shown as the sum. */
export function costTotalText(t: CostTable, x: CostTableText): string {
  const gaps = costGaps(t)
  return costComplete(gaps) ? x.money(t.total) : x.incompleteTotal(x.money(t.total), gaps)
}

/** An amount as it is shown: whole cents. Every line is rounded so, and headings and totals add up the
 *  rounded lines, so a heading never reads 64.99 above lines of 50.00 and 15.00. */
export const cents = (v: number): number => Math.round(v * 100) / 100

export interface CostTableText {
  money: (v: number) => string
  /** area with unit, e.g. "1,234 m²" */
  area: (v: number) => string
  roleLabel: (role: BoardRole | undefined) => string
  type: { material: string; hardware: string }
  /** "fehlt", after a missing item's name */
  missing: string
  /** "Richtwert", after a guide unit price */
  guidePrice: string
  /** "Kein Preis", in the unit price cell of a material without a price */
  noPrice?: string
  /** guide prices used; a hardware item missing; a material without a price; a hardware item without a price (each:
   *  the total is too low). The two "without a price" notes name what has none. */
  notes: { guide: string; missing: string; noPrice?: string; hardwareNoPrice?: string }
  /** The total when a line has no price: the amount as a lower bound, "incomplete", and what has none */
  incompleteTotal: (amount: string, gaps: CostGaps) => string
  /** heading of labour and overhead when the table is grouped by role ("Arbeitskosten & Overhead") */
  extrasHeading: string
}

/** Everything one table needs: the lines (one group, or one per part role), labour and overhead, the total */
export interface CostTable {
  byRole: boolean
  groups: RoleGroup<CostLine>[]
  /** labour, overhead: a label, a detail ("12h × 50 €", "10%") and the amount */
  extras: { label: string; detail: string; amount: number }[]
  total: number
  /** Further notes under the table, already worded (the parts listed as items without a price) */
  extraNotes?: string[]
}

/** qty: a hardware item's count stays a number, so a spreadsheet reads it as one */
export interface CostCells { type: string; name: string; qty: string | number; unit: string; total: string; guide: boolean }

/** The cells of one line, the same in print and CSV */
export function costLineCells(l: CostLine, x: CostTableText): CostCells {
  if (l.kind === 'material') {
    // no price at all: said in the unit cell and left out of the total (with a note), never "0,00"
    if (l.noPrice) return { type: x.type.material, name: l.row.name, qty: x.area(l.row.areaSqm), unit: x.noPrice ?? NO_PRICE, total: NO_PRICE, guide: false }
    return {
      type: x.type.material, name: l.row.name, qty: x.area(l.row.areaSqm),
      unit: l.guide ? `${x.money(l.unitPrice)} (${x.guidePrice})` : x.money(l.unitPrice),
      total: x.money(cents(l.row.cost)), guide: l.guide
    }
  }
  const r = l.row
  // a hardware item without a price says so like a material, never "0,00"; a missing one keeps its sign
  const unit = r.missing ? NO_PRICE : r.noPrice ? (x.noPrice ?? NO_PRICE) : x.money(r.unitPrice)
  return {
    type: x.type.hardware, name: r.missing ? `${r.name} (${x.missing})` : r.name, qty: r.qty,
    unit, total: lineHasNoPrice(l) ? NO_PRICE : x.money(cents(r.cost)), guide: false
  }
}

const lines = (t: CostTable): CostLine[] => t.groups.flatMap((g) => g.items)

/** The notes under the table: guide prices in it, a missing hardware item and a material without a price
 *  (the total is then too low) */
export function costNotes(t: CostTable, x: CostTableText): string[] {
  const all = lines(t)
  return [
    ...(all.some((l) => l.kind === 'material' && l.guide) ? [x.notes.guide] : []),
    ...(all.some((l) => l.kind === 'hardware' && l.row.missing) ? [x.notes.missing] : []),
    ...(all.some((l) => l.kind === 'material' && l.noPrice) && x.notes.noPrice ? [x.notes.noPrice] : []),
    ...(all.some((l) => l.kind === 'hardware' && l.row.noPrice && !l.row.missing) && x.notes.hardwareNoPrice ? [x.notes.hardwareNoPrice] : []),
    ...(t.extraNotes ?? [])
  ]
}

/** The sum of a group's lines as shown (rounded to cents each) */
export const groupTotal = (g: RoleGroup<CostLine>): number => cents(g.items.reduce((s, l) => s + cents(l.row.cost), 0))

/** CSV rows: header, the lines (with a role column when grouped), labour, overhead, total, then the notes */
export function costCsvRows(t: CostTable, x: CostTableText, header: { type: string; name: string; qty: string; unit: string; total: string; role: string }): (string | number)[][] {
  const rows: (string | number)[][] = []
  const push = (cells: (string | number)[], role = ''): void => { rows.push(t.byRole ? [cells[0], role, ...cells.slice(1)] : cells) }
  push([header.type, header.name, header.qty, header.unit, header.total], header.role)
  for (const g of t.groups) {
    for (const l of g.items) {
      const c = costLineCells(l, x)
      push([c.type, c.name, c.qty, c.unit, c.total], x.roleLabel(g.role))
    }
  }
  for (const e of t.extras) push([e.label, e.detail, '', '', x.money(cents(e.amount))])
  push(['', '', '', '', costTotalText(t, x)])
  for (const n of costNotes(t, x)) rows.push([n])
  return rows
}

/** The printed table body (with a row per role when grouped, and labour and overhead) and the notes as HTML; the total
 *  as text (costTotalText) and whether it is complete, so the print can colour an incomplete one */
export function costPrintParts(t: CostTable, x: CostTableText): { body: string; notes: string; total: string; complete: boolean } {
  const td = (s: string): string => `<td>${escapeHtml(s)}</td>`
  const body = t.groups.map((g) =>
    (t.byRole ? `<tr class="g"><td colspan="3">${escapeHtml(x.roleLabel(g.role))}</td>${td(x.money(groupTotal(g)))}</tr>` : '') +
    g.items.map((l) => {
      const c = costLineCells(l, x)
      return `<tr>${td(c.type)}${td(c.name)}${td(String(c.qty))}${td(c.total + (c.guide ? ' *' : ''))}</tr>`
    }).join('')
  ).join('') +
    // grouped: labour and overhead under a heading of their own, else they read as part of the last group
    (t.byRole && t.extras.length > 0
      ? `<tr class="g"><td colspan="3">${escapeHtml(x.extrasHeading)}</td>${td(x.money(cents(t.extras.reduce((s, e) => s + cents(e.amount), 0))))}</tr>`
      : '') +
    t.extras.map((e) => `<tr>${td(e.label)}${td(e.detail)}<td></td>${td(x.money(cents(e.amount)))}</tr>`).join('')
  const notes = costNotes(t, x).map((n) => `<p>${escapeHtml(n === x.notes.guide ? `* ${n}` : n)}</p>`).join('')
  return { body, notes, total: costTotalText(t, x), complete: costComplete(costGaps(t)) }
}
