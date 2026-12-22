import { PART_ORIGINS, type Board, type MaterialGrade, type PartOrigin, type Project } from '../types/furniture'
import { stockKey, type StockId } from './stockForms'
import { activeAssemblies, activeJoints } from './activeParts'
import { hardwareById, hardwarePrice } from '../data/hardware'
import { getMaterialById } from '../data/materials'
import { resolvePrice } from '../data/defaultPrices'
import { nestBoards, type SheetGrain } from './nesting'
import { barPartOf, barPieceIds, barSectionKey, planBars, rawSection, type BarSettings } from './barCutting'
import { workshopOf } from './workshopSettings'
import { itemSize, supplyUnits, unitName, type SupplyUnit } from './supplyUnits'
import { profileText, type Profile } from './pieces'
import { kindName, placelessName } from './nameWords'
import { fastenerPieces, fastenerSummary, type FastenerRow } from './usage'
import { partLabelsIn, partTitle } from './partLabel'
import { escapeHtml } from './textSafety'
import { printTextsOf, type PrintTally } from './textMarks'
import type { TextHolder } from './texts'
import { recordingTexts, type ListTexts, type SaidText } from './cutListDocument'
import { boxesOf, consumableQty, consumables, gluedOtherwise, type Consumable, type ConsumableUnit } from './consumables'
import { releaseSnapshot } from './release'
import { notOkOf, partNoteWarn, type PartNotesInput } from './partNotes'
import { gradeApplies } from './materialGrades'

/**
 * The order list (spec 04): what must be bought for the assemblies that count (the tick, utils/activeParts), one
 * line per thing to order.
 *  - Hardware and its accessories, grouped by article number: two items, or an item and an accessory, with the
 *    same article number are one line; without one, an item is its own line and an accessory one per item.
 *    Accessories count per piece of their item (HardwareAccessory.quantity), and a share is rounded up.
 *  - Sheet material: the sheets of the sheet layout (utils/nesting nestBoards) at the material's own sheet size
 *    (Project.materialStock) or the size given, per material and thickness, priced as price per m² × sheet area where
 *    the material has a price. A sheet form with a planing allowance (a glued sheet of solid wood, decision 0205) is
 *    ordered at its raw thickness, and the line names the finished one and what each part is cut out larger by.
 *  - Bar stock: the bars of the bar plan (utils/barCutting planBars), per material and section, at the
 *    material's own bar length or the one given; the app keeps no price per bar, so they read "no price". A material
 *    with a planing allowance (StockForm.allowanceMm, decision 0202) is ordered at its raw section, and the line
 *    names the finished one.
 *  - By the piece (counted per material and finished size) and by the m² (per material and thickness, priced per m²),
 *    a cut order per supplier with the finished sizes (stone, glass, metal, or a part cut by the supplier), and the
 *    parts made to measure after a site survey, with their planned size (utils/stockForms partSupply, decisions 0134,
 *    0135). What is made from stock on hand is listed apart and not counted in the total: sheets, bars, pieces, m²,
 *    and a part of a material the supplier cuts whose material is on hand (its finished size, with the note that
 *    cutting it is not in the list).
 *  - A graded solid wood (Project.materialGrades, decision 0154) is ordered as graded: every line of that material
 *    names its strength class and the source of the grading (`grade`).
 *  - Stock on hand as quantities (Project.stockOnHand, decision 0203): whole sheets, whole bars or m² of a material
 *    are set against what the plan needs. The parts marked as from stock take from it first; what is left is set
 *    against the bought line, which then orders the rest and says its need and what is on hand. More parts marked as
 *    from stock than is on hand is said on the stock line (`short`), never ordered silently.
 *  - Fasteners from the joints, summed by the one rule (utils/usage fastenerSummary), and parts that are not sawn
 *    (appliances, bought parts, parts bought ready) as items; neither has a price.
 *  - What is bought as one piece is one line (utils/supplyUnits, decision 0472): a profile drawn as several plates at its
 *    section and length, an appliance drawn as several boxes once. Equal bought parts — one material, one size, names
 *    that differ only in where the part sits ("Musterfuß links", "Musterfuß, Pfosten 2"; utils/nameWords placelessName) —
 *    are counted in one line under what their names share, and a note says so (`sameKind`). Any other word that differs,
 *    a model or a colour, keeps them apart. What the project does not say is one piece stays apart, and a note says how
 *    to say it (`onePiece`).
 * With `groupBy: 'origin'` the lines stand under where they come from (Board.origin) instead of what they are.
 * A price the app does not have is never 0: the line reads "no price" and the total says it is too low. Print and
 * CSV come from the same cells (orderLineCells), as in the cost list.
 * Every line says its state (`state`, decision 0204): ready to order, open with what it waits for (a site survey, parts
 * in no count, an item not known, stock on hand that is short, an entry of the design module on its parts that is not OK
 * yet), an estimate (consumables), or unknown where the entries cannot be read. A line of a material that cannot be
 * bought again says so (`oneOff`, StockForm.oneOff).
 * The list states the model it was made from (`model`, decision 0202): the fingerprint a release of this state would
 * keep (utils/release), so a printed list can be held against the binder's cover, the manifest or a release.
 * In two languages (spec 13, decision 0425): every name a line says — a fitting's and a material's by their two names,
 * an accessory's, a part's, the source of a grading — is said in the list's language through its resolver; the lines,
 * their keys, order and quantities come from the texts as the file holds them, so the list is the same in both.
 */

export interface OrderSettings {
  /** The sheet size the sheet layout is made for, mm (a material with its own size, Project.materialStock, takes that) */
  sheetWidthMm: number
  sheetHeightMm: number
  kerfMm: number
  allowRotation?: boolean
  sheetGrain?: SheetGrain
  /** The stock bars of the bar plan (a material with its own bar length takes that) */
  bars: BarSettings
  /** The headings the lines stand under: what they are (missing, as before) or where the parts come from (decision 0135) */
  groupBy?: 'kind' | 'origin'
}

/** As the sheet layout and the cut list start: the workshop settings' start values (utils/workshopSettings) */
export const DEFAULT_ORDER_SETTINGS: OrderSettings = orderSettingsOf({})

