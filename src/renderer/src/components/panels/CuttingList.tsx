import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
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
import { cutList, cutListCsv, cutListFileName, cutListPrintHtml, edgeBandingMetres, lengthFormat, type CutListContext, type CutRow, type CutSortCol, type CutSortDir, type RoleFilter } from '../../utils/cutListDocument'
import { grainTextKey } from '../../utils/cuttingDims'
import { STATE_CLASSES } from '../../utils/stateColors'
import { chipLines, sharedKeys, type ChipItem } from '../../utils/stateChipItems'
import { StateChip } from '../ui/StateChip'
import { dxfDocument, dxfFileName } from '../../utils/dxfDocument'
import { currentRowSettings } from '../../utils/drillingRows'

type SortCol = CutSortCol
type SortDir = CutSortDir
type Row = CutRow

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
      <span className={`ml-1 text-meta ${active ? 'text-chrome-text' : 'text-chrome-hint'}`}>
        {active ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}
      </span>
    </th>
  )
}

/**
 * What the design module says about a row (utils/partNotes), as one state chip: its open items — a requirement not met
 * or unknown, an entry not OK yet — once each, without those every row has (said once above the table). A row whose
 * requirements are all met says so calmly; one with only the shared items points up to them.
 */
function DesignChip({ row, shared, open, titleOf }: { row: Row; shared: Set<string>; open: ChipItem[]; titleOf: (id: string) => string | undefined }) {
  const { t } = useTranslation()
  const own = open.filter((i) => !(i.id && shared.has(i.id)))
  if (own.length) return <StateChip items={own} state="unknown" word={t('cutting.open')} titleOf={titleOf} heading={t('cutting.openOfPart')} testId="cut-design-chip" />
  if (open.length) return <span className="text-[11px] text-chrome-muted" title={t('cutting.sharedOnlyTitle')}>{t('cutting.sharedOnly')}</span>
  const met = row.designItems.filter((i) => i.state === 'ok')
  if (met.length) return <StateChip items={met} state="ok" word={t('cutting.met')} titleOf={titleOf} heading={t('cutting.metOfPart')} testId="cut-design-chip" />
  return <span className="text-chrome-hint">—</span>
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
    sortCol, sortDir, filterText, filterMaterial, filterRole: filterRoleState, groupIdentical, groupRole: groupRoleState
  }, barSettings, t, lang, notes ?? undefined) : null), [showCuttingList, project, sortCol, sortDir, filterText, filterMaterial, filterRoleState, groupIdentical, groupRoleState, barSettings, t, lang, notes])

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
  const { itemRows, rolesUsed, designColumn, filterRole, groupRole, sorted, roleGroups, totalEdgeBandingMm, bandMissing, uniqueMaterials, fastenerRows, barGroups, doubled, hiddenCount, totalPieces } = list
  // the screen leaves out a column that is empty in every row it shows (print and CSV keep theirs)
  const bandsUsed = sorted.some((r) => r.ebLabel)
  const cutsUsed = list.cutsUsed && sorted.some((r) => r.cutLabel)
  const machUsed = list.machUsed && sorted.some((r) => r.machLabel)
  const columnCount = 8 + (bandsUsed ? 1 : 0) + (cutsUsed ? 1 : 0) + (machUsed ? 1 : 0) + (designColumn ? 1 : 0) + (rolesUsed ? 1 : 0) + (groupIdentical ? 1 : 0)
  // what the design module says per row, as a state chip: the open items (not met, unknown, not OK yet) once each; those
  // every row has are said once above the table (utils/stateChipItems)
  const openOf = (r: Row): ChipItem[] => r.designItems.filter((i) => i.state !== 'ok')
  const shared = designColumn ? sharedKeys(sorted.map((r) => chipLines(openOf(r)))) : new Set<string>()
  const sharedItems = sorted.length ? openOf(sorted[0]).filter((i) => i.id && shared.has(i.id)) : []
  // two counting assemblies with the same short word give the same labels: said here and in print and CSV
  const doubledText = t('partLabel.doubledList', { words: doubled.join(', ') })

  // Lengths in the project's display unit (status bar), as plain numbers: the headers name the unit
  const unit = project.displayUnit
  const lengths = lengthFormat(project, lang)
  const dim = lengths.fmt
  const dimHeaders = [`${t('dlg.length')} (${unit})`, `${t('dlg.width')} (${unit})`, `${t('dlg.thickness')} (${unit})`]
  const roleLabel = (role: BoardRole | undefined): string => t(roleKey(role))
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

  const empty = sorted.length === 0 && itemRows.length === 0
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
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-chrome-border px-4 py-2">
        <input
          type="text"
          placeholder={t('cutting.filterPlaceholder')}
          aria-label={t('cutting.filterLabel')}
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
        <span className="ml-auto text-[11px] text-chrome-muted">{t('dlg.cutHint')}</span>
      </div>
      {/* the open entries every row has: said once here, not in each row */}
      {sharedItems.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-chrome-border px-4 py-1.5 text-xs text-chrome-secondary" data-testid="cut-design-shared">
          <span>{t('cutting.sharedOpen')}</span>
          <StateChip items={sharedItems} state="unknown" word={t('cutting.open')} titleOf={titleOf} heading={t('cutting.sharedOpen')} testId="cut-design-shared-chip" />
        </div>
      )}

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
                {bandsUsed && <th className={`${TH_CLASS} text-center`}>{t('cutting.edgeBanding')}</th>}
                {cutsUsed && <th className={TH_CLASS}>{t('cutout.column')}</th>}
                {machUsed && <th className={TH_CLASS}>{t('machining.column')}</th>}
                {designColumn && <th className={TH_CLASS} title={t('design.list.columnTitle')}>{t('cutting.openEntries')}</th>}
                {rolesUsed && <th className={TH_CLASS}>{t('role.label')}</th>}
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
                  <tr key={i} className="hover:bg-chrome-surface/40" data-part-id={partIds(r)}>
                    <td className={`${TD_CLASS} whitespace-nowrap font-mono text-chrome-text`} data-testid="cut-label">{joinLabels(r.labels)}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{r.assemblyName}</td>
                    <td className={TD_CLASS}>{r.name}</td>
                    <td className={`${TD_CLASS} text-chrome-secondary`}>{r.material}</td>
                    <td className={num}>{dim(r.length)}</td>
                    <td className={num}>{dim(r.width)}</td>
                    <td className={`${num} text-chrome-secondary`}>{dim(r.thickness)}</td>
                    <td className={`${TD_CLASS} whitespace-nowrap text-center`} data-testid="cut-grain" data-required={r.grainRequired || undefined}>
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
                    {bandsUsed && (
                      <td className={`${TD_CLASS} text-center font-mono`}>
                        {r.ebLabel
                          ? <span className="text-chrome-secondary">{r.ebLabel}</span>
                          : <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {cutsUsed && (
                      <td className={`${TD_CLASS} max-w-[16rem] text-chrome-secondary`} data-testid="cut-cutouts" title={r.cutLabel || undefined}>
                        {r.cutLabel ? <span className="line-clamp-2">{r.cutLabel}</span> : <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {machUsed && (
                      <td className={`${TD_CLASS} max-w-[18rem] ${r.machWarn ? STATE_CLASSES.warning.soft : 'text-chrome-secondary'}`} data-testid="cut-machining" title={r.machLabel || undefined}>
                        {r.machLabel ? <span className="line-clamp-2">{r.machLabel}</span> : <span className="text-chrome-hint">—</span>}
                      </td>
                    )}
                    {designColumn && (
                      <td className={`${TD_CLASS} whitespace-nowrap`} data-testid="cut-design" data-warn={r.designWarn || undefined}>
                        <DesignChip row={r} shared={shared} open={openOf(r)} titleOf={titleOf} />
                      </td>
                    )}
                    {rolesUsed && (
                      <td className={`${TD_CLASS} text-chrome-secondary`}>
                        {r.role ? roleLabel(r.role) : <span className="text-chrome-hint">—</span>}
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
        <BarCutPlan groups={barGroups} settings={barSettings} format={lengths} onLeave={() => setShowCuttingList(false)} />
      </div>
    </OutputFrame>
  )
}
