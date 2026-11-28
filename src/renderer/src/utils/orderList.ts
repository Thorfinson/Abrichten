import type { Board, Project } from '../types/furniture'
import { activeAssemblies, activeJoints } from './activeParts'
import { hardwareById } from '../data/hardware'
import { getMaterialById } from '../data/materials'
import { resolvePrice } from '../data/defaultPrices'
import { nestBoards, type SheetGrain } from './nesting'
import { planBars, DEFAULT_BAR_SETTINGS, type BarPart, type BarSettings } from './barCutting'
import { cuttingDims, isSawn } from './cuttingDims'
import { fastenerSummary, type FastenerRow } from './usage'
import { partLabels, partTitle } from './partLabel'
import { escapeHtml } from './textSafety'

/**
 * The order list (spec 04): what must be bought for the assemblies that count (the tick, utils/activeParts), one
 * line per thing to order.
 *  - Hardware and its accessories, grouped by article number: two items, or an item and an accessory, with the
 *    same article number are one line; without one, an item is its own line and an accessory one per item.
 *    Accessories count per piece of their item (HardwareAccessory.quantity), and a share is rounded up.
 *  - Sheet material: the sheets of the sheet layout (utils/nesting nestBoards) at the sheet size given, per
 *    material and thickness, priced as price per m² × sheet area where the material has a price.
 *  - Bar stock: the bars of the cut list's bar plan (utils/barCutting planBars), per material and section; the app
 *    keeps no price per bar, so they read "no price".
 *  - Fasteners from the joints, as the cut list sums them (utils/usage fastenerSummary), and parts that are not sawn
 *    (appliances, bought parts) as items; neither has a price.
 * A price the app does not have is never 0: the line reads "no price" and the total says it is too low. Print and
 * CSV come from the same cells (orderLineCells), as in the cost list.
 */

export interface OrderSettings {
  /** The sheet size the sheet layout is made for, mm */
  sheetWidthMm: number
  sheetHeightMm: number
  kerfMm: number
  allowRotation?: boolean
  sheetGrain?: SheetGrain
  /** The stock bars of the bar plan */
  bars: BarSettings
}

/** As the sheet layout and the cut list start */
export const DEFAULT_ORDER_SETTINGS: OrderSettings = { sheetWidthMm: 2800, sheetHeightMm: 2070, kerfMm: 3, bars: DEFAULT_BAR_SETTINGS }

export type OrderGroup = 'hardware' | 'sheet' | 'bar' | 'fastener' | 'item'
export type OrderUnit =
  | { kind: 'piece' }
  | { kind: 'sheet'; widthMm: number; heightMm: number; thicknessMm: number }
  | { kind: 'bar'; lengthMm: number; widthMm: number; thicknessMm: number }

export interface OrderLine {
  group: OrderGroup
  /** What the line is grouped by: the article number, else the item, accessory, material or size */
  key: string
  articleNo?: string
  name: string
  manufacturer?: string
  /** Further names under the same article number */
  alsoNames?: string[]
  /** An accessory: the items it is bought with */
  forItems?: string[]
  unit: OrderUnit
  /** What to order, in whole units */
  qty: number
  /** The need before rounding up, when it was not whole (accessories counted as shares) */
  exactQty?: number
  /** Price per unit, when known and the same for everything in the line */
  unitPrice?: number
  /** qty × unit price; missing: no price */
  total?: number
  /** Where the price comes from: the hardware item, the project's price per m², or a guide price per m² */
  priceFrom?: 'item' | 'project' | 'guide'
  /** Neither the project's nor the catalogue's item (deleted, an older file) */
  missing?: boolean
  /** Parts not in the count: sheet parts that fit on no sheet, bar parts longer than a bar */
  notCounted?: number
  /** A fastener line: what it is, for the words */
  fastener?: FastenerRow
  /** An item line: the parts, by label */
  parts?: string[]
}

export type OrderNote = 'noPrice' | 'guidePrice' | 'sheetPrice' | 'missing' | 'unplaced' | 'tooLong' | 'rounded' | 'barNoPrice' | 'mixedPrice' | 'notListed'

export interface OrderList {
  lines: OrderLine[]
  notes: OrderNote[]
  /** The sum of the lines that have a price */
  total: number
  settings: OrderSettings
}