/** The order list's settings from the project's workshop settings (decision 0265): the sheets and bars of the sheet layout
 *  and the bar plan, as they lay them out */
export function orderSettingsOf(project: Partial<Pick<Project, 'workshopSettings'>>, groupBy?: 'kind' | 'origin'): OrderSettings {
  const { sheet, bars } = workshopOf(project)
  return { sheetWidthMm: sheet.widthMm, sheetHeightMm: sheet.heightMm, kerfMm: sheet.kerfMm, allowRotation: sheet.allowRotation, sheetGrain: sheet.grain, bars, ...(groupBy ? { groupBy } : {}) }
}

/** What a line is: hardware, sheets, bars, pieces, m², a supplier's cut order, parts after a site survey, sheets and
 *  bars from stock on hand, fasteners, parts bought ready (decisions 0134, 0135) */
export type OrderGroup = 'hardware' | 'sheet' | 'bar' | 'piece' | 'area' | 'supplier' | 'survey' | 'stock' | 'fastener' | 'consumable' | 'item'
export type OrderUnit =
  /** a piece of hardware, or one bought part or appliance (`sizeMm`: as it is drawn) */
  | { kind: 'piece'; sizeMm?: [number, number, number] }
  | { kind: 'sheet'; widthMm: number; heightMm: number; thicknessMm: number }
  /** a bar; `profile`: an angle, a channel … whose section measures width × thickness */
  | { kind: 'bar'; lengthMm: number; widthMm: number; thicknessMm: number; profile?: Profile }
  /** m² of a material and thickness (tiles, cork) */
  | { kind: 'area'; thicknessMm: number }
  /** one finished part: a supplier's cut, a part after a site survey, a part counted by the piece. `profile`: a length
   *  of a profile; `plates`: a body drawn as that many plates, by its outer sizes (utils/supplyUnits) */
  | { kind: 'cut'; lengthMm: number; widthMm: number; thicknessMm: number; profile?: Profile; plates?: number }
  /** an amount of a consumable (utils/consumables, decision 0155): kg of glue, litres of oil, cartridges of silicone */
  | { kind: 'amount'; unit: ConsumableUnit }

/** What a line that is not ready to order waits for (decision 0204) */
export type OrderOpen =
  /** its parts are made to measure after a site survey: the sizes are planned */
  | 'survey'
  /** parts of it are in no count: they fit on no sheet, or are longer than a bar */
  | 'notCounted'
  /** the item or the material is neither the project's nor the catalogue's */
  | 'missing'
  /** more is marked as made from stock on hand than is on hand */
  | 'stockShort'
  /** an entry of the design module that names one of its parts is not OK yet, or a requirement on it is not met */
  | 'entries'

/**
 * Whether a line can be ordered as it stands (decision 0204): `ready` when the app knows of nothing open on it, `open`
 * with what it waits for, `estimate` for an amount estimated from guide values, `unknown` when what the design module
 * says about its parts cannot be read. Ready is no check of the design: it says that no size, kind or quantity of the
 * line waits for something the list knows of.
 */
export interface OrderState {
  state: 'ready' | 'open' | 'estimate' | 'unknown'
  why: OrderOpen[]
  /** `entries`: what the design module says, in its words ("Nicht OK – ungeprüft: E3") */
  entries?: string[]
  /** `unknown`: why the entries cannot be read */
  problem?: string
}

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
  /** Screws and nails: the boxes they are bought in (utils/consumables boxesOf, decision 0155) */
  box?: { per: number; count: number; guide: boolean }
  /** A consumable estimated from the model (utils/consumables): what it is estimated from, for the words */
  consumable?: Consumable
  /** An item line: the parts, by label; a piece of several plates by its main plate */
  parts?: string[]
  /** How many plates of the drawing the pieces of the line are, when a piece of it is drawn as more than one */
  plates?: number
  /** Where what the line orders comes from (decision 0135): hardware, fasteners and items are bought ready */
  origin: PartOrigin
  /** A supplier's cut order: the supplier, when the material's stock form names one */
  supplier?: string
  /** A sheet or bar of the material's own size (Project.materialStock) */
  ownSize?: boolean
  /** A bar bought rough (decision 0202): the unit is the raw section; this is the finished one and the allowances.
   *  A sheet planed to thickness (decision 0205): the unit's thickness is the raw one; this is the finished thickness,
   *  the allowance on it, and what each part is cut out longer and wider by (no `widthMm`: a sheet has no section) */
  rough?: { widthMm?: number; thicknessMm: number; allowanceMm: number; lengthAllowanceMm: number }
  /** A line of sheets, bars or m²: what a quantity on hand would be of (utils/stockForms stockKey, decision 0203) */
  stockId?: StockId
  /** A bought line with stock on hand set against it: what the plan takes (`qty` is then what is left to order) */
  need?: number
  /** The quantity on hand: on a bought line what is set against its need, on a stock line all that is stated */
  onHand?: number
  /** A stock line: the parts marked as from stock on hand take this much more than is on hand */
  short?: number
  /** The parts the line is for, by id (a fastener line: the parts its joints join); read for the line's state */
  partIds?: string[]
  /** Whether the line can be ordered as it stands, and what it waits for (decision 0204); set on every line */
  state?: OrderState
  /** Its material cannot be bought again (StockForm.oneOff, decision 0204): there is no second piece */
  oneOff?: boolean
  /** Its material is a graded solid wood (Project.materialGrades, decision 0154): the class and the source of the
   *  grading, to be ordered as graded */
  grade?: MaterialGrade
}

export type OrderNote = 'noPrice' | 'guidePrice' | 'sheetPrice' | 'missing' | 'unplaced' | 'tooLong' | 'rounded' | 'barNoPrice' | 'mixedPrice' | 'notListed'
  | 'supplierCut' | 'survey' | 'stock' | 'stockCut' | 'areaPrice' | 'consumable' | 'rough' | 'roughSheet' | 'onHand' | 'stockShort' | 'state' | 'oneOff' | 'onePiece' | 'sameKind'

