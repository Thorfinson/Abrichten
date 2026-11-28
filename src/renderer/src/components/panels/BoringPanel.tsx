import { useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { assemblyPath } from '../../utils/assemblyTree'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { hardwareBoring, shelfPinPanels, systemBoringRows, type BoringNote } from '../../services/boring-calc'
import { hasShelfPins } from '../../data/hardware'
import { boardFace } from '../../utils/boardFace'
import { faceDrawing } from '../../utils/faceDrawing'
import { faceSideNames } from '../../utils/cutoutText'
import { worldAligned } from '../../utils/projection'
import type { Board } from '../../types/furniture'
import { csvCell } from '../../utils/textSafety'
import { partLabels } from '../../utils/partLabel'
import { partTitle } from '../../utils/partLabel'
import { PartName } from '../ui/PartName'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { exportFile } from '../../services/exportFile'
import { useNumberField, type NumberField } from '../../hooks/useNumberField'

/** Which hole row: the system rows at the left / right edge of the face, or a hardware bore */
type HoleRow = 'left' | 'right' | 'hardware'
/** Where the 32 mm rows go: beside shelves on pins, in every side panel, or nowhere */
type RowsMode = 'pins' | 'all' | 'off'
const ROWS_MODES: RowsMode[] = ['pins', 'all', 'off']

interface BoringHole {
  boardId: string
  boardName: string // part-name-ok: the label has its own field and column
  /** Part label, "Regal 2" (utils/partLabel) */
  label: string
  assemblyName: string
  row: HoleRow
  x: number  // mm from the left side of the part as drawn (utils/faceDrawing, as the shop drawing)
  y: number  // mm from its bottom side
  diameter: number
  /** mm; null when the hardware gives none */
  depth: number | null
}

/** Hole colours, shared by the previews and the legend */
const ROW_COLOR: Record<HoleRow, string> = {
  left: '#60a5fa',      // info
  right: '#f59e0b',     // accent
  hardware: '#10b981'   // success
}

/** Height of the tallest preview in px; every board uses the same scale */
const PREVIEW_HEIGHT_PX = 120
const PREVIEW_PAD = 6

function BoardBoringPreview({ board, holes, scale }: {
  board: Board & { label: string }
  holes: BoringHole[]
  scale: number
}) {
  const { t } = useTranslation()
  // the part as the shop drawing shows it (one rule for every picture of a part)
  const drawn = faceDrawing(board)
  // X runs from the left side of the drawing: say what that side is in the room ("hinten" on a side panel)
  const sides = faceSideNames(board, t)
  const face = { x: drawn.width, y: drawn.height }
  const w = face.x * scale
  const h = face.y * scale
  const boardHoles = holes.filter((ho) => ho.boardId === board.id)
  return (
    <figure className="flex shrink-0 flex-col items-center gap-1">
      <svg width={w + 2 * PREVIEW_PAD} height={h + 2 * PREVIEW_PAD} role="img" aria-label={`${partTitle(board.label, board.name)}: ${boardHoles.length}`}>
        <rect x={PREVIEW_PAD} y={PREVIEW_PAD} width={w} height={h} rx={1} fill="#d9c6a5" stroke="#a1a1aa" strokeWidth={0.75} />
        {boardHoles.map((ho, i) => (
          <circle key={i}
            cx={PREVIEW_PAD + ho.x * scale}
            cy={PREVIEW_PAD + (face.y - ho.y) * scale}
            r={Math.max(1.75, (ho.diameter * scale) / 2)}
            fill={ROW_COLOR[ho.row]}
            stroke="#18181b"
            strokeWidth={0.5}
          />
        ))}
      </svg>
      <figcaption className="max-w-[140px] text-center text-[11px] leading-tight">
        <div className="truncate text-chrome-text" title={partTitle(board.label, board.name)}><PartName label={board.label} name={board.name} labelClassName="font-semibold" /></div>
        <div className="font-mono text-chrome-muted">{face.x} × {face.y}</div>
        <div className="text-chrome-hint" data-testid="boring-sides">← {sides.left} · {sides.right} →</div>
      </figcaption>
    </figure>
  )
}

export function BoringPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showBoringPanel = useUIStore((s) => s.showBoringPanel)
  const setShowBoringPanel = useUIStore((s) => s.setShowBoringPanel)

  // the fields as typed: an empty one is no number, and no rows are drilled from it (never a silent 0)
  const spacingField = useNumberField(32)
  const startOffsetField = useNumberField(37)
  const sideInsetField = useNumberField(37)
  const minHeightField = useNumberField(400)
  const diameterField = useNumberField(5)
  const depthField = useNumberField(12)
  // null = automatic: on as soon as any board carries hardware (e.g. hinges from the calculator)
  const [autoChoice, setAutoFromHardware] = useState<boolean | null>(null)
  const autoFromHardware = autoChoice ?? activeAssemblies(project).some((a) => a.boards.some((b) => b.hardware?.length))
  // the 32 mm rows for shelf pins: 'pins' (at start) only in the panels a shelf on shelf pins
  // (Bodenträger) rests in (services/boring-calc shelfPinPanels), 'all' in every side panel of at
  // least minHeight, or off — no rows of holes in posts, end panels or panels that hold no shelf
  const [rowsMode, setRowsMode] = useState<RowsMode>('pins')

  if (!showBoringPanel) return null

  const spacing = spacingField.value, startOffset = startOffsetField.value, sideInset = sideInsetField.value
  const diameter = diameterField.value, depth = depthField.value, minHeight = minHeightField.value
  const rowFields = [spacing, startOffset, sideInset, diameter, depth, ...(rowsMode === 'all' ? [minHeight] : [])]
  const rowFieldEmpty = rowsMode !== 'off' && rowFields.some((v) => v === null)

  const rowLabel = (row: HoleRow): string =>
    t(row === 'left' ? 'dlg.rowLeft' : row === 'right' ? 'dlg.rowRight' : 'dlg.rowHardware')

  // 'all': side panels standing at least minHeight tall with their thickness across x
  // (a back panel stands too, but its thickness runs front to back — no shelf pins there)
  const isSidePanel = (b: Board): boolean => {
    const w = worldAligned(b)
    return minHeight !== null && w.height >= minHeight && boardFace(w).thicknessAxis === 'width'
  }
  const labels = partLabels(project.assemblies)
  // every counting part: the rows go on side panels, hardware bores on whatever carries the hardware
  // (doors, lying parts, posts turned 90° …)
  const allBoards = activeAssemblies(project).flatMap((a) =>
    a.boards.map((b) => ({ ...b, assemblyName: assemblyPath(project.assemblies, a.id), label: labels.get(b.id) ?? '' }))
  )
  const pinRows = shelfPinPanels(allBoards, project.customHardware)
  const pinsPlanned = allBoards.some((b) => hasShelfPins(b, project.customHardware))
  const getsRows = (b: Board): boolean => !rowFieldEmpty && (rowsMode === 'all' ? isSidePanel(b) : rowsMode === 'pins' && pinRows.panels.has(b.id))

  // part-name-ok: the label travels with the name
  const notes: (BoringNote & { boardId: string; label: string; boardName: string })[] = []
  if (rowsMode === 'pins') {
    for (const b of allBoards.filter((x) => pinRows.lonely.includes(x.id))) {
      const pins = t('hardware.shelfPins')
      notes.push({ hardwareId: '', name: pins, nameEn: pins, reason: 'pinsWithoutPanel', boardId: b.id, label: b.label, boardName: b.name }) // part-name-ok: label alongside
    }
  }
  const allHoles: BoringHole[] = allBoards.flatMap((b) => {
    // spacing is clamped and the row count capped in systemBoringRows; an empty field drills no rows (getsRows)
    const grid: BoringHole[] = !getsRows(b) ? [] : systemBoringRows(b, { spacing: spacing!, startOffset: startOffset!, sideInset: sideInset!, diameter: diameter!, depth: depth! })
      .map(({ side, ...h }) => ({ ...h, row: side, boardId: b.id, boardName: b.name, label: b.label, assemblyName: b.assemblyName })) // part-name-ok: label alongside
    if (!autoFromHardware) return grid

    // Add hardware-inferred holes, catalogue and project hardware alike; what cannot be placed is a note
    const fromHardware = hardwareBoring(b, project.customHardware)
    for (const n of fromHardware.notes) notes.push({ ...n, boardId: b.id, label: b.label, boardName: b.name }) // part-name-ok: label alongside
    const inferred = fromHardware.bores.map((ih): BoringHole => ({
      boardId: b.id,
      boardName: b.name, // part-name-ok: label alongside
      label: b.label,
      assemblyName: b.assemblyName,
      row: 'hardware',
      x: ih.x,
      y: ih.y,
      diameter: ih.diameter,
      depth: ih.depth
    }))
    return [...grid, ...inferred]
  })
  const noteText = (n: BoringNote): string =>
    `${lang === 'de' ? n.name : n.nameEn}: ${t(`boring.note.${n.reason}`)}${n.spacingMm ? ` (${t('boring.holeSpacing', { mm: n.spacingMm })})` : ''}`

  // previews only for parts with holes; one scale for all, so their sizes compare
  const drilled = allBoards.filter((b) => allHoles.some((h) => h.boardId === b.id))
  const tallest = Math.max(1, ...drilled.map((b) => faceDrawing(b).height))
  const previewScale = PREVIEW_HEIGHT_PX / tallest

  const handleExport = () => {
    const sep = getCsvDelimiter()
    const headers = [t('partLabel.nr'), t('cutting.assembly'), t('board.name'), t('boring.side'), 'X (mm)', 'Y (mm)', 'Ø (mm)', t('boring.depth')]
    const rows = allHoles.map((h) =>
      [h.label, h.assemblyName, h.boardName, rowLabel(h.row), // part-name-ok: label in the first column
       h.x, h.y, h.diameter, h.depth ?? '?'].map(csvCell).join(sep)
    )
    // what the hardware needs but the list cannot place, after the holes
    const noteRows = notes.length
      ? ['', csvCell(t('boring.notesTitle')), ...notes.map((n) => [n.label, '', n.boardName, noteText(n)].map(csvCell).join(sep))] // part-name-ok: label in the first column
      : []
    const csv = [headers.map(csvCell).join(sep), ...rows, ...noteRows].join('\n')
    const filename = `${project.name}_boring.csv`
    void exportFile(csv, filename, 'text/csv;charset=utf-8;')
  }

  const field = (label: string, f: NumberField, min?: number) => (
    <label>
      <span className={LABEL_CLASS}>{label}</span>
      <input type="number" min={min} value={f.text} onChange={f.onChange} aria-invalid={f.value === null || undefined}
        className={`${FIELD_CLASS} w-24 text-right`} />
    </label>
  )
  const num = `${TD_CLASS} text-right font-mono tabular-nums`

  return (
    <Dialog
      title={t('boring.title')}
      titleId="boring-panel-title"
      onClose={() => setShowBoringPanel(false)}
      className="w-[820px]"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {t('cutting.total')}: <span className="font-mono text-chrome-text">{allHoles.length}</span> {t('dlg.holes')}
        </span>
        <Button variant="primary" onClick={handleExport} disabled={allHoles.length === 0 && notes.length === 0}>{t('boring.export')}</Button>
        <Button onClick={() => setShowBoringPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {field(t('boring.spacing'), spacingField, 1)}
          {field(t('boring.startOffset'), startOffsetField)}
          {field(t('boring.sideInset'), sideInsetField)}
          {field(t('boring.diameter'), diameterField)}
          {field(t('boring.depth'), depthField)}
          {field(t('dlg.minHeight'), minHeightField)}
          <div title={rowsMode === 'pins' && !pinsPlanned ? t('boring.rowsNoPins') : undefined}>
            {/* label and select side by side, so the options' words do not become part of the label */}
            <label htmlFor="boring-rows-mode" className={LABEL_CLASS}>{t('boring.rows')}</label>
            <select id="boring-rows-mode" value={rowsMode} onChange={(e) => setRowsMode(e.target.value as RowsMode)} className={FIELD_CLASS}>
              {ROWS_MODES.map((m) => <option key={m} value={m}>{t(`boring.rowsMode.${m}`)}</option>)}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-xs text-chrome-secondary">
            <input
              type="checkbox"
              checked={autoFromHardware}
              onChange={(e) => setAutoFromHardware(e.target.checked)}
              className={CHECK_CLASS}
            />
            {i18n.language === 'de' ? 'Auto aus Beschlägen' : 'Auto from hardware'}
          </label>
        </div>
        {rowFieldEmpty && <p className="text-xs text-danger-text" data-testid="boring-field-empty">{t('boring.fieldEmpty')}</p>}

        {drilled.length > 0 && (
          <section className="rounded border border-chrome-border bg-chrome-deep/60 p-3">
            <div className="flex gap-5 overflow-x-auto pb-1">
              {drilled.map((b) => (
                <BoardBoringPreview key={b.id} board={b} holes={allHoles} scale={previewScale} />
              ))}
            </div>
            <div className="mt-2 flex gap-4 text-[11px] text-chrome-muted">
              {([...(rowsMode !== 'off' ? ['left', 'right'] as const : []), ...(autoFromHardware ? ['hardware' as const] : [])] as HoleRow[]).map((row) => (
                <span key={row} className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: ROW_COLOR[row] }} />
                  {rowLabel(row)}
                </span>
              ))}
              <span className="ml-auto text-chrome-hint">{t('dlg.boringFaceHint')}</span>
            </div>
          </section>
        )}

        {allHoles.length === 0 ? (
          <p className="text-xs italic text-chrome-hint" data-testid="boring-empty">
            {rowsMode === 'off' ? t('boring.noneRowsOff')
              : rowsMode === 'pins' ? (pinsPlanned ? t('boring.nonePinPanels') : t('boring.noneWithoutRows'))
              : t('dlg.boringNoBoards', { min: minHeight ?? '?' })}
          </p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className={TH_CLASS}>{t('partLabel.nr')}</th>
                <th className={TH_CLASS}>{t('cutting.assembly')}</th>
                <th className={TH_CLASS}>{t('board.name')}</th>
                <th className={TH_CLASS}>{t('boring.side')}</th>
                <th className={`${TH_CLASS} text-right`}>X (mm)</th>
                <th className={`${TH_CLASS} text-right`}>Y (mm)</th>
                <th className={`${TH_CLASS} text-right`}>Ø (mm)</th>
                <th className={`${TH_CLASS} text-right`}>{t('boring.depth')}</th>
              </tr>
            </thead>
            <tbody>
              {allHoles.map((h, i) => (
                <tr key={i} className="hover:bg-chrome-surface/40">
                  <td className={`${TD_CLASS} whitespace-nowrap font-mono`}>{h.label}</td>
                  <td className={`${TD_CLASS} text-chrome-secondary`}>{h.assemblyName}</td>
                  {/* part-name-ok: the label has the first column */}
                  <td className={TD_CLASS}>{h.boardName}</td>
                  <td className={TD_CLASS}>
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: ROW_COLOR[h.row] }} aria-hidden="true" />
                    {rowLabel(h.row)}
                  </td>
                  <td className={num}>{h.x}</td>
                  <td className={num}>{h.y}</td>
                  <td className={num}>{h.diameter}</td>
                  <td className={num}>{h.depth ?? '?'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {notes.length > 0 && (
          <section data-testid="boring-notes">
            <h3 className={`${SECTION_LABEL_CLASS} mb-1`}>{t('boring.notesTitle')}</h3>
            <ul className="space-y-0.5 text-xs text-accent-text">
              {notes.map((n, i) => (
                <li key={i}>
                  <PartName label={n.label} name={n.boardName} labelClassName="font-semibold" /> · {noteText(n)}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Dialog>
  )
}