const EPS = 1e-9
const cents = (v: number): number => Math.round(v * 100) / 100
const GROUPS: OrderGroup[] = ['hardware', 'sheet', 'bar', 'fastener', 'item']

/** One contribution to a hardware line: an item or an accessory of one item */
interface Part { group: 'item' | 'accessory'; qty: number; unitPrice?: number; name: string; forItem?: string; manufacturer?: string; missing?: boolean }

export function orderList(project: Project, settings: OrderSettings, lang: 'de' | 'en'): OrderList {
  const active = activeAssemblies(project)
  const boards = active.flatMap((a) => a.boards)
  const lines: OrderLine[] = []
  const notes = new Set<OrderNote>(['notListed'])

  // ── hardware and accessories, by article number ──────────────────────────
  const hw = new Map<string, { articleNo?: string; parts: Part[] }>()
  const add = (key: string, articleNo: string | undefined, p: Part): void => {
    const e = hw.get(key) ?? { ...(articleNo ? { articleNo } : {}), parts: [] }
    e.parts.push(p)
    hw.set(key, e)
  }
  const counts = new Map<string, number>()
  for (const b of boards) for (const h of b.hardware ?? []) if (h.quantity > 0) counts.set(h.hardwareId, (counts.get(h.hardwareId) ?? 0) + h.quantity)
  for (const [id, qty] of counts) {
    const item = hardwareById(id, project.customHardware)
    const name = item ? (lang === 'de' ? item.name : item.nameEn) : id
    const art = item?.articleNo?.trim()
    add(art ? `art:${art}` : `hw:${id}`, art, { group: 'item', qty, unitPrice: item?.unitPrice, name, manufacturer: item?.manufacturer, missing: !item })
    for (const a of item?.accessories ?? []) {
      const aArt = a.articleNo?.trim()
      add(aArt ? `art:${aArt}` : `acc:${id}:${a.name}`, aArt, { group: 'accessory', qty: a.quantity * qty, unitPrice: a.unitPrice, name: a.name, forItem: name })
    }
  }
  for (const [key, e] of hw) {
    const first = e.parts.find((p) => p.group === 'item') ?? e.parts[0]
    const exact = e.parts.reduce((s, p) => s + p.qty, 0)
    const qty = Math.ceil(exact - EPS)
    const prices = [...new Set(e.parts.map((p) => p.unitPrice))]
    const unitPrice = prices.length === 1 && prices[0] !== undefined && !e.parts.some((p) => p.missing) ? prices[0] : undefined
    if (prices.length > 1) notes.add('mixedPrice')
    const names = [...new Set(e.parts.map((p) => p.name))]
    const forItems = [...new Set(e.parts.filter((p) => p.group === 'accessory' && p.forItem).map((p) => p.forItem!))]
    if (Math.abs(exact - qty) > EPS) notes.add('rounded')
    if (e.parts.some((p) => p.missing)) notes.add('missing')
    lines.push({
      group: 'hardware', key, ...(e.articleNo ? { articleNo: e.articleNo } : {}), name: first.name,
      ...(first.manufacturer ? { manufacturer: first.manufacturer } : {}),
      ...(names.length > 1 ? { alsoNames: names.filter((n) => n !== first.name) } : {}),
      ...(forItems.length && !e.parts.some((p) => p.group === 'item') ? { forItems } : {}),
      unit: { kind: 'piece' }, qty, ...(Math.abs(exact - qty) > EPS ? { exactQty: Math.round(exact * 1000) / 1000 } : {}),
      ...(unitPrice !== undefined ? { unitPrice, total: cents(qty * unitPrice), priceFrom: 'item' as const } : {}),
      ...(e.parts.some((p) => p.missing) ? { missing: true } : {})
    })
  }

  // ── sheet material: the sheets of the layout ─────────────────────────────
  const { sheetWidthMm: sw, sheetHeightMm: sh } = settings
  if (sw > 0 && sh > 0 && boards.length) {
    const nest = nestBoards(boards, sw, sh, settings.kerfMm, settings.allowRotation ?? false, project.customMaterials, { sheetGrain: settings.sheetGrain })
    for (const g of nest.groups) {
      const m = getMaterialById(g.materialId, project.customMaterials)
      const price = m ? resolvePrice(g.materialId, project.materialPrices) : { price: 0, source: 'none' as const }
      const unitPrice = price.source !== 'none' ? cents((price.price * sw * sh) / 1e6) : undefined
      if (price.source === 'default') notes.add('guidePrice')
      if (unitPrice !== undefined) notes.add('sheetPrice')
      if (g.unplacedCount > 0) notes.add('unplaced')
      lines.push({
        group: 'sheet', key: `sheet:${g.materialId}:${g.thickness}`, name: m ? (lang === 'de' ? m.name : m.nameEn) : g.materialId,
        unit: { kind: 'sheet', widthMm: sw, heightMm: sh, thicknessMm: g.thickness }, qty: g.sheets.length,
        ...(unitPrice !== undefined ? { unitPrice, total: cents(unitPrice * g.sheets.length), priceFrom: price.source === 'project' ? 'project' as const : 'guide' as const } : {}),
        ...(g.unplacedCount > 0 ? { notCounted: g.unplacedCount } : {}),
        ...(!m ? { missing: true } : {})
      })
    }
  }

  // ── bar stock: the bars of the bar plan ──────────────────────────────────
  const labels = partLabels(project.assemblies)
  // part-name-ok: the bar plan groups by material and section; the order list names no part here
  const barParts: BarPart[] = boards.filter(isSawn).map((b) => { const d = cuttingDims(b); return { name: b.name, materialId: b.materialId, length: d.length, width: d.width, thickness: d.thickness } })
  if (settings.bars.stockMm > 0) {
    for (const g of planBars(barParts, settings.bars, project.customMaterials)) {
      const m = getMaterialById(g.materialId, project.customMaterials)
      notes.add('barNoPrice')
      if (g.tooLong.length) notes.add('tooLong')
      lines.push({
        group: 'bar', key: `bar:${g.materialId}:${g.width}:${g.thickness}`, name: m ? (lang === 'de' ? m.name : m.nameEn) : g.materialId,
        unit: { kind: 'bar', lengthMm: settings.bars.stockMm, widthMm: g.width, thicknessMm: g.thickness }, qty: g.bars.length,
        ...(g.tooLong.length ? { notCounted: g.tooLong.length } : {})
      })
    }
  }

  // ── fasteners, and parts bought ready ────────────────────────────────────
  for (const f of fastenerSummary(activeJoints(project).map((j) => j.joint))) {
    lines.push({ group: 'fastener', key: `f:${f.type}:${f.diameter}:${f.length}:${f.headType ?? ''}:${f.material ?? ''}`, name: f.type, unit: { kind: 'piece' },
      qty: Math.ceil(f.qty - EPS), ...(Math.abs(f.qty - Math.ceil(f.qty - EPS)) > EPS ? { exactQty: f.qty } : {}), fastener: f })
  }
  const items = new Map<string, OrderLine>()
  for (const b of boards.filter((x) => !isSawn(x))) {
    const key = `item:${b.name}:${b.width}x${b.height}x${b.depth}` // part-name-ok: the grouping key; the line names the labels (parts)
    const line = items.get(key) ?? { group: 'item' as const, key, name: b.name, unit: { kind: 'piece' as const }, qty: 0, parts: [] } // part-name-ok: the labels are in parts
    line.qty++
    line.parts!.push(partTitle(labels.get(b.id), b.name))
    items.set(key, line)
  }
  lines.push(...items.values())

  if (lines.some((l) => l.total === undefined)) notes.add('noPrice')
  const total = cents(lines.reduce((s, l) => s + (l.total ?? 0), 0))
  const order = (l: OrderLine): string => `${GROUPS.indexOf(l.group)}|${l.forItems ? 1 : 0}|${l.name}|${l.key}`
  lines.sort((a, b) => order(a).localeCompare(order(b)))
  return { lines, notes: NOTE_ORDER.filter((n) => notes.has(n)), total, settings }
}
const NOTE_ORDER: OrderNote[] = ['noPrice', 'missing', 'mixedPrice', 'guidePrice', 'sheetPrice', 'barNoPrice', 'unplaced', 'tooLong', 'rounded', 'notListed']

