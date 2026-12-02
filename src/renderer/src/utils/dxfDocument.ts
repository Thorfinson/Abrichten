import type { Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { exportDxf, type DxfWords } from './dxf'
import { partLabelsIn } from './partLabel'
import { cutoutPurposeText } from './roomText'
import { workshopOutput } from './machiningOutput'
import type { RowSettings } from './drillings'
import { cutoutWarningText, type T } from './cutListDocument'
import { markDxf, markFileName, type ReleaseMark } from './releaseText'
import { printTextsFoot, printTextsLine, printTextsOf, type PrintTexts } from './textMarks'
import { cutoutPurposeIn } from './binderDrawings'
import type { Texts } from './texts'

/**
 * The DXF of the parts that count as a document (utils/dxf exportDxf), the same from the cut list, the shop drawings
 * and a script (scripts/export-documents.mjs): the parts with their outlines, cutouts, banding, grain, drillings from
 * the one list with the rows given, machining, and the words below each part in the UI language; the release mark as
 * comments and as text (utils/releaseText markDxf).
 * In one language (spec 13, decision 0433): a part's label and name, what a cutout is for and the part names in the
 * lines below each part through the print's resolver (utils/textMarks printTextsOf), with their tags and "†"; the
 * language of its texts and what it marked, and what "†" means, as comments at the top and as text above the parts.
 */

export interface DxfContext {
  t: T
  lang: 'de' | 'en'
  release: ReleaseMark
  /** the 32 mm rows as the drilling panel has them (utils/drillingRows); missing: the app's start values */
  rows?: RowSettings
  /** The print's texts in `lang` (utils/textMarks printTextsOf), handed in by whoever counts the DXF's texts
   *  (utils/documentSet); missing: the DXF makes its own */
  tx?: PrintTexts
}

/** The DXF names edges in the room in the UI language ("E1 hinten"), parts and cutouts in the resolver's language */
export function dxfWordsOf(project: Pick<Project, 'room'>, t: T, tx: Texts): DxfWords {
  return {
    edge: (n) => t(`cutout.edge.${n}`), grainThickness: `${t('cutting.grain')}: ${t('dlg.grainThickness')}`,
    cutoutWarning: (w) => cutoutWarningText(w, t),
    cutoutPurpose: (c, b) => cutoutPurposeText({ purpose: cutoutPurposeIn(tx, b, c), roomElementId: c.roomElementId }, project.room, t),
    grainRequired: t('dlg.grainRequiredNote'),
    partName: (b) => tx('board', b, 'name')
  }
}

/** The DXF of the parts that count, with the release mark */
export function dxfDocument(project: Project, ctx: DxfContext): string {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const tx = ctx.tx ?? printTextsOf(project, ctx.lang)
  const workshop = workshopOutput(project, ctx.t, ctx.lang, ctx.rows, tx)
  const head = (): string[] => {
    const tally = tx.tally()
    return [printTextsLine(tally, ctx.t), printTextsFoot(tally, ctx.t)].filter((l): l is string => !!l)
  }
  return markDxf(exportDxf(boards, partLabelsIn(project.assemblies, tx), dxfWordsOf(project, ctx.t, tx), { customMaterials: project.customMaterials, workshop: workshop.dxf, head }), ctx.release)
}

/** The file name the window suggests: "Regal.dxf" from the cut list, "Regal_shop_drawings.dxf" from the shop drawings —
 *  the project's name as the file holds it */
export const dxfFileName = (project: Pick<Project, 'name'>, from: 'cutList' | 'shopDrawings', ctx: Pick<DxfContext, 't' | 'release'>): string =>
  // text-ok: a file name: the project's name as written, whatever the language of the document
  markFileName(from === 'cutList' ? `${project.name}.dxf` : `${project.name}_shop_drawings.dxf`, ctx.release, ctx.t)
