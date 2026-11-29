import { csvCell, escapeHtml } from '../../utils/textSafety'
import { activeAssemblies, activeJoints } from '../../utils/activeParts'
import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { getMaterialById } from '../../data/materials'
import { exportDxf } from '../../utils/dxf'
import { assemblyPath } from '../../utils/assemblyTree'
import { edgeBandingLengthMm } from '../../utils/boardFace'
import { cuttingDims, grainText, isSawn, type GrainRelation } from '../../utils/cuttingDims'
import { printHtml } from '../../utils/printHtml'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { formatNumber } from '../../utils/units'
import { planBars, DEFAULT_BAR_SETTINGS, type BarSettings } from '../../utils/barCutting'
import { BarCutPlan, barPlanHtml, barPlanCsvRows, type LengthFormat } from './BarCutPlan'
import { groupByRole, roleKey } from '../../utils/boardRole'
import { BOARD_ROLES, type Board, type BoardCutout, type BoardRole, type FastenerMaterial, type HeadType } from '../../types/furniture'
import { cutoutPurposeText } from '../../utils/roomText'
import { fastenerSummary } from '../../utils/usage'
import { doubledWords, joinLabels, partLabels, partOrder, partTitle } from '../../utils/partLabel'
import { renumberPartsAsked } from '../../services/partNumbers'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { describeCutouts } from '../../utils/cutoutText'
import { cutoutProblemKey, cutoutWarnings, type CutoutProblem } from '../../utils/geometry'
import { bandedEdges } from '../../utils/faceDrawing'
import { exportFile } from '../../services/exportFile'
import { describeMachining, jointMachining } from '../../utils/machining'
import { workshopOutput } from '../../utils/machiningOutput'
import { currentRowSettings } from '../../utils/drillingRows'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { markCsv, markDxf, markFileName, withReleaseMark } from '../../utils/releaseText'
import { partNoteLines, type PartNotesInput } from '../../utils/partNotes'
import { usePartNotes } from '../../design/DesignMarks'

/** "E1 hinten + E3 links · 2 mm": each banded edge with its name in the room (utils/faceDrawing
 *  bandedEdges), and the band thickness the cut size allows for */
function edgeBandingLabel(board: Board, t: (key: string) => string): string {
  const edges = bandedEdges(board).map((e) => `${e.key.toUpperCase()} ${t(`cutout.edge.${e.room}`)}`).join(' + ')
  const mm = board.edgeBanding?.thickness
  return edges && mm ? `${edges} · ${mm} mm` : edges
}

type SortCol = 'nr' | 'assemblyName' | 'name' | 'material' | 'length' | 'width' | 'thickness'
type SortDir = 'asc' | 'desc'
/** '' = every part, 'none' = parts without a role */
type RoleFilter = '' | 'none' | BoardRole

interface Row {
  /** Sort key of the part label: assembly in tree order, then its number (utils/partLabel) */
  nr: number
  /** Part label(s), "Regal 2"; several when identical parts are grouped */
  labels: string[]
  assemblyName: string
  name: string
  materialId: string
  material: string
  role?: BoardRole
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
  /** Machining steps and miters as the workshop reads them (utils/machining describeMachining), '; ' between */
  machLabel: string
  /** a step that does not fit, or a miter the model stops short of: said in the column, marked */
  machWarn: boolean
  ebMm: number
  /** Banded edges without a band thickness: sawn to the model size (utils/cuttingDims cutFace) */
  bandMissing: boolean
  /** The part's check list and what is not OK yet, from the optional design module (utils/partNotes); empty without it */
  designLines: string[]
  /** a requirement not met or unknown, or an entry not OK yet: marked */
  designWarn: boolean
  qty?: number
}

/** The design module's lines for a part (utils/partNotes partNoteLines), and whether they ask for attention */
function designOf(input: PartNotesInput | null, id: string, words: { model: string; notOk: string }): { designLines: string[]; designWarn: boolean } {
  const note = input?.notes.get(id)
  return { designLines: partNoteLines(note, words), designWarn: !!note && (note.notOk.length > 0 || note.checks.some((c) => c.result !== 'met')) }
}

function SortTh({
  col, label, sortCol, sortDir, onSort, align = 'left', title
}: {
  col: SortCol
  label: string
  sortCol: SortCol
  sortDir: SortDir
  onSort: (col: SortCol) => void
  align?: 'left' | 'right'
  title?: string
}) {
  const active = sortCol === col
  return (
    <th
      className={`${TH_CLASS} cursor-pointer select-none whitespace-nowrap hover:text-chrome-text ${align === 'right' ? 'text-right' : ''}`}
      onClick={() => onSort(col)}
      title={title}
      aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      {label}
      <span className={`ml-1 text-[10px] ${active ? 'text-accent' : 'text-chrome-hint'}`}>
        {active ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}
      </span>
    </th>
  )
}