// ── cells, print and CSV ────────────────────────────────────────────────────

export interface OrderText {
  group: Record<OrderGroup, string>
  /** "Stück", "Platte 2800 × 2070 × 18 mm", "Stab 4000 × 45 × 45 mm" */
  unit: (u: OrderUnit) => string
  money: (v: number) => string
  /** what a line without a price reads */
  noPrice: string
  /** after a missing item's name */
  missing: string
  /** after a guide price */
  guide: string
  /** "für Musterschiene" */
  forItems: (names: string) => string
  /** "auch: …" */
  alsoNames: (names: string) => string
  /** "n nicht gezählt" */
  notCounted: (n: number) => string
  /** "aufgerundet von 1,5" */
  rounded: (exact: number) => string
  /** a fastener in words */
  fastener: (f: FastenerRow) => string
  notes: Record<OrderNote, string>
}

/** qty stays a number, so a spreadsheet reads it as one */
export interface OrderCells { group: string; articleNo: string; name: string; qty: number; unit: string; unitPrice: string; total: string }

/** The cells of one line, the same in the panel, the print and the CSV */
export function orderLineCells(l: OrderLine, x: OrderText): OrderCells {
  const extra = [
    l.missing ? x.missing : '',
    l.forItems ? x.forItems(l.forItems.join(', ')) : '',
    l.alsoNames ? x.alsoNames(l.alsoNames.join(', ')) : '',
    l.parts ? l.parts.join(', ') : '',
    l.notCounted ? x.notCounted(l.notCounted) : '',
    l.exactQty !== undefined ? x.rounded(l.exactQty) : ''
  ].filter(Boolean)
  const name = (l.fastener ? x.fastener(l.fastener) : l.name) + (l.manufacturer ? ` · ${l.manufacturer}` : '') + (extra.length ? ` (${extra.join('; ')})` : '')
  return {
    group: x.group[l.group], articleNo: l.articleNo ?? '', name, qty: l.qty, unit: x.unit(l.unit),
    unitPrice: l.unitPrice !== undefined ? x.money(l.unitPrice) + (l.priceFrom === 'guide' ? ` (${x.guide})` : '') : x.noPrice,
    total: l.total !== undefined ? x.money(l.total) : x.noPrice
  }
}

