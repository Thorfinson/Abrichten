import type { Board, Project } from '../types/furniture'
import { activeAssemblies, activeJoints } from './activeParts'
import { cutList, DEFAULT_CUT_LIST_VIEW, type CutRow, type SaidText, type T } from './cutListDocument'
import { barPlan } from './barPlanDocument'
import { nestingLayout } from './nestingDocument'
import { orderList, orderSettingsOf, DEFAULT_ORDER_SETTINGS, type OrderSettings } from './orderList'
import { dxfDocument } from './dxfDocument'
import { collectDrillings, DEFAULT_ROWS, type RowSettings } from './drillings'
import { partLabels, partLabelsIn, partOrder, partTitle } from './partLabel'
import { releaseMarkOf } from './releaseText'
import { getMaterialById } from '../data/materials'
import { printTextsOf } from './textMarks'
import { textsOf } from './texts'
import { barPieceIds, barSectionKey } from './barCutting'
import { profileText } from './pieces'
import { supplyUnits } from './supplyUnits'
import { isSawn } from './cuttingDims'
import { clampCutouts } from './geometry'
import { barSummary, sheetSummary } from './workshopSettings'
import { fastenerSummary } from './usage'

/*
 * The workshop outputs checked against each other (decision 0172): the cut list, the sheet layout, the bar plan, the order
 * list, the DXF and the drilling list each come from their own builder, and each could drift from the others. Here every
 * output is made as the window and scripts/export-documents.mjs make it, read back, and compared: the same parts, the same
 * sizes, the same counts. A difference names the part (by its label) and both values. One function for the window (the
 * file checks dialog) and for a script (scripts/check-project.mjs).
 *
 * The fasteners stand in one output, the order list (decision 0384: the cut list lists what is sawn). There the order
 * list is held against the joints of the model themselves, summed by the one rule (utils/usage fastenerSummary).
 *
 * The outputs are made as they are printed (decision 0330): with the project's workshop settings — its sheet, kerf,
 * rotation and grain, its bars (utils/workshopSettings) — not with the panels' start values. The report keeps the
 * settings it compared at, and the window names them.
 *
 * An output may be printed in either language (spec 13, decision 0425): the outputs are compared by their parts' ids
 * and their keys, never by the words a language gives them, so two outputs printed in different languages differ in
 * nothing. A part's label a DXF writes counts in either language. The report names a part by its label and name in
 * the report's language.
 */

/** An output, or — for the fasteners, which one output lists — the joints of the model it is held against */
export type OutputName = 'cutList' | 'nesting' | 'barPlan' | 'orderList' | 'dxf' | 'drillings' | 'joints'
export type CrossCheckId = 'parts' | 'sheets' | 'bars' | 'barParts' | 'cutOrders' | 'items' | 'dxfParts' | 'dxfOutline' | 'drillings' | 'fasteners'

export interface CrossDifference {
  /** missing: in the first output, not in the second; extra: in the second, not in the first; size, count: both differ */
  what: 'missing' | 'extra' | 'size' | 'count'
  /** The part by its label and name, or the group (material and thickness), in the report's language */
  part: string
  /** What differs by a key no language changes (spec 13, decision 0425): the part's id, or the key of the group or the
   *  line (the order list's); what a finding's mark is made from. Missing in a difference made by hand (an older test) */
  key?: string
  /** The part that differs, by its id, where the difference is a part's */
  partId?: string
  /** The texts a person wrote that `part` says: the part's name, a material's two names (spec 13, decision 0451) — what a
   *  print that says the difference counts in its head line (the findings' print, E86) */
  said?: SaidText[]
  /** The first output's value, and the second's */
  expected?: string
  found?: string
}

export interface CrossCheck {
  id: CrossCheckId
  /** The two outputs compared */
  a: OutputName
  b: OutputName
  /** How many parts, groups or lines were compared */
  compared: number
  differences: CrossDifference[]
}

export interface CrossCheckSettings {
  /** The sheet size, kerf and bars the sheet layout, bar plan and order list are made with */
  order: OrderSettings
  /** The 32 mm rows of the drilling list */
  rows: RowSettings
}