export function CuttingList() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showCuttingList = useUIStore((s) => s.showCuttingList)
  const setShowCuttingList = useUIStore((s) => s.setShowCuttingList)

  const [sortCol, setSortCol] = useState<SortCol>('nr')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [filterText, setFilterText] = useState('')
  const [filterMaterial, setFilterMaterial] = useState('')
  const [groupIdentical, setGroupIdentical] = useState(false)
  // new numbers change the design: not in the assembly workspace (store/designLock.ts)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [filterRoleState, setFilterRole] = useState<RoleFilter>('')
  const [groupRoleState, setGroupRole] = useState(false)
  const [exportToast, setExportToast] = useState<string | null>(null)
  const [barSettings, setBarSettings] = useState<BarSettings>(DEFAULT_BAR_SETTINGS)
  // draft or released for cutting (decision 0080): on the screen, the print, the CSV and the DXF
  const release = useReleaseMark(showCuttingList)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()
  const noteWords = { model: t('design.list.model'), notOk: t('design.list.notOk') }

  const showToast = (msg: string) => {
    setExportToast(msg)
    setTimeout(() => setExportToast(null), 3000)
  }

  // "längs", or "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText)
  const grainLabel = (r: Pick<Row, 'grain' | 'grainRequired'>): string => grainText(r, (key, params) => t(key, params ?? {}))
  const warningText = (w: { n: number; problem: CutoutProblem; other?: number }): string =>
    t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) })
  const headText = (h: HeadType | undefined): string => (h ? t(`montage.head_${h}`) : '')
  const materialText = (m: FastenerMaterial | undefined): string => (m ? t(`cutting.fmat_${m}`) : '')
  // what a cutout is for, with the room element it frees (spec 07): in the list, the CSV, the print and the DXF
  const purposeOf = (c: BoardCutout): string | undefined => cutoutPurposeText(c, project.room, t)

  // Build raw rows: length × width × thickness, the way the part is cut
  const rawRows = useMemo<Row[]>(() => {
    const result: Row[] = []
    const labels = partLabels(project.assemblies)
    const order = partOrder(project.assemblies)
    // what the joints ask of the parts (a dado's groove, a miter), and the other part by its label
    const joints = jointMachining(project)
    const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    const partWord = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
    for (const assembly of activeAssemblies(project)) {
      for (const board of assembly.boards) {
        if (!isSawn(board)) continue   // appliances and bought parts: listed as items below (itemRows)
        const mat = getMaterialById(board.materialId, project.customMaterials)
        const dims = cuttingDims(board, mat)
        const machining = describeMachining(board, joints, t, partWord)
        result.push({
          nr: order.get(board.id) ?? 0,
          labels: [labels.get(board.id) ?? ''],
          assemblyName: assemblyPath(project.assemblies, assembly.id),
          name: board.name, // part-name-ok: the label has its own column (labels)
          materialId: board.materialId,
          material: mat ? (lang === 'de' ? mat.name : mat.nameEn) : board.materialId,
          role: board.role,
          length: dims.length,
          width: dims.width,
          thickness: dims.thickness,
          grain: dims.grain,
          grainRequired: dims.grainRequired,
          ebLabel: edgeBandingLabel(board, t),
          // what is built, then what a resize cut back or left out (geometry cutoutWarnings): never silently;
          // each with what it is for (spec 07)
          cutLabel: [...describeCutouts(board, t, purposeOf).map((c) => c.text), ...cutoutWarnings(board).map((w) => warningText(w))].join('; '),
          machLabel: machining.map((m) => m.text).join('; '),
          machWarn: machining.some((m) => m.warn),
          ebMm: edgeBandingLengthMm(board),
          bandMissing: dims.bandMissing,
          ...designOf(notes, board.id, noteWords)
        })
      }
    }
    return result
  }, [project.assemblies, project.customMaterials, project.room, lang, t, notes]) // eslint-disable-line react-hooks/exhaustive-deps

  // What is not sawn (appliances, bought parts): no cut size, no sheet, listed as items
  const itemRows = useMemo(() => {
    const labels = partLabels(project.assemblies)
    return activeAssemblies(project).flatMap((a) => a.boards.filter((b) => !isSawn(b)).map((b) => ({
      label: labels.get(b.id) ?? '', name: b.name, assemblyName: assemblyPath(project.assemblies, a.id), role: b.role, // part-name-ok: the label has its own column
      width: b.width, height: b.height, depth: b.depth
    })))
  }, [project.assemblies])

  // The role column and controls appear once a part has a role; until then the list is as before
  // (and a filter or grouping left over from then does nothing)
  const rolesUsed = rawRows.some((r) => r.role)
  // the cutout column appears once a part has a cutout, the machining column once a part has a step or a miter
  const cutsUsed = rawRows.some((r) => r.cutLabel)
  const machUsed = rawRows.some((r) => r.machLabel)
  // the design column appears once the module names a part (only with an entries file beside the project)
  const designUsed = rawRows.some((r) => r.designLines.length > 0)
  const designCell = (r: Row): string => r.designLines.join('; ')
  const filterRole: RoleFilter = rolesUsed ? filterRoleState : ''
  const groupRole = rolesUsed && groupRoleState

  // Apply text + material + role filters
  const filtered = useMemo(() => {
    let rows = rawRows
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase()
      // name, assembly or part label: "regal 2" finds exactly Regal 2 (not Regal 20), "regal" every Regal part
      const labelHit = (l: string): boolean => (/\d$/.test(q) ? l.toLowerCase() === q : l.toLowerCase().includes(q))
      rows = rows.filter((r) =>
        r.name.toLowerCase().includes(q) || r.assemblyName.toLowerCase().includes(q) || r.labels.some(labelHit)
      )
    }
    if (filterMaterial) {
      rows = rows.filter((r) => r.materialId === filterMaterial)
    }
    if (filterRole) {
      rows = rows.filter((r) => (r.role ?? 'none') === filterRole)
    }
    return rows
  }, [rawRows, filterText, filterMaterial, filterRole])

  // Group identical parts (same material, L × B × D, grain, edge banding, role)
  const grouped = useMemo<Row[]>(() => {
    if (!groupIdentical) return filtered
    const map = new Map<string, Row & { qty: number }>()
    for (const r of filtered) {
      const key = `${r.materialId}|${r.length}|${r.width}|${r.thickness}|${r.grain}|${r.ebLabel}|${r.cutLabel}|${r.machLabel}|${r.role ?? ''}|${r.designLines.join('|')}`
      const prev = map.get(key)
      map.set(key, prev
        ? { ...prev, qty: prev.qty + 1, ebMm: prev.ebMm + r.ebMm, nr: Math.min(prev.nr, r.nr), labels: [...prev.labels, ...r.labels] }
        : { ...r, qty: 1 })
    }
    return Array.from(map.values())
  }, [filtered, groupIdentical])

  // Sort
  const sorted = useMemo(() => {
    const arr = [...grouped]
    arr.sort((a, b) => {
      const va = a[sortCol]
      const vb = b[sortCol]
      if (typeof va === 'string' && typeof vb === 'string') {
        const cmp = va.localeCompare(vb)
        return sortDir === 'asc' ? cmp : -cmp
      }
      return sortDir === 'asc' ? (va as number) - (vb as number) : (vb as number) - (va as number)
    })
    return arr
  }, [grouped, sortCol, sortDir])

  // By part role: sections in role order, sorted within each; numbering, print and CSV follow this order
  const roleGroups = useMemo(() => (groupRole ? groupByRole(sorted, (r) => r.role) : [{ role: undefined, items: sorted }]), [sorted, groupRole])
  const shown = useMemo(() => roleGroups.flatMap((g) => g.items), [roleGroups])

  const totalEdgeBandingMm = sorted.reduce((sum, r) => sum + r.ebMm, 0)
  // banded parts whose band has no thickness: sawn to the model size (said, not assumed)
  const bandMissing = sorted.filter((r) => r.bandMissing).reduce((s, r) => s + (r.qty ?? 1), 0)

  const handleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortCol(col)
      setSortDir('asc')
    }
  }

  // Unique materials for filter dropdown
  const uniqueMaterials = useMemo(() => {
    const seen = new Set<string>()
    const result: { id: string; label: string }[] = []
    for (const r of rawRows) {
      if (!seen.has(r.materialId)) {
        seen.add(r.materialId)
        result.push({ id: r.materialId, label: r.material })
      }
    }
    return result
  }, [rawRows])

  // Fastener summary over the joints of visible assemblies (joints may span assemblies), as bought:
  // per type, size, head and material (utils/usage.ts fastenerSummary)
  const fastenerRows = useMemo(() => fastenerSummary(activeJoints(project).map((a) => a.joint)).map((f) => ({
    ...f, size: `${f.diameter} × ${f.length}`
  })), [project.assemblies])

  // Battens, rails, square timber (solid wood bar stock) packed onto stock bars
  const barGroups = useMemo(() => planBars(filtered, barSettings, project.customMaterials), [filtered, barSettings, project.customMaterials])

  // Early return only AFTER every hook: a conditional return above the useMemos
  // changes the hook count between renders and crashes React (#310).
  if (!showCuttingList) return null
  const hiddenCount = project.assemblies.length - activeAssemblies(project).length
  // two counting assemblies with the same short word give the same labels: said here and in print and CSV
  const doubled = doubledWords(activeAssemblies(project))
  const doubledText = t('partLabel.doubledList', { words: doubled.join(', ') })
  const totalPieces = sorted.reduce((s, r) => s + (r.qty ?? 1), 0)

  // Lengths in the project's display unit (status bar), as plain numbers: the headers name the unit
  const unit = project.displayUnit
  const dim = (mm: number): string => formatNumber(mm, unit, lang)
  const lengthFormat: LengthFormat = {
    fmt: dim, unit, lang,
    materialName: (id) => {
      const m = getMaterialById(id, project.customMaterials)
      return m ? (lang === 'de' ? m.name : m.nameEn) : id
    }
  }
  const dimHeaders = [`${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`]
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  const pieceCount = (rows: Row[]): number => rows.reduce((s, r) => s + (r.qty ?? 1), 0)
  /** An item as modelled, width × height × depth in the display unit */
  const itemSize = (r: { width: number; height: number; depth: number }): string => `${dim(r.width)} × ${dim(r.height)} × ${dim(r.depth)}`
  /** Columns of the table and the print: the role column only once roles are used */
  const columnCount = 9 + (cutsUsed ? 1 : 0) + (machUsed ? 1 : 0) + (rolesUsed ? 1 : 0) + (designUsed ? 1 : 0) + (groupIdentical ? 1 : 0)

  const buildCsvRows = (rows: Row[]) => {
    const headers = [
      t('partLabel.nr'),
      t('cutting.assembly'),
      t('board.name'),
      t('board.material'),
      ...dimHeaders,
      t('cutting.grain'),
      t('cutting.edgeBanding'),
      ...(cutsUsed ? [t('cutout.column')] : []),
      ...(machUsed ? [t('machining.column')] : []),
      ...(rolesUsed ? [t('role.label')] : []),
      ...(designUsed ? [t('design.list.column')] : []),
      ...(groupIdentical ? [t('cutting.qty')] : [])
    ]
    const sep = getCsvDelimiter()
    const csvRows = [headers.map(csvCell).join(sep)]
    for (const r of rows) {
      csvRows.push([
        joinLabels(r.labels), r.assemblyName, r.name, r.material,
        dim(r.length), dim(r.width), dim(r.thickness), grainLabel(r), r.ebLabel,
        ...(cutsUsed ? [r.cutLabel] : []),
        ...(machUsed ? [r.machLabel] : []),
        ...(rolesUsed ? [roleLabel(r.role)] : []),
        ...(designUsed ? [designCell(r)] : []),
        ...(groupIdentical ? [r.qty ?? 1] : [])
      ].map(csvCell).join(sep))
    }
    if (totalEdgeBandingMm > 0) {
      // the total stands under the edge banding column (it used to land in the grain column)
      const total = headers.map(() => '')
      total[0] = t('cutting.edgeBandingTotal')
      total[headers.indexOf(t('cutting.edgeBanding'))] = `${(totalEdgeBandingMm / 1000).toFixed(2)} m`
      csvRows.push('')
      csvRows.push(total.map(csvCell).join(sep))
    }
    if (fastenerRows.length > 0) {
      csvRows.push('')
      csvRows.push([t('cutting.fasteners'), t('cutting.fastenerSize'), t('cutting.fastenerHead'), t('cutting.fastenerMaterial'), t('cutting.qty')].map(csvCell).join(sep))
      for (const f of fastenerRows) csvRows.push([t(`joints.f_${f.type}`), f.size, headText(f.headType), materialText(f.material), f.qty].map(csvCell).join(sep))
    }
    if (bandMissing > 0) {
      csvRows.push('')
      csvRows.push(csvCell(t('cutting.bandMissing', { count: bandMissing })))
    }
    if (scopeNotes.length > 0) {
      csvRows.push('')
      for (const n of scopeNotes) csvRows.push(csvCell(n))
    }
    if (itemRows.length > 0) {
      csvRows.push('')
      csvRows.push([t('cutting.items'), t('cutting.assembly'), t('board.name'), t('cutting.itemSize', { unit }), t('role.label')].map(csvCell).join(sep))
      for (const r of itemRows) csvRows.push([r.label, r.assemblyName, r.name, itemSize(r), roleLabel(r.role)].map(csvCell).join(sep))
    }
    csvRows.push(...barPlanCsvRows(barGroups, barSettings, lengthFormat, t, sep))
    return csvRows.join('\n')
  }

  // what the list leaves out: unticked assemblies and an active filter, said in print and CSV as on screen
  const filterParts = [
    ...(filterText.trim() ? [`„${filterText.trim()}“`] : []),
    ...(filterMaterial ? [uniqueMaterials.find((m) => m.id === filterMaterial)?.label ?? filterMaterial] : []),
    ...(filterRole ? [filterRole === 'none' ? roleLabel(undefined) : roleLabel(filterRole)] : [])
  ]
  const scopeNotes = [
    ...(doubled.length ? [doubledText] : []),
    // the design module's file is there but cannot be used: its check list is missing here, and that is said
    ...(notes?.problem ? [notes.problem] : []),
    ...(hiddenCount > 0 ? [t('cutting.hiddenExcluded', { count: hiddenCount })] : []),
    ...(filterParts.length ? [t('cutting.filterNote', { filter: filterParts.join(', ') })] : [])
  ]
  const edgeTotalText = totalEdgeBandingMm > 0 ? `${t('cutting.edgeBandingTotal')}: ${(totalEdgeBandingMm / 1000).toFixed(2)} m` : ''

  const handlePrint = () => {
    const colHeaders = [
      t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('board.material'), ...dimHeaders,
      t('cutting.grain'), t('cutting.edgeBanding'), ...(cutsUsed ? [t('cutout.column')] : []), ...(machUsed ? [t('machining.column')] : []), ...(rolesUsed ? [t('role.label')] : []),
      ...(designUsed ? [t('design.list.column')] : []), ...(groupIdentical ? [t('cutting.qty')] : [])
    ]
    const numeric = new Set([4, 5, 6, ...(groupIdentical ? [columnCount - 1] : [])])   // length, width, thickness, quantity: right-aligned
    const rows = roleGroups.flatMap((g) => [
      ...(groupRole ? [`<tr class="g"><td colspan="${columnCount}">${escapeHtml(`${roleLabel(g.role)} · ${t('role.pieces', { count: pieceCount(g.items) })}`)}</td></tr>`] : []),
      ...g.items.map((r) => {
        const cols: (string | number)[] = [joinLabels(r.labels), r.name, r.assemblyName, r.material, dim(r.length), dim(r.width), dim(r.thickness), grainLabel(r), r.ebLabel]
        if (cutsUsed) cols.push(r.cutLabel)
        if (machUsed) cols.push(r.machLabel)
        if (rolesUsed) cols.push(roleLabel(r.role))
        // the check list one line each, a box to tick in the workshop (utils/partNotes)
        const design = designUsed ? cols.length : -1
        if (designUsed) cols.push(r.designLines.join('\n'))
        if (groupIdentical) cols.push(r.qty ?? 1)
        return `<tr>${cols.map((c, ci) => `<td${numeric.has(ci) ? ' class="n"' : ci === design ? ` class="d${r.designWarn ? ' w' : ''}" data-design-notes` : ''}>${escapeHtml(String(c))}</td>`).join('')}</tr>`
      })
    ])
    const title = t('cutting.title')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(project.name)} - ${escapeHtml(title)}</title>