/** What the list does not hold, named in its foot note — only what really is not in it: edge banding and drilling
 *  always (the list has no such lines), glue and finishes only while no consumable line estimates them, and the
 *  adhesive of the glued joints that take no wood glue (`count` of them, utils/consumables gluedOtherwise) */
export interface NotListed { what: 'edgeBanding' | 'glue' | 'finish' | 'drilling' | 'otherAdhesive'; count?: number }

export interface OrderList {
  lines: OrderLine[]
  notes: OrderNote[]
  /** What the foot note "not in the list" names */
  notListed: NotListed[]
  /** The sum of the lines that have a price */
  total: number
  settings: OrderSettings
  /** The model state the list was made from: the fingerprint of the parts that count and what they are made of
   *  (utils/release releaseSnapshot). Another fingerprint: the model changed, the list no longer holds. */
  model: string
  /** What the list said in the other language and what no person read (the line its print and CSV say about its texts) */
  tally: PrintTally
  /** The texts the list said: what a document that prints it says again through its own resolver (sayAgain) */
  said: SaidText[]
}

const EPS = 1e-9
const cents = (v: number): number => Math.round(v * 100) / 100

/** A hardware item's or accessory's unit price as the list takes it: the one rule of data/hardware.ts hardwarePrice
 *  (decisions 0267, 0272) — none for a price not given and none for 0, which the file cannot tell from "not given". A
 *  material's own price of 0 is an explicit key of Project.materialPrices and stays a price: this is not used for materials. */
export const givenPrice = (p: number | undefined): number | undefined => (p === undefined ? undefined : hardwarePrice({ unitPrice: p }))

/** The sum leaves out a line that has no price (and is no stock on hand): it is only a lower bound, said so everywhere */
export const orderTotalIncomplete = (list: Pick<OrderList, 'notes'>): boolean => list.notes.includes('noPrice')
export const ORDER_GROUPS: OrderGroup[] = ['hardware', 'sheet', 'bar', 'piece', 'area', 'supplier', 'survey', 'stock', 'fastener', 'consumable', 'item']
const GROUPS = ORDER_GROUPS

/** One contribution to a hardware line: an item or an accessory of one item; `sortName` the name as the file holds it */
interface Part { group: 'item' | 'accessory'; qty: number; unitPrice?: number; name: string; sortName: string; forItem?: string; manufacturer?: string; missing?: boolean }

/** Any object as the owner of texts: a catalogue's item has no translations, and reads as the file holds it */
const holder = (x: object): TextHolder & object => x

/** `partNotes`: what the optional design module says per part (utils/partNotes), for the lines' state; without it no
 *  line waits for an entry. `tx`: the resolver the list says its names with, in its language (spec 13; missing: a
 *  print's in `lang`) */
