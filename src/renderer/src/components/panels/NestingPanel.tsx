import { useEffect, useMemo, useRef, useState } from 'react'
import { activeAssemblies } from '../../utils/activeParts'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { exportFile } from '../../services/exportFile'
import type { LeftOutReason, NestingResult, NestingGroup } from '../../utils/nesting'
import { Button } from '../ui/Dialog'
import { FoldButton, ROW_TD } from './ListParts'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { useOutputWords } from '../manufacturing/outputWords'
import { useLinkedPart } from '../manufacturing/partRowLink'
import { sheetOfPart } from '../manufacturing/partRows'
import { SheetPieceLinks } from '../manufacturing/SheetPieceLinks'
import { workshopOf } from '../../utils/workshopSettings'
import { WorkshopSettingsFields } from './WorkshopSettingsFields'
import { cuttingDims } from '../../utils/cuttingDims'
import { getMaterialById } from '../../data/materials'
import { useReleaseMark } from '../release/ReleaseMark'
import { groupWaste, leftOutGroups, leftOutLine, leftOutWhere, nestingFileName, nestingLayout, nestingSheetSvg, nestingTextLines, percentText, sheetGroupNotes, sheetTexts, sheetWaste, totalWaste, unplacedNames as unplacedOf } from '../../utils/nestingDocument'
import { lengthFormat, listTextsLines } from '../../utils/cutListDocument'
import { partLabelsIn } from '../../utils/partLabel'
import { printTextsOf, type PrintTally } from '../../utils/textMarks'
import { nestingPrintHtml } from '../../utils/documentSet'
import { printHtml } from '../../utils/printHtml'
import { currentRowSettings } from '../../utils/drillingRows'
import { STATE_CLASSES } from '../../utils/stateColors'

/** Inputs settle for this long before the layout is recomputed */
const RECOMPUTE_DEBOUNCE_MS = 300

/**
 * The sheet layout: the parts that count on sheets, per material and thickness, with what is not on sheets and why.
 * The layout — its sheets, parts, notes and waste — is in the outputs' language (outputWords, spec 13), as it prints and
 * exports; the controls around it in the window's.
 */
