import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { LEFT_OUT_REASONS, nestBoards, nestingToSvg, type LeftOutReason, type NestingGroup, type NestingResult, type NestingSheet, type SheetGrain } from './nesting'
import { partLabelsIn, partTitle } from './partLabel'
import { markFileName, markSvg, type ReleaseMark } from './releaseText'
import { printTextsOf } from './textMarks'
import { listTextsLines, type ListTexts, type T } from './cutListDocument'

/**
 * The sheet layout as documents: one SVG per sheet, for the sheet layout panel (components/panels/NestingPanel.tsx)
 * and a script (scripts/export-documents.mjs). Each sheet with its parts by label, the parts of its group that fit on
 * no sheet written below it, and the release mark in a band under the sheet; the same bytes from the window and the
 * script for the same sheet size, kerf, rotation and grain.
 *
 * In two languages (spec 13, decision 0425): the layout is made from the parts as the file holds them — the same sheets
 * in both languages — and then each part is named as its resolver says it, in the layout's language (nestingLayout's
 * `tx`); its labels are that language's (partLabelsIn).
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

/**
 * The layout of the parts that count on sheets of this size; null without parts or with unusable sizes. `tx`: the
 * resolver its parts are named with, in its language (spec 13); missing: as the file holds them. The sheets are the
 * same either way.
 */
export function nestingLayout(project: Project, s: NestingSettings, tx?: ListTexts): NestingResult | null {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  if (boards.length === 0 || !nestingSettingsOk(s)) return null
  // each material on its own sheet size where the project states one (Project.materialStock, decision 0134)
  const result = nestBoards(boards, s.widthMm, s.heightMm, s.kerfMm, s.allowRotation ?? false, project.customMaterials, { sheetGrain: s.grain ?? 'width', stock: project.materialStock })
  return tx ? namedIn(result, boards, tx) : result
}

/** The layout with each part named as the resolver says it: its sheets, its places and its order as they were */
function namedIn(result: NestingResult, boards: Board[], tx: ListTexts): NestingResult {
  const byId = new Map(boards.map((b) => [b.id, b]))
  const name = <P extends { boardId: string; name: string }>(p: P): P => { const b = byId.get(p.boardId); return b ? { ...p, name: tx('board', b, 'name') } : p }
  return {
    ...result,
    groups: result.groups.map((g) => ({ ...g, sheets: g.sheets.map((sh) => ({ ...sh, placed: sh.placed.map(name) })), unplaced: g.unplaced.map(name) })),
    leftOut: result.leftOut.map(name)
  }
}

/** The parts of a group that fit on no sheet, by label */
export const unplacedNames = (g: NestingGroup, labels: Map<string, string>): string => g.unplaced.map((p) => partTitle(labels.get(p.boardId), p.name)).join(', ')

// ── What is not on sheets (decision 0394) ───────────────────────────────────────────────────────────────────────────
// The layout leaves a part out for one of six reasons (utils/nesting LEFT_OUT_REASONS): it is not sawn, it is cut from
// bar stock, the supplier cuts it, it is bought by the piece or by the m², or it is made after a survey. None is left
// out silently, and none is a sheet's business: the screen says each reason in one folded line with its count, which
// opens to its parts (components/panels/NestingPanel.tsx); the print, which cannot unfold, says each reason with its
// count and the output its parts stand in.

/** The parts the layout leaves out for one reason, in the order of the parts, each with its label */
export interface LeftOutGroup {
  reason: LeftOutReason
  parts: { boardId: string; label: string; name: string }[]
}

/** The parts that are not laid out on sheets, per reason in the order the reasons are said; a reason without parts is
 *  no group */
export function leftOutGroups(result: Pick<NestingResult, 'leftOut'>, labels: Map<string, string>): LeftOutGroup[] {
  return LEFT_OUT_REASONS
    // part-name-ok: the label stands beside it
    .map((reason) => ({ reason, parts: result.leftOut.filter((p) => p.reason === reason).map((p) => ({ boardId: p.boardId, label: labels.get(p.boardId) ?? '', name: p.name })) }))
    .filter((g) => g.parts.length > 0)
}

