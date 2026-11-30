import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { printHtml } from '../../utils/printHtml'
import { Button, FIELD_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { OutputFrame, OutputReleaseMark } from '../manufacturing/OutputFrame'
import { chooseLinkedPart, useLinkedPart } from '../manufacturing/partRowLink'
import { exportFile } from '../../services/exportFile'
import { workshopOutput } from '../../utils/machiningOutput'
import { currentRowSettings, rowSettings, useRowFields } from '../../utils/drillingRows'
import { drawnParts, shopDrawingsHtml } from '../../utils/binderDrawings'
import { partTitle } from '../../utils/partLabel'
import { dxfDocument, dxfFileName } from '../../utils/dxfDocument'
import { useReleaseMark } from '../release/ReleaseMark'
import { usePartNotes } from '../../design/DesignMarks'
import { CutoutDrawingEditor } from '../modelling/CutoutDrawingEditor'

export function ShopDrawingsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  // what is shown is chosen above the preview, so the footer stays one row of actions (decision 0271)
  const showShopDrawingsPanel = useUIStore((s) => s.showShopDrawingsPanel)
  const setShowShopDrawingsPanel = useUIStore((s) => s.setShowShopDrawingsPanel)
  // the 32 mm rows as the drilling panel has them (utils/drillingRows), so drawings and list agree
  const rowFields = useRowFields()
  // draft or released for cutting (decision 0080): on the screen, in the drawings and the print, in the DXF
  const release = useReleaseMark(showShopDrawingsPanel)
  // every part, or the drawing of one part (the sheet a script writes per part)
  const [only, setOnly] = useState('')
  // part sheets (decision 0207): every part alone on its page at a larger scale; one part chosen is a sheet anyway
  const [sheets, setSheets] = useState(false)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()
  // the cutouts of the one part shown, dragged and typed on its drawing (decision 0158)
  const [editCutouts, setEditCutouts] = useState(false)
  // a part and its sheet are linked where the drawings are docked (decision 0328): the part chosen in the model
  const linked = useLinkedPart()

  if (!showShopDrawingsPanel) return null

  // the part drawings: sawn parts only (utils/cuttingDims isSawn)
  const parts = drawnParts(project)
  const totalBoards = parts.length
  // docked, the part chosen in the model is the one shown, and the picker chooses it in the model
  const chosen = linked && parts.some((p) => p.id === linked) ? linked : only
  const part = parts.some((p) => p.id === chosen) ? chosen : undefined
  const workshop = workshopOutput(project, t, lang, rowSettings(rowFields))
  // the release mark on top, at the foot of every printed page and in every drawing's title block (utils/binderDrawings)
  // with an entries file beside the project, each part's check list from the design module (utils/partNotes)
  const html = shopDrawingsHtml(project, { lang, t, workshop, release, ...(notes ? { notes } : {}), ...(sheets && !part ? { sheets: true } : {}) }, part)

  const handleDxf = () => {
    // the DXF the cut list writes too, with the drilling panel's rows (utils/dxfDocument)
    void exportFile(dxfDocument(project, { t, lang, release, rows: currentRowSettings() }), dxfFileName(project, 'shopDrawings', { t, release }), 'application/dxf')
  }

  return (
    <OutputFrame
      title={t('shopDrawings.title')}
      titleId="shop-drawings-title"
      onClose={() => setShowShopDrawingsPanel(false)}
      size="xl" tall
      bodyClassName="flex flex-col bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('dlg.shopSummary', { count: totalBoards })}</span>
        <Button onClick={handleDxf} disabled={totalBoards === 0}>{t('shopDrawings.exportDxf')}</Button>
        <Button variant="primary" onClick={() => printHtml(html)} disabled={totalBoards === 0}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} className="-mx-3 -mt-3 mb-3" />
      {/* what the preview shows: every part or one, one part per page, the cutouts of the one part on its drawing */}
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
          {part && <Button size="sm" onClick={() => setEditCutouts(!editCutouts)} aria-pressed={editCutouts} data-testid="shop-edit-cutouts">{t('modelling.drawing.toggle')}</Button>}
          {part && editCutouts && <span className="text-[11px] text-chrome-muted">{t('modelling.drawing.same')}</span>}
        </div>
      )}
      {part && editCutouts && <CutoutDrawingEditor boardId={part} />}
      {totalBoards === 0 ? (
        <p className="m-auto text-sm italic text-chrome-hint">{t('cutting.noBoards')}</p>
      ) : (
        // sandbox="" : no scripts, no same-origin access; tabIndex -1 keeps focus
        // (and with it Esc and the focus trap) in the dialog
        <iframe
          title={t('dlg.shopPreview')}
          sandbox=""
          srcDoc={html}
          tabIndex={-1}
          className="min-h-0 w-full flex-1 rounded border border-chrome-border bg-white"
        />
      )}
    </OutputFrame>
  )
}
