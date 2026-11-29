import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button, FIELD_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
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
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { usePartNotes } from '../../design/DesignMarks'
import { cutGrainText, cutList, cutListCsv, cutListFileName, cutListPrintHtml, lengthFormat, type CutListContext, type CutRow, type CutSortCol, type CutSortDir, type RoleFilter } from '../../utils/cutListDocument'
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
  // the bar plan's bars are the project's workshop settings (decision 0265), edited in the sheet layout
  const barSettings = useMemo(() => workshopOf(project).bars, [project])
  // draft or released for cutting (decision 0080): on the screen, the print, the CSV and the DXF
  const release = useReleaseMark(showCuttingList)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()

  const showToast = (msg: string) => {
    setExportToast(msg)
    setTimeout(() => setExportToast(null), 3000)
  }

  // "längs", or "längs – Pflicht (Statik)" where the structural check relies on the direction (utils/cuttingDims grainText)
  const grainLabel = (r: Pick<Row, 'grain' | 'grainRequired'>): string => cutGrainText(r, t)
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
  const { itemRows, rolesUsed, cutsUsed, machUsed, designColumn, filterRole, groupRole, sorted, roleGroups, totalEdgeBandingMm, bandMissing, uniqueMaterials, fastenerRows, barGroups, doubled, hiddenCount, totalPieces, columnCount } = list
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
    void exportFile(csv, filename, 'text/csv;charset=utf-8;').then((done) => { if (done) showToast(`✓ ${lang === 'de' ? 'Exportiert' : 'Exported'}: ${filename}`) })
  }

  const handleExportDxf = () => {
    // the drillings from the one list (with the rows as the drilling panel has them), the machining, in words below
    // each part; the project's own materials tell a required grain direction (utils/dxfDocument)
    const dxfContent = dxfDocument(project, { t, lang, release, rows: currentRowSettings() })
    const filename = dxfFileName(project, 'cutList', { t, release })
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
                {designColumn && <th className={TH_CLASS} title={t('design.list.columnTitle')}>{designColumn}</th>}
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
                    {designColumn && (
                      <td className={`${TD_CLASS} ${r.designWarn ? 'text-accent-text' : 'text-chrome-secondary'}`} data-testid="cut-design" data-warn={r.designWarn || undefined}>
                        {r.designLines.length ? r.designLines.map((l, k) => <div key={k}>{l}</div>) : <span className="text-chrome-hint">—</span>}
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
        <BarCutPlan groups={barGroups} settings={barSettings} format={lengths} onLeave={() => setShowCuttingList(false)} />
      </div>
    </Dialog>
  )
}