/** The notes under the list, worded */
export const orderNotes = (list: OrderList, x: OrderText): string[] => list.notes.map((n) => x.notes[n])

/** CSV rows: header, the lines, the total, the notes */
export function orderCsvRows(list: OrderList, x: OrderText, header: Record<keyof OrderCells, string>, totalLabel: string): (string | number)[][] {
  const keys: (keyof OrderCells)[] = ['group', 'articleNo', 'name', 'qty', 'unit', 'unitPrice', 'total']
  return [
    keys.map((k) => header[k]),
    ...list.lines.map((l) => { const c = orderLineCells(l, x); return keys.map((k) => c[k]) }),
    ['', '', totalLabel, '', '', '', x.money(list.total)],
    ...orderNotes(list, x).map((n) => [n])
  ]
}

/** The printed table body (a heading row per group) and the notes, as HTML; every text escaped */
export function orderPrintParts(list: OrderList, x: OrderText): { body: string; notes: string } {
  const td = (s: string | number, cls = ''): string => `<td${cls ? ` class="${cls}"` : ''}>${escapeHtml(String(s))}</td>`
  const body = GROUPS.map((g) => {
    const lines = list.lines.filter((l) => l.group === g)
    if (!lines.length) return ''
    return `<tr class="g"><td colspan="6">${escapeHtml(x.group[g])}</td></tr>` + lines.map((l) => {
      const c = orderLineCells(l, x)
      return `<tr>${td(c.articleNo)}${td(c.name)}${td(c.qty, 'r')}${td(c.unit)}${td(c.unitPrice, 'r')}${td(c.total, 'r')}</tr>`
    }).join('')
  }).join('')
  return { body, notes: orderNotes(list, x).map((n) => `<p>${escapeHtml(n)}</p>`).join('') }
}

/** For tests and the panel: the boards an order list counts */
export const orderedBoards = (project: Pick<Project, 'assemblies'>): Board[] => activeAssemblies(project).flatMap((a) => a.boards)
