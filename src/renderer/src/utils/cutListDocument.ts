import type { Board, BoardCutout, BoardRole, FastenerMaterial, HeadType, PartOrigin, Project } from '../types/furniture'
import { activeAssemblies, activeJoints } from './activeParts'
import { getMaterialById } from '../data/materials'
import { assemblyPath } from './assemblyTree'
import { edgeBandingLengthMm } from './boardFace'
import { cuttingDims, grainText, isSawn, type GrainRelation } from './cuttingDims'
import { csvCell, escapeHtml } from './textSafety'
import { formatNumber } from './units'
import { planBars, rawSection, type BarGroup, type BarSettings } from './barCutting'
import { groupByRole, roleKey, type RoleGroup } from './boardRole'
import { cutoutPurposeText } from './roomText'
import { finishOf, finishText } from './surfaceFinish'
import { fastenerSummary, type FastenerRow } from './usage'
import { doubledWords, joinLabels, partLabels, partOrder, partTitle } from './partLabel'
import { describeCutouts } from './cutoutText'
import { cutoutProblemKey, cutoutWarnings, type CutoutProblem } from './geometry'
import { bandedEdges } from './faceDrawing'
import { describeMachining, jointMachining } from './machining'
import { hasEndCuts } from './endCuts'
import { markCsv, markFileName, withReleaseMark, type ReleaseMark } from './releaseText'
import { partNoteLines, partNoteWarn, partNoteWords, type PartNotesInput } from './partNotes'
import { pieceNote, pieces } from './pieces'
import { STATE_COLORS } from './stateColors'
import { partNoteChipItems, type ChipItem } from './stateChipItems'

/**
 * The cut list as a document (CSV and print), for the cut list panel (components/panels/CuttingList.tsx) and for a
 * script (scripts/export-documents.mjs): the same rows, the same cells, the same words, so the window and the script
 * write the same bytes for the same view and settings. Every sawn part that counts with its cut size (utils/cuttingDims),
 * grain, edge banding, cutouts, machining and role; the parts not sawn as items; the fasteners as bought; the bar plan;
 * and what the list leaves out. Nothing here reads React or the window.
 */

export type T = (key: string, options?: Record<string, unknown>) => string

export type CutSortCol = 'nr' | 'assemblyName' | 'name' | 'material' | 'length' | 'width' | 'thickness'
export type CutSortDir = 'asc' | 'desc'
/** '' = every part, 'none' = parts without a role */
export type RoleFilter = '' | 'none' | BoardRole

/** How the list is looked at: the panel's sort, filters and grouping; a script takes the panel's start */
export interface CutListView {
  sortCol: CutSortCol
  sortDir: CutSortDir
  filterText: string
  filterMaterial: string
  filterRole: RoleFilter
  groupIdentical: boolean
  groupRole: boolean
  /** Only the parts with an open entry of the design module (cutRowHasOpen); missing: every part. A filter as the
   *  others: the print and the CSV of a filtered list say that they are (scopeNotes) */
  filterOpen?: boolean
}

/** The cut list as the panel opens */
export const DEFAULT_CUT_LIST_VIEW: CutListView = {
  sortCol: 'nr', sortDir: 'asc', filterText: '', filterMaterial: '', filterRole: '', groupIdentical: false, groupRole: false
}

export interface CutRow {
  /** Sort key of the part label: assembly in tree order, then its number (utils/partLabel) */
  nr: number
  /** Part label(s), "Regal 2"; several when identical parts are grouped */
  labels: string[]
  assemblyName: string
  name: string
  materialId: string
  material: string
  role?: BoardRole
  /** Where the part comes from (Board.origin): the bar plan leaves supplier cuts and survey parts out */
  origin?: PartOrigin
  /** Longer face side, shorter face side, thickness (utils/cuttingDims) */
  length: number
  width: number
  thickness: number
  grain: GrainRelation | null
  /** The structural check relies on the grain direction (utils/cuttingDims grainRequired) */
  grainRequired: boolean
  ebLabel: string
  /** Cutouts as the workshop reads them (utils/cutoutText), '; ' between */
  cutLabel: string
  /** The surface finish (utils/surfaceFinish, decision 0136), then the machining steps and miters as the workshop reads
   *  them (utils/machining describeMachining), '; ' between */
  machLabel: string
  /** a cutout a resize cut back or left out (utils/geometry cutoutWarnings): said in its text, and the row's flag is marked */
  cutWarn: boolean
  /** a step that does not fit, or a miter the model stops short of: said in the column, marked */
  machWarn: boolean
  /** The part's check list and what is not OK yet, from the optional design module (utils/partNotes); empty without it */
  designLines: string[]
  /** a check line asks for attention: marked */
  designWarn: boolean
  /** The same as items of a state chip (utils/stateChipItems), each entry by its id, the requirements met as ok: what
   *  the panel shows in place of the lines */
  designItems: ChipItem[]
  ebMm: number
  /** Banded edges without a band thickness: sawn to the model size (utils/cuttingDims cutFace) */
  bandMissing: boolean
  /** The length is the length over the long points ("Spitzmaß"): an end of the part is sawn at an angle (decision
   *  0379). The machining column lists the cuts; the bar plan names the piece so. Missing: between two square ends */
  lengthNote?: string
  qty?: number
}