/** The output the parts left out for a reason stand in: the cut list lists what is not sawn under its table (decision
 *  0384), the bar plan the bar stock (decision 0383), the order list a supplier's cut, the pieces, the m² and the
 *  parts made after a survey. The cross-checks hold each against the layout (utils/outputCrossCheck). */
export const LEFT_OUT_STANDS_IN: Record<LeftOutReason, 'cutList' | 'barPlan' | 'orderList'> = {
  notSawn: 'cutList', barStock: 'barPlan', supplierCut: 'orderList', piece: 'orderList', area: 'orderList', survey: 'orderList'
}

/** "in the bar plan": where the parts left out for a reason stand */
export const leftOutWhere = (reason: LeftOutReason, t: T): string => t(`nesting.standsIn.${LEFT_OUT_STANDS_IN[reason]}`)

/** "3 parts from bar stock, in the bar plan": a reason with its count and where its parts stand */
export const leftOutLine = (g: Pick<LeftOutGroup, 'reason' | 'parts'>, t: T): string =>
  t('nesting.leftOutLine', { what: t(`nesting.leftOut.${g.reason}`, { count: g.parts.length }), where: leftOutWhere(g.reason, t) })

/** What the print says of them, as lines: "Not on sheets:", then each reason with its count and the output its parts
 *  stand in. No part is named: the bar plan, the cut list and the order list name them. Nothing left out: no line. */
export function notOnSheetsLines(result: Pick<NestingResult, 'leftOut'>, t: T): string[] {
  const groups = leftOutGroups(result, new Map())
  return groups.length ? [`${t('nesting.notOnSheets')}:`, ...groups.map((g) => leftOutLine(g, t))] : []
}

/** What a group of sheets says about its material, on every sheet of it and in the binder: that it cannot be bought
 *  again (StockForm.oneOff, decision 0204), and that it is cut rough (a glued sheet planed to thickness, each part cut
 *  out longer and wider, decision 0205) */
export function sheetGroupNotes(g: Pick<NestingGroup, 'oneOff' | 'allowanceMm' | 'trimMm' | 'thickness'>, t: T): string[] {
  return [
    ...(g.oneOff ? [t('nesting.oneOff')] : []),
    ...(g.allowanceMm ? [t('nesting.roughThickness', { raw: g.thickness + g.allowanceMm, finished: g.thickness, mm: g.allowanceMm })] : []),
    ...(g.trimMm ? [t('nesting.roughTrim', { mm: g.trimMm })] : [])
  ]
}

/** One sheet of a group as SVG, with the parts of its group that fit on no sheet below it and the release mark;
 *  `withMark` false: without the mark, for the screen, whose dialog shows it once already. `textLines`: what the layout
 *  said in the other language and what no person read (nestingTextLines), written last under the sheet */
export function nestingSheetSvg(g: NestingGroup, sheetIndex: number, labels: Map<string, string>, t: T, release: ReleaseMark, withMark = true, textLines: readonly string[] = []): string | null {
  const sheet = g.sheets[sheetIndex]
  if (!sheet) return null
  // what the group says about its material (one-off, cut rough) stands on every sheet of it
  const notes = [...sheetGroupNotes(g, t), ...(g.unplaced.length ? [t('nesting.unplacedSvg', { count: g.unplaced.length, parts: unplacedNames(g, labels) })] : []), ...textLines]
  const svg = nestingToSvg(sheet, SHEET_SCALE, labels, notes)
  return withMark ? markSvg(svg, release) : svg
}

/**
 * What one sheet of a layout says of the texts a person wrote, counted for it alone (E64): the names of its parts and of
 * its group's parts that fit on no sheet, said through a print's resolver of its own in `lang`. The file of a sheet
 * says its lines (nestingTextLines), in the window's export and the set's.
 */
export function sheetTexts(project: Pick<Project, 'assemblies' | 'textLanguage'> | Record<string, never>, g: NestingGroup, sheetIndex: number, lang: 'de' | 'en'): ListTexts {
  const own = printTextsOf(project, lang)
  const byId = new Map('assemblies' in project ? activeAssemblies(project as Project).flatMap((a) => a.boards).map((b) => [b.id, b]) : [])
  for (const p of [...(g.sheets[sheetIndex]?.placed ?? []), ...g.unplaced]) { const b = byId.get(p.boardId); if (b) own('board', b, 'name') }
  return own
}