export function orderList(project: Project, settings: OrderSettings, lang: 'de' | 'en', partNotes?: PartNotesInput, tx: ListTexts = printTextsOf(project, lang)): OrderList {
  // every text through `say`, which notes it for a document that prints the list (OrderList.said)
  const { say, take } = recordingTexts(tx)
  const active = activeAssemblies(project)
  const boards = active.flatMap((a) => a.boards)
  const lines: OrderLine[] = []
  const notes = new Set<OrderNote>(['notListed'])
  // what each line is sorted by, by its key: its name as the file holds it, so the order is the same in both languages
  const sortNames = new Map<string, string>()

  // ── hardware and accessories, by article number ──────────────────────────
  const hw = new Map<string, { articleNo?: string; parts: Part[] }>()
  const add = (key: string, articleNo: string | undefined, p: Part): void => {
    const e = hw.get(key) ?? { ...(articleNo ? { articleNo } : {}), parts: [] }
    e.parts.push(p)
    hw.set(key, e)
  }
  const counts = new Map<string, number>()
  for (const b of boards) for (const h of b.hardware ?? []) if (h.quantity > 0) counts.set(h.hardwareId, (counts.get(h.hardwareId) ?? 0) + h.quantity)
  // the parts each hardware line is for: the parts that carry the item (an accessory: its item's parts)
  const hwParts = new Map<string, Set<string>>()
  const carriers = (hardwareId: string, key: string): void => {
    const ids = hwParts.get(key) ?? new Set<string>()
    for (const b of boards) if ((b.hardware ?? []).some((h) => h.hardwareId === hardwareId && h.quantity > 0)) ids.add(b.id)
    hwParts.set(key, ids)
  }
  for (const [id, qty] of counts) {
    const item = hardwareById(id, project.customHardware)
    // a fitting by its two names, in the list's language
    const name = item ? say.printPair(item) : id
    const art = item?.articleNo?.trim()
    // a price of 0 is a price not given (the item's field cannot be left empty): never €0,00 (decision 0267)
    add(art ? `art:${art}` : `hw:${id}`, art, { group: 'item', qty, unitPrice: givenPrice(item?.unitPrice), name, sortName: item ? item.name : id, manufacturer: item?.manufacturer, missing: !item })
    carriers(id, art ? `art:${art}` : `hw:${id}`)
    ;(item?.accessories ?? []).forEach((a, i) => {
      const aArt = a.articleNo?.trim()
      // text-ok: the line's key and sort name, the accessory's name as the file holds it
      const key = aArt ? `art:${aArt}` : `acc:${id}:${a.name}`, sortName = a.name
      add(key, aArt, { group: 'accessory', qty: a.quantity * qty, unitPrice: givenPrice(a.unitPrice), name: say('hardware', holder(item!), `accessories[${i}].name`), sortName, forItem: name })
      carriers(id, key)
    })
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
    sortNames.set(key, first.sortName)
    lines.push({
      group: 'hardware', key, ...(e.articleNo ? { articleNo: e.articleNo } : {}), name: first.name,
      ...(first.manufacturer ? { manufacturer: first.manufacturer } : {}),
      ...(names.length > 1 ? { alsoNames: names.filter((n) => n !== first.name) } : {}),
      ...(forItems.length && !e.parts.some((p) => p.group === 'item') ? { forItems } : {}),
      unit: { kind: 'piece' }, qty, ...(Math.abs(exact - qty) > EPS ? { exactQty: Math.round(exact * 1000) / 1000 } : {}),
      ...(unitPrice !== undefined ? { unitPrice, total: cents(qty * unitPrice), priceFrom: 'item' as const } : {}),
      ...(e.parts.some((p) => p.missing) ? { missing: true } : {}),
      origin: 'ready', partIds: [...(hwParts.get(key) ?? [])]
    })
  }

  // a material by its two names in the list's language; sorted by its name of the field `name`, the same in both
  const materialName = (id: string): { name: string; known: boolean } => {
    const m = getMaterialById(id, project.customMaterials)
    return { name: m ? say.printPair(m) : id, known: !!m }
  }
  const materialSortName = (id: string): string => getMaterialById(id, project.customMaterials)?.name ?? id
  // a graded solid wood is ordered as graded: its class and source on every line of the material (decision 0154); the
  // source as the list says it, in its language
  const gradeOf = (id: string): { grade?: MaterialGrade } => {
    const g = project.materialGrades?.[id]
    if (!g || !gradeApplies(getMaterialById(id, project.customMaterials))) return {}
    // text-ok: a grading whose material id the rule cannot address keeps its source as the file holds it (known defect E55)
    const source = /[.[\]]/.test(id) ? g.source : say('project', project, `materialGrades.${id}.source`)
    return { grade: { ...g, ...(source ? { source } : {}) } }
  }

  // ── sheet material: the sheets of the layout, each material on its own size (decision 0134) ──
  const { sheetWidthMm: sw, sheetHeightMm: sh } = settings
  const stock = project.materialStock
  if (sw > 0 && sh > 0 && boards.length) {
    const nest = nestBoards(boards, sw, sh, settings.kerfMm, settings.allowRotation ?? false, project.customMaterials, { sheetGrain: settings.sheetGrain, stock })
    for (const g of nest.groups) {
      const m = materialName(g.materialId)
      if (g.unplacedCount > 0) notes.add('unplaced')
      // planed to thickness (decision 0205): the raw thickness is what is ordered, the finished one is named
      const unit = { kind: 'sheet' as const, widthMm: g.sheetWidth, heightMm: g.sheetHeight, thicknessMm: g.thickness + g.allowanceMm }
      const roughSheet = g.allowanceMm || g.trimMm
      if (roughSheet) notes.add('roughSheet')
      const base = { name: m.name, unit, qty: g.sheets.length,
        ...(roughSheet ? { rough: { thicknessMm: g.thickness, allowanceMm: g.allowanceMm, lengthAllowanceMm: g.trimMm } } : {}), ...(g.unplacedCount > 0 ? { notCounted: g.unplacedCount } : {}), ...(!m.known ? { missing: true } : {}), ...(g.ownSize ? { ownSize: true } : {}),
        stockId: { kind: 'sheet' as const, materialId: g.materialId, thicknessMm: g.thickness }, ...gradeOf(g.materialId),
        partIds: [...g.sheets.flatMap((s) => s.placed.map((p) => p.boardId)), ...g.unplaced.map((p) => p.boardId)], ...(g.oneOff ? { oneOff: true } : {}) }
      // from stock on hand: what the layout takes, not ordered
      if (g.fromStock) { notes.add('stock'); lines.push({ group: 'stock', key: `stock:sheet:${g.materialId}:${g.thickness}`, ...base, origin: 'stock' }); continue }
      const price = m.known ? resolvePrice(g.materialId, project.materialPrices) : { price: 0, source: 'none' as const }
      const unitPrice = price.source !== 'none' ? cents((price.price * g.sheetWidth * g.sheetHeight) / 1e6) : undefined
      if (price.source === 'default') notes.add('guidePrice')
      if (unitPrice !== undefined) notes.add('sheetPrice')
      lines.push({
        group: 'sheet', key: `sheet:${g.materialId}:${g.thickness}`, ...base,
        ...(unitPrice !== undefined ? { unitPrice, total: cents(unitPrice * g.sheets.length), priceFrom: price.source === 'project' ? 'project' as const : 'guide' as const } : {}),
        origin: 'purchase'
      })
    }
  }

  // ── bar stock: the bars of the bar plan, each material on its own length ──
  const labels = partLabelsIn(project.assemblies, say)
  // what is ordered one by one: a part, or a piece of several plates as the one thing it is bought as (decision 0472)
  const units = supplyUnits(boards, project.customMaterials, stock)
  if (settings.bars.stockMm > 0) {
    for (const g of planBars(units.filter((u) => u.supply.kind === 'bar').map(barPartOf), settings.bars, project.customMaterials, stock)) {
      const m = materialName(g.materialId)
      if (g.tooLong.length) notes.add('tooLong')
      // bought rough: the raw section is what is ordered (also what is taken from stock), the finished one is named
      const raw = rawSection(g)
      const rough = g.allowanceMm || g.lengthAllowanceMm
      if (rough) notes.add('rough')
      const base = {
        name: m.name, unit: { kind: 'bar' as const, lengthMm: g.stockMm, widthMm: raw.width, thicknessMm: raw.thickness, ...(g.profile ? { profile: g.profile } : {}) }, qty: g.bars.length,
        ...(g.tooLong.length ? { notCounted: g.tooLong.length } : {}), ...(g.stockMm !== settings.bars.stockMm ? { ownSize: true } : {}),
        ...(rough ? { rough: { widthMm: g.width, thicknessMm: g.thickness, allowanceMm: g.allowanceMm, lengthAllowanceMm: g.lengthAllowanceMm } } : {}),
        // a quantity on hand is of a plain section (Project.stockOnHand has no profile): a profile's line has none
        ...(g.profile ? {} : { stockId: { kind: 'bar' as const, materialId: g.materialId, thicknessMm: g.thickness, widthMm: g.width } }), ...gradeOf(g.materialId),
        partIds: [...g.bars.flatMap((b) => b.pieces), ...g.tooLong].flatMap(barPieceIds), ...(g.oneOff ? { oneOff: true } : {})
      }
      const key = `${g.fromStock ? 'stock:' : ''}bar:${g.materialId}:${barSectionKey(g)}`
      sortNames.set(key, materialSortName(g.materialId))
      if (g.fromStock) { notes.add('stock'); lines.push({ group: 'stock', key, ...base, origin: 'stock' }); continue }
      notes.add('barNoPrice')
      lines.push({ group: 'bar', key, ...base, origin: 'purchase' })
    }
  }

  // ── by the piece, by the m², the suppliers' cut orders, parts after a site survey (decisions 0134, 0135) ──
  const byKey = new Map<string, OrderLine & { exactArea?: number }>()
  for (const u of units) {
    const { board: b, supply } = u
    if (supply.kind === 'sheet' || supply.kind === 'bar' || supply.kind === 'ready') continue
    const m = materialName(b.materialId)
    // a profile and a body of plates of the same outer sizes as a plain part are another thing to order
    const shape = u.profile ? `:${u.profile.shape}${u.profile.wallMm}` : u.piece && !u.piece.section ? `:${u.ids.length}` : ''
    const size = `${u.length}x${u.width}x${u.thickness}${shape}`
    const cut = { kind: 'cut' as const, lengthMm: u.length, widthMm: u.width, thicknessMm: u.thickness, ...(u.profile ? { profile: u.profile } : {}), ...(u.piece && !u.piece.section ? { plates: u.ids.length } : {}) }
    const label = partTitle(labels.get(b.id), unitName(u, (x) => say('board', x, 'name')))
    const fromStock = (supply.kind === 'piece' || supply.kind === 'area') && supply.fromStock
    const add = (key: string, line: () => OrderLine & { exactArea?: number }, area = 0): void => {
      const l = byKey.get(key) ?? { ...line(), ...gradeOf(b.materialId) }
      sortNames.set(key, materialSortName(b.materialId))
      l.qty++
      if (area) l.exactArea = (l.exactArea ?? 0) + area
      if (supply.kind !== 'area') l.parts = [...(l.parts ?? []), label]
      countUnit(l, u)
      // a material that cannot be bought again (StockForm.oneOff) says so on its line, whatever its form
      if (supply.kind !== 'survey' && supply.oneOff) l.oneOff = true
      byKey.set(key, l)
    }
    if (supply.kind === 'piece') {
      add(`${fromStock ? 'stock:' : ''}piece:${b.materialId}:${size}`, () => ({ group: fromStock ? 'stock' : 'piece', key: `${fromStock ? 'stock:' : ''}piece:${b.materialId}:${size}`, name: m.name, unit: cut, qty: 0, origin: fromStock ? 'stock' : 'purchase', ...(!m.known ? { missing: true } : {}) }))
    } else if (supply.kind === 'area') {
      const sqm = (u.length * u.width) / 1e6
      add(`${fromStock ? 'stock:' : ''}area:${b.materialId}:${u.thickness}`, () => ({ group: fromStock ? 'stock' : 'area', key: `${fromStock ? 'stock:' : ''}area:${b.materialId}:${u.thickness}`, name: m.name, unit: { kind: 'area', thicknessMm: u.thickness }, qty: 0, origin: fromStock ? 'stock' : 'purchase', ...(!m.known ? { missing: true } : {}),
        stockId: { kind: 'area', materialId: b.materialId, thicknessMm: u.thickness } }), sqm)
    } else if (supply.kind === 'supplierCut' && supply.fromStock) {
      // its material is on hand: not in a supplier's order, listed with the stock on hand at its finished size
      add(`stock:cut:${b.materialId}:${size}`, () => ({ group: 'stock', key: `stock:cut:${b.materialId}:${size}`, name: m.name, unit: cut, qty: 0, origin: 'stock', ...(!m.known ? { missing: true } : {}) }))
      notes.add('stock'); notes.add('stockCut')
    } else if (supply.kind === 'supplierCut') {
      const who = supply.supplier ?? ''
      add(`cut:${who}:${b.materialId}:${size}`, () => ({ group: 'supplier', key: `cut:${who}:${b.materialId}:${size}`, name: m.name, unit: cut, qty: 0, origin: 'supplier', ...(who ? { supplier: who } : {}), ...(!m.known ? { missing: true } : {}) }))
      notes.add('supplierCut')
    } else {
      add(`survey:${b.materialId}:${size}`, () => ({ group: 'survey', key: `survey:${b.materialId}:${size}`, name: m.name, unit: cut, qty: 0, origin: 'survey', ...(!m.known ? { missing: true } : {}) }))
      notes.add('survey')
    }
  }
  for (const l of byKey.values()) {
    const { exactArea, ...line } = l
    if (exactArea === undefined) { lines.push(line); continue }
    // m²: the face area of the parts as sawn, to the next 0.01 m², priced by the price per m² where there is one
    const qty = Math.ceil(exactArea * 100 - EPS) / 100
    const price = line.missing ? { price: 0, source: 'none' as const } : resolvePrice(line.key.split(':').slice(-2, -1)[0], project.materialPrices)
    if (line.group === 'stock') { notes.add('stock'); lines.push({ ...line, qty }); continue }
    if (price.source === 'default') notes.add('guidePrice')
    if (price.source !== 'none') notes.add('areaPrice')
    lines.push({
      ...line, qty, ...(Math.abs(exactArea - qty) > EPS ? { exactQty: Math.round(exactArea * 10000) / 10000 } : {}),
      ...(price.source !== 'none' ? { unitPrice: price.price, total: cents(price.price * qty), priceFrom: price.source === 'project' ? 'project' as const : 'guide' as const } : {})
    })
  }

  // ── fasteners, and parts bought ready ────────────────────────────────────
  const fastenerKey = (f: FastenerRow): string => `f:${f.type}:${f.diameter}:${f.length}:${f.headType ?? ''}:${f.material ?? ''}`
  // the parts a fastener line is for: the two parts of every joint that uses it
  const joined = new Map<string, Set<string>>()
  for (const { joint } of activeJoints(project)) for (const f of fastenerSummary([joint])) {
    const ids = joined.get(fastenerKey(f)) ?? new Set<string>()
    ids.add(joint.boardA); ids.add(joint.boardB)
    joined.set(fastenerKey(f), ids)
  }
  for (const f of fastenerSummary(activeJoints(project).map((j) => j.joint))) {
    // whole pieces, the exact need kept where it was no whole number: the one count the instruction's cover reads too
    // (utils/usage fastenerPieces, decision 0392); screws and nails by the box as well (decision 0155): the pieces stay
    // what the plan uses
    const pieces = fastenerPieces(f)
    const box = boxesOf(f.type, pieces.qty, project)
    lines.push({ group: 'fastener', key: fastenerKey(f), name: f.type, unit: { kind: 'piece' },
      ...pieces, fastener: f, ...(box ? { box } : {}), origin: 'ready',
      partIds: [...(joined.get(fastenerKey(f)) ?? [])] })
  }
  // consumables estimated from the model (utils/consumables, decision 0155): no price, said as an estimate
  for (const c of consumables(project)) {
    notes.add('consumable')
    const qty = consumableQty(c)
    lines.push({ group: 'consumable', key: `c:${c.kind}:${c.finish ?? ''}`, name: c.kind, unit: { kind: 'amount', unit: c.unit }, qty,
      ...(Math.abs(c.amount - qty) > EPS ? { exactQty: c.amount } : {}), consumable: c, origin: 'ready' })
  }
  const items = new Map<string, OrderLine>()
  // the names of the parts of a line: as the file holds them, and in the list's language
  const itemNames = new Map<string, { stored: Set<string>; said: string[] }>()
  for (const u of units) {
    if (u.supply.kind !== 'ready') continue
    const { board: b } = u
    const { key, sizeMm } = itemKey(u)
    // the part's name in the list's language (part-name-ok: the labels are in parts)
    const name = unitName(u, (x) => say('board', x, 'name'))
    // (part-name-ok: it is not shown) text-ok: the sort name, the first part's name as the file holds it
    if (!items.has(key)) sortNames.set(key, b.name)
    const line = items.get(key) ?? { group: 'item' as const, key, name, unit: { kind: 'piece' as const, sizeMm }, qty: 0, parts: [], origin: 'ready' as const }
    line.qty++
    line.parts!.push(partTitle(labels.get(b.id), name))
    countUnit(line, u)
    items.set(key, line)
    const names = itemNames.get(key) ?? { stored: new Set<string>(), said: [] }
    // text-ok: only whether the names of a line differ is read (part-name-ok: it is not shown)
    names.stored.add(b.name)
    names.said.push(name)
    itemNames.set(key, names)
  }
  // equal parts by what their names share apart from their places ("Musterfuß" for "Musterfuß links" and "Musterfuß
  // rechts"); each keeps its own name beside its label
  for (const [key, line] of items) {
    const names = itemNames.get(key)!
    line.name = kindName(names.said)
    if (names.stored.size > 1) notes.add('sameKind')
  }
  lines.push(...items.values())
  // which parts are one piece is the project's to say: how, beside what is bought rather than sawn from a board
  if (units.some((u) => !u.piece && (u.supply.kind === 'ready' || u.supply.kind === 'survey' || u.supply.kind === 'supplierCut' || u.supply.kind === 'piece'
    || (u.supply.kind === 'bar' && getMaterialById(u.board.materialId, project.customMaterials)?.category !== 'solid_wood')))) notes.add('onePiece')

  // ── stock on hand as quantities, set against the need (decision 0203) ────
  for (const e of project.stockOnHand ?? []) {
    const key = stockKey(e)
    const fromStock = lines.find((l) => l.key === `stock:${key}`)
    const bought = lines.find((l) => l.key === key)
    // the parts marked as from stock on hand take from it first; more than is on hand is said, not ordered
    const taken = fromStock?.qty ?? 0
    if (fromStock) {
      fromStock.onHand = e.qty
      if (taken - e.qty > EPS) { fromStock.short = Math.round((taken - e.qty) * 100) / 100; notes.add('stockShort') }
    }
    if (!bought) continue
    const left = Math.max(0, Math.round((e.qty - taken) * 100) / 100)
    if (left <= 0) continue
    bought.need = bought.qty
    bought.onHand = Math.min(left, bought.qty)
    bought.qty = Math.max(0, Math.round((bought.qty - left) * 100) / 100)
    if (bought.unitPrice !== undefined) bought.total = cents(bought.unitPrice * bought.qty)
    notes.add('onHand')
  }

  // ── every line's state: ready to order, or what it waits for (decision 0204) ──
  for (const l of lines) l.state = lineState(l, partNotes)
  if (lines.length) notes.add('state')
  if (lines.some((l) => l.oneOff)) notes.add('oneOff')

  if (lines.some((l) => l.total === undefined && l.group !== 'stock')) notes.add('noPrice')
  const total = cents(lines.reduce((s, l) => s + (l.total ?? 0), 0))
  // by what it is, or by where it comes from first (the order of PART_ORIGINS), then by what it is
  const byOrigin = settings.groupBy === 'origin'
  // the name a line sorts by is the one the file holds (sortNames), so the order is the same in both languages: a
  // line of sheets, bars or m² by its material's
  for (const l of lines) if (!sortNames.has(l.key) && l.stockId) sortNames.set(l.key, materialSortName(l.stockId.materialId))
  const order = (l: OrderLine): string =>
    `${byOrigin ? PART_ORIGINS.indexOf(l.origin) : ''}|${String(GROUPS.indexOf(l.group)).padStart(2, '0')}|${l.supplier ?? ''}|${l.forItems ? 1 : 0}|${sortNames.get(l.key) ?? l.name}|${l.key}`
  lines.sort((a, b) => order(a).localeCompare(order(b)))
  // the foot note names only what really is not in the list
  const estimated = (kind: Consumable['kind']): boolean => lines.some((l) => l.consumable?.kind === kind)
  const otherwise = gluedOtherwise(project)
  const notListed: NotListed[] = [
    { what: 'edgeBanding' }, ...(estimated('glue') ? [] : [{ what: 'glue' as const }]), ...(estimated('finish') ? [] : [{ what: 'finish' as const }]),
    { what: 'drilling' }, ...(otherwise ? [{ what: 'otherAdhesive' as const, count: otherwise }] : [])
  ]
  return { lines, notes: NOTE_ORDER.filter((n) => notes.has(n)), notListed, total, settings, model: releaseSnapshot(project).fingerprint, tally: tx.tally(), said: take() }
}

