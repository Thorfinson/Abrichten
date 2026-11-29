import type { Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { nestBoards, nestingToSvg, type NestingGroup, type NestingResult, type SheetGrain } from './nesting'
import { partLabels, partTitle } from './partLabel'
import { markFileName, markSvg, type ReleaseMark } from './releaseText'
import type { T } from './cutListDocument'

/**
 * The sheet layout as documents: one SVG per sheet, for the sheet layout panel (components/panels/NestingPanel.tsx)
 * and a script (scripts/export-documents.mjs). Each sheet with its parts by label, the parts of its group that fit on
 * no sheet written below it, and the release mark in a band under the sheet; the same bytes from the window and the
 * script for the same sheet size, kerf, rotation and grain.
 */

export interface NestingSettings {
  widthMm: number
  heightMm: number
  kerfMm: number
  allowRotation?: boolean
  /** which sheet dimension carries the sheet's grain (missing: its width) */
  grain?: SheetGrain
}

/** The panel's scale of an exported sheet (px per mm) */
export const SHEET_SCALE = 0.12

/** Usable sizes: a sheet of some size and a kerf of 0 or more (an empty field lays out nothing, never a silent 0) */
export const nestingSettingsOk = (s: NestingSettings): boolean => s.widthMm > 0 && s.heightMm > 0 && Number.isFinite(s.kerfMm) && s.kerfMm >= 0

/** The layout of the parts that count on sheets of this size; null without parts or with unusable sizes */
export function nestingLayout(project: Project, s: NestingSettings): NestingResult | null {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  if (boards.length === 0 || !nestingSettingsOk(s)) return null
  // each material on its own sheet size where the project states one (Project.materialStock, decision 0134)
  return nestBoards(boards, s.widthMm, s.heightMm, s.kerfMm, s.allowRotation ?? false, project.customMaterials, { sheetGrain: s.grain ?? 'width', stock: project.materialStock })
}

/** The parts of a group that fit on no sheet, by label */
export const unplacedNames = (g: NestingGroup, labels: Map<string, string>): string => g.unplaced.map((p) => partTitle(labels.get(p.boardId), p.name)).join(', ')

/** One sheet of a group as SVG, with the parts of its group that fit on no sheet below it and the release mark */
export function nestingSheetSvg(g: NestingGroup, sheetIndex: number, labels: Map<string, string>, t: T, release: ReleaseMark): string | null {
  const sheet = g.sheets[sheetIndex]
  if (!sheet) return null
  // a material that cannot be bought again says so on every sheet of it (StockForm.oneOff, decision 0204)
  const notes = [...(g.oneOff ? [t('nesting.oneOff')] : []), ...(g.unplaced.length ? [t('nesting.unplacedSvg', { count: g.unplaced.length, parts: unplacedNames(g, labels) })] : [])]
  return markSvg(nestingToSvg(sheet, SHEET_SCALE, labels, notes), release)
}

/** "Regal_nesting_Spanplatte_19mm_sheet1_Entwurf.svg", as the window suggests it; the sheets of parts from stock on hand
 *  (Board.origin 'stock', laid out apart, decision 0135) are named so, "…_19mm_stock_sheet1…", not as the bought sheets */
export const nestingFileName = (project: Pick<Project, 'name'>, g: NestingGroup, sheetIndex: number, ctx: { t: T; release: ReleaseMark }): string =>
  markFileName(`${project.name}_nesting_${g.materialName}_${g.thickness}mm${g.fromStock ? '_stock' : ''}_sheet${sheetIndex + 1}.svg`, ctx.release, ctx.t)

/** Every sheet of the layout as a file */
export function nestingFiles(project: Project, s: NestingSettings, ctx: { t: T; release: ReleaseMark }): { group: NestingGroup; sheetIndex: number; fileName: string; svg: string }[] {
  const result = nestingLayout(project, s)
  if (!result) return []
  const labels = partLabels(project.assemblies)
  return result.groups.flatMap((g) => g.sheets.map((_, i) => ({
    group: g, sheetIndex: i, fileName: nestingFileName(project, g, i, ctx), svg: nestingSheetSvg(g, i, labels, ctx.t, ctx.release)!
  })))
}