/** The panels' start values: what a comparison of two versions of a project is made at when it names no settings
 *  (utils/impactReport). The cross-checks of one project take its own settings (crossCheckSettingsOf). */
export const DEFAULT_CROSS_CHECK_SETTINGS: CrossCheckSettings = { order: DEFAULT_ORDER_SETTINGS, rows: DEFAULT_ROWS }

/**
 * What the outputs of this project are printed with (decision 0330): its workshop settings, as the sheet layout, the
 * bar plan, the order list and the binder read them (utils/workshopSettings workshopOf, through the order list's
 * orderSettingsOf). The 32 mm rows are no part of the project (a setting of the drilling panel for the session,
 * decision 0265): the drilling list and the DXF are compared at the rows' start values, both at the same.
 */
export function crossCheckSettingsOf(project: Partial<Pick<Project, 'workshopSettings'>>): CrossCheckSettings {
  return { order: orderSettingsOf(project), rows: DEFAULT_ROWS }
}

/** The sheet and the bars a report compared at, in the words of the workshop settings' line (utils/workshopSettings):
 *  "Platte 2500 × 1250 mm · Schnittfuge 3 mm · Stange 4000 mm · Schnittfuge 5 mm · je Ende 10 mm" */
export function crossCheckSettingsText(settings: CrossCheckSettings, t: T, lang: string): string {
  const o = settings.order
  const workshop = { sheetWidthMm: o.sheetWidthMm, sheetHeightMm: o.sheetHeightMm, sheetKerfMm: o.kerfMm, allowRotation: o.allowRotation, sheetGrain: o.sheetGrain,
    barStockMm: o.bars.stockMm, barKerfMm: o.bars.kerfMm, barTrimMm: o.bars.trimMm }
  return `${sheetSummary(workshop, t, lang)} · ${barSummary(workshop, t, lang)}`
}

/** Every check with the two outputs it compares, in the report's order: what a table lists before a result is there */
export const CROSS_CHECKS: readonly { id: CrossCheckId; a: OutputName; b: OutputName }[] = [
  { id: 'parts', a: 'cutList', b: 'nesting' }, { id: 'sheets', a: 'nesting', b: 'orderList' }, { id: 'bars', a: 'barPlan', b: 'orderList' },
  { id: 'barParts', a: 'nesting', b: 'barPlan' }, { id: 'cutOrders', a: 'nesting', b: 'orderList' }, { id: 'items', a: 'cutList', b: 'orderList' },
  { id: 'dxfParts', a: 'cutList', b: 'dxf' }, { id: 'dxfOutline', a: 'cutList', b: 'dxf' }, { id: 'drillings', a: 'drillings', b: 'dxf' },
  { id: 'fasteners', a: 'joints', b: 'orderList' }
]

/** The builders of the outputs, as the panels and scripts/export-documents.mjs call them; a test may stand one in to make it drift */
export interface OutputBuilders {
  cutList: typeof cutList
  barPlan: typeof barPlan
  nestingLayout: typeof nestingLayout
  orderList: typeof orderList
  dxfDocument: typeof dxfDocument
  collectDrillings: typeof collectDrillings
}
const BUILDERS: OutputBuilders = { cutList, barPlan, nestingLayout, orderList, dxfDocument, collectDrillings }

export interface CrossCheckReport {
  checks: CrossCheck[]
  /** All differences together */
  differences: number
  settings: CrossCheckSettings
}

const r1 = (n: number): number => Math.round(n * 10) / 10
const sizeText = (...n: number[]): string => n.map((x) => String(r1(x))).join(' × ')
/** A face as two sides, longer first, rounded to tenths of a mm */
const face = (a: number, b: number): [number, number] => (a >= b ? [r1(a), r1(b)] : [r1(b), r1(a)])
const sameFace = (p: [number, number], q: [number, number]): boolean => Math.abs(p[0] - q[0]) <= 0.05 && Math.abs(p[1] - q[1]) <= 0.05

