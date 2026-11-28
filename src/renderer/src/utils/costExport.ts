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
  /** guide prices used; a hardware item missing; a material without a price (each: the total is too low) */
  notes: { guide: string; missing: string; noPrice?: string }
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
  return {
    type: x.type.hardware, name: r.missing ? `${r.name} (${x.missing})` : r.name, qty: r.qty,
    unit: r.missing ? NO_PRICE : x.money(r.unitPrice), total: r.missing ? NO_PRICE : x.money(cents(r.cost)), guide: false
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
  push(['', '', '', '', x.money(t.total)])
  for (const n of costNotes(t, x)) rows.push([n])
  return rows
}

/** The printed table body (with a row per role when grouped, and labour and overhead) and the notes as HTML */
export function costPrintParts(t: CostTable, x: CostTableText): { body: string; notes: string } {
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
  return { body, notes }
}
