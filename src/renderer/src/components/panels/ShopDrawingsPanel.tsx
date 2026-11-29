import { useTranslation } from 'react-i18next'
import { activeAssemblies } from '../../utils/activeParts'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { exportDxf } from '../../utils/dxf'
import { printHtml } from '../../utils/printHtml'
import { isSawn } from '../../utils/cuttingDims'
import { partLabels } from '../../utils/partLabel'
import { Dialog, Button } from '../ui/Dialog'
import { cutoutProblemKey } from '../../utils/geometry'
import { cutoutPurposeText } from '../../utils/roomText'
import { exportFile } from '../../services/exportFile'
import { workshopOutput } from '../../utils/machiningOutput'
import { currentRowSettings, rowSettings, useRowFields } from '../../utils/drillingRows'
import { shopDrawingsHtml } from '../../utils/binderDrawings'
import { ReleaseMark, useReleaseMark } from '../release/ReleaseMark'
import { markDxf, markFileName } from '../../utils/releaseText'
import { usePartNotes } from '../../design/DesignMarks'

export function ShopDrawingsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const project = useProjectStore((s) => s.project)
  const showShopDrawingsPanel = useUIStore((s) => s.showShopDrawingsPanel)
  const setShowShopDrawingsPanel = useUIStore((s) => s.setShowShopDrawingsPanel)
  // the 32 mm rows as the drilling panel has them (utils/drillingRows), so drawings and list agree
  const rowFields = useRowFields()
  // draft or released for cutting (decision 0080): on the screen, in the drawings and the print, in the DXF
  const release = useReleaseMark(showShopDrawingsPanel)
  // the check list per part and the "not OK yet" marks of the optional design module: null without an entries file
  const notes = usePartNotes()

  if (!showShopDrawingsPanel) return null

  // the part drawings: sawn parts only (utils/cuttingDims isSawn)
  const totalBoards = activeAssemblies(project).reduce((s, a) => s + a.boards.filter(isSawn).length, 0)
  const workshop = workshopOutput(project, t, lang, rowSettings(rowFields))
  // the release mark on top, at the foot of every printed page and in every drawing's title block (utils/binderDrawings)
  const html = shopDrawingsHtml(project, { lang, t, workshop, release, ...(notes ? { notes } : {}) })

  const handleDxf = () => {
    const boards = activeAssemblies(project).flatMap((a) => a.boards)
    // the DXF names edges in the room in the UI language ("E1 hinten")
    const content = exportDxf(boards, partLabels(project.assemblies), {
      edge: (n) => t(`cutout.edge.${n}`), grainThickness: `${t('cutting.grain')}: ${t('dlg.grainThickness')}`,
      cutoutWarning: (w) => t('cutout.warning', { n: w.n, text: t(cutoutProblemKey(w), { n: w.other }) }),
      cutoutPurpose: (c) => cutoutPurposeText(c, project.room, t),
      grainRequired: t('dlg.grainRequiredNote')
    }, { customMaterials: project.customMaterials, workshop: workshopOutput(project, t, lang, currentRowSettings()).dxf })
    const filename = markFileName(`${project.name}_shop_drawings.dxf`, release, t)
    void exportFile(markDxf(content, release), filename, 'application/dxf')
  }

  return (
    <Dialog
      title={t('shopDrawings.title')}
      titleId="shop-drawings-title"
      onClose={() => setShowShopDrawingsPanel(false)}
      className="h-[85vh] w-[960px]"
      bodyClassName="flex flex-col bg-chrome-deep p-3"
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">{t('dlg.shopSummary', { count: totalBoards })}</span>
        <Button onClick={handleDxf} disabled={totalBoards === 0}>{lang === 'de' ? 'Als DXF exportieren' : 'Export as DXF'}</Button>
        <Button variant="primary" onClick={() => printHtml(html)} disabled={totalBoards === 0}>{lang === 'de' ? 'PDF drucken' : 'Print PDF'}</Button>
        <Button onClick={() => setShowShopDrawingsPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      <ReleaseMark mark={release} className="-mx-3 -mt-3 mb-3" />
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
    </Dialog>
  )
}
