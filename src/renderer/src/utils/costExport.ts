import type { BoardRole } from '../types/furniture'
import type { RoleGroup } from './boardRole'
import type { HardwareCostRow } from './usage'
import { escapeHtml } from './textSafety'

// The cost list's print and CSV come from one table:
// before, each had its own copy of the lines, and the CSV showed a missing hardware item with empty price
// cells and without the note, while panel and print said "–" and "the total is too low". Now both are drawn
// from costLineCells and costNotes, so they cannot drift apart again.

export interface CostMaterialRow { materialId: string; role?: BoardRole; name: string; areaSqm: number; cost: number }
/** One line of print and CSV: material (with its price per m² and whether that is a guide price) or hardware */
export type CostLine =
  | { kind: 'material'; row: CostMaterialRow; unitPrice: number; guide: boolean }
  | { kind: 'hardware'; row: HardwareCostRow }

/** What the cost list shows for a price it does not have (a missing hardware item): panel, print and CSV alike */
export const NO_PRICE = '–'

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
  notes: { guide: string; missing: string }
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
}

/** qty: a hardware item's count stays a number, so a spreadsheet reads it as one */
export interface CostCells { type: string; name: string; qty: string | number; unit: string; total: string; guide: boolean }

/** The cells of one line, the same in print and CSV */
export function costLineCells(l: CostLine, x: CostTableText): CostCells {
  if (l.kind === 'material') {
    return {
      type: x.type.material, name: l.row.name, qty: x.area(l.row.areaSqm),
      unit: l.guide ? `${x.money(l.unitPrice)} (${x.guidePrice})` : x.money(l.unitPrice),
      total: x.money(l.row.cost), guide: l.guide
    }
  }
  const r = l.row
  return {
    type: x.type.hardware, name: r.missing ? `${r.name} (${x.missing})` : r.name, qty: r.qty,
    unit: r.missing ? NO_PRICE : x.money(r.unitPrice), total: r.missing ? NO_PRICE : x.money(r.cost), guide: false
  }
}

const lines = (t: CostTable): CostLine[] => t.groups.flatMap((g) => g.items)

/** The notes under the table: guide prices in it, and a missing hardware item (the total is then too low) */
export function costNotes(t: CostTable, x: CostTableText): string[] {
  const all = lines(t)
  return [
    ...(all.some((l) => l.kind === 'material' && l.guide) ? [x.notes.guide] : []),
    ...(all.some((l) => l.kind === 'hardware' && l.row.missing) ? [x.notes.missing] : [])
  ]
}

const groupTotal = (g: RoleGroup<CostLine>): number => g.items.reduce((s, l) => s + l.row.cost, 0)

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
  for (const e of t.extras) push([e.label, e.detail, '', '', x.money(e.amount)])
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
      ? `<tr class="g"><td colspan="3">${escapeHtml(x.extrasHeading)}</td>${td(x.money(t.extras.reduce((s, e) => s + e.amount, 0)))}</tr>`
      : '') +
    t.extras.map((e) => `<tr>${td(e.label)}${td(e.detail)}<td></td>${td(x.money(e.amount))}</tr>`).join('')
  const notes = costNotes(t, x).map((n) => `<p>${escapeHtml(n === x.notes.guide ? `* ${n}` : n)}</p>`).join('')
  return { body, notes }
}