/** What the design module says of a row that is still open: a requirement not met or not known, an entry not OK yet
 *  (utils/stateChipItems; the requirements met are its other items) */
export const cutRowOpen = (r: Pick<CutRow, 'designItems'>): ChipItem[] => r.designItems.filter((i) => i.state !== 'ok')

/** A row has something open in the design module: an open item, or a note that warns without naming its entries */
export const cutRowHasOpen = (r: Pick<CutRow, 'designItems' | 'designWarn'>): boolean => r.designWarn || cutRowOpen(r).length > 0

/** A part that is not sawn (an appliance, a bought part): listed as an item, with its size as modelled */
export interface ItemRow {
  label: string
  name: string
  assemblyName: string
  role?: BoardRole
  width: number
  height: number
  depth: number
}

export type FastenerLine = FastenerRow & { size: string }

/** How the cut list shows lengths: a mm value as a number in the display unit, and that unit. */
export interface LengthFormat {
  fmt: (mm: number) => string
  unit: string
  lang: string
  materialName: (materialId: string) => string
}

/** Lengths in the project's display unit (status bar), as plain numbers: the headers name the unit */
export function lengthFormat(project: Pick<Project, 'displayUnit' | 'customMaterials'>, lang: 'de' | 'en'): LengthFormat {
  return {
    fmt: (mm) => formatNumber(mm, project.displayUnit, lang), unit: project.displayUnit, lang,
    materialName: (id) => {
      const m = getMaterialById(id, project.customMaterials)
      return m ? (lang === 'de' ? m.name : m.nameEn) : id
    }
  }
}

/** "E1 hinten + E3 links · 2 mm": each banded edge with its name in the room (utils/faceDrawing
 *  bandedEdges), and the band thickness the cut size allows for */
function edgeBandingLabel(board: Board, t: T): string {
  const edges = bandedEdges(board).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' + ')
  const mm = board.edgeBanding?.thickness
  return edges && mm ? `${edges} · ${mm} mm` : edges
}

/** The total edge banding in metres, in the reader's numbers: "5,73" (German), "5.73" (English); the same on the screen,
 *  in print and in the CSV */
export const edgeBandingMetres = (mm: number, lang: string): string =>
  (mm / 1000).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

/** "längs", or "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText) */
export const cutGrainText = (r: Pick<CutRow, 'grain' | 'grainRequired'>, t: T): string => grainText(r, (key, params) => t(key, params ?? {}))

/** A cutout a resize cut back or left out, in words (utils/geometry cutoutWarnings): in the list, the CSV, the print and the DXF */
export const cutoutWarningText = (w: { n: number; problem: CutoutProblem; other?: number }, t: T): string =>
  t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) })

