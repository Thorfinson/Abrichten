import type { Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { exportDxf, type DxfWords } from './dxf'
import { partLabels } from './partLabel'
import { cutoutPurposeText } from './roomText'
import { workshopOutput } from './machiningOutput'
import type { RowSettings } from './drillings'
import { cutoutWarningText, type T } from './cutListDocument'
import { markDxf, markFileName, type ReleaseMark } from './releaseText'

/**
 * The DXF of the parts that count as a document (utils/dxf exportDxf), the same from the cut list, the shop drawings
 * and a script (scripts/export-documents.mjs): the parts with their outlines, cutouts, banding, grain, drillings from
 * the one list with the rows given, machining, and the words below each part in the UI language; the release mark as
 * comments and as text (utils/releaseText markDxf).
 */

export interface DxfContext {
  t: T
  lang: 'de' | 'en'
  release: ReleaseMark
  /** the 32 mm rows as the drilling panel has them (utils/drillingRows); missing: the app's start values */
  rows?: RowSettings
}

/** The DXF names edges in the room in the UI language ("E1 hinten"), cutouts with what they are for */
export function dxfWordsOf(project: Pick<Project, 'room'>, t: T): DxfWords {
  return {
    edge: (n) => t(`cutout.edge.${n}`), grainThickness: `${t('cutting.grain')}: ${t('dlg.grainThickness')}`,
    cutoutWarning: (w) => cutoutWarningText(w, t),
    cutoutPurpose: (c) => cutoutPurposeText(c, project.room, t),
    grainRequired: t('dlg.grainRequiredNote')
  }
}

/** The DXF of the parts that count, with the release mark */
export function dxfDocument(project: Project, ctx: DxfContext): string {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const workshop = workshopOutput(project, ctx.t, ctx.lang, ctx.rows)
  return markDxf(exportDxf(boards, partLabels(project.assemblies), dxfWordsOf(project, ctx.t), { customMaterials: project.customMaterials, workshop: workshop.dxf }), ctx.release)
}

/** The file name the window suggests: "Regal.dxf" from the cut list, "Regal_shop_drawings.dxf" from the shop drawings */
export const dxfFileName = (project: Pick<Project, 'name'>, from: 'cutList' | 'shopDrawings', ctx: Pick<DxfContext, 't' | 'release'>): string =>
  markFileName(from === 'cutList' ? `${project.name}.dxf` : `${project.name}_shop_drawings.dxf`, ctx.release, ctx.t)