/** The lines a sheet of a layout says about its texts (decision 0425): the language and what the layout's resolver
 *  said in the other language or no person read, and what "†" means; none for a project that states no language */
export function nestingTextLines(tx: ListTexts, t: T): string[] {
  const { head, foot } = listTextsLines(tx.tally(), t)
  return [head, foot].filter((l): l is string => !!l)
}

// ── The waste: the one measure of how well the sheets are used (decision 0333) ─────────────────────────────────────
// A share from 0 to 1 of the sheet area that is no part. The sheet layout says it per sheet, per material and in
// total, and says no second measure of the same thing (it used to say "waste" on the sheet and "efficiency" below).

/** The waste of one sheet: the share of its area that no part lies on */
export function sheetWaste(sheet: Pick<NestingSheet, 'width' | 'height' | 'placed'>): number {
  const area = sheet.width * sheet.height
  return area > 0 ? Math.max(0, 1 - Math.min(1, sheet.placed.reduce((sum, p) => sum + p.w * p.h, 0) / area)) : 0
}

/** The waste of a group's sheets together (a material and thickness) */
export const groupWaste = (g: Pick<NestingGroup, 'efficiency'>): number => Math.max(0, 1 - g.efficiency)

/** The waste of every sheet of the layout together */
export const totalWaste = (r: Pick<NestingResult, 'overallEfficiency'>): number => Math.max(0, 1 - r.overallEfficiency)

/** A share as a percentage in the reader's numbers: "18,4 %" (German), "18.4 %" (English) */
export const percentText = (fraction: number, lang: string, digits: number): string =>
  `${(fraction * 100).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`

/** "Regal_nesting_Spanplatte_19mm_sheet1_Entwurf.svg", as the window suggests it; the sheets of parts from stock on hand
 *  (Board.origin 'stock', laid out apart, decision 0135) are named so, "…_19mm_stock_sheet1…", not as the bought sheets.
 *  The project's and the material's names as the file holds them: a file name carries no tag */
export const nestingFileName = (project: Pick<Project, 'name'>, g: NestingGroup, sheetIndex: number, ctx: { t: T; release: ReleaseMark }): string =>
  // text-ok: a file name, as the project's file names it
  markFileName(`${project.name}_nesting_${g.materialName}_${g.thickness}mm${g.fromStock ? '_stock' : ''}_sheet${sheetIndex + 1}.svg`, ctx.release, ctx.t)

/** Every sheet of the layout as a file. Its parts named in a language with `tx` (or `lang`: a print's resolver in it),
 *  each sheet with what it said itself in the other language and what no person read, under it, and counted (`texts`,
 *  E64): the names of its parts and of its group's parts that fit on no sheet; with neither, as the file holds them */
export function nestingFiles(project: Project, s: NestingSettings, ctx: { t: T; release: ReleaseMark; lang?: 'de' | 'en'; tx?: ListTexts }): { group: NestingGroup; sheetIndex: number; fileName: string; svg: string; texts: { tagged: number; unread: number } | null }[] {
  const tx = ctx.tx ?? (ctx.lang ? printTextsOf(project, ctx.lang) : printTextsOf({}, 'de'))
  const result = nestingLayout(project, s, tx)
  if (!result) return []
  const labels = partLabelsIn(project.assemblies, tx)
  const named = !!(ctx.tx || ctx.lang)
  return result.groups.flatMap((g) => g.sheets.map((_, i) => {
    const own = sheetTexts(named ? project : {}, g, i, tx.lang)
    const { tagged, unread } = own.tally()
    return {
      group: g, sheetIndex: i, fileName: nestingFileName(project, g, i, ctx), svg: nestingSheetSvg(g, i, labels, ctx.t, ctx.release, true, nestingTextLines(own, ctx.t))!,
      texts: named ? { tagged, unread } : null
    }
  }))
}