/** Everything the list shows, worked out once for a view */
export interface CutList {
  /** Every sawn part that counts, before filters */
  rawRows: CutRow[]
  /** What is not sawn (appliances, bought parts): no cut size, no sheet, listed as items */
  itemRows: ItemRow[]
  /** The role column and controls appear once a part has a role; the cutout and machining columns once a part has one */
  rolesUsed: boolean
  cutsUsed: boolean
  machUsed: boolean
  /** The design column's heading, when the design module names a part (utils/partNotes); else undefined and no column */
  designColumn?: string
  /** How many of the parts listed have an open entry of the design module, of how many: counted after the text,
   *  material and role filters and before `filterOpen`, so the line above the table says the same with that filter on */
  designOpen: { parts: number; of: number }
  /** The filter and grouping by role in effect (none until roles are used) */
  filterRole: RoleFilter
  groupRole: boolean
  groupIdentical: boolean
  /** Filtered (and grouped and sorted) rows */
  filtered: CutRow[]
  sorted: CutRow[]
  roleGroups: RoleGroup<CutRow>[]
  /** The rows as listed: numbering, print and CSV follow this order */
  shown: CutRow[]
  uniqueMaterials: { id: string; label: string }[]
  fastenerRows: FastenerLine[]
  /** Battens, rails, square timber (solid wood bar stock) packed onto stock bars */
  barGroups: BarGroup[]
  bars: BarSettings
  totalEdgeBandingMm: number
  /** banded parts whose band has no thickness: sawn to the model size (said, not assumed) */
  bandMissing: number
  totalPieces: number
  hiddenCount: number
  /** two counting assemblies with the same short word give the same labels */
  doubled: string[]
  /** what the list leaves out: unticked assemblies and an active filter, said in print and CSV as on screen */
  scopeNotes: string[]
  /** Columns of the table and the print: the role column only once roles are used */
  columnCount: number
}

/**
 * The cut list of the parts that count, for a view (sort, filters, grouping) and the bar plan's settings. `notes`: what
 * the optional design module says per part (utils/partNotes, the type the shop drawings read too; the window's
 * design/DesignMarks usePartNotes, the command's entries file beside the project): without it the list is as before.
 * With it a column appears once a part has lines (table, print, CSV), identical parts with other lines are not grouped
 * together, and `problem` is said with the scope notes.
 */
