import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { printHtml } from '../../utils/printHtml'
import { Button, FIELD_CLASS, CHECK_CLASS, IconButton } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { chooseLinkedPart, useLinkedPart } from '../manufacturing/partRowLink'
import { exportFile } from '../../services/exportFile'
import { workshopOutput } from '../../utils/machiningOutput'
import { currentRowSettings, rowSettings, useRowFields } from '../../utils/drillingRows'
import { drawnParts, shopDrawingsHtml } from '../../utils/binderDrawings'
import { fitZoom, nextZoom, previewHtml } from '../../utils/sheetPreview'
import { partTitle } from '../../utils/partLabel'
import { dxfDocument, dxfFileName } from '../../utils/dxfDocument'
import { useReleaseMark } from '../release/ReleaseMark'
import { usePartNotes } from '../../design/DesignMarks'
import { CutoutDrawingEditor } from '../modelling/CutoutDrawingEditor'
import { formatPlain } from '../../utils/units'
import { useOutputWords } from '../manufacturing/outputWords'
import { useTexts } from '../../hooks/useTexts'
import { releaseMarkOf } from '../../utils/releaseText'

/**
 * The shop drawings (decision 0333). On the screen the panel shows one part's sheet at a size one can read: it starts
 * with the first part and follows the part chosen in the model where it is docked (decision 0328); the part picker
 * chooses another, and "All parts" shows the overview of every part as before. The sheet is the paper's own page,
 * enlarged for the screen only (utils/sheetPreview): what is printed is the page as a script writes it. "Print PDF"
 * prints every part, "Print this sheet" the one shown.
 * The drawings and the DXF are in the outputs' language (spec 13, decision 0433), chosen in the frame's header; the
 * panel's own controls, and the parts in its picker, are in the window's.
 */