/** A unit of supply counted into its line: every part it stands for by id, and the plates of a piece drawn as several */
function countUnit(l: OrderLine, u: SupplyUnit): void {
  const before = l.partIds?.length ?? 0
  l.partIds = [...(l.partIds ?? []), ...u.ids]
  if (u.ids.length > 1 || l.plates) l.plates = before + u.ids.length
}

/**
 * What makes two bought things one line, and the size the line says. An appliance: its name and its size as drawn, for
 * another name is another device. A bought part: its material, role and size, whichever way round it stands, and its
 * name without the words that say where it sits (utils/nameWords placelessName) — four feet named by their corners are
 * one thing to buy four of; two brackets of the same size with different model numbers, or a black and a white foot, are
 * two. By the names as the file holds them, so the lines are the same in both languages.
 */
function itemKey(u: SupplyUnit): { key: string; sizeMm: [number, number, number] } {
  const { board: b } = u
  const drawn = itemSize(u)
  // text-ok: the grouping key, the part's name as the file holds it (part-name-ok: the line names the labels, parts)
  if (b.role === 'appliance') return { key: `item:${b.name}:${drawn.join('x')}`, sizeMm: drawn }
  const sizeMm = [...drawn].sort((p, q) => q - p) as [number, number, number]
  // text-ok: the grouping key, the name as the file holds it without its place (part-name-ok: the line names the labels, parts)
  return { key: `item:${placelessName(b.name)}:${b.materialId}:${b.role ?? ''}:${sizeMm.join('x')}`, sizeMm }
}