/** Two lists of names compared as multisets: in a and not in b (missing), in b and not in a (extra) */
function multiset(a: string[], b: string[]): CrossDifference[] {
  const left = new Map<string, number>()
  for (const x of a) left.set(x, (left.get(x) ?? 0) + 1)
  const out: CrossDifference[] = []
  for (const x of b) {
    const n = left.get(x) ?? 0
    if (n > 0) left.set(x, n - 1)
    else out.push({ what: 'extra', part: x })
  }
  for (const [x, n] of left) for (let i = 0; i < n; i++) out.push({ what: 'missing', part: x })
  return out.sort((p, q) => p.part.localeCompare(q.part))
}

/** Two lists of parts by id compared as multisets (multiset), each difference naming its part in words (`name`), in
 *  the order of the parts (`order`): the same differences in the same order in both languages */
function multisetIds(a: string[], b: string[], name: (id: string) => string, order: Map<string, number>): CrossDifference[] {
  const rank = (id: string): number => order.get(id) ?? Number.MAX_SAFE_INTEGER
  return multiset(a, b).sort((p, q) => rank(p.part) - rank(q.part) || p.part.localeCompare(q.part)).map((d) => ({ ...d, part: name(d.part), key: d.part, partId: d.part }))
}

/** One entity of a DXF: its type, layer and group codes */
interface DxfEntity { type: string; layer: string; codes: Map<string, string>; vertices: [number, number][] }

/** The entities of the DXF's ENTITIES section, POLYLINEs with their vertices */
function dxfEntities(dxf: string): DxfEntity[] {
  const lines = dxf.split('\n')
  const out: DxfEntity[] = []
  let inEntities = false
  let current: DxfEntity | null = null
  let poly: DxfEntity | null = null
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), value = lines[i + 1]
    if (code === '0') {
      if (value === 'SECTION') continue
      if (value === 'ENDSEC') { inEntities = false; continue }
      if (!inEntities) continue
      if (value === 'VERTEX' && poly) { current = { type: 'VERTEX', layer: '', codes: new Map(), vertices: [] }; continue }
      if (value === 'SEQEND') { poly = null; current = null; continue }
      current = { type: value, layer: '', codes: new Map(), vertices: [] }
      out.push(current)
      if (value === 'POLYLINE') poly = current
      continue
    }
    if (code === '2' && value === 'ENTITIES') { inEntities = true; continue }
    if (!current) continue
    if (current.type === 'VERTEX' && poly) {
      if (code === '10') poly.vertices.push([Number(value), 0])
      else if (code === '20' && poly.vertices.length) poly.vertices[poly.vertices.length - 1][1] = Number(value)
      continue
    }
    if (code === '8') current.layer = value
    else current.codes.set(code, value)
  }
  return out
}

/** One part of a DXF as exportDxf lays them: its label line, its size and outline, its drillings, and its entities
 *  (each with its x from the part's own start, so a part before it that grows changes nothing of it) */
export interface DxfPart { text: string; size: [number, number, number] | null; outline: [number, number] | null; drillings: number; shape: string }