export function ShopDrawingsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  // the drawings' language, their words, and the window's texts for the picker
  const out = useOutputWords()
  const windowTx = useTexts()
  const project = useProjectStore((s) => s.project)
  // what is shown is chosen above the preview, so the footer stays one row of actions (decision 0271)
  const showShopDrawingsPanel = useUIStore((s) => s.showShopDrawingsPanel)
  const setShowShopDrawingsPanel = useUIStore((s) => s.setShowShopDrawingsPanel)
  // the 32 mm rows as the drilling panel has them (utils/drillingRows), so drawings and list agree
  const rowFields = useRowFields()
  // draft or released for cutting (decision 0080): on the screen, in the drawings and the print, in the DXF — on the
  // screen in the window's words, on paper in the drawings' (one reading of the project)
  const release = useReleaseMark(showShopDrawingsPanel)
  const printRelease = useMemo(() => (showShopDrawingsPanel ? releaseMarkOf(project, out.t, out.lang) : release),
    [showShopDrawingsPanel, project, out.t, out.lang, release])
  // the part whose sheet is shown; '': every part, the overview; null: not chosen yet — the first part
  const [only, setOnly] = useState<string | null>(null)
  // part sheets (decision 0207): every part alone on its page at a larger scale; one part chosen is a sheet anyway
  const [sheets, setSheets] = useState(false)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()
  // the cutouts of the one part shown, dragged and typed on its drawing (decision 0158)
  const [editCutouts, setEditCutouts] = useState(false)
  // a part and its sheet are linked where the drawings are docked (decision 0328): the part chosen in the model
  const linked = useLinkedPart()
  // how large the one sheet is shown: null — as wide as the preview; else the person's own choice
  const [zoom, setZoom] = useState<number | null>(null)
  // the preview's own width, for the size that fits it
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null)
  const [frameWidth, setFrameWidth] = useState(0)
  useEffect(() => {
    if (!frame) return
    const measure = (): void => setFrameWidth(frame.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [frame])

  if (!showShopDrawingsPanel) return null

  // the part drawings: sawn parts only (utils/cuttingDims isSawn), named in the picker in the window's language
  const parts = drawnParts(project, windowTx)
  const totalBoards = parts.length
  // docked, the part chosen in the model is the one shown, and the picker chooses it in the model; before anything
  // is chosen the first part's sheet is shown, not the overview of them all
  const chosen = linked && parts.some((p) => p.id === linked) ? linked : only ?? parts[0]?.id ?? ''
  const part = parts.some((p) => p.id === chosen) ? chosen : undefined
  const workshop = workshopOutput(project, out.t, out.lang, rowSettings(rowFields))
  // the release mark on top, at the foot of every printed page and in every drawing's title block (utils/binderDrawings)
  // with an entries file beside the project, each part's check list from the design module (utils/partNotes); all of
  // it in the outputs' language, as a script writes it
  const context = { lang: out.lang, t: out.t, workshop, release: printRelease, ...(notes ? { notes } : {}) }
  // every part — the overview's cards, or a page each — and the one part's sheet: the documents a script writes too
  const allHtml = (): string => shopDrawingsHtml(project, { ...context, ...(sheets ? { sheets: true } : {}) })
  const html = part ? shopDrawingsHtml(project, context, part) : allHtml()
  // one sheet is shown as large as the preview is wide, or as the person chose; the overview as it prints
  const shownZoom = part ? zoom ?? fitZoom(frameWidth) : 1

  const handleDxf = () => {
    // the DXF the cut list writes too, with the drilling panel's rows (utils/dxfDocument)
    void exportFile(dxfDocument(project, { t: out.t, lang: out.lang, release: printRelease, rows: currentRowSettings() }), dxfFileName(project, 'shopDrawings', { t: out.t, release: printRelease }), 'application/dxf')
  }

  return (
    <OutputFrame
      title={t('shopDrawings.title')}
      titleId="shop-drawings-title"
      onClose={() => setShowShopDrawingsPanel(false)}
      languageSwitch
      size="xl" tall
      bodyClassName="flex flex-col bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('dlg.shopSummary', { count: totalBoards })}</span>
        <Button onClick={handleDxf} disabled={totalBoards === 0}>{t('shopDrawings.exportDxf')}</Button>
        {/* the one sheet shown, and every part: said apart, since the screen shows one part and the paper holds all */}
        {part && <Button onClick={() => printHtml(html)} data-testid="shop-print-sheet">{t('shopDrawings.printSheet')}</Button>}
        <Button variant="primary" onClick={() => printHtml(allHtml())} disabled={totalBoards === 0} title={t('shopDrawings.printAllTitle')}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} className="-mx-3 -mt-3 mb-3" />
      {/* what the preview shows: one part or every part, how large, one part per page, the cutouts of the one part on its drawing */}
      {totalBoards > 0 && (
        <div className="mb-2 flex shrink-0 flex-wrap items-center gap-3 text-xs" data-testid="shop-drawings-toolbar">
          <label className="flex items-center gap-1.5 text-chrome-muted">
            {t('shopDrawings.part')}
            <select className={`${FIELD_CLASS} max-w-[22rem]`} value={part ?? ''} onChange={(e) => { setOnly(e.target.value); chooseLinkedPart(e.target.value || null) }} aria-label={t('shopDrawings.part')} data-testid="shop-drawings-part">
              <option value="">{t('shopDrawings.allParts')}</option>
              {parts.map((p) => <option key={p.id} value={p.id}>{partTitle(p.label, p.name)}</option>)}
            </select>
          </label>
          {!part && (
            <label className="flex cursor-pointer items-center gap-1.5 text-chrome-secondary" title={t('shopDrawings.partSheetsHint')}>
              <input type="checkbox" className={CHECK_CLASS} checked={sheets} onChange={(e) => setSheets(e.target.checked)} data-testid="shop-drawings-sheets" />
              {t('shopDrawings.onePerPage')}
            </label>
          )}
          {part && (
            <span className="flex items-center gap-0.5 text-chrome-muted" role="group" aria-label={t('shopDrawings.zoom')} data-testid="shop-zoom">
              <IconButton label={t('shopDrawings.zoomOut')} onClick={() => setZoom(nextZoom(shownZoom, -1))}>−</IconButton>
              <button type="button" className="min-w-[3.25rem] rounded px-1 text-center font-mono tabular-nums text-chrome-secondary outline-none hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action"
                title={t('shopDrawings.zoomFit')} aria-label={`${formatPlain(shownZoom * 100, lang, { digits: 0 })} % – ${t('shopDrawings.zoomFit')}`} aria-pressed={zoom === null}
                onClick={() => setZoom(null)} data-testid="shop-zoom-fit" data-zoom={shownZoom}>{formatPlain(shownZoom * 100, lang, { digits: 0 })} %</button>
              <IconButton label={t('shopDrawings.zoomIn')} onClick={() => setZoom(nextZoom(shownZoom, 1))}>+</IconButton>
            </span>
          )}
          {part && <Button size="sm" onClick={() => setEditCutouts(!editCutouts)} aria-pressed={editCutouts} data-testid="shop-edit-cutouts">{t('modelling.drawing.toggle')}</Button>}
          {part && editCutouts && <span className="text-meta text-chrome-muted">{t('modelling.drawing.same')}</span>}
        </div>
      )}
      {part && editCutouts && <CutoutDrawingEditor boardId={part} />}
      {totalBoards === 0 ? (
        <p className="m-auto text-sm italic text-chrome-hint">{t('cutting.noBoards')}</p>
      ) : (
        // sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus
        // (and with it Esc and the focus trap) in the dialog
        <iframe
          ref={setFrame}
          title={t('dlg.shopPreview')}
          sandbox=""
          srcDoc={previewHtml(html, shownZoom)}
          tabIndex={-1}
          data-zoom={shownZoom}
          className="min-h-0 w-full flex-1 rounded border border-chrome-border bg-white"
        />
      )}
    </OutputFrame>
  )
}