<style>body{font:12px sans-serif;margin:20px}h1{font-size:14px;margin-bottom:8px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
td.n{text-align:right;font-variant-numeric:tabular-nums}td:first-child{white-space:nowrap;font-weight:bold}th{background:#f0f0f0}tr.g td{background:#f7f7f7;font-weight:bold}h2{font-size:13px;margin:18px 0 4px}h3{font-size:12px;margin:12px 0 4px}small{color:#666}td.d{white-space:pre-line;font-size:11px}td.d.w{color:#b45309}
@media print{@page{size:A4;margin:15mm}}</style></head>
<body><h1>${escapeHtml(project.name)} — ${escapeHtml(title)}</h1>
${scopeNotes.map((n) => `<p class="scope"><b>${escapeHtml(n)}</b></p>`).join('')}
<table><thead><tr>${colHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table>
${edgeTotalText ? `<p>${escapeHtml(edgeTotalText)}</p>` : ''}
${bandMissing > 0 ? `<p><small>${escapeHtml(t('cutting.bandMissing', { count: bandMissing }))}</small></p>` : ''}
${itemRows.length ? `<h2>${escapeHtml(t('cutting.items'))}</h2><p><small>${escapeHtml(t('cutting.itemsHint'))}</small></p><table><thead><tr>${[t('partLabel.nr'), t('board.name'), t('cutting.assembly'), t('cutting.itemSize', { unit }), t('role.label')].map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${itemRows.map((r) => `<tr>${[r.label, r.name, r.assemblyName, itemSize(r), roleLabel(r.role)].map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
${fastenerRows.length ? `<h2>${escapeHtml(t('cutting.fasteners'))}</h2><table><thead><tr>${[t('joints.fastener'), t('cutting.fastenerSize'), t('cutting.fastenerHead'), t('cutting.fastenerMaterial'), t('cutting.qty')].map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${fastenerRows.map((f) => `<tr>${[t(`joints.f_${f.type}`), f.size, headText(f.headType), materialText(f.material)].map((c) => `<td>${escapeHtml(c)}</td>`).join('')}<td class="n">${f.qty}</td></tr>`).join('')}</tbody></table>` : ''}
${barPlanHtml(barGroups, barSettings, lengthFormat, t)}
</body></html>`
    printHtml(withReleaseMark(html, release))
  }

  const handleExportCSV = () => {
    const csv = markCsv(buildCsvRows(shown), release)
    const filename = markFileName(`${project.name}${t('cutting.csvSuffix')}.csv`, release, t)
    // a failure is said in the status bar (services/exportFile.ts); the toast only when the file was written
    void exportFile(csv, filename, 'text/csv;charset=utf-8;').then((done) => { if (done) showToast(`✓ ${lang === 'de' ? 'Exportiert' : 'Exported'}: ${filename}`) })
  }

  // the DXF names edges in the room in the UI language ("E1 hinten")
  const dxfWords = {
    edge: (n: string) => t(`cutout.edge.${n}`), grainThickness: `${t('cutting.grain')}: ${t('dlg.grainThickness')}`,
    cutoutWarning: warningText, cutoutPurpose: purposeOf,
    grainRequired: t('dlg.grainRequiredNote')
  }
  const handleExportDxf = () => {
    const allBoards = activeAssemblies(project).flatMap((a) => a.boards)
    // the drillings from the one list (with the rows as the drilling panel has them), the machining, in words below each part;
    // the project's own materials tell a required grain direction
    const workshop = workshopOutput(project, t, lang, currentRowSettings())
    const dxfContent = markDxf(exportDxf(allBoards, partLabels(project.assemblies), dxfWords, { customMaterials: project.customMaterials, workshop: workshop.dxf }), release)
    const filename = markFileName(`${project.name}.dxf`, release, t)
    // a failure is said in the status bar (services/exportFile.ts); the toast only when the file was written
    void exportFile(dxfContent, filename, 'application/dxf').then((done) => { if (done) showToast(`✓ ${lang === 'de' ? 'Exportiert' : 'Exported'}: ${filename}`) })
  }

  const empty = sorted.length === 0 && itemRows.length === 0
  const num = `${TD_CLASS} text-right font-mono tabular-nums`

  return (
    <Dialog
      title={t('cutting.title')}
      titleId="cutting-list-title"
      onClose={() => setShowCuttingList(false)}
      className="w-[1120px]"
      bodyClassName="flex flex-col"
      headerExtra={<>
        {exportToast && (
          <span role="status" className={`rounded px-2 py-0.5 text-xs font-medium ${
            exportToast.startsWith('✓') ? 'bg-success-dim/60 text-success-text' : 'bg-danger-dim/60 text-danger-text'
          }`}>
            {exportToast}
          </span>
        )}
        {hiddenCount > 0 && (
          <span className="rounded bg-accent-dim/60 px-2 py-0.5 text-xs font-medium text-accent-text">
            {t('cutting.hiddenExcluded', { count: hiddenCount })}
          </span>
        )}
        {doubled.length > 0 && (
          <span className="rounded bg-danger-dim/60 px-2 py-0.5 text-xs font-medium text-danger-text" data-testid="cut-doubled" title={doubledText}>
            ⚠ {t('partLabel.doubledShort', { words: doubled.join(', ') })}
          </span>
        )}
      </>}
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {t('cutting.total')}: <span className="font-mono text-chrome-text">{totalPieces}</span> {t('cutting.pieces')}
          {totalEdgeBandingMm > 0 && <> · <span className="font-mono text-chrome-text">{(totalEdgeBandingMm / 1000).toFixed(2)}</span> {t('cutting.edgeBandingM')}</>}
        </span>
        <Button onClick={handleExportDxf} disabled={empty}>{t('cutting.exportDxf')}</Button>
        <Button onClick={handleExportCSV} disabled={empty}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={empty}>{lang === 'de' ? 'PDF drucken' : 'Print PDF'}</Button>
        <Button onClick={() => setShowCuttingList(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} />
      {notes?.problem && <p className="shrink-0 px-4 pt-2 text-xs text-accent-text" data-testid="cut-design-problem">{notes.problem}</p>}
      {/* Filters */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-chrome-border px-4 py-2">
        <input
          type="text"
          placeholder={lang === 'de' ? 'Name / Gruppe filtern…' : 'Filter by name / assembly…'}
          aria-label={lang === 'de' ? 'Name / Gruppe filtern' : 'Filter by name / assembly'}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          className={`${FIELD_CLASS} w-52`}
        />
        <select
          value={filterMaterial}
          onChange={(e) => setFilterMaterial(e.target.value)}
          aria-label={t('board.material')}
          className={FIELD_CLASS}
        >
          <option value="">{lang === 'de' ? 'Alle Materialien' : 'All materials'}</option>
          {uniqueMaterials.map((m) => (
            <option key={m.id} value={m.id}>{m.label}</option>
          ))}
        </select>
        <label className="flex cursor-pointer select-none items-center gap-1.5 text-xs text-chrome-secondary">
          <input
            type="checkbox"
            checked={groupIdentical}
            onChange={(e) => setGroupIdentical(e.target.checked)}
            className={CHECK_CLASS}
          />
          {lang === 'de' ? 'Gleiche gruppieren' : 'Group identical'}
        </label>
        {rolesUsed && <>
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value as RoleFilter)}
            aria-label={t('role.label')}
            className={FIELD_CLASS}
          >
            <option value="">{t('role.all')}</option>
            {BOARD_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            <option value="none">{roleLabel(undefined)}</option>
          </select>
          <label className="flex cursor-pointer select-none items-center gap-1.5 text-xs text-chrome-secondary" title={t('role.groupTitle')}>
            <input
              type="checkbox"
              checked={groupRole}
              onChange={(e) => setGroupRole(e.target.checked)}
              className={CHECK_CLASS}
            />
            {t('role.groupBy')}
          </label>
        </>}
        <span className="ml-auto text-[11px] text-chrome-hint">{t('dlg.cutHint')}</span>
        <Button size="sm" onClick={renumberPartsAsked} disabled={locked} title={locked ? readOnly : t('partLabel.renumberHint')}>{t('partLabel.renumber')}</Button>
      </div>

      {/* Table */}
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
        {empty ? (
          <p className="pt-4 text-sm italic text-chrome-hint">{t('cutting.noBoards')}</p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <SortTh col="nr"           label={t('partLabel.nr')}     sortCol={sortCol} sortDir={sortDir} onSort={handleSort} title={t('partLabel.nrTitle')} />
                <SortTh col="assemblyName" label={t('cutting.assembly')} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                <SortTh col="name"         label={t('board.name')}       sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                <SortTh col="material"     label={t('board.material')}   sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                <SortTh col="length"       label={dimHeaders[0]} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={t('dlg.lengthTitle')} />
                <SortTh col="width"        label={dimHeaders[1]} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={t('dlg.widthTitle')} />
                <SortTh col="thickness"    label={dimHeaders[2]} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={t('dlg.thicknessTitle')} />
                <th className={`${TH_CLASS} text-center`} title={t('dlg.grainTitle')}>{t('cutting.grain')}</th>
                <th className={`${TH_CLASS} text-center`}>{t('cutting.edgeBanding')}</th>
                {cutsUsed && <th className={TH_CLASS}>{t('cutout.column')}</th>}
                {machUsed && <th className={TH_CLASS}>{t('machining.column')}</th>}
                {rolesUsed && <th className={TH_CLASS}>{t('role.label')}</th>}
                {designUsed && <th className={TH_CLASS} title={t('design.list.columnTitle')}>{t('design.list.column')}</th>}
                {groupIdentical && <th className={`${TH_CLASS} text-right`}>{t('cutting.qty')}</th>}
              </tr>
            </thead>
            {roleGroups.map((g) => (
              <tbody key={g.role ?? 'none'}>
                {groupRole && (
                  <tr data-testid="role-group">
                    <th colSpan={columnCount} scope="rowgroup" className="border-b border-chrome-border bg-chrome-surface/60 px-2 py-1 text-left text-xs font-semibold text-chrome-text">
                      {roleLabel(g.role)}
                      <span className="ml-2 font-normal text-chrome-muted">{t('role.pieces', { count: pieceCount(g.items) })}</span>
                    </th>
                  </tr>
                )}
                {g.items.map((r, i) => (
                  <tr key={i} className="hover:bg-chrome-surface/40">
                    <td className={`${TD_CLASS} whitespace-nowrap font-mono text-chrome-text`} data-testid="cut-label">{joinLabels(r.labels)}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{r.assemblyName}</td>
                    <td className={TD_CLASS}>{r.name}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{r.material}</td>
                    <td className={num}>{dim(r.length)}</td>
                    <td className={num}>{dim(r.width)}</td>
                    <td className={`${num} text-chrome-secondary`}>{dim(r.thickness)}</td>
                    <td className={`${TD_CLASS} text-center`}>
                      {r.grain
                        ? <span className={`font-medium ${r.grain === 'thickness' ? 'text-danger-text' : 'text-accent'}`} title={r.grain === 'thickness' ? t('dlg.grainThicknessTitle') : r.grainRequired ? t('dlg.grainRequiredTitle') : undefined}>{grainLabel(r)}</span>
                        : <span className="text-chrome-hint">—</span>}
                    </td>
                    <td className={`${TD_CLASS} text-center font-mono`}>
                      {r.ebLabel
                        ? <span className="text-info">{r.ebLabel}</span>
                        : <span className="text-chrome-hint">—</span>}
                    </td>
                    {cutsUsed && (
                      <td className={`${TD_CLASS} text-chrome-secondary`} data-testid="cut-cutouts">
                        {r.cutLabel || <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {machUsed && (
                      <td className={`${TD_CLASS} ${r.machWarn ? 'text-accent-text' : 'text-chrome-secondary'}`} data-testid="cut-machining">
                        {r.machLabel || <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {rolesUsed && (
                      <td className={`${TD_CLASS} text-chrome-secondary`}>
                        {r.role ? roleLabel(r.role) : <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {designUsed && (
                      <td className={`${TD_CLASS} ${r.designWarn ? 'text-accent-text' : 'text-chrome-secondary'}`} data-testid="cut-design" data-warn={r.designWarn || undefined}>
                        {r.designLines.length ? r.designLines.map((l, k) => <div key={k}>{l}</div>) : <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {groupIdentical && <td className={`${num} font-bold`}>{r.qty ?? 1}</td>}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        )}
        {bandMissing > 0 && (
          <p className="mt-2 text-[11px] text-accent-text" data-testid="cut-band-missing">{t('cutting.bandMissing', { count: bandMissing })}</p>
        )}
        {itemRows.length > 0 && (
          <section className="mt-5" data-testid="cut-items">
            <h3 className={`${SECTION_LABEL_CLASS} mb-0.5`}>{t('cutting.items')}</h3>
            <p className="mb-1.5 text-[11px] text-chrome-hint">{t('cutting.itemsHint')}</p>
            <table className="border-collapse text-xs">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{t('partLabel.nr')}</th>
                  <th className={TH_CLASS}>{t('cutting.assembly')}</th>
                  <th className={TH_CLASS}>{t('board.name')}</th>
                  <th className={TH_CLASS}>{t('cutting.itemSize', { unit })}</th>
                  <th className={TH_CLASS}>{t('role.label')}</th>
                </tr>
              </thead>
              <tbody>
                {itemRows.map((r, i) => (
                  <tr key={i}>
                    <td className={`${TD_CLASS} whitespace-nowrap font-mono`}>{r.label}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{r.assemblyName}</td>
                    {/* part-name-ok: the label has the first column */}
                    <td className={TD_CLASS}>{r.name}</td>
                    <td className={`${TD_CLASS} font-mono`}>{itemSize(r)}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{roleLabel(r.role)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {fastenerRows.length > 0 && (
          <section className="mt-5">
            <h3 className={`${SECTION_LABEL_CLASS} mb-1.5`}>{t('cutting.fasteners')}</h3>
            <table className="border-collapse text-xs">
              <thead>
                <tr>
                  <th className={TH_CLASS}>{t('joints.fastener')}</th>
                  <th className={TH_CLASS}>{t('cutting.fastenerSize')}</th>
                  <th className={TH_CLASS}>{t('cutting.fastenerHead')}</th>
                  <th className={TH_CLASS}>{t('cutting.fastenerMaterial')}</th>
                  <th className={`${TH_CLASS} text-right`}>{t('cutting.qty')}</th>
                </tr>
              </thead>
              <tbody>
                {fastenerRows.map((f) => (
                  <tr key={`${f.type}-${f.size}-${f.headType ?? ''}-${f.material ?? ''}`} data-testid="fastener-row">
                    <td className={TD_CLASS}>{t(`joints.f_${f.type}`)}</td>
                    <td className={`${TD_CLASS} font-mono`}>{f.size}</td>
                    <td className={TD_CLASS}>{headText(f.headType) || <span className="text-chrome-hint">—</span>}</td>
                    <td className={TD_CLASS}>{materialText(f.material) || <span className="text-chrome-hint">—</span>}</td>
                    <td className={`${num} font-bold`}>{f.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <BarCutPlan groups={barGroups} settings={barSettings} onSettings={setBarSettings} format={lengthFormat} />
      </div>
    </Dialog>
  )
}