export function cutList(project: Project, view: CutListView, bars: BarSettings, t: T, lang: 'de' | 'en', notes?: PartNotesInput): CutList {
  // what a cutout is for, with the room element it frees (spec 07): in the list, the CSV, the print and the DXF
  const purposeOf = (c: BoardCutout): string | undefined => cutoutPurposeText(c, project.room, t)
  // the part's surface finish, its own or its role's (utils/surfaceFinish): in the list, the CSV and the print
  const finishLine = (b: Board): string => { const f = finishOf(b, project.roleFinishes); return f ? `${t('finish.label')}: ${finishText(f, (k, v) => t(k, v ?? {}), b)}` : '' }
  const labels = partLabels(project.assemblies)
  const words = partNoteWords(t)

  // Build raw rows: length × width × thickness, the way the part is cut
  const rawRows: CutRow[] = []
  const order = partOrder(project.assemblies)
  // what the joints ask of the parts (a dado's groove, a miter), and the other part by its label
  const joints = jointMachining(project)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const partWord = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
  // the pieces of several plates among the parts that count (utils/pieces): each plate's row says so
  const onePiece = pieces(activeAssemblies(project).flatMap((a) => a.boards)).pieces
  for (const assembly of activeAssemblies(project)) {
    for (const board of assembly.boards) {
      if (!isSawn(board)) continue   // appliances and bought parts: listed as items below (itemRows)
      const mat = getMaterialById(board.materialId, project.customMaterials)
      const dims = cuttingDims(board, mat)
      const machining = describeMachining(board, joints, t, partWord)
      const cutProblems = cutoutWarnings(board)
      const note = notes?.notes.get(board.id)
      rawRows.push({
        nr: order.get(board.id) ?? 0,
        labels: [labels.get(board.id) ?? ''],
        assemblyName: assemblyPath(project.assemblies, assembly.id),
        name: board.name, // part-name-ok: the label has its own column (labels)
        materialId: board.materialId,
        material: mat ? (lang === 'de' ? mat.name : mat.nameEn) : board.materialId,
        role: board.role,
        origin: board.origin,
        length: dims.length,
        width: dims.width,
        thickness: dims.thickness,
        grain: dims.grain,
        grainRequired: dims.grainRequired,
        ebLabel: edgeBandingLabel(board, t),
        // what is built, then what a resize cut back or left out (geometry cutoutWarnings): never silently;
        // each with what it is for (spec 07)
        cutLabel: [...describeCutouts(board, t, purposeOf).map((c) => c.text), ...cutProblems.map((w) => cutoutWarningText(w, t))].join('; '),
        cutWarn: cutProblems.length > 0,
        // its surface finish first (decision 0136), then the machining
        // that it is one piece with other plates (decision 0223), then its surface finish, then the machining
        machLabel: [pieceNote(onePiece, board.id, t, partWord), finishLine(board), ...machining.map((m) => m.text)].filter(Boolean).join('; '),
        machWarn: machining.some((m) => m.warn),
        designLines: partNoteLines(note, words),
        designWarn: partNoteWarn(note),
        designItems: partNoteChipItems(note, (k) => t(`design.notOk.${k}`), true),
        ebMm: edgeBandingLengthMm(board),
        bandMissing: dims.bandMissing,
        ...(hasEndCuts(board) ? { lengthNote: t('endCut.longPoint') } : {})
      })
    }
  }

  const itemRows: ItemRow[] = activeAssemblies(project).flatMap((a) => a.boards.filter((b) => !isSawn(b)).map((b) => ({
    label: labels.get(b.id) ?? '', name: b.name, assemblyName: assemblyPath(project.assemblies, a.id), role: b.role, // part-name-ok: the label has its own column
    width: b.width, height: b.height, depth: b.depth
  })))

  // The role column and controls appear once a part has a role; until then the list is as before
  // (and a filter or grouping left over from then does nothing)
  const rolesUsed = rawRows.some((r) => r.role)
  const cutsUsed = rawRows.some((r) => r.cutLabel)
  const machUsed = rawRows.some((r) => r.machLabel)
  const designColumn = notes && rawRows.some((r) => r.designLines.length > 0) ? t('design.list.column') : undefined
  const filterRole: RoleFilter = rolesUsed ? view.filterRole : ''
  const groupRole = rolesUsed && view.groupRole

  // Apply text + material + role filters
  let filtered = rawRows
  if (view.filterText.trim()) {
    const q = view.filterText.trim().toLowerCase()
    // name, assembly or part label: "regal 2" finds exactly Regal 2 (not Regal 20), "regal" every Regal part
    const labelHit = (l: string): boolean => (/\d$/.test(q) ? l.toLowerCase() === q : l.toLowerCase().includes(q))
    filtered = filtered.filter((r) =>
      r.name.toLowerCase().includes(q) || r.assemblyName.toLowerCase().includes(q) || r.labels.some(labelHit)
    )
  }
  if (view.filterMaterial) filtered = filtered.filter((r) => r.materialId === view.filterMaterial)
  if (filterRole) filtered = filtered.filter((r) => (r.role ?? 'none') === filterRole)
  // what the design module still has open, of the parts these filters leave; then only those, when asked for
  const designOpen = { parts: filtered.filter(cutRowHasOpen).length, of: filtered.length }
  if (view.filterOpen) filtered = filtered.filter(cutRowHasOpen)

  // Group identical parts (same material, L × B × D, grain, edge banding, role)
  let grouped: CutRow[] = filtered
  if (view.groupIdentical) {
    const map = new Map<string, CutRow & { qty: number }>()
    for (const r of filtered) {
      const key = `${r.materialId}|${r.length}|${r.width}|${r.thickness}|${r.grain}|${r.ebLabel}|${r.cutLabel}|${r.machLabel}|${r.designLines.join('|')}|${r.role ?? ''}`
      const prev = map.get(key)
      map.set(key, prev
        ? { ...prev, qty: prev.qty + 1, ebMm: prev.ebMm + r.ebMm, nr: Math.min(prev.nr, r.nr), labels: [...prev.labels, ...r.labels] }
        : { ...r, qty: 1 })
    }
    grouped = Array.from(map.values())
  }

  // Sort
  const sorted = [...grouped]
  sorted.sort((a, b) => {
    const va = a[view.sortCol]
    const vb = b[view.sortCol]
    if (typeof va === 'string' && typeof vb === 'string') {
      const cmp = va.localeCompare(vb)
      return view.sortDir === 'asc' ? cmp : -cmp
    }
    return view.sortDir === 'asc' ? (va as number) - (vb as number) : (vb as number) - (va as number)
  })

  // By part role: sections in role order, sorted within each; numbering, print and CSV follow this order
  const roleGroups = groupRole ? groupByRole(sorted, (r) => r.role) : [{ role: undefined, items: sorted }]
  const shown = roleGroups.flatMap((g) => g.items)

  const totalEdgeBandingMm = sorted.reduce((sum, r) => sum + r.ebMm, 0)
  const bandMissing = sorted.filter((r) => r.bandMissing).reduce((s, r) => s + (r.qty ?? 1), 0)

  // Unique materials for the filter
  const seen = new Set<string>()
  const uniqueMaterials: { id: string; label: string }[] = []
  for (const r of rawRows) {
    if (!seen.has(r.materialId)) {
      seen.add(r.materialId)
      uniqueMaterials.push({ id: r.materialId, label: r.material })
    }
  }

  // Fastener summary over the joints of visible assemblies (joints may span assemblies), as bought:
  // per type, size, head and material (utils/usage.ts fastenerSummary)
  const fastenerRows = fastenerSummary(activeJoints(project).map((a) => a.joint)).map((f) => ({ ...f, size: `${f.diameter} × ${f.length}` }))

  // on the material's own bar length where the project states one (Project.materialStock, decision 0134)
  const barGroups = planBars(filtered, bars, project.customMaterials, project.materialStock)

  const hiddenCount = project.assemblies.length - activeAssemblies(project).length
  const doubled = doubledWords(activeAssemblies(project))
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const filterParts = [
    ...(view.filterText.trim() ? [`„${view.filterText.trim()}“`] : []),
    ...(view.filterMaterial ? [uniqueMaterials.find((m) => m.id === view.filterMaterial)?.label ?? view.filterMaterial] : []),
    ...(filterRole ? [filterRole === 'none' ? roleLabel(undefined) : roleLabel(filterRole)] : []),
    ...(view.filterOpen ? [t('cutting.openOnly')] : [])
  ]
  const scopeNotes = [
    ...(doubled.length ? [t('partLabel.doubledList', { words: doubled.join(', ') })] : []),
    // the design module's file is there but cannot be used: its check list is missing here, and that is said
    ...(notes?.problem ? [notes.problem] : []),
    ...(hiddenCount > 0 ? [t('cutting.hiddenExcluded', { count: hiddenCount })] : []),
    ...(filterParts.length ? [t('cutting.filterNote', { filter: filterParts.join(', ') })] : [])
  ]

  return {
    rawRows, itemRows, rolesUsed, cutsUsed, machUsed, designColumn, designOpen, filterRole, groupRole, groupIdentical: view.groupIdentical,
    filtered, sorted, roleGroups, shown, uniqueMaterials, fastenerRows, barGroups, bars,
    totalEdgeBandingMm, bandMissing, totalPieces: sorted.reduce((s, r) => s + (r.qty ?? 1), 0),
    hiddenCount, doubled, scopeNotes,
    columnCount: 9 + (cutsUsed ? 1 : 0) + (machUsed ? 1 : 0) + (designColumn ? 1 : 0) + (rolesUsed ? 1 : 0) + (view.groupIdentical ? 1 : 0)
  }
}

