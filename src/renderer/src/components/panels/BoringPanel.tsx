import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { collectDrillings, type Drilling, type RowsMode } from '../../utils/drillings'
import { rowSettings, useRowFields, type RowFields } from '../../utils/drillingRows'
import { drillingDepthText, drillingIntoText, drillingKindText, drillingNoteText, drillingSourceText } from '../../utils/drillingText'
import { drillingColor, SOURCE_COLOR } from '../../utils/drillingDiagram'
import { faceDrawing } from '../../utils/faceDrawing'
import { faceSideNames } from '../../utils/cutoutText'
import { partTitle } from '../../utils/partLabel'
import { PartName } from '../ui/PartName'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { Dialog, Button, FIELD_CLASS, LABEL_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { exportFile } from '../../services/exportFile'
import { numberFieldValue } from '../../utils/units'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import type { ReleaseMark as Mark } from '../../utils/releaseText'
import { diagramScale, drilledParts, drillingDescription, drillingDiagramFile, drillingDiagramFileName, drillingDiagramSvg, drillingListCsv, drillingListFileName, drillingParts, partWordOf, type DrillingPart } from '../../utils/drillingDocument'

const ROWS_MODES: RowsMode[] = ['pins', 'all', 'off']

type Part = DrillingPart

/**
 * The drilling diagram of one part (spec 05): the SVG of utils/drillingDocument (the part as the shop drawing shows it,
 * every drilling numbered as in the list, coloured by its source, its words on hover), the same a script writes; below
 * it the part, its size and its sides, and its export as a file with the release mark.
 */
function DrillingDiagram({ board, holes, scale, describe, fileName, release }: { board: Part; holes: Drilling[]; scale: number; describe: (d: Drilling) => string; fileName: string; release: Mark }) {
  const { t } = useTranslation()
  const drawn = faceDrawing(board)
  // X runs from the left side of the drawing: say what that side is in the room ("hinten" on a side panel)
  const sides = faceSideNames(board, t)
  return (
    <figure className="flex shrink-0 flex-col items-center gap-1" data-testid="drilling-diagram" data-part={board.label}>
      {/* our own SVG, every text in it escaped (utils/drillingDocument) */}
      <div className="leading-none" dangerouslySetInnerHTML={{ __html: drillingDiagramSvg(board, holes, scale, describe) }} />
      <figcaption className="max-w-[160px] text-center text-[11px] leading-tight">
        <div className="truncate text-chrome-text" title={partTitle(board.label, board.name)}><PartName label={board.label} name={board.name} labelClassName="font-semibold" /></div>
        <div className="font-mono text-chrome-muted">{drawn.width} × {drawn.height}</div>
        {/* X from the left side, Y from the bottom side: both named in the room */}
        <div className="text-chrome-hint" data-testid="boring-sides">← {sides.left} · {sides.right} → · ↓ {sides.bottom}</div>
        <button type="button" className="mt-0.5 text-[10px] text-chrome-muted underline-offset-2 hover:text-chrome-text hover:underline" data-testid="drilling-diagram-svg"
          aria-label={`${partTitle(board.label, board.name)}: ${t('boring.exportSvg')}`}
          onClick={() => void exportFile(drillingDiagramFile(board, holes, scale, describe, release), fileName, 'image/svg+xml')}>{t('boring.exportSvg')}</button>
      </figcaption>
    </figure>
  )
}

/**
 * The drilling list (spec 05): every drilling of the parts that count, from the joints and their fasteners, the
 * hardware and the 32 mm rows, from one list (utils/drillings collectDrillings) — the same one the shop drawings
 * and the DXF read. A diagram per part, a table with each hole's place, size, face and source, and what is not
 * drilled, with the reason.
 */
export function BoringPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showBoringPanel = useUIStore((s) => s.showBoringPanel)
  const setShowBoringPanel = useUIStore((s) => s.setShowBoringPanel)
  // the row settings live in one store, so the shop drawings and the DXF drill the same rows (utils/drillingRows)
  const fields = useRowFields()
  // draft or released for cutting (decision 0080): on the screen and in the CSV
  const release = useReleaseMark(showBoringPanel)

  if (!showBoringPanel) return null

  const settings = rowSettings(fields)
  const plan = collectDrillings(project, settings)
  const parts: Part[] = drillingParts(project)
  const byId = new Map(parts.map((p) => [p.id, p]))
  const partWord = partWordOf(parts)
  const holes = parts.flatMap((p) => (plan.byBoard.get(p.id) ?? []).map((d) => ({ part: p, d })))
  const rowHoles = holes.filter((h) => h.d.source.kind === 'row').length
  const describe = (p: Part) => (d: Drilling): string => drillingDescription(p, d, t, lang, partWord)

  // the list as CSV and each diagram as SVG: one builder for the window and a script (utils/drillingDocument)
  const handleExport = () => {
    const csv = drillingListCsv(project, plan, { t, lang, release, csvDelimiter: getCsvDelimiter() })
    void exportFile(csv, drillingListFileName(project, { t, release }), 'text/csv;charset=utf-8;')
  }

  const field = (label: string, key: keyof Omit<RowFields, 'mode' | 'fromHardware'>, min?: number) => (
    <label>
      <span className={LABEL_CLASS}>{label}</span>
      <input type="number" min={min} value={fields[key]} onChange={(e) => fields.set({ [key]: e.target.value } as Partial<RowFields>)}
        aria-invalid={numberFieldValue(fields[key]) === null || undefined}
        className={`${FIELD_CLASS} w-24 text-right`} />
    </label>
  )
  const num = `${TD_CLASS} text-right font-mono tabular-nums`

  // diagrams only for parts with holes; one scale for all, so their sizes compare
  const drilled = drilledParts(parts, plan)
  const previewScale = diagramScale(drilled)
  const rowsHint = rowHoles > 0 ? null
    : fields.mode === 'off' ? t('boring.noneRowsOff')
    : fields.mode === 'pins' ? (plan.pinsPlanned ? t('boring.nonePinPanels') : t('boring.noneWithoutRows'))
    : t('dlg.boringNoBoards', { min: settings.minHeight ?? '?' })
  const jointNotes = plan.notes.filter((n) => n.source === 'joint')
  const otherNotes = plan.notes.filter((n) => n.source !== 'joint')
  const noteList = (list: typeof plan.notes, testId: string, title: string) => list.length > 0 && (
    <section data-testid={testId}>
      <h3 className={`${SECTION_LABEL_CLASS} mb-1`}>{title}</h3>
      <ul className="space-y-0.5 text-xs text-accent-text">
        {list.map((n, i) => {
          const p = byId.get(n.boardId)
          return <li key={i}>{p ? <PartName label={p.label} name={p.name} labelClassName="font-semibold" /> : n.boardId} · {drillingNoteText(n, t, lang, partWord)}</li>
        })}
      </ul>
    </section>
  )

  return (
    <Dialog
      title={t('boring.title')}
      titleId="boring-panel-title"
      onClose={() => setShowBoringPanel(false)}
      className="w-[980px]"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {t('cutting.total')}: <span className="font-mono text-chrome-text">{holes.length}</span> {t('dlg.holes')}
        </span>
        <Button variant="primary" onClick={handleExport} disabled={holes.length === 0 && plan.notes.length === 0}>{t('boring.export')}</Button>
        <Button onClick={() => setShowBoringPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} className="-mx-4 -mt-4 mb-4" />
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {field(t('boring.spacing'), 'spacing', 1)}
          {field(t('boring.startOffset'), 'startOffset')}
          {field(t('boring.sideInset'), 'sideInset')}
          {field(t('boring.diameter'), 'diameter')}
          {field(t('boring.depth'), 'depth')}
          {field(t('dlg.minHeight'), 'minHeight')}
          <div title={fields.mode === 'pins' && !plan.pinsPlanned ? t('boring.rowsNoPins') : undefined}>
            {/* label and select side by side, so the options' words do not become part of the label */}
            <label htmlFor="boring-rows-mode" className={LABEL_CLASS}>{t('boring.rows')}</label>
            <select id="boring-rows-mode" value={fields.mode} onChange={(e) => fields.set({ mode: e.target.value as RowsMode })} className={FIELD_CLASS}>
              {ROWS_MODES.map((m) => <option key={m} value={m}>{t(`boring.rowsMode.${m}`)}</option>)}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-xs text-chrome-secondary">
            <input
              type="checkbox"
              checked={plan.fromHardware}
              onChange={(e) => fields.set({ fromHardware: e.target.checked })}
              className={CHECK_CLASS}
            />
            {lang === 'de' ? 'Auto aus Beschlägen' : 'Auto from hardware'}
          </label>
        </div>
        {plan.rowFieldEmpty && <p className="text-xs text-danger-text" data-testid="boring-field-empty">{t('boring.fieldEmpty')}</p>}
        {rowsHint && <p className="text-xs italic text-chrome-hint" data-testid="boring-empty">{rowsHint}</p>}

        {drilled.length > 0 && (
          <section className="rounded border border-chrome-border bg-chrome-deep/60 p-3" aria-label={t('drilling.diagram')}>
            <div className="flex gap-5 overflow-x-auto pb-1">
              {drilled.map((b) => (
                <DrillingDiagram key={b.id} board={b} holes={plan.byBoard.get(b.id) ?? []} scale={previewScale} describe={describe(b)}
                  fileName={drillingDiagramFileName(project, b, { t, release })} release={release} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-chrome-muted">
              {([['rowLeft', t('drilling.source.row', { side: t('dlg.rowLeft') })], ['rowRight', t('drilling.source.row', { side: t('dlg.rowRight') })],
                ['hardware', t('dlg.rowHardware')], ['joint', t('joints.list')]] as const).map(([k, label]) => (
                <span key={k} className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: SOURCE_COLOR[k] }} />
                  {label}
                </span>
              ))}
              <span className="text-chrome-hint">{t('drilling.hidden')}</span>
              <span className="ml-auto text-chrome-hint">{t('dlg.boringFaceHint')}</span>
            </div>
          </section>
        )}

        {holes.length === 0 ? (
          <p className="text-xs italic text-chrome-hint" data-testid="boring-none">{t('boring.none')}</p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className={TH_CLASS}>{t('partLabel.nr')}</th>
                <th className={TH_CLASS}>{t('cutting.assembly')}</th>
                <th className={TH_CLASS}>{t('board.name')}</th>
                <th className={`${TH_CLASS} text-right`}>{t('drilling.col.nr')}</th>
                <th className={TH_CLASS}>{t('drilling.col.kind')}</th>
                <th className={`${TH_CLASS} text-right`}>X (mm)</th>
                <th className={`${TH_CLASS} text-right`}>Y (mm)</th>
                <th className={`${TH_CLASS} text-right`}>Ø (mm)</th>
                <th className={`${TH_CLASS} text-right`}>{t('boring.depth')}</th>
                <th className={TH_CLASS}>{t('drilling.col.into')}</th>
                <th className={TH_CLASS}>{t('drilling.col.source')}</th>
              </tr>
            </thead>
            <tbody>
              {holes.map(({ part, d }) => (
                <tr key={`${part.id}-${d.n}`} className="hover:bg-chrome-surface/40" data-source={d.source.kind}>
                  <td className={`${TD_CLASS} whitespace-nowrap font-mono`}>{part.label}</td>
                  <td className={`${TD_CLASS} text-chrome-secondary`}>{part.assemblyName}</td>
                  {/* part-name-ok: the label has the first column */}
                  <td className={TD_CLASS}>{part.name}</td>
                  <td className={num}>{d.n}</td>
                  <td className={TD_CLASS}>{drillingKindText(d, t)}</td>
                  <td className={num} data-col="x">{d.x}</td>
                  <td className={num} data-col="y">{d.y}</td>
                  <td className={num}>{d.diameter}</td>
                  <td className={num} data-col="depth">{drillingDepthText(d, t)}</td>
                  <td className={`${TD_CLASS} text-chrome-secondary`} data-col="into">{drillingIntoText(part, d, t)}</td>
                  <td className={TD_CLASS} data-col="source">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: drillingColor(d) }} aria-hidden="true" />
                    {drillingSourceText(d, t, lang, partWord)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {noteList(jointNotes, 'drilling-joint-notes', t('drilling.notesTitle'))}
        {noteList(otherNotes, 'boring-notes', t('boring.notesTitle'))}
        <p className="text-[11px] text-chrome-hint">{t('drilling.sourceGuide')}</p>
      </div>
    </Dialog>
  )
}