/** The parts of a DXF, in the order they are laid out */
export function dxfParts(dxf: string): DxfPart[] {
  const parts: DxfPart[] = []
  let outline: [number, number] | null = null
  let drillings = 0
  let block: DxfEntity[] = []
  for (const e of dxfEntities(dxf)) {
    block.push(e)
    if (e.type === 'POLYLINE' && e.layer === 'OUTLINE' && e.vertices.length) {
      const xs = e.vertices.map((v) => v[0]), ys = e.vertices.map((v) => v[1])
      outline = face(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    } else if ((e.type === 'CIRCLE' && /^DRILL(_FACE|_REVERSE)?$/.test(e.layer)) || (e.type === 'POLYLINE' && e.layer === 'DRILL_EDGE')) {
      drillings++
    } else if (e.type === 'TEXT' && e.layer === 'TEXT' && e.codes.get('20') === '4.000' && e.codes.get('40') === '8') {
      // the part's label line (utils/dxf exportDxf): label, name, length × width × thickness as the cut list
      const text = e.codes.get('1') ?? ''
      const m = /(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm/.exec(text)
      const x0 = Number(e.codes.get('10') ?? 4) - 4
      const rel = (x: string | undefined): string => (x === undefined ? '' : String(Math.round((Number(x) - x0) * 1000) / 1000))
      const shape = JSON.stringify(block.filter((b) => b.layer !== 'TEXT' || b === e || b.codes.get('40') !== '25').map((b) => [b.type, b.layer, rel(b.codes.get('10')), b.codes.get('20'), rel(b.codes.get('11')), b.codes.get('21'), b.codes.get('40'), b.codes.get('1'), b.vertices.map(([x, y]) => [rel(String(x)), y])]))
      parts.push({ text, size: m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null, outline, drillings, shape })
      outline = null
      drillings = 0
      block = []
    }
  }
  return parts
}

/**
 * The outputs against each other, made from `project` with `settings` (the project's own workshop settings unless
 * others are given: what is printed is what is checked, decision 0330): the same parts, the same sizes, the same
 * counts, in every pair that shares something.
 */
export function crossCheckOutputs(project: Project, t: T, lang: 'de' | 'en', settings: CrossCheckSettings = crossCheckSettingsOf(project), builders: Partial<OutputBuilders> = {}): CrossCheckReport {
  const make = { ...BUILDERS, ...builders }
  // the report's words: a part by its label and name in the report's language, as a print says them (with its tag)
  const say = printTextsOf(project, lang)
  const labels = partLabelsIn(project.assemblies, say)
  const order = partOrder(project.assemblies)
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const titleOf = (b: Board): string => partTitle(labels.get(b.id), say('board', b, 'name'))
  const byId = new Map(boards.map((b) => [b.id, b]))
  const nameOf = (id: string): string => { const b = byId.get(id); return b ? titleOf(b) : id }
  const materialOf = (id: string): string => { const m = getMaterialById(id, project.customMaterials); return m ? say.printPair(m) : id }
  const o = settings.order
  const list = make.cutList(project, DEFAULT_CUT_LIST_VIEW, t, lang)
  // the bar plan from its own builder (utils/barPlanDocument, decision 0383), at the bars the order list plans with
  const barGroups = make.barPlan(project, o.bars, t).groups
  const checks: CrossCheck[] = []
  // a check takes its two outputs from the one list of checks (CROSS_CHECKS)
  // what a difference's words say of the texts a person wrote: its part's name, or its group's material by the key of
  // the group or the order list's line ("sheet:<material>:…", "stock:bar:<material>:…")
  const saidOf = (d: CrossDifference): SaidText[] => {
    const b = d.partId ? byId.get(d.partId) : undefined
    if (b) return [{ kind: 'board', owner: b, path: 'name' }]
    const m = /^(?:stock:)?(?:sheet|bar):([^:]+):/.exec(d.key ?? '')
    const material = m ? getMaterialById(m[1], project.customMaterials) : undefined
    return material ? [{ pair: material }] : []
  }
  const add = (id: CrossCheckId, compared: number, differences: CrossDifference[]): void => {
    const { a, b } = CROSS_CHECKS.find((c) => c.id === id)!
    checks.push({ id, a, b, compared, differences: differences.map((d) => { const said = saidOf(d); return said.length ? { ...d, said } : d }) })
  }

  // the cut list's sawn parts, matched to the boards by their ids (a row of one part names it), never by their words
  const rowOf = new Map<string, CutRow>()
  for (const r of list.rawRows) for (const id of r.ids) if (byId.has(id) && !rowOf.has(id)) rowOf.set(id, r)

  // ── the cut list and the sheet layout: every sawn part once, laid out at its cut size, or left out with a reason ──
  const nest = make.nestingLayout(project, { widthMm: o.sheetWidthMm, heightMm: o.sheetHeightMm, kerfMm: o.kerfMm, allowRotation: o.allowRotation, grain: o.sheetGrain })
  const nested = new Map<string, { kind: 'sheet'; face: [number, number]; thickness: number } | { kind: 'unplaced'; thickness: number } | { kind: 'left'; reason: string }>()
  for (const g of nest?.groups ?? []) {
    // a part laid out rough (a glued sheet, decision 0205) is its finished size and the group's allowance all round
    for (const s of g.sheets) for (const p of s.placed) nested.set(p.boardId, { kind: 'sheet', face: face(p.w - g.trimMm, p.h - g.trimMm), thickness: g.thickness })
    for (const p of g.unplaced) nested.set(p.boardId, { kind: 'unplaced', thickness: g.thickness })
  }
  for (const p of nest?.leftOut ?? []) nested.set(p.boardId, { kind: 'left', reason: p.reason })
  const parts: CrossDifference[] = []
  for (const b of boards) {
    const row = rowOf.get(b.id)
    const n = nested.get(b.id)
    const title = titleOf(b)
    if (row && !n) { parts.push({ what: 'missing', part: title, key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness) }); continue }
    if (!row && isSawn(b) && n) { parts.push({ what: 'extra', part: title, key: b.id, partId: b.id }); continue }
    if (!row && n && n.kind !== 'left') { parts.push({ what: 'extra', part: title, key: b.id, partId: b.id }); continue }
    if (row && n?.kind === 'left' && n.reason === 'notSawn') { parts.push({ what: 'missing', part: title, key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness), found: n.reason }); continue }
    if (row && n?.kind === 'sheet') {
      if (!sameFace(n.face, face(row.length, row.width)) || Math.abs(n.thickness - row.thickness) > 0.05) {
        parts.push({ what: 'size', part: title, key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness), found: sizeText(n.face[0], n.face[1], n.thickness) })
      }
    }
  }
  for (const id of nested.keys()) if (!byId.has(id)) parts.push({ what: 'extra', part: id, key: id, partId: id })
  add('parts', list.rawRows.length, parts)

  // ── the sheet layout and the order list: the sheets per material and thickness, and the parts that fit on none ──
  const ordered = make.orderList(project, o, lang)
  const lineOf = new Map(ordered.lines.map((l) => [l.key, l]))
  const sheets: CrossDifference[] = []
  for (const g of nest?.groups ?? []) {
    const key = `${g.fromStock ? 'stock:' : ''}sheet:${g.materialId}:${g.thickness}`
    const line = lineOf.get(key)
    const part = `${materialOf(g.materialId)} ${g.thickness} mm${g.fromStock ? ` (${t('crossCheck.fromStock')})` : ''}`
    if (!line) { sheets.push({ what: 'missing', part, key, expected: String(g.sheets.length) }); continue }
    // a line with stock on hand set against it orders the rest: what the plan takes is its need (decision 0203)
    if ((line.need ?? line.qty) !== g.sheets.length) sheets.push({ what: 'count', part, key, expected: String(g.sheets.length), found: String(line.need ?? line.qty) })
    if ((line.notCounted ?? 0) !== g.unplacedCount) sheets.push({ what: 'count', part: `${part} · ${t('crossCheck.unplaced')}`, key: `${key}:unplaced`, expected: String(g.unplacedCount), found: String(line.notCounted ?? 0) })
  }
  const sheetGroups = new Set((nest?.groups ?? []).map((g) => `${g.fromStock ? 'stock:' : ''}sheet:${g.materialId}:${g.thickness}`))
  for (const l of ordered.lines) if (l.unit.kind === 'sheet' && !sheetGroups.has(l.key)) sheets.push({ what: 'extra', part: `${l.name} ${l.unit.thicknessMm} mm`, key: l.key })
  add('sheets', nest?.groups.length ?? 0, sheets)

  // ── the bar plan and the order list: the bars per material and section ──
  const bars: CrossDifference[] = []
  const barKeys = new Set<string>()
  for (const g of barGroups) {
    const key = `${g.fromStock ? 'stock:' : ''}bar:${g.materialId}:${barSectionKey(g)}`
    barKeys.add(key)
    const line = lineOf.get(key)
    const part = `${materialOf(g.materialId)} ${profileText(g.width, g.thickness, g.profile)} mm${g.fromStock ? ` (${t('crossCheck.fromStock')})` : ''}`
    if (!line) { bars.push({ what: 'missing', part, key, expected: String(g.bars.length) }); continue }
    if ((line.need ?? line.qty) !== g.bars.length) bars.push({ what: 'count', part, key, expected: String(g.bars.length), found: String(line.need ?? line.qty) })
    if ((line.notCounted ?? 0) !== g.tooLong.length) bars.push({ what: 'count', part: `${part} · ${t('crossCheck.tooLong')}`, key: `${key}:tooLong`, expected: String(g.tooLong.length), found: String(line.notCounted ?? 0) })
  }
  for (const l of ordered.lines) if (l.unit.kind === 'bar' && !barKeys.has(l.key)) bars.push({ what: 'extra', part: `${l.name} ${profileText(l.rough?.widthMm ?? l.unit.widthMm, l.rough?.thicknessMm ?? l.unit.thicknessMm, l.unit.profile)} mm`, key: l.key })
  add('bars', barGroups.length, bars)

  // ── the bar plan and the sheet layout: every part the layout leaves to the bars is on a bar (or too long for one) ──
  //    a profile's piece stands for every plate it is drawn as (utils/supplyUnits, decision 0472)
  const onBars = barGroups.flatMap((g) => [...g.bars.flatMap((b) => b.pieces), ...g.tooLong]).flatMap(barPieceIds)
  const leftToBars = (nest?.leftOut ?? []).filter((p) => p.reason === 'barStock').map((p) => p.boardId)
  add('barParts', leftToBars.length, multisetIds(leftToBars, onBars, nameOf, order))

  // ── the sheet layout and the order list: what neither sheets nor bars take is in a cut order, by the piece, after a survey ──
  const cutOrder = new Set(['supplierCut', 'piece', 'survey'])
  const notNested = (nest?.leftOut ?? []).filter((p) => cutOrder.has(p.reason)).map((p) => byId.get(p.boardId)).filter((b): b is Board => !!b)
  const orderedParts = ordered.lines.filter((l) => l.group === 'supplier' || l.group === 'survey' || l.group === 'piece' || (l.group === 'stock' && l.unit.kind === 'cut'))
  const cutOrders = multisetIds(notNested.map((b) => b.id), orderedParts.flatMap((l) => l.partIds ?? []), nameOf, order)
  // and each at its cut size; a piece of several plates at its own, once: the length and section its plates make
  const onePieces = supplyUnits(boards, project.customMaterials, project.materialStock).filter((u) => u.ids.length > 1)
  const plateOf = new Set(onePieces.flatMap((u) => u.ids))
  for (const u of onePieces) {
    const line = orderedParts.find((l) => l.partIds?.includes(u.board.id))
    if (line?.unit.kind !== 'cut') continue
    const want = sizeText(u.length, u.width, u.thickness), got = sizeText(line.unit.lengthMm, line.unit.widthMm, line.unit.thicknessMm)
    if (want !== got) cutOrders.push({ what: 'size', part: titleOf(u.board), key: u.board.id, partId: u.board.id, expected: want, found: got })
  }
  for (const b of notNested) {
    const row = rowOf.get(b.id)
    const line = orderedParts.find((l) => l.partIds?.includes(b.id))
    if (!row || !line || line.unit.kind !== 'cut' || plateOf.has(b.id)) continue
    if (!sameFace(face(line.unit.lengthMm, line.unit.widthMm), face(row.length, row.width)) || Math.abs(line.unit.thicknessMm - row.thickness) > 0.05) {
      cutOrders.push({ what: 'size', part: titleOf(b), key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness), found: sizeText(line.unit.lengthMm, line.unit.widthMm, line.unit.thicknessMm) })
    }
  }
  add('cutOrders', notNested.length, cutOrders)

  // ── the cut list and the order list: what is not sawn is bought as an item (by the parts' ids, decision 0425) ──
  const items = multisetIds(list.itemRows.flatMap((r) => r.ids), ordered.lines.filter((l) => l.group === 'item').flatMap((l) => l.partIds ?? []), nameOf, order)
  add('items', list.itemRows.length, items)

  // ── the cut list and the DXF: the same sawn parts, at the same size, each outline as large as the part ──
  const release = releaseMarkOf(project, t, lang)
  const plan = make.collectDrillings(project, settings.rows)
  const dxf = dxfParts(make.dxfDocument(project, { t, lang, release, rows: settings.rows }))
  const sawn = boards.filter(isSawn)
  const dxfDiff: CrossDifference[] = []
  const outlineDiff: CrossDifference[] = []
  const drillDiff: CrossDifference[] = []
  // the label a DXF writes on a part, in whichever language it was made: each counts (decision 0425); and the label as
  // the file holds it (text-ok: a DXF of an output that writes the stored label)
  const labelsAny = [partLabelsIn(project.assemblies, textsOf(project, 'de')), partLabelsIn(project.assemblies, textsOf(project, 'en')), partLabels(project.assemblies)]
  // exportDxf lays the sawn parts in the order of the parts that count, one after the other
  sawn.forEach((b, i) => {
    const row = rowOf.get(b.id)
    const p = dxf[i]
    const title = titleOf(b)
    if (!p) { if (row) dxfDiff.push({ what: 'missing', part: title, key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness) }); return }
    const named = labelsAny.map((m) => m.get(b.id)).filter((l): l is string => !!l)
    if (named.length && !named.some((l) => p.text.startsWith(`${l}  `))) dxfDiff.push({ what: 'missing', part: title, key: b.id, partId: b.id, found: p.text.split('  ').slice(0, 2).join(' ') })
    if (row && p.size && (Math.abs(p.size[0] - row.length) > 0.05 || Math.abs(p.size[1] - row.width) > 0.05 || Math.abs(p.size[2] - row.thickness) > 0.05)) {
      dxfDiff.push({ what: 'size', part: title, key: b.id, partId: b.id, expected: sizeText(row.length, row.width, row.thickness), found: sizeText(...p.size) })
    }
    // a notch may take a whole side off the outline: then it is smaller, never larger
    if (row && p.outline) {
      const want = face(row.length, row.width)
      const notched = clampCutouts(b).length > 0
      const larger = p.outline[0] > want[0] + 0.05 || p.outline[1] > want[1] + 0.05
      if (larger || (!notched && !sameFace(p.outline, want))) outlineDiff.push({ what: 'size', part: title, key: b.id, partId: b.id, expected: sizeText(...want), found: sizeText(...p.outline) })
    }
    // ── the drilling list and the DXF: every drilling of the part is drawn ──
    const holes = plan.byBoard.get(b.id)?.length ?? 0
    if (holes !== p.drillings) drillDiff.push({ what: 'count', part: title, key: b.id, partId: b.id, expected: String(holes), found: String(p.drillings) })
  })
  dxf.slice(sawn.length).forEach((p, k) => dxfDiff.push({ what: 'extra', part: p.text.split('  ').slice(0, 2).join(' '), key: `dxf:${sawn.length + k}` }))
  // a drilling into a part that is not sawn has no DXF to be drawn in: said, so it is not drilled from the DXF alone
  for (const b of boards.filter((x) => !isSawn(x))) {
    const holes = plan.byBoard.get(b.id)?.length ?? 0
    if (holes) drillDiff.push({ what: 'missing', part: titleOf(b), key: b.id, partId: b.id, expected: String(holes), found: t('crossCheck.notSawn') })
  }
  add('dxfParts', list.rawRows.length, dxfDiff)
  add('dxfOutline', list.rawRows.length, outlineDiff)
  add('drillings', [...plan.byBoard.values()].filter((d) => d.length).length, drillDiff)

  // ── the model's joints and the order list: the fasteners as bought, per type, size, head and material. The order
  //    list is the one output that lists them (decision 0384), so it is held against the joints' own sum ──
  const fasteners: CrossDifference[] = []
  const fastenerLines = new Map(ordered.lines.filter((l) => l.group === 'fastener').map((l) => [l.key, l]))
  const jointFasteners = fastenerSummary(activeJoints(project).map((a) => a.joint))
  for (const f of jointFasteners) {
    const key = `f:${f.type}:${f.diameter}:${f.length}:${f.headType ?? ''}:${f.material ?? ''}`
    const line = fastenerLines.get(key)
    const part = `${t(`joints.f_${f.type}`)} ${f.diameter} × ${f.length}`
    const want = Math.ceil(f.qty - 1e-9)
    if (!line) fasteners.push({ what: 'missing', part, key, expected: String(want) })
    else if (line.qty !== want) fasteners.push({ what: 'count', part, key, expected: String(want), found: String(line.qty) })
    fastenerLines.delete(key)
  }
  for (const l of fastenerLines.values()) fasteners.push({ what: 'extra', part: l.key, key: l.key })
  add('fasteners', jointFasteners.length, fasteners)

  return { checks, differences: checks.reduce((s, c) => s + c.differences.length, 0), settings }
}