export function NestingPanel() {
  const { t } = useTranslation()
  const { lang, t: ot } = useOutputWords()
  const project = useProjectStore((s) => s.project)
  const showNestingPanel = useUIStore((s) => s.showNestingPanel)
  const setShowNestingPanel = useUIStore((s) => s.setShowNestingPanel)

  // the sheet size, kerf, rotation and grain are the project's workshop settings (decision 0265): edited here, read by
  // the order list, the binder and a script's documents alike (utils/workshopSettings)
  const { widthMm: sheetW, heightMm: sheetH, kerfMm: kerf, allowRotation, grain: sheetGrain } = workshopOf(project).sheet
  const fieldsOk = sheetW > 0 && sheetH > 0 && kerf >= 0
  const [result, setResult] = useState<NestingResult | null>(null)
  // what the layout said in the other language and what no person read (spec 13), with the layout it was made with
  const [tally, setTally] = useState<PrintTally | null>(null)
  const [pending, setPending] = useState(false)
  const [activeGroup, setActiveGroup] = useState(0)
  const [activeSheet, setActiveSheet] = useState(0)
  // what is not on sheets is one folded line per reason, opened by the person (decision 0394): the reasons that are
  // open, kept while the app runs
  const [openLeftOut, setOpenLeftOut] = useState<ReadonlySet<LeftOutReason>>(new Set())

  const allBoards = useMemo(() => activeAssemblies(project).flatMap((a) => a.boards), [project])
  // parts whose grain the structural check relies on keep it also with rotation allowed (utils/nesting sheetRect)
  const anyRequired = useMemo(() => allBoards.some((b) => cuttingDims(b, getMaterialById(b.materialId, project.customMaterials)).grainRequired), [allBoards, project.customMaterials])
  // the parts' labels in the layout's language (the word follows the language, the number stays)
  const labels = useMemo(() => partLabelsIn(project.assemblies, printTextsOf(project, lang)), [project, lang])
  // draft or released for cutting (decision 0080): on the screen and on the exported sheet, in the layout's language
  const release = useReleaseMark(showNestingPanel, lang)

  // Optimise on open (at once) and whenever an input or the project changes
  // (debounced, so typing a sheet size does not recompute on every key)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!showNestingPanel) { wasOpen.current = false; return }
    const delay = wasOpen.current ? RECOMPUTE_DEBOUNCE_MS : 0
    wasOpen.current = true
    setPending(true)
    const timer = setTimeout(() => {
      // the layout a script makes too (utils/nestingDocument), for the same sizes; its parts named in the layout's
      // language, as the print says them — the sheets are the same in both languages
      const tx = printTextsOf(project, lang)
      setResult(fieldsOk ? nestingLayout(project, { widthMm: sheetW, heightMm: sheetH, kerfMm: kerf, allowRotation, grain: sheetGrain }, tx) : null)
      setTally(tx.tally())
      setPending(false)
    }, delay)
    return () => clearTimeout(timer)
  }, [showNestingPanel, allBoards, sheetW, sheetH, kerf, fieldsOk, allowRotation, sheetGrain, project, lang])

  // a piece and its part are linked where the layout is docked (decision 0328): the sheet shown is the one of the part
  // chosen in the model
  const linked = useLinkedPart()
  useEffect(() => {
    const at = sheetOfPart(result, linked)
    if (at) { setActiveGroup(at.group); setActiveSheet(at.sheet) }
  }, [linked, result])
  // and a part chosen there that is on no sheet has its row behind a fold: the fold of its reason opens for it
  const linkedReason = linked ? result?.leftOut.find((p) => p.boardId === linked)?.reason : undefined
  useEffect(() => {
    if (linkedReason) setOpenLeftOut((open) => (open.has(linkedReason) ? open : new Set(open).add(linkedReason)))
  }, [linked, linkedReason])

  if (!showNestingPanel) return null

  // A recomputed layout may have fewer groups or sheets: stay on the last one
  const groupIdx = result ? Math.min(activeGroup, Math.max(0, result.groups.length - 1)) : 0
  const group: NestingGroup | undefined = result?.groups[groupIdx]
  const sheetIdx = group ? Math.min(activeSheet, Math.max(0, group.sheets.length - 1)) : 0
  const currentSheet = group?.sheets[sheetIdx]
  // the parts of this group that fit on no sheet, by label: in the panel and written into the exported sheet
  const unplacedNames = (g: NestingGroup): string => unplacedOf(g, labels)
  // what the layout says in the other language and what no person read: above the sheet, and under it in the file
  const textsLine = tally ? listTextsLines(tally, ot) : { head: null, foot: null }
  // the sheet as a script writes it (utils/nestingDocument): its parts, what fits on no sheet, the release mark, and
  // what this sheet says of its texts (E64)
  const svgContent = group && currentSheet ? nestingSheetSvg(group, sheetIdx, labels, ot, release, true, nestingTextLines(sheetTexts(project, group, sheetIdx, lang), ot)) : null
  // on the screen the release mark stands once, in the dialog's bar; the file and the print carry it on the sheet
  const preview = group && currentSheet ? nestingSheetSvg(group, sheetIdx, labels, ot, release, false) : null
  // a material by its two names in the layout's language
  const materialName = lengthFormat(project, lang).materialName
  // the parts that are not laid out on sheets, per reason (utils/nestingDocument): never left out silently
  const notOnSheets = result ? leftOutGroups(result, labels) : []
  const toggleLeftOut = (reason: LeftOutReason): void => setOpenLeftOut((open) => { const next = new Set(open); if (!next.delete(reason)) next.add(reason); return next })

  const handleExportSvg = () => {
    if (!svgContent || !group) return
    void exportFile(svgContent, nestingFileName(project, group, sheetIdx, { t: ot, release }), 'image/svg+xml')
  }
  // every sheet of every group in one print, as the binder prints its sheet layout alone (utils/nestingDocument)
  const handlePrint = () => printHtml(nestingPrintHtml(project, { t: ot, lang, release, date: new Date(), rows: currentRowSettings() }))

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
            ? <>{ot('cutting.total')}: <span className="font-mono text-chrome-text">{result.totalSheets}</span> {ot('nesting.sheets')} · {ot('nesting.waste')} <span className="font-mono font-semibold text-chrome-text" data-testid="nesting-waste">{percentText(totalWaste(result), lang, 1)}</span></>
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
        {/* Left column: the list of materials and their sheets, which scrolls, and under it what is not on sheets */}
        <div className="flex w-60 shrink-0 flex-col border-r border-chrome-border">
          <nav aria-label={t('nesting.result')} className="min-h-0 flex-1 overflow-y-auto p-3">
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
                  <div className="truncate font-medium" data-testid="nesting-group-material">
                    {materialName(g.materialId)}
                    {!g.materialKnown && <span className={STATE_CLASSES.unknown.soft}> ⚠ {ot('calc.unknownMaterial')}</span>}
                  </div>
                  <div className="flex items-center gap-1 text-chrome-muted">
                    <span>{g.thickness} mm · {g.sheets.length} {ot(g.sheets.length === 1 ? 'nesting.sheet' : 'nesting.sheets')}{g.ownSize ? ` · ${g.sheetWidth} × ${g.sheetHeight}` : ''}{g.fromStock ? ` · ${ot('origin.stock')}` : ''}</span>
                    <span className="font-semibold text-chrome-secondary" data-testid="nesting-group-waste">· {ot('nesting.waste')} {percentText(groupWaste(g), lang, 0)}</span>
                  </div>
                  {/* the bar is the waste too: as much of it is filled as of the sheets is left over */}
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-chrome-deep" title={`${ot('nesting.waste')} ${percentText(groupWaste(g), lang, 0)}`}>
                    <div className="h-full rounded-full bg-chrome-muted" style={{ width: `${Math.min(100, groupWaste(g) * 100)}%` }} />
                  </div>
                  {g.oneOff && <div className="mt-0.5" data-testid="nesting-one-off">{ot('nesting.oneOff')}</div>}
                  {(g.allowanceMm > 0 || g.trimMm > 0) && (
                    <div className="mt-0.5" data-testid="nesting-rough">{sheetGroupNotes({ ...g, oneOff: false }, ot).join(' ')}</div>
                  )}
                  {g.unplacedCount > 0 && (
                    <div className={`mt-0.5 ${STATE_CLASSES.critical.soft}`} data-testid="nesting-unplaced">⚠ {ot('dlg.unplaced', { count: g.unplacedCount })}: {unplacedNames(g)}</div>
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
                    {ot('nesting.sheet')} {si + 1} <span className="text-chrome-hint">({sh.placed.length} {ot('cutting.pieces')}) · {ot('nesting.waste')} {percentText(sheetWaste(sh), lang, 0)}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {/* What is not on sheets — parts not sawn, bar stock, a supplier's cut, pieces, m², parts after a survey — is no
              sheet's business and is not left out silently either: one line per reason says how many there are, below the
              list's own scroll box and so always in view, and opens to its parts (decision 0394, the pattern of the cut
              list's "Not sawn", decision 0384). The parts of an open reason scroll in a box of their own, which gives way
              so that the lines of the other reasons stay in view. Its rows name their part: docked beside the model they
              are linked to it. The print, which cannot unfold, says each reason with its count and where its parts stand. */}
          {notOnSheets.length > 0 && (
            <section className="flex max-h-[60%] shrink-0 flex-col overflow-y-auto border-t border-chrome-border px-3 py-1.5 text-xs" aria-label={t('nesting.notOnSheets')}
              data-testid="nesting-left-out" data-count={notOnSheets.reduce((n, g) => n + g.parts.length, 0)}>
              <h3 className="shrink-0 px-1 text-meta text-chrome-muted">{ot('nesting.notOnSheets')}</h3>
              {notOnSheets.map((g) => {
                const open = openLeftOut.has(g.reason)
                return (
                  // the reason in full, with the output its parts stand in, is the line's tooltip; of several open
                  // reasons the long list gives way first, so a short one beside it keeps its rows
                  <div key={g.reason} className={open ? 'flex min-h-[3.75rem] flex-col' : 'shrink-0'} style={open ? { flexShrink: g.parts.length } : undefined}
                    title={open ? undefined : leftOutLine(g, ot)} data-testid={`nesting-left-out-${g.reason}`} data-count={g.parts.length} data-open={open || undefined}>
                    <div className="shrink-0">
                      <FoldButton open={open} onToggle={() => toggleLeftOut(g.reason)} testId={`nesting-left-out-${g.reason}-toggle`}>{ot(`nesting.leftOutShort.${g.reason}`)}: {g.parts.length}</FoldButton>
                    </div>
                    {open && (
                      <div className="min-h-11 overflow-y-auto pb-1" data-testid="nesting-left-out-list">
                        <p className="px-1 pb-0.5 text-meta text-chrome-muted" data-testid="nesting-left-out-where">{ot('nesting.leftOutHint', { where: leftOutWhere(g.reason, ot) })}</p>
                        <table className="w-full border-collapse text-xs">
                          <tbody>
                            {g.parts.map((p) => (
                              <tr key={p.boardId} data-part-id={p.boardId} data-testid="nesting-left-out-part" className="hover:bg-chrome-surface/40">
                                <td className={`${ROW_TD} w-px font-mono text-chrome-text`}>{p.label}</td>
                                {/* part-name-ok: the label has the first column */}
                                <td className={`${ROW_TD} w-full max-w-0 truncate text-chrome-secondary`} title={p.name}>{p.name}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          )}
        </div>

        {/* Sheet preview: the SVG scales to the free space (labels with it) */}
        <div className="flex min-w-0 flex-1 flex-col bg-chrome-deep p-4">
          {group && currentSheet && (
            <p className="mb-2 shrink-0 text-center text-xs text-chrome-muted">
              <span className="text-chrome-text">{materialName(group.materialId)}</span> · {group.thickness} mm · {ot('nesting.sheet')} {sheetIdx + 1}/{group.sheets.length}
              {' · '}{currentSheet.width} × {currentSheet.height} mm
              {/* this sheet's own waste (it used to be its group's, said as if it were the sheet's) */}
              {' · '}{ot('nesting.waste')} <span className="text-chrome-text" data-testid="nesting-sheet-waste">{percentText(sheetWaste(currentSheet), lang, 1)}</span>
            </p>
          )}
          {/* the language of the layout's texts and what it says in the other one, as the exported sheet says it (spec 13) */}
          {textsLine.head && <p className="mb-2 shrink-0 text-center text-meta text-chrome-muted" data-testid="nesting-texts-line" data-lang={lang}>{textsLine.head}{textsLine.foot ? ` · ${textsLine.foot}` : ''}</p>}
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
              {allBoards.length === 0 || result?.groups.length === 0 ? ot('nesting.noBoards') : !fieldsOk ? t('nesting.fieldEmpty') : t('dlg.computing')}
            </p>
          )}
        </div>
      </div>
    </OutputFrame>
  )
}
