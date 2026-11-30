import { Fragment, useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { CountMark, DetailLine, Dot, FoldButton, ListFlag, OneLine, ROW_DETAIL_TD, ROW_NUM, ROW_TD, ROW_TH } from './ListParts'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { usePartIdsOf } from '../manufacturing/partRowLink'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { printHtml } from '../../utils/printHtml'
import { workshopOf } from '../../utils/workshopSettings'
import { BarCutPlan } from './BarCutPlan'
import { roleKey } from '../../utils/boardRole'
import { BOARD_ROLES, type BoardRole, type FastenerMaterial, type HeadType } from '../../types/furniture'
import { joinLabels } from '../../utils/partLabel'
import { renumberPartsAsked } from '../../services/partNumbers'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { exportFile } from '../../services/exportFile'
import { useReleaseMark } from '../release/ReleaseMark'
import { useEntryTitle, usePartNotes } from '../../design/DesignMarks'
import { cutList, cutListCsv, cutListFileName, cutListPrintHtml, cutRowOpen, edgeBandingMetres, lengthFormat, type CutListContext, type CutRow, type CutSortCol, type CutSortDir, type RoleFilter } from '../../utils/cutListDocument'
import { grainTextKey } from '../../utils/cuttingDims'
import { STATE_CLASSES } from '../../utils/stateColors'
import { chipLineText, chipLines, chipState } from '../../utils/stateChipItems'
import { entryCounts, lastPathSegment } from '../../utils/listRows'
import { dxfDocument, dxfFileName } from '../../utils/dxfDocument'
import { currentRowSettings } from '../../utils/drillingRows'

type SortCol = CutSortCol
type SortDir = CutSortDir
type Row = CutRow

/**
 * A column's head that sorts by it. The arrow stands only on the column the list is sorted by (the others say on hover
 * that a click sorts), and a unit is said once above the table: both leave the width to the part's name. `unit` is
 * still part of the head's name for a screen reader.
 */
function SortTh({
  col, label, unit, sortCol, sortDir, onSort, align = 'left', title
}: {
  col: SortCol
  label: string
  unit?: string
  sortCol: SortCol
  sortDir: SortDir
  onSort: (col: SortCol) => void
  align?: 'left' | 'right'
  title?: string
}) {
  const { t } = useTranslation()
  const active = sortCol === col
  return (
    <th
      className={`${ROW_TH} cursor-pointer select-none whitespace-nowrap hover:text-chrome-text ${align === 'right' ? 'text-right' : ''}`}
      onClick={() => onSort(col)}
      title={[title, t('cutting.sortBy')].filter(Boolean).join(' · ')}
      aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      {label}{unit && <span className="sr-only"> ({unit})</span>}
      {active && <span className="ml-1 text-meta text-chrome-text">{sortDir === 'asc' ? '▲' : '▼'}</span>}
    </th>
  )
}

/** A row's key: its sort key and its labels (a row of identical parts has several) */
const rowKey = (r: Row): string => `${r.nr}:${r.labels.join('|')}`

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
  // only the parts the design module has an open entry on (decision 0331): a filter as the others, said in print and CSV
  const [filterOpen, setFilterOpen] = useState(false)
  // the rows unfolded to their details, and the list of the open entries above the table
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set())
  const [entriesOpen, setEntriesOpen] = useState(false)
  const [exportToast, setExportToast] = useState<string | null>(null)
  // the bar plan's bars are the project's workshop settings (decision 0265), edited in the sheet layout
  const barSettings = useMemo(() => workshopOf(project).bars, [project])
  // draft or released for cutting (decision 0080): on the screen, the print, the CSV and the DXF
  const release = useReleaseMark(showCuttingList)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()
  // a row and its part are linked where the list is docked (decision 0328): a row names its part(s) in data-part-id
  const partIds = usePartIdsOf()

  const showToast = (msg: string) => {
    setExportToast(msg)
    setTimeout(() => setExportToast(null), 3000)
  }

  // an entry's title by its id, for the state chips (the design module's entries file; nothing without it)
  const titleOf = useEntryTitle()
  const headText = (h: HeadType | undefined): string => (h ? t(`montage.head_${h}`) : '')
  const materialText = (m: FastenerMaterial | undefined): string => (m ? t(`cutting.fmat_${m}`) : '')

  // The list as listed, printed and exported: one builder for the window and a script (utils/cutListDocument)
  const list = useMemo(() => (showCuttingList ? cutList(project, {
    sortCol, sortDir, filterText, filterMaterial, filterRole: filterRoleState, groupIdentical, groupRole: groupRoleState, ...(filterOpen ? { filterOpen } : {})
  }, barSettings, t, lang, notes ?? undefined) : null), [showCuttingList, project, sortCol, sortDir, filterText, filterMaterial, filterRoleState, groupIdentical, groupRoleState, filterOpen, barSettings, t, lang, notes])

  const handleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortCol(col)
      setSortDir('asc')
    }
  }

  // Early return only AFTER every hook: a conditional return above the useMemos
  // changes the hook count between renders and crashes React (#310).
  if (!showCuttingList || !list) return null
  const { itemRows, rolesUsed, designColumn, designOpen, filterRole, groupRole, sorted, roleGroups, totalEdgeBandingMm, bandMissing, uniqueMaterials, fastenerRows, barGroups, doubled, hiddenCount, totalPieces } = list
  // the screen leaves out a column that is empty in every row it shows (print and CSV keep theirs); cut-outs and
  // machining are flags in one narrow column, not two columns of dashes (decision 0331)
  const bandsUsed = sorted.some((r) => r.ebLabel)
  const cutsUsed = list.cutsUsed && sorted.some((r) => r.cutLabel)
  const machUsed = list.machUsed && sorted.some((r) => r.machLabel)
  const flagsUsed = cutsUsed || machUsed
  const columnCount = 8 + (bandsUsed ? 1 : 0) + (flagsUsed ? 1 : 0) + (designColumn ? 1 : 0) + (groupIdentical ? 1 : 0)
  // The name's column: what the pane leaves beside the other columns (about 40 rem, more with the edge banding and
  // the quantity), never less than a short name needs and never more than a long one — in a wide dialog the columns
  // spread instead of the name's column taking half of it. A table gives a cell the width of its content, so the
  // width is said here, from the width of the list's own box (a size container).
  const nameWidth = `clamp(9rem, calc(100cqw - ${40 + (bandsUsed ? 12 : 0) + (groupIdentical ? 4 : 0)}rem), 26rem)`
  // what the design module says per row: its open entries (not met, unknown, not OK yet) once each, with their titles;
  // else the requirements met. The row shows their state's dot and their number, its details the lines
  const openLines = (r: Row) => chipLines(cutRowOpen(r), titleOf)
  const metLines = (r: Row) => chipLines(r.designItems.filter((i) => i.state === 'ok'), titleOf)
  // the open entries of the rows shown, each once with the number of parts it stands on: said once above the table
  const openEntries = designColumn && designOpen.parts > 0 ? entryCounts(sorted.map((r) => ({ lines: openLines(r), parts: r.qty ?? 1 }))) : []
  const toggleRow = (key: string): void => setOpenRows((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next })
  // two counting assemblies with the same short word give the same labels: said here and in print and CSV
  const doubledText = t('partLabel.doubledList', { words: doubled.join(', ') })

  // Lengths in the project's display unit (status bar), as plain numbers: the headers name the unit
  const unit = project.displayUnit
  const lengths = lengthFormat(project, lang)
  const dim = lengths.fmt
  const dimHeaders = [`${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`]
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
  // what the letters of the flags stand for: the head's tooltip and its name for a screen reader
  const flagLegend = [cutsUsed ? `${t('cutting.flag.cut')}: ${t('cutout.column')}` : '', machUsed ? `${t('cutting.flag.mach')}: ${t('machining.column')}` : ''].filter(Boolean).join(' · ')
  const pieceCount = (rows: Row[]): number => rows.reduce((s, r) => s + (r.qty ?? 1), 0)
  /** An item as modelled, width × height × depth in the display unit */
  const itemSize = (r: { width: number; height: number; depth: number }): string => `${dim(r.width)} × ${dim(r.height)} × ${dim(r.depth)}`
  const docContext = (): CutListContext => ({ t, lang, release, csvDelimiter: getCsvDelimiter() })

  const handlePrint = () => printHtml(cutListPrintHtml(project, list, docContext()))

  const handleExportCSV = () => {
    const csv = cutListCsv(project, list, docContext())
    const filename = cutListFileName(project, 'csv', docContext())
    // a failure is said in the status bar (services/exportFile.ts); the toast only when the file was written
    void exportFile(csv, filename, 'text/csv;charset=utf-8;').then((done) => { if (done) showToast(t('cutting.exported', { file: filename })) })
  }

  const handleExportDxf = () => {
    // the drillings from the one list (with the rows as the drilling panel has them), the machining, in words below
    // each part; the project's own materials tell a required grain direction (utils/dxfDocument)
    const dxfContent = dxfDocument(project, { t, lang, release, rows: currentRowSettings() })
    const filename = dxfFileName(project, 'cutList', { t, release })
    // a failure is said in the status bar (services/exportFile.ts); the toast only when the file was written
    void exportFile(dxfContent, filename, 'application/dxf').then((done) => { if (done) showToast(t('cutting.exported', { file: filename })) })
  }

  // nothing to list at all (an open-entries filter that leaves no row still shows its line, to take it off again)
  const empty = sorted.length === 0 && itemRows.length === 0 && !filterOpen
  const num = `${TD_CLASS} text-right font-mono tabular-nums`

  return (
    <OutputFrame
      title={t('cutting.title')}
      titleId="cutting-list-title"
      onClose={() => setShowCuttingList(false)}
      size="xl"
      bodyClassName="flex flex-col"
      headerExtra={<>
        {/* a file written: said calmly, it is no state */}
        {exportToast && <span role="status" className="rounded bg-chrome-surface px-2 py-0.5 text-xs font-medium text-chrome-text">{exportToast}</span>}
        {hiddenCount > 0 && (
          <span className="rounded bg-accent-dim/60 px-2 py-0.5 text-xs font-medium text-accent-text">
            {t('cutting.hiddenExcluded', { count: hiddenCount })}
          </span>
        )}
        {doubled.length > 0 && (
          <span className={`rounded border px-2 py-0.5 text-xs font-medium ${STATE_CLASSES.critical.border} ${STATE_CLASSES.critical.bg} ${STATE_CLASSES.critical.soft}`} data-testid="cut-doubled" title={doubledText}>
            ⚠ {t('partLabel.doubledShort', { words: doubled.join(', ') })}
          </span>
        )}
      </>}
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {t('cutting.total')}: <span className="font-mono text-chrome-text">{totalPieces}</span> {t('cutting.pieces')}
          {totalEdgeBandingMm > 0 && <> · <span className="font-mono text-chrome-text">{edgeBandingMetres(totalEdgeBandingMm, lang)}</span> {t('cutting.edgeBandingM')}</>}
        </span>
        {/* it changes the project, so it is not among the filters; greyed where the design is read only */}
        <Button size="sm" variant="ghost" onClick={renumberPartsAsked} disabled={locked} title={locked ? readOnly : t('partLabel.renumberHint')}>{t('partLabel.renumber')}</Button>
        <Button onClick={handleExportDxf} disabled={empty}>{t('cutting.exportDxf')}</Button>
        <Button onClick={handleExportCSV} disabled={empty}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={empty}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} />
      {/* the entries file is there but cannot be used: not known, never ok */}
      {notes?.problem && <p className={`shrink-0 px-4 pt-2 text-xs ${STATE_CLASSES.unknown.soft}`} data-testid="cut-design-problem">{notes.problem}</p>}
      {/* Filters */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-chrome-border px-4 py-1">
        <input
          type="text"
          placeholder={t('cutting.filterPlaceholder')}
          aria-label={t('cutting.filterLabel')}
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          className={`${FIELD_CLASS} w-44`}
        />
        <select
          value={filterMaterial}
          onChange={(e) => setFilterMaterial(e.target.value)}
          aria-label={t('board.material')}
          className={`${FIELD_CLASS} max-w-[11rem]`}
        >
          <option value="">{t('cutting.allMaterials')}</option>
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
          {t('cutting.groupIdentical')}
        </label>
        {rolesUsed && <>
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value as RoleFilter)}
            aria-label={t('role.label')}
            className={`${FIELD_CLASS} max-w-[11rem]`}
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
      </div>
      {/* what every row shares, said once (decision 0331): how many parts have open design entries, with the filter
          for them and the entries themselves one click away; and how the sizes are meant, with their unit */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-chrome-border px-4 py-0.5 text-xs text-chrome-secondary" data-testid="cut-said-once">
        {designColumn && designOpen.parts > 0 && <>
          <span className="flex items-center gap-1.5" data-testid="cut-design-summary" data-open={designOpen.parts} data-of={designOpen.of}>
            <Dot state={chipState(openEntries.map((e) => e.line), 'unknown')} />
            {t('cutting.openSummary', { count: designOpen.parts, total: designOpen.of })}
          </span>
          <label className="flex cursor-pointer select-none items-center gap-1.5">
            <input type="checkbox" checked={filterOpen} onChange={(e) => setFilterOpen(e.target.checked)} className={CHECK_CLASS} data-testid="cut-open-only" />
            {t('cutting.openOnly')}
          </label>
          <FoldButton open={entriesOpen} onToggle={() => setEntriesOpen(!entriesOpen)} testId="cut-design-which">{t('cutting.openWhich', { count: openEntries.length })}</FoldButton>
        </>}
        <span className="ml-auto text-meta text-chrome-muted" data-testid="cut-hint">{t('cutting.asCut', { unit })}</span>
      </div>
      {entriesOpen && openEntries.length > 0 && (
        <ul className="max-h-40 shrink-0 space-y-0.5 overflow-y-auto border-b border-chrome-border px-4 py-1.5 text-meta text-chrome-secondary" data-testid="cut-design-entries">
          {openEntries.map(({ line, parts }) => (
            <li key={line.key} className="flex items-baseline gap-1.5">
              <Dot state={line.state ?? 'unknown'} className="-translate-y-px" />
              <span className="min-w-0 flex-1 break-words">{chipLineText(line)}</span>
              <span className="shrink-0 tabular-nums text-chrome-muted">{t('role.pieces', { count: parts })}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Table */}
      <div className="@container min-h-0 flex-1 overflow-auto px-3 pb-4">
        {empty ? (
          <p className="pt-4 text-sm italic text-chrome-hint">{t('cutting.noBoards')}</p>
        ) : (
          <table className="w-full border-collapse text-xs" data-testid="cut-table">
            <thead className="sticky top-0 z-10">
              <tr>
                <SortTh col="nr"           label={t('partLabel.nr')}     sortCol={sortCol} sortDir={sortDir} onSort={handleSort} title={t('partLabel.nrTitle')} />
                <SortTh col="assemblyName" label={t('cutting.assembly')} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} title={t('cutting.assemblyTitle')} />
                <SortTh col="name"         label={t('board.name')}       sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                <SortTh col="material"     label={t('board.material')}   sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                <SortTh col="length"       label={t('dlg.length')}    unit={unit} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={`${dimHeaders[0]}: ${t('dlg.lengthTitle')}`} />
                <SortTh col="width"        label={t('dlg.width')}     unit={unit} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={`${dimHeaders[1]}: ${t('dlg.widthTitle')}`} />
                <SortTh col="thickness"    label={t('dlg.thickness')} unit={unit} sortCol={sortCol} sortDir={sortDir} onSort={handleSort} align="right" title={`${dimHeaders[2]}: ${t('dlg.thicknessTitle')}`} />
                <th className={`${ROW_TH} text-center`} title={t('dlg.grainTitle')}>{t('cutting.grain')}</th>
                {bandsUsed && <th className={ROW_TH}>{t('cutting.edgeBanding')}</th>}
                {/* the flags' head names its letters: what each stands for is its tooltip and its name for a screen reader */}
                {flagsUsed && (
                  <th className={ROW_TH} title={flagLegend} data-testid="cut-flags-head">
                    <span aria-hidden="true">{[cutsUsed ? t('cutting.flag.cut') : '', machUsed ? t('cutting.flag.mach') : ''].filter(Boolean).join(' ')}</span>
                    <span className="sr-only">{flagLegend}</span>
                  </th>
                )}
                {designColumn && <th className={ROW_TH} title={t('design.list.columnTitle')}>{t('cutting.openShort')}<span className="sr-only"> – {t('cutting.openEntries')}</span></th>}
                {groupIdentical && <th className={`${ROW_TH} text-right`}>{t('cutting.qty')}</th>}
              </tr>
            </thead>
            {roleGroups.map((g) => (
              <tbody key={g.role ?? 'none'}>
                {groupRole && (
                  <tr data-testid="role-group">
                    <th colSpan={columnCount} scope="rowgroup" className="border-b border-chrome-border bg-chrome-surface/60 px-1.5 py-1 text-left text-xs font-semibold text-chrome-text">
                      {roleLabel(g.role)}
                      <span className="ml-2 font-normal text-chrome-muted">{t('role.pieces', { count: pieceCount(g.items) })}</span>
                    </th>
                  </tr>
                )}
                {g.items.map((r) => {
                  const key = rowKey(r)
                  const unfolded = openRows.has(key)
                  const open = designColumn ? openLines(r) : []
                  const met = designColumn && open.length === 0 ? metLines(r) : []
                  return (
                    <Fragment key={key}>
                      <tr className="hover:bg-chrome-surface/40" data-part-id={partIds(r)} data-testid="cut-row">
                        {/* a row of identical parts names every one of them: its labels may take a second line */}
                        <td className={`${ROW_TD} font-mono text-chrome-text ${r.labels.length > 1 ? 'whitespace-normal' : ''}`} data-testid="cut-label">{joinLabels(r.labels)}</td>
                        {/* the assembly by its own name; the whole path is the tooltip and stands in the row's details */}
                        <td className={`${ROW_TD} max-w-[7rem] truncate text-chrome-secondary`} title={r.assemblyName} data-testid="cut-assembly">{lastPathSegment(r.assemblyName)}</td>
                        {/* the name on one line, its end always in view, as wide as the pane leaves it (nameWidth) */}
                        <td className={ROW_TD} data-testid="cut-name"><OneLine text={r.name} width={nameWidth} /></td>
                        <td className={`${ROW_TD} max-w-[7.5rem] truncate text-chrome-secondary`} title={r.material}>{r.material}</td>
                        {/* the length over the long points of a part with cut ends: said on the number, listed in the machining column */}
                        <td className={ROW_NUM} title={r.lengthNote} data-length-note={r.lengthNote ? '' : undefined}>{dim(r.length)}</td>
                        <td className={ROW_NUM}>{dim(r.width)}</td>
                        <td className={`${ROW_NUM} text-chrome-secondary`}>{dim(r.thickness)}</td>
                        <td className={`${ROW_TD} text-center`} data-testid="cut-grain" data-required={r.grainRequired || undefined}>
                          {/* a property, not a state: neutral text; a direction the statics relies on carries a mark and says why on
                              hover. A grain along the thickness means nothing for a sawn part: that is a fault to fix */}
                          {r.grain === 'thickness'
                            ? <span className={STATE_CLASSES.critical.soft} title={t('dlg.grainThicknessTitle')}>{t(grainTextKey(r.grain))}</span>
                            : r.grain
                              ? <span title={r.grainRequired ? `${t('dlg.grainRequiredNote')}: ${t('dlg.grainRequiredTitle')}` : undefined}>
                                  {t(grainTextKey(r.grain))}
                                  {r.grainRequired && <><span aria-hidden="true" className="text-chrome-muted"> •</span><span className="sr-only"> – {t('dlg.grainRequiredNote')}</span></>}
                                </span>
                              : <span className="text-chrome-hint">—</span>}
                        </td>
                        {bandsUsed && <td className={`${ROW_TD} max-w-[12rem] truncate font-mono text-chrome-secondary`} title={r.ebLabel || undefined} data-testid="cut-banding">{r.ebLabel}</td>}
                        {/* cut-outs and machining: a flag each where the part has one, nothing where it has none */}
                        {flagsUsed && (
                          <td className={ROW_TD} data-testid="cut-flags">
                            <span className="flex gap-1">
                              {r.cutLabel && <ListFlag mark={t('cutting.flag.cut')} label={t('cutout.column')} text={r.cutLabel} state={r.cutWarn ? 'warning' : undefined} open={unfolded} onToggle={() => toggleRow(key)} testId="cut-cutouts" />}
                              {r.machLabel && <ListFlag mark={t('cutting.flag.mach')} label={t('machining.column')} text={r.machLabel} state={r.machWarn ? 'warning' : undefined} open={unfolded} onToggle={() => toggleRow(key)} testId="cut-machining" />}
                            </span>
                          </td>
                        )}
                        {/* the design module's entries on the part: the state's dot and their number — the open ones, else
                            the requirements met, calmly; nothing where the part has none */}
                        {designColumn && (
                          <td className={ROW_TD} data-testid="cut-design" data-warn={r.designWarn || undefined}>
                            {open.length > 0
                              ? <CountMark count={open.length} state={chipState(open, 'unknown')} label={t('cutting.openCount', { count: open.length })} title={[t('cutting.openOfPart'), ...open.map(chipLineText)].join('\n')}
                                  open={unfolded} onToggle={() => toggleRow(key)} testId="cut-design-count" />
                              : met.length > 0
                                ? <CountMark count={met.length} state="ok" label={t('cutting.metCount', { count: met.length })} title={[t('cutting.metOfPart'), ...met.map(chipLineText)].join('\n')}
                                    open={unfolded} onToggle={() => toggleRow(key)} testId="cut-design-count" />
                                : null}
                          </td>
                        )}
                        {groupIdentical && <td className={`${ROW_NUM} font-bold`}>{r.qty ?? 1}</td>}
                      </tr>
                      {/* what the row's cells cannot hold, when it is wanted: the whole name and path, the cut-outs and
                          machining in words, the entries with their titles */}
                      {unfolded && (
                        <tr data-testid="cut-detail">
                          <td colSpan={columnCount} className={ROW_DETAIL_TD}>
                            <div className="space-y-0.5">
                              {/* part-name-ok: the label stands in the row above */}
                              <DetailLine label={t('board.name')}>{r.name} · {r.assemblyName}</DetailLine>
                              {r.ebLabel && <DetailLine label={t('cutting.edgeBanding')}>{r.ebLabel}</DetailLine>}
                              {r.cutLabel && <DetailLine label={t('cutout.column')} testId="cut-detail-cutouts">{r.cutLabel}</DetailLine>}
                              {r.machLabel && <DetailLine label={t('machining.column')} testId="cut-detail-machining">{r.machLabel}</DetailLine>}
                              {open.length > 0 && (
                                <DetailLine label={t('cutting.openEntries')} testId="cut-detail-open">
                                  {open.map((l) => <span key={l.key} className="flex items-baseline gap-1.5"><Dot state={l.state ?? 'unknown'} className="-translate-y-px" /><span className="min-w-0 flex-1">{chipLineText(l)}</span></span>)}
                                </DetailLine>
                              )}
                              {met.length > 0 && (
                                <DetailLine label={t('cutting.met')} testId="cut-detail-met">
                                  {met.map((l) => <span key={l.key} className="flex items-baseline gap-1.5"><Dot state="ok" className="-translate-y-px" /><span className="min-w-0 flex-1">{chipLineText(l)}</span></span>)}
                                </DetailLine>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            ))}
          </table>
        )}
        {filterOpen && sorted.length === 0 && <p className="pt-3 text-xs italic text-chrome-hint" data-testid="cut-open-none">{t('cutting.openNone')}</p>}
        {bandMissing > 0 && (
          <p className={`mt-2 text-[11px] ${STATE_CLASSES.warning.soft}`} data-testid="cut-band-missing">{t('cutting.bandMissing', { count: bandMissing })}</p>
        )}
        {itemRows.length > 0 && (
          <section className="mt-5" data-testid="cut-items">
            <h3 className={`${SECTION_LABEL_CLASS} mb-0.5`}>{t('cutting.items')}</h3>
            <p className="mb-1.5 text-[11px] text-chrome-muted">{t('cutting.itemsHint')}</p>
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
                  <tr key={i} data-part-id={partIds(r)}>
                    <td className={`${TD_CLASS} whitespace-nowrap font-mono`}>{r.label}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`} title={r.assemblyName}>{lastPathSegment(r.assemblyName)}</td>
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
        <BarCutPlan groups={barGroups} settings={barSettings} format={lengths} onLeave={() => setShowCuttingList(false)} />
      </div>
    </OutputFrame>
  )
}