/** An output's name as the checks say it ("Zuschnittliste", "cut list") */
export const outputName = (o: OutputName, t: T): string => t(`crossCheck.output.${o}`)
const namesOf = (c: CrossCheck, t: T) => ({ a: outputName(c.a, t), b: outputName(c.b, t), what: t(`crossCheck.check.${c.id}`) })

/** A check that found no difference, in words: the two outputs, what was compared and how many */
export const crossCheckSameText = (c: CrossCheck, t: T): string => t('crossCheck.same', { ...namesOf(c, t), count: c.compared })

/** One difference in words: the part and what each of the two outputs says (the report's line, and the findings list's) */
export const crossDifferenceText = (c: CrossCheck, d: CrossDifference, t: T): string =>
  t(`crossCheck.diff.${d.what}`, { a: outputName(c.a, t), b: outputName(c.b, t), part: d.part, expected: d.expected ?? '–', found: d.found ?? '–' })

/** The report in words, one line per check and one per difference, for the window and the command line */
export function crossCheckLines(report: CrossCheckReport, t: T): string[] {
  const out: string[] = []
  for (const c of report.checks) {
    // how many differences, in the words of one or of several (plural keys)
    out.push(c.differences.length ? t('crossCheck.differs', { ...namesOf(c, t), count: c.differences.length }) : crossCheckSameText(c, t))
    for (const d of c.differences) out.push(`  ${crossDifferenceText(c, d, t)}`)
  }
  return out
}