/** What a cut list document needs besides the project and the list: the words, the release mark, the CSV delimiter */
export interface CutListContext {
  t: T
  lang: 'de' | 'en'
  /** The project's release mark (utils/releaseText releaseMarkOf) */
  release: ReleaseMark
  /** The CSV delimiter of the settings (';' unless chosen otherwise) */
  csvDelimiter: string
}

const dimHeadersOf = (unit: string, t: T): string[] => [`${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`]
const itemSizeOf = (r: Pick<ItemRow, 'width' | 'height' | 'depth'>, f: LengthFormat): string => `${f.fmt(r.width)} × ${f.fmt(r.height)} × ${f.fmt(r.depth)}`
const headTextOf = (h: HeadType | undefined, t: T): string => (h ? t(`montage.head_${h}`) : '')
const materialTextOf = (m: FastenerMaterial | undefined, t: T): string => (m ? t(`cutting.fmat_${m}`) : '')

/** The cut list as CSV (the rows as listed), with the release mark below it (utils/releaseText markCsv) */
export function cutListCsv(project: Project, list: CutList, ctx: CutListContext): string {
  const { t, lang, csvDelimiter: sep } = ctx
  const f = lengthFormat(project, lang)
  const unit = project.displayUnit
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const headers = [
    t('partLabel.nr'),
    t('cutting.assembly'),
    t('board.name'),
    t('board.material'),
    ...dimHeadersOf(unit, t),
    t('cutting.grain'),
    t('cutting.edgeBanding'),
    ...(list.cutsUsed ? [t('cutout.column')] : []),
    ...(list.machUsed ? [t('machining.column')] : []),
    ...(list.designColumn ? [list.designColumn] : []),
    ...(list.rolesUsed ? [t('role.label')] : []),
    ...(list.groupIdentical ? [t('cutting.qty')] : [])
  ]
  const csvRows = [headers.map(csvCell).join(sep)]
  for (const r of list.shown) {
    csvRows.push([
      joinLabels(r.labels), r.assemblyName, r.name, r.material,
      f.fmt(r.length), f.fmt(r.width), f.fmt(r.thickness), cutGrainText(r, t), r.ebLabel,
      ...(list.cutsUsed ? [r.cutLabel] : []),
      ...(list.machUsed ? [r.machLabel] : []),
      ...(list.designColumn ? [r.designLines.join('; ')] : []),
      ...(list.rolesUsed ? [roleLabel(r.role)] : []),
      ...(list.groupIdentical ? [r.qty ?? 1] : [])
    ].map(csvCell).join(sep))
  }
  if (list.totalEdgeBandingMm > 0) {
    // the total stands under the edge banding column (it used to land in the grain column)
    const total = headers.map(() => '')
    total[0] = t('cutting.edgeBandingTotal')
    total[headers.indexOf(t('cutting.edgeBanding'))] = `${edgeBandingMetres(list.totalEdgeBandingMm, lang)} m`
    csvRows.push('')
    csvRows.push(total.map(csvCell).join(sep))
  }
  if (list.fastenerRows.length > 0) {
    csvRows.push('')
    csvRows.push([t('cutting.fasteners'), t('cutting.fastenerSize'), t('cutting.fastenerHead'), t('cutting.fastenerMaterial'), t('cutting.qty')].map(csvCell).join(sep))
    for (const x of list.fastenerRows) csvRows.push([t(`joints.f_${x.type}`), x.size, headTextOf(x.headType, t), materialTextOf(x.material, t), x.qty].map(csvCell).join(sep))
  }
  if (list.bandMissing > 0) {
    csvRows.push('')
    csvRows.push(csvCell(t('cutting.bandMissing', { count: list.bandMissing })))
  }
  if (list.scopeNotes.length > 0) {
    csvRows.push('')
    for (const n of list.scopeNotes) csvRows.push(csvCell(n))
  }
  if (list.itemRows.length > 0) {
    csvRows.push('')
    csvRows.push([t('cutting.items'), t('cutting.assembly'), t('board.name'), t('cutting.itemSize', { unit }), t('role.label')].map(csvCell).join(sep))
    for (const r of list.itemRows) csvRows.push([r.label, r.assemblyName, r.name, itemSizeOf(r, f), roleLabel(r.role)].map(csvCell).join(sep))
  }
  csvRows.push(...barPlanCsvRows(list.barGroups, list.bars, f, t, sep))
  return markCsv(csvRows.join('\n'), ctx.release)
}