/**
 * The state of one line (decision 0204). Open: its parts wait for a site survey, some are in no count, the item is not
 * known, the stock on hand is short, or the design module says of one of its parts that an entry is not OK yet or a
 * requirement is not met. A consumable is an estimate. Where the entries cannot be read, a line with parts is unknown:
 * the list cannot tell, and does not say ready.
 */
export function lineState(l: OrderLine, partNotes?: PartNotesInput): OrderState {
  if (l.group === 'consumable') return { state: 'estimate', why: [] }
  const said = (l.partIds ?? []).flatMap((id) => { const n = partNotes?.notes.get(id); return n && partNoteWarn(n) ? [n] : [] })
  const entries = [...new Set([...notOkOf(said), ...said.flatMap((n) => n.checks.filter((c) => c.result !== 'met').map((c) => `${c.text}: ${c.resultText}`))])]
  const why: OrderOpen[] = [
    ...(l.group === 'survey' ? ['survey' as const] : []), ...(l.notCounted ? ['notCounted' as const] : []), ...(l.missing ? ['missing' as const] : []),
    ...(l.short ? ['stockShort' as const] : []), ...(entries.length ? ['entries' as const] : [])
  ]
  if (why.length) return { state: 'open', why, ...(entries.length ? { entries } : {}) }
  if (partNotes?.problem && l.partIds?.length) return { state: 'unknown', why: [], problem: partNotes.problem }
  return { state: 'ready', why: [] }
}
const NOTE_ORDER: OrderNote[] = ['noPrice', 'missing', 'mixedPrice', 'guidePrice', 'sheetPrice', 'areaPrice', 'barNoPrice', 'supplierCut', 'survey', 'stock', 'stockCut', 'onHand', 'stockShort', 'oneOff', 'rough', 'roughSheet', 'consumable', 'unplaced', 'tooLong', 'rounded', 'sameKind', 'onePiece', 'notListed', 'state']