/** What a check's row says: the same, a difference, still being worked out, or not known (the check was not made) */
export type CrossCheckState = 'same' | 'differs' | 'pending' | 'unknown'

export interface CrossCheckRow {
  id: CrossCheckId
  a: OutputName
  b: OutputName
  /** How many were compared; null while there is no result for this check */
  compared: number | null
  state: CrossCheckState
  /** The check as the report holds it, for its differences in words (crossDifferenceText); null without a result */
  check: CrossCheck | null
}

/**
 * The checks as the rows of a table (decision 0330), for a report or for none. Never a false "the same": while the
 * run is `pending` every row is being checked, whatever an earlier run said; without a report (the check failed), or
 * for a check a report does not hold, the row is not known.
 */
export function crossCheckRows(report: CrossCheckReport | null, pending: boolean): CrossCheckRow[] {
  return CROSS_CHECKS.map((c) => {
    const check = pending ? null : report?.checks.find((x) => x.id === c.id) ?? null
    const state: CrossCheckState = pending ? 'pending' : !check ? 'unknown' : check.differences.length ? 'differs' : 'same'
    return { ...c, compared: check ? check.compared : null, state, check }
  })
}

/** How many checks agree, how many differences there are and how many checks are not known; null while the run is
 *  pending: a count that is still being worked out is no 0 */
export function crossCheckCounts(report: CrossCheckReport | null, pending: boolean): { ok: number; differs: number; unknown: number } | null {
  if (pending) return null
  const rows = crossCheckRows(report, false)
  return { ok: rows.filter((r) => r.state === 'same').length, differs: report?.differences ?? 0, unknown: rows.filter((r) => r.state === 'unknown').length }
}