/** The printed cut list (utils/printHtml), with the release mark on top and at the foot of every page; every text escaped */
export function cutListPrintHtml(project: Project, list: CutList, ctx: CutListContext): string {
  const { t, lang } = ctx
  const f = lengthFormat(project, lang)
  const unit = project.displayUnit
  const dim = f.fmt
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const pieceCount = (rows: CutRow[]): number => rows.reduce((s, r) => s + (r.qty ?? 1), 0)
  const { cutsUsed, machUsed, designColumn, rolesUsed, groupIdentical, groupRole, columnCount } = list
  const colHeaders = [
    t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('board.material'), ...dimHeadersOf(unit, t),
    t('cutting.grain'), t('cutting.edgeBanding'), ...(cutsUsed ? [t('cutout.column')] : []), ...(machUsed ? [t('machining.column')] : []), ...(designColumn ? [designColumn] : []), ...(rolesUsed ? [t('role.label')] : []), ...(groupIdentical ? [t('cutting.qty')] : [])
  ]
  const numeric = new Set([4, 5, 6, ...(groupIdentical ? [columnCount - 1] : [])])   // length, width, thickness, quantity: right-aligned
  const rows = list.roleGroups.flatMap((g) => [
    ...(groupRole ? [`<tr class="g"><td colspan="${columnCount}">${escapeHtml(`${roleLabel(g.role)} · ${t('role.pieces', { count: pieceCount(g.items) })}`)}</td></tr>`] : []),
    ...g.items.map((r) => {
      const cols: (string | number)[] = [joinLabels(r.labels), r.name, r.assemblyName, r.material, dim(r.length), dim(r.width), dim(r.thickness), cutGrainText(r, t), r.ebLabel]
      if (cutsUsed) cols.push(r.cutLabel)
      if (machUsed) cols.push(r.machLabel)
      // the check list one line each, a box to tick in the workshop (utils/partNotes)
      const design = designColumn ? cols.length : -1
      if (designColumn) cols.push(r.designLines.join('\n'))
      if (rolesUsed) cols.push(roleLabel(r.role))
      if (groupIdentical) cols.push(r.qty ?? 1)
      return `<tr>${cols.map((c, ci) => `<td${numeric.has(ci) ? ' class="n"' : ci === design ? ` class="d${r.designWarn ? ' w' : ''}" data-design-notes` : ''}>${escapeHtml(String(c))}</td>`).join('')}</tr>`
    })
  ])
  const title = t('cutting.title')
  const edgeTotalText = list.totalEdgeBandingMm > 0 ? `${t('cutting.edgeBandingTotal')}: ${edgeBandingMetres(list.totalEdgeBandingMm, lang)} m` : ''
  const { itemRows, fastenerRows, bandMissing, scopeNotes } = list
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(project.name)} - ${escapeHtml(title)}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:8px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
td.n{text-align:right;font-variant-numeric:tabular-nums}td:first-child{white-space:nowrap;font-weight:bold}th{background:#f0f0f0}tr.g td{background:#f7f7f7;font-weight:bold}h2{font-size:13px;margin:18px 0 4px}h3{font-size:12px;margin:12px 0 4px}small{color:#666}td.d{white-space:pre-line;font-size:11px}td.d.w{color:${STATE_COLORS.warning.print}}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(project.name)} — ${escapeHtml(title)}</h1>
${scopeNotes.map((n) => `<p class="scope"><b>${escapeHtml(n)}</b></p>`).join('')}
<table><thead><tr>${colHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table>
${edgeTotalText ? `<p>${escapeHtml(edgeTotalText)}</p>` : ''}
${bandMissing > 0 ? `<p><small>${escapeHtml(t('cutting.bandMissing', { count: bandMissing }))}</small></p>` : ''}
${itemRows.length ? `<h2>${escapeHtml(t('cutting.items'))}</h2><p><small>${escapeHtml(t('cutting.itemsHint'))}</small></p><table><thead><tr>${[t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('cutting.itemSize', { unit }), t('role.label')].map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${itemRows.map((r) => `<tr>${[r.label, r.name, r.assemblyName, itemSizeOf(r, f), roleLabel(r.role)].map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
${fastenerRows.length ? `<h2>${escapeHtml(t('cutting.fasteners'))}</h2><table><thead><tr>${[t('joints.fastener'), t('cutting.fastenerSize'), t('cutting.fastenerHead'), t('cutting.fastenerMaterial'), t('cutting.qty')].map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${fastenerRows.map((x) => `<tr>${[t(`joints.f_${x.type}`), x.size, headTextOf(x.headType, t), materialTextOf(x.material, t)].map((c) => `<td>${escapeHtml(c)}</td>`).join('')}<td class="n">${x.qty}</td></tr>`).join('')}</tbody></table>` : ''}
${barPlanHtml(list.barGroups, list.bars, f, t)}
</body></html>`
  return withReleaseMark(html, ctx.release)
}

/** The file name of the cut list ("Regal_zuschnittliste_Entwurf.csv" while not released), as the window suggests it */
export const cutListFileName = (project: Pick<Project, 'name'>, ext: 'csv' | 'html', ctx: Pick<CutListContext, 't' | 'release'>): string =>
  markFileName(`${project.name}${ctx.t('cutting.csvSuffix')}.${ext}`, ctx.release, ctx.t)

// ── The bar plan (in the cut list, its print and its CSV) ──────────────────────

const metres = (mm: number, lang: string): string =>
  (mm / 1000).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 2 })

export const barGroupTitle = (g: BarGroup, f: LengthFormat): string => `${f.materialName(g.materialId)} ${f.fmt(g.width)} × ${f.fmt(g.thickness)} ${f.unit}`

/** What a bar group is bought and cut at when its material has a planing allowance (decision 0202): "roh 50 × 50 mm
 *  (Hobelzugabe 5 mm), je Stück 30 mm länger abgelängt"; '' without one. Lengths in mm: an allowance is a workshop value */
export function barRawText(g: Pick<BarGroup, 'width' | 'thickness' | 'allowanceMm' | 'lengthAllowanceMm'> & Partial<Pick<BarGroup, 'oneOff'>>, t: T): string {
  const raw = rawSection(g)
  return [
    g.allowanceMm ? t('cutting.barRaw', { width: raw.width, thickness: raw.thickness, mm: g.allowanceMm }) : '',
    g.lengthAllowanceMm ? t('cutting.barRawLength', { mm: g.lengthAllowanceMm }) : '',
    // a material that cannot be bought again (StockForm.oneOff, decision 0204): said where it is cut
    g.oneOff ? t('cutting.barOneOff') : ''
  ].filter(Boolean).join(', ')
}

export const barGroupSummary = (g: BarGroup, s: BarSettings, f: LengthFormat, t: T): string => {
  const raw = barRawText(g, t)
  return t('cutting.barSummary', { count: g.count, total: metres(g.totalMm, f.lang), bars: t('cutting.barBars', { count: g.bars.length }), stock: metres(g.stockMm ?? s.stockMm, f.lang) }) + (raw ? ` · ${raw}` : '')
}

export const barLengths = (b: BarGroup['bars'][number], f: LengthFormat): string => b.pieces.map((p) => f.fmt(p.length)).join(' + ')
/** The pieces of a bar: label and name, "Unterbau 12 Leiste hinten · Unterbau 13 …" */
const pieceName = (p: { name: string; labels?: string[]; lengthNote?: string }): string =>
  `${p.labels?.length ? `${p.labels.join(', ')} ${p.name}` : p.name}${p.lengthNote ? ` (${p.lengthNote})` : ''}`
export const barNames = (b: BarGroup['bars'][number]): string => b.pieces.map(pieceName).join(' · ')
export const barTooLongText = (g: BarGroup, f: LengthFormat, t: T): string =>
  t('cutting.barTooLong', { parts: g.tooLong.map((p) => `${pieceName(p)} (${f.fmt(p.length)} ${f.unit})`).join(', ') })

/** The cut plan for the printed cut list (empty without bar stock). */
export function barPlanHtml(groups: BarGroup[], s: BarSettings, f: LengthFormat, t: T): string {
  if (groups.length === 0) return ''
  const settingsLine = `${t('cutting.barStock')} ${s.stockMm} mm · ${t('cutting.barKerf')} ${s.kerfMm} mm · ${t('cutting.barTrim')} ${s.trimMm} mm`
  return `<h2>${escapeHtml(t('cutting.barPlan'))}</h2><p>${escapeHtml(settingsLine)}</p>` + groups.map((g) => `
<h3>${escapeHtml(barGroupTitle(g, f))} — ${escapeHtml(barGroupSummary(g, s, f, t))}</h3>
<table><thead><tr><th>${escapeHtml(t('cutting.barNr'))}</th><th>${escapeHtml(t('cutting.barPieces', { unit: f.unit }))}</th><th>${escapeHtml(t('cutting.barRest', { unit: f.unit }))}</th></tr></thead>
<tbody>${g.bars.map((b, i) => `<tr><td class="n">${i + 1}</td><td>${escapeHtml(barLengths(b, f))}<br><small>${escapeHtml(barNames(b))}</small></td><td class="n">${escapeHtml(f.fmt(b.restMm))}</td></tr>`).join('')}</tbody></table>
${g.tooLong.length ? `<p>${escapeHtml(barTooLongText(g, f, t))}</p>` : ''}`).join('')
}

/** The cut plan as CSV rows (none without bar stock). */
export function barPlanCsvRows(groups: BarGroup[], s: BarSettings, f: LengthFormat, t: T, sep: string): string[] {
  if (groups.length === 0) return []
  const row = (cells: unknown[]): string => cells.map(csvCell).join(sep)
  return ['', row([t('cutting.barPlan')]), ...groups.flatMap((g) => [
    row([barGroupTitle(g, f), barGroupSummary(g, s, f, t)]),
    row([t('cutting.barNr'), t('cutting.barPieces', { unit: f.unit }), t('cutting.barRest', { unit: f.unit }), t('cutting.barParts')]),
    ...g.bars.map((b, i) => row([i + 1, barLengths(b, f), f.fmt(b.restMm), barNames(b)])),
    ...(g.tooLong.length ? [row([barTooLongText(g, f, t)])] : [])
  ])]
}