// ── cells, print and CSV ────────────────────────────────────────────────────

export interface OrderText {
  group: Record<OrderGroup, string>
  /** "Stück", "Platte 2800 × 2070 × 18 mm", "Stange 4000 × 45 × 45 mm" */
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
  /** "aus 4 Platten gezeichnet" after a line whose pieces are drawn as several plates; missing: not said */
  plates?: (n: number) => string
  /** "aufgerundet von 1,5" */
  rounded: (exact: number) => string
  /** a fastener in words */
  fastener: (f: FastenerRow) => string
  notes: Record<OrderNote, string>
  /** Where the lines come from, as headings when the list is grouped by origin (decision 0135); missing: the kinds' words */
  origin?: Record<PartOrigin, string>
  /** "Lieferant Steinmetz"; a supplier's cut order whose supplier is not named reads `supplierNone` */
  supplier?: (name: string) => string
  supplierNone?: string
  /** what a line from stock on hand reads where a price would stand ("aus Lager") */
  fromStock?: string
  /** a consumable in words, with what it is estimated from (utils/consumables consumableText); missing: its kind */
  consumable?: (c: Consumable) => string
  /** "2 Pakete à 200" after a fastener line bought by the box; missing: not said */
  box?: (b: { per: number; count: number; guide: boolean }) => string
  /** "roh; fertig 45 × 45 mm, Hobelzugabe 5 mm" after a bar bought rough; missing: not said */
  rough?: (r: NonNullable<OrderLine['rough']>) => string
  /** "Bedarf 5, 2 auf Lager" after a bought line with stock on hand set against it; missing: not said */
  onHand?: (need: number, onHand: number) => string
  /** "2 auf Lager" and, when the parts from stock take more, "es fehlt 1" after a stock line; missing: not said */
  inStock?: (onHand: number, short: number | undefined) => string
  /** a line's state in words: "bestellreif", "offen: nach Aufmaß; E3 ungeprüft", "Schätzung"; missing: not said */
  state?: (s: OrderState) => string
  /** "Einzelstück: nicht nachkaufbar" after a line of a one-off material; missing: not said */
  oneOff?: string
  /** "Sortierklasse: C24 (visuell sortiert, Händler)" after the name of a graded solid wood; missing: not said */
  grade?: (g: MaterialGrade) => string
  /** the foot note "Nicht in der Liste: Kantenband, Bohrbilder" from what the list does not hold; missing: `notes.notListed` */
  notListed?: (items: NotListed[]) => string
  /** the sum when a line has no price: "mind. €12,30 – unvollständig"; missing: the sum alone */
  atLeast?: (money: string) => string
}

