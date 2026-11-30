import { useEffect, useMemo, useRef, useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import { exportFile } from '../../services/exportFile'
import { LEFT_OUT_REASONS, type NestingResult, type NestingGroup } from '../../utils/nesting'
import { Button } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { useLinkedPart } from '../manufacturing/partRowLink'
import { sheetOfPart } from '../manufacturing/partRows'
import { SheetPieceLinks } from '../manufacturing/SheetPieceLinks'
import { workshopOf } from '../../utils/workshopSettings'
import { WorkshopSettingsFields } from './WorkshopSettingsFields'
import { cuttingDims } from '../../utils/cuttingDims'
import { getMaterialById } from '../../data/materials'
import { useReleaseMark } from '../release/ReleaseMark'
import { groupWaste, nestingFileName, nestingLayout, nestingSheetSvg, percentText, sheetGroupNotes, sheetWaste, totalWaste, unplacedNames as unplacedOf } from '../../utils/nestingDocument'
import { nestingPrintHtml } from '../../utils/documentSet'
import { printHtml } from '../../utils/printHtml'
import { currentRowSettings } from '../../utils/drillingRows'
import { STATE_CLASSES } from '../../utils/stateColors'

/** Inputs settle for this long before the layout is recomputed */
const RECOMPUTE_DEBOUNCE_MS = 300

export function NestingPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showNestingPanel = useUIStore((s) => s.showNestingPanel)
  const setShowNestingPanel = useUIStore((s) => s.setShowNestingPanel)

  // the sheet size, kerf, rotation and grain are the project's workshop settings (decision 0265): edited here, read by
  // the order list, the binder and a script's documents alike (utils/workshopSettings)
  const { widthMm: sheetW, heightMm: sheetH, kerfMm: kerf, allowRotation, grain: sheetGrain } = workshopOf(project).sheet
  const fieldsOk = sheetW > 0 && sheetH > 0 && kerf >= 0
  const [result, setResult] = useState<NestingResult | null>(null)
  const [pending, setPending] = useState(false)
  const [activeGroup, setActiveGroup] = useState(0)
  const [activeSheet, setActiveSheet] = useState(0)

  const allBoards = useMemo(() => activeAssemblies(project).flatMap((a) => a.boards), [project])
  // parts whose grain the structural check relies on keep it also with rotation allowed (utils/nesting sheetRect)
  const anyRequired = useMemo(() => allBoards.some((b) => cuttingDims(b, getMaterialById(b.materialId, project.customMaterials)).grainRequired), [allBoards, project.customMaterials])
  const labels = usePartLabels()
  // draft or released for cutting (decision 0080): on the screen and on the exported sheet
  const release = useReleaseMark(showNestingPanel)

  // Optimise on open (at once) and whenever an input or the project changes
  // (debounced, so typing a sheet size does not recompute on every key)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!showNestingPanel) { wasOpen.current = false; return }
    const delay = wasOpen.current ? RECOMPUTE_DEBOUNCE_MS : 0
    wasOpen.current = true
    setPending(true)
    const timer = setTimeout(() => {
      // the layout a script makes too (utils/nestingDocument), for the same sizes
      setResult(fieldsOk ? nestingLayout(project, { widthMm: sheetW, heightMm: sheetH, kerfMm: kerf, allowRotation, grain: sheetGrain }) : null)
      setPending(false)
    }, delay)
    return () => clearTimeout(timer)
  }, [showNestingPanel, allBoards, sheetW, sheetH, kerf, fieldsOk, allowRotation, sheetGrain, project])

  // a piece and its part are linked where the layout is docked (decision 0328): the sheet shown is the one of the part
  // chosen in the model
  const linked = useLinkedPart()
  useEffect(() => {
    const at = sheetOfPart(result, linked)
    if (at) { setActiveGroup(at.group); setActiveSheet(at.sheet) }
  }, [linked, result])

  if (!showNestingPanel) return null

  // A recomputed layout may have fewer groups or sheets: stay on the last one
  const groupIdx = result ? Math.min(activeGroup, Math.max(0, result.groups.length - 1)) : 0
  const group: NestingGroup | undefined = result?.groups[groupIdx]
  const sheetIdx = group ? Math.min(activeSheet, Math.max(0, group.sheets.length - 1)) : 0
  const currentSheet = group?.sheets[sheetIdx]
  // the parts of this group that fit on no sheet, by label: in the panel and written into the exported sheet
  const unplacedNames = (g: NestingGroup): string => unplacedOf(g, labels)
  // the sheet as a script writes it (utils/nestingDocument): its parts, what fits on no sheet, the release mark
  const svgContent = group && currentSheet ? nestingSheetSvg(group, sheetIdx, labels, t, release) : null
  // on the screen the release mark stands once, in the dialog's bar; the file and the print carry it on the sheet
  const preview = group && currentSheet ? nestingSheetSvg(group, sheetIdx, labels, t, release, false) : null

  const handleExportSvg = () => {
    if (!svgContent || !group) return
    void exportFile(svgContent, nestingFileName(project, group, sheetIdx, { t, release }), 'image/svg+xml')
  }
  // every sheet of every group in one print, as the binder prints its sheet layout alone (utils/nestingDocument)
  const handlePrint = () => printHtml(nestingPrintHtml(project, { t, lang, release, date: new Date(), rows: currentRowSettings() }))

  return (
    <OutputFrame
      title={t('nesting.title')}
      titleId="nesting-panel-title"
      onClose={() => setShowNestingPanel(false)}
      size="xl" tall
      bodyClassName="flex flex-col"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" role="status">
          {pending ? t('dlg.computing') : result
            // the waste is the one measure (decision 0333), and a figure, not a state: high is normal for a one-off piece, so
            // neutral text, never the critical red (decision 0268)
            ? <>{t('cutting.total')}: <span className="font-mono text-chrome-text">{result.totalSheets}</span> {t('nesting.sheets')} · {t('nesting.waste')} <span className="font-mono font-semibold text-chrome-text" data-testid="nesting-waste">{percentText(totalWaste(result), lang, 1)}</span></>
            : null}
        </span>
        <Button onClick={handleExportSvg} disabled={!svgContent} title={t('nesting.exportSheetTitle')}>{t('nesting.exportSheet')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={!result || result.totalSheets === 0}>{t('nesting.printAll')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} />
      {/* The sheet of the workshop settings, kept in the project (decision 0265): edited here, shown as a line where it
          is read; the bars are edited in the bar plan (decision 0383) */}
      <WorkshopSettingsFields show="sheet" rotationDisablesGrain={allowRotation && !anyRequired} />

      <div className="flex min-h-0 flex-1">
        {/* Left nav: groups + sheets */}
        <nav aria-label={t('nesting.result')} className="w-60 shrink-0 overflow-y-auto border-r border-chrome-border p-3">
          {!result ? (
            <p className="text-xs italic text-chrome-hint">
              {allBoards.length === 0 ? t('nesting.noBoards') : !fieldsOk ? t('nesting.fieldEmpty') : t('dlg.computing')}
            </p>
          ) : result.groups.map((g, gi) => (
            <div key={gi} className="mb-3">
              <button
                type="button"
                aria-pressed={groupIdx === gi}
                onClick={() => { setActiveGroup(gi); setActiveSheet(0) }}
                className={`w-full rounded px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-action ${groupIdx === gi ? 'bg-chrome-surface text-chrome-text' : 'text-chrome-secondary hover:bg-chrome-hover/50'}`}
              >
                <div className="truncate font-medium">
                  {g.materialName}
                  {!g.materialKnown && <span className={STATE_CLASSES.unknown.soft}> ⚠ {t('calc.unknownMaterial')}</span>}
                </div>
                <div className="flex items-center gap-1 text-chrome-muted">
                  <span>{g.thickness} mm · {g.sheets.length} {t(g.sheets.length === 1 ? 'nesting.sheet' : 'nesting.sheets')}{g.ownSize ? ` · ${g.sheetWidth} × ${g.sheetHeight}` : ''}{g.fromStock ? ` · ${t('origin.stock')}` : ''}</span>
                  <span className="font-semibold text-chrome-secondary" data-testid="nesting-group-waste">· {t('nesting.waste')} {percentText(groupWaste(g), lang, 0)}</span>
                </div>
                {/* the bar is the waste too: as much of it is filled as of the sheets is left over */}
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-chrome-deep" title={`${t('nesting.waste')} ${percentText(groupWaste(g), lang, 0)}`}>
                  <div className="h-full rounded-full bg-chrome-muted" style={{ width: `${Math.min(100, groupWaste(g) * 100)}%` }} />
                </div>
                {g.oneOff && <div className="mt-0.5" data-testid="nesting-one-off">{t('nesting.oneOff')}</div>}
                {(g.allowanceMm > 0 || g.trimMm > 0) && (
                  <div className="mt-0.5" data-testid="nesting-rough">{sheetGroupNotes({ ...g, oneOff: false }, t).join(' ')}</div>
                )}
                {g.unplacedCount > 0 && (
                  <div className={`mt-0.5 ${STATE_CLASSES.critical.soft}`} data-testid="nesting-unplaced">⚠ {t('dlg.unplaced', { count: g.unplacedCount })}: {unplacedNames(g)}</div>
                )}
              </button>
              {groupIdx === gi && g.sheets.map((sh, si) => (
                <button
                  key={si}
                  type="button"
                  aria-current={sheetIdx === si ? 'true' : undefined}
                  onClick={() => setActiveSheet(si)}
                  className={`w-full rounded px-3 py-0.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-action ${sheetIdx === si ? 'bg-chrome-surface/60 font-medium text-chrome-text' : 'text-chrome-muted hover:text-chrome-text'}`}
                >
                  {t('nesting.sheet')} {si + 1} <span className="text-chrome-hint">({sh.placed.length} {t('cutting.pieces')}) · {t('nesting.waste')} {percentText(sheetWaste(sh), lang, 0)}</span>
                </button>
              ))}
            </div>
          ))}
          {/* what is not laid out on sheets, and why (utils/nesting leftOut): never left out silently */}
          {result && LEFT_OUT_REASONS.map((reason) => {
            const parts = result.leftOut.filter((p) => p.reason === reason)
            if (parts.length === 0) return null
            return (
              <p key={reason} className="mb-2 text-[11px] text-chrome-muted" data-testid={`nesting-left-out-${reason}`}>
                {t(`nesting.leftOut.${reason}`, { count: parts.length })}: {parts.map((p) => partTitle(labels.get(p.boardId), p.name)).join(', ')}
              </p>
            )
          })}
        </nav>

        {/* Sheet preview: the SVG scales to the free space (labels with it) */}
        <div className="flex min-w-0 flex-1 flex-col bg-chrome-deep p-4">
          {group && currentSheet && (
            <p className="mb-2 shrink-0 text-center text-xs text-chrome-muted">
              <span className="text-chrome-text">{group.materialName}</span> · {group.thickness} mm · {t('nesting.sheet')} {sheetIdx + 1}/{group.sheets.length}
              {' · '}{currentSheet.width} × {currentSheet.height} mm
              {/* this sheet's own waste (it used to be its group's, said as if it were the sheet's) */}
              {' · '}{t('nesting.waste')} <span className="text-chrome-text" data-testid="nesting-sheet-waste">{percentText(sheetWaste(currentSheet), lang, 1)}</span>
            </p>
          )}
          {preview && currentSheet ? (
            <div className="relative min-h-0 flex-1">
              <div
                className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full"
                data-testid="nesting-preview"
                dangerouslySetInnerHTML={{ __html: preview }}
              />
              {/* docked: a piece chooses its part, and the part chosen in the model is outlined (data-part-id) */}
              <SheetPieceLinks sheet={currentSheet} picture={preview} labels={labels} />
            </div>
          ) : (
            <p className="m-auto text-xs italic text-chrome-hint">
              {allBoards.length === 0 || result?.groups.length === 0 ? t('nesting.noBoards') : !fieldsOk ? t('nesting.fieldEmpty') : t('dlg.computing')}
            </p>
          )}
        </div>
      </div>
    </OutputFrame>
  )
}