/** The sum as the list says it: the money, or "at least … – incomplete" while a line has no price (decision 0267) */
export const orderTotalText = (list: Pick<OrderList, 'notes' | 'total'>, x: Pick<OrderText, 'money' | 'atLeast'>): string =>
  orderTotalIncomplete(list) && x.atLeast ? x.atLeast(x.money(list.total)) : x.money(list.total)

/** qty stays a number, so a spreadsheet reads it as one */
export interface OrderCells { group: string; articleNo: string; name: string; qty: number; unit: string; unitPrice: string; total: string; state: string }

/** The cells of one line, the same in the panel, the print and the CSV */
export function orderLineCells(l: OrderLine, x: OrderText): OrderCells {
  const extra = [
    l.missing ? x.missing : '',
    l.forItems ? x.forItems(l.forItems.join(', ')) : '',
    l.alsoNames ? x.alsoNames(l.alsoNames.join(', ')) : '',
    l.parts ? l.parts.join(', ') : '',
    l.plates && x.plates ? x.plates(l.plates) : '',
    l.notCounted ? x.notCounted(l.notCounted) : '',
    l.exactQty !== undefined ? x.rounded(l.exactQty) : '',
    l.box && x.box ? x.box(l.box) : '',
    l.rough && x.rough ? x.rough(l.rough) : '',
    l.need !== undefined && l.onHand !== undefined && x.onHand ? x.onHand(l.need, l.onHand) : '',
    l.group === 'stock' && l.onHand !== undefined && x.inStock ? x.inStock(l.onHand, l.short) : '',
    l.oneOff && x.oneOff ? x.oneOff : ''
  ].filter(Boolean)
  // a supplier's cut order names its supplier, or says that none is named
  const supplier = l.group === 'supplier' && x.supplier ? ` · ${l.supplier ? x.supplier(l.supplier) : x.supplierNone ?? ''}` : ''
  const what = l.fastener ? x.fastener(l.fastener) : l.consumable && x.consumable ? x.consumable(l.consumable) : l.name
  const grade = l.grade && x.grade ? `, ${x.grade(l.grade)}` : ''
  const name = what + grade + (l.manufacturer ? ` · ${l.manufacturer}` : '') + supplier + (extra.length ? ` (${extra.join('; ')})` : '')
  const none = l.group === 'stock' ? x.fromStock ?? x.noPrice : x.noPrice
  return {
    group: x.group[l.group], articleNo: l.articleNo ?? '', name, qty: l.qty, unit: x.unit(l.unit),
    unitPrice: l.unitPrice !== undefined ? x.money(l.unitPrice) + (l.priceFrom === 'guide' ? ` (${x.guide})` : '') : none,
    total: l.total !== undefined ? x.money(l.total) : none,
    state: l.state && x.state ? x.state(l.state) : ''
  }
}

/**
 * The sections of the list in order, each with its heading and lines: by what they are (ORDER_GROUPS), or by where
 * they come from (PART_ORIGINS) when the list was made with `groupBy: 'origin'`. The panel, the print and the CSV read it.
 */
export function orderSections(list: OrderList, x: OrderText): { id: string; title: string; lines: OrderLine[] }[] {
  const byOrigin = list.settings.groupBy === 'origin' && !!x.origin
  const ids: readonly string[] = byOrigin ? PART_ORIGINS : GROUPS
  return ids.flatMap((id) => {
    const lines = list.lines.filter((l) => (byOrigin ? l.origin : l.group) === id)
    return lines.length ? [{ id, title: byOrigin ? x.origin![id as PartOrigin] : x.group[id as OrderGroup], lines }] : []
  })
}

/** The notes under the list, worded */
export const orderNotes = (list: OrderList, x: OrderText): string[] => list.notes.map((n) => (n === 'notListed' && x.notListed ? x.notListed(list.notListed) : x.notes[n]))

/** CSV rows: header, the lines, the total, the notes */
export function orderCsvRows(list: OrderList, x: OrderText, header: Record<keyof OrderCells, string>, totalLabel: string): (string | number)[][] {
  const keys: (keyof OrderCells)[] = ['group', 'articleNo', 'name', 'qty', 'unit', 'unitPrice', 'total', 'state']
  // the group column says the section the line stands under: its kind, or where it comes from
  const rows = orderSections(list, x).flatMap((s) => s.lines.map((l) => { const c = { ...orderLineCells(l, x), group: s.title }; return keys.map((k) => c[k]) }))
  return [
    keys.map((k) => header[k]),
    ...rows,
    ['', '', totalLabel, '', '', '', orderTotalText(list, x), ''],
    ...orderNotes(list, x).map((n) => [n])
  ]
}

/** The printed table body (a heading row per section) and the notes, as HTML; every text escaped */
export function orderPrintParts(list: OrderList, x: OrderText): { body: string; notes: string } {
  const td = (s: string | number, cls = ''): string => `<td${cls ? ` class="${cls}"` : ''}>${escapeHtml(String(s))}</td>`
  const body = orderSections(list, x).map(({ title, lines }) => {
    return `<tr class="g"><td colspan="7">${escapeHtml(title)}</td></tr>` + lines.map((l) => {
      const c = orderLineCells(l, x)
      // a line that is not ready is marked: the state's own cell, never by colour alone
      return `<tr>${td(c.articleNo)}${td(c.name)}${td(c.qty, 'r')}${td(c.unit)}${td(c.unitPrice, 'r')}${td(c.total, 'r')}${td(c.state, l.state && l.state.state !== 'ready' ? 'o' : '')}</tr>`
    }).join('')
  }).join('')
  return { body, notes: orderNotes(list, x).map((n) => `<p>${escapeHtml(n)}</p>`).join('') }
}

/** For tests and the panel: the boards an order list counts */
export const orderedBoards = (project: Pick<Project, 'assemblies'>): Board[] => activeAssemblies(project).flatMap((a) => a.boards)
