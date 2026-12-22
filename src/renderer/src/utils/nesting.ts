import { escapeHtml } from './textSafety'
import { STATE_COLORS } from './stateColors'
import type { Board, Material, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { boardFace } from './boardFace'
import { cutFace, cuttingDims } from './cuttingDims'
import { supplyUnits } from './supplyUnits'

export interface NestingRect {
  boardId: string
  name: string
  w: number  // mm (face width)
  h: number  // mm (face height)
  grainLocked?: boolean  // when true, rotation not allowed (grain direction is set)
}

export interface PlacedRect {
  boardId: string
  name: string
  x: number
  y: number
  w: number
  h: number
  rotated: boolean
}

export interface NestingSheet {
  width: number
  height: number
  placed: PlacedRect[]
}

export interface NestingGroup {
  materialId: string
  materialName: string
  /** false: the id is neither built in nor a project material (name = raw id) */
  materialKnown: boolean
  thickness: number       // mm
  /** The sheet size of this group, mm: the material's own (Project.materialStock, decision 0134) or the panel's */
  sheetWidth: number
  sheetHeight: number
  /** The material states its own sheet size (its length along the grain, sheet X) */
  ownSize: boolean
  /** Parts made from stock on hand (Board.origin 'stock'): laid out apart, not ordered */
  fromStock: boolean
  /** The material's sheet form says it cannot be bought again (StockForm.oneOff, decision 0204): no second sheet */
  oneOff: boolean
  /** The sheet is bought or glued up this much thicker than `thickness` and planed to it (StockForm.allowanceMm on a
   *  sheet, decision 0205); 0: bought at the finished thickness */
  allowanceMm: number
  /** Each part is laid out this much longer and wider than its finished size (StockForm.lengthAllowanceMm on a
   *  sheet): the placed sizes are the rough cuts; 0: laid out at the finished size */
  trimMm: number
  sheets: NestingSheet[]
  unplacedCount: number
  /** The parts that fit on no sheet, by id and name (the panel and the SVG name them) */
  unplaced: { boardId: string; name: string }[]
  efficiency: number
  wastePercent: number
}

/** A part the sheet layout does not place, and why (utils/stockForms partSupply): not sawn (an appliance, a bought
 *  part, bought ready), cut from bar stock (the bar plan), cut by the supplier, bought by the piece or by
 *  the m², or made to measure after a site survey */
export interface LeftOutPart {
  boardId: string
  name: string
  reason: LeftOutReason
}
export const LEFT_OUT_REASONS = ['notSawn', 'barStock', 'supplierCut', 'piece', 'area', 'survey'] as const
export type LeftOutReason = (typeof LEFT_OUT_REASONS)[number]

export interface NestingResult {
  groups: NestingGroup[]
  totalSheets: number
  overallEfficiency: number
  /** Parts not laid out on sheets (utils/cuttingDims isSawn, utils/barCutting isBarPart) */
  leftOut: LeftOutPart[]
}

interface FreeRect {
  x: number; y: number; w: number; h: number
}

/** Guillotine cut packer — best-fit by smallest free rectangle. The kerf is taken
 *  off the remainders after each cut, so it lies only between parts: a part may
 *  run up to the sheet edge. */
function packSheet(
  rects: NestingRect[],
  sheetW: number,
  sheetH: number,
  kerf: number
): { placed: PlacedRect[]; unplaced: NestingRect[] } {
  const placed: PlacedRect[] = []
  const unplaced: NestingRect[] = []
  let free: FreeRect[] = [{ x: 0, y: 0, w: sheetW, h: sheetH }]

  for (const rect of rects) {
    let best: { fi: number; rotated: boolean; score: number } | null = null

    for (let fi = 0; fi < free.length; fi++) {
      const fr = free[fi]
      if (rect.w <= fr.w && rect.h <= fr.h) {
        const score = fr.w * fr.h - rect.w * rect.h
        if (best === null || score < best.score) best = { fi, rotated: false, score }
      }
      if (!rect.grainLocked && rect.h <= fr.w && rect.w <= fr.h) {
        const score = fr.w * fr.h - rect.h * rect.w
        if (best === null || score < best.score) best = { fi, rotated: true, score }
      }
    }

    if (best === null) { unplaced.push(rect); continue }

    const { fi, rotated } = best
    const fr = free[fi]
    const pw = rotated ? rect.h : rect.w
    const ph = rotated ? rect.w : rect.h

    placed.push({ boardId: rect.boardId, name: rect.name, x: fr.x, y: fr.y, w: pw, h: ph, rotated })

    const newFree: FreeRect[] = []
    for (let i = 0; i < free.length; i++) {
      if (i === fi) {
        if (fr.w - pw - kerf > 0) newFree.push({ x: fr.x + pw + kerf, y: fr.y, w: fr.w - pw - kerf, h: ph })
        if (fr.h - ph - kerf > 0) newFree.push({ x: fr.x, y: fr.y + ph + kerf, w: fr.w, h: fr.h - ph - kerf })
      } else {
        newFree.push(free[i])
      }
    }
    free = newFree
  }
  return { placed, unplaced }
}

/** Which sheet dimension carries the sheet's grain: its width (the first size, sheet X) or its height */
export type SheetGrain = 'width' | 'height'

/**
 * Lay a board's face (boardFace) on the sheet. With a grain direction in the face (and rotation
 * not allowed), the grain-axis dimension goes along the sheet's grain — its width (sheet X) or its
 * height, as the sheet is entered — and the part is locked. A part's own direction counts whatever
 * its material says (a decor chipboard has a grain too), so the cut list's "along" always holds.
 * A direction the structural check relies on (utils/cuttingDims grainRequired) is kept even when
 * rotation is allowed: turning that part would make the check's result wrong.
 * Without one the longer side goes along X and the packer may rotate it.
 */
function sheetRect(b: Board, allowRotation: boolean, sheetGrain: SheetGrain, material?: Material): { w: number; h: number; grainLocked: boolean } {
  // the face as sawn: banded edges with a band thickness come off (utils/cuttingDims cutFace)
  const f = cutFace(b)
  const locked = (along: number, across: number) => (sheetGrain === 'width' ? { w: along, h: across } : { w: across, h: along })
  const keep = !allowRotation || cuttingDims(b, material).grainRequired
  if (keep && b.grainDirection === f.uAxis) return { ...locked(f.u, f.v), grainLocked: true }
  if (keep && b.grainDirection === f.vAxis) return { ...locked(f.v, f.u), grainLocked: true }
  return { w: Math.max(f.u, f.v), h: Math.min(f.u, f.v), grainLocked: false }
}

/**
 * Pack a group of boards that share the same material + thickness.
 */
function packGroup(
  rects: NestingRect[],
  sheetW: number,
  sheetH: number,
  kerf: number
): { sheets: NestingSheet[]; unplacedCount: number; unplaced: NestingRect[]; efficiency: number; wastePercent: number } {
  let remaining = [...rects].sort((a, b) => b.w * b.h - a.w * a.h)
  const sheets: NestingSheet[] = []
  let unplaced: NestingRect[] = []

  while (remaining.length > 0) {
    const r = packSheet(remaining, sheetW, sheetH, kerf)
    if (r.placed.length === 0) { unplaced = remaining; break }
    sheets.push({ width: sheetW, height: sheetH, placed: r.placed })
    remaining = r.unplaced
  }

  const totalSheetArea = sheets.length * sheetW * sheetH
  const efficiency = totalSheetArea > 0 ? Math.min(1, placedArea(sheets) / totalSheetArea) : 0

  return { sheets, unplacedCount: unplaced.length, unplaced, efficiency, wastePercent: Math.max(0, 100 - efficiency * 100) }
}

/** Area of the parts actually placed on the sheets (unplaced parts use no sheet). */
function placedArea(sheets: NestingSheet[]): number {
  return sheets.reduce((s, sh) => s + sh.placed.reduce((t, p) => t + p.w * p.h, 0), 0)
}

/**
 * Main entry point — groups boards by materialId+thickness, runs nesting per group. Only sheet material is laid out
 * (utils/stockForms partSupply, decision 0134): bars, pieces, m², supplier cuts, survey parts and what is not sawn are
 * left out and named. A material with its own sheet size (Project.materialStock) is laid out on it, its length along
 * the grain; parts from stock on hand are laid out in groups of their own.
 * @param allowRotation When true, boards may be rotated 90° even if they have a grain direction set, unless the
 *   structural check relies on it (utils/cuttingDims grainRequired).
 * @param customMaterials Project materials, so their boards get a name.
 * @param options.sheetGrain Which sheet dimension carries the grain (missing: its width, sheet X, as before).
 * @param options.stock The project's stock forms per material (Project.materialStock; missing: by category).
 */
export function nestBoards(
  boards: Board[],
  sheetW: number,
  sheetH: number,
  kerf: number,
  allowRotation = false,
  customMaterials?: Material[],
  options: { sheetGrain?: SheetGrain; stock?: Project['materialStock'] } = {}
): NestingResult {
  const sheetGrain = options.sheetGrain ?? 'width'
  const safeKerf = Number.isFinite(kerf) ? Math.max(0, kerf) : 0
  // Group boards: key = "materialId::thickness" (and "::stock" for stock on hand)
  const groupMap = new Map<string, { materialId: string; thickness: number; rects: NestingRect[]; w: number; h: number; ownSize: boolean; fromStock: boolean; oneOff: boolean; allowanceMm: number; trimMm: number }>()
  const leftOut: LeftOutPart[] = []

  // how each part is supplied; a plate of a piece that is ordered as one as the piece is (utils/supplyUnits, decision 0472)
  const supplies = new Map(supplyUnits(boards, customMaterials, options.stock).flatMap((u) => u.ids.map((id) => [id, u.supply] as const)))
  for (const b of boards) {
    // not from a sheet: appliances and bought parts, battens cut from bar stock (planned in the cut list), supplier
    // cuts, pieces and m², survey parts
    const material = getMaterialById(b.materialId, customMaterials)
    const supply = supplies.get(b.id)!
    if (supply.kind !== 'sheet') {
      const reason: LeftOutReason = supply.kind === 'ready' ? 'notSawn' : supply.kind === 'bar' ? 'barStock' : supply.kind
      // text-ok: the name as the file holds it; the sheet layout's documents say it in their language (utils/nestingDocument)
      leftOut.push({ boardId: b.id, name: b.name, reason }) // part-name-ok: the panel adds the label
      continue
    }
    const { thickness } = boardFace(b)
    // the material's own sheet size, its length along the grain (sheet X); else the panel's
    const ownSize = !!(supply.form.lengthMm || supply.form.widthMm)
    const w = supply.form.lengthMm ?? sheetW, h = supply.form.widthMm ?? sheetH
    // a part with a grain direction keeps it, also on a material without grain (decor chipboard)
    const finished = sheetRect(b, allowRotation, ownSize ? 'width' : sheetGrain, material)
    // boards cut from a glued sheet (decision 0205): each part is cut out longer and wider, and trimmed after planing
    const trim = supply.form.lengthAllowanceMm ?? 0
    const rect = { ...finished, w: finished.w + trim, h: finished.h + trim }
    // Round thickness to nearest 0.5mm for grouping tolerance
    const thickKey = Math.round(thickness * 2) / 2
    const key = `${b.materialId}::${thickKey}${supply.fromStock ? '::stock' : ''}`
    if (!groupMap.has(key)) {
      groupMap.set(key, { materialId: b.materialId, thickness: thickKey, rects: [], w, h, ownSize, fromStock: supply.fromStock, oneOff: !!supply.form.oneOff, allowanceMm: supply.form.allowanceMm ?? 0, trimMm: trim })
    }
    // text-ok: the name as the file holds it; the sheet layout's documents say it in their language (utils/nestingDocument)
    groupMap.get(key)!.rects.push({ boardId: b.id, name: b.name, ...rect }) // part-name-ok: nestingToSvg adds the label
  }

  const groups: NestingGroup[] = []
  let totalSheets = 0
  let totalBoardArea = 0
  let totalSheetArea = 0

  for (const [, g] of groupMap) {
    const mat = getMaterialById(g.materialId, customMaterials)
    const materialName = mat?.name ?? g.materialId
    const { sheets, unplacedCount, unplaced, efficiency, wastePercent } = packGroup(g.rects, g.w, g.h, safeKerf)

    groups.push({
      materialId: g.materialId, materialName, materialKnown: !!mat, thickness: g.thickness,
      sheetWidth: g.w, sheetHeight: g.h, ownSize: g.ownSize, fromStock: g.fromStock, oneOff: g.oneOff, allowanceMm: g.allowanceMm, trimMm: g.trimMm, sheets, unplacedCount,
      unplaced: unplaced.map((r) => ({ boardId: r.boardId, name: r.name })), // part-name-ok: the panel adds the label
      efficiency, wastePercent
    })
    totalSheets += sheets.length
    totalBoardArea += placedArea(sheets)
    totalSheetArea += sheets.length * g.w * g.h
  }

  const overallEfficiency = totalSheetArea > 0 ? Math.min(1, totalBoardArea / totalSheetArea) : 0

  return { groups, totalSheets, overallEfficiency, leftOut }
}

/** Average glyph width as a share of the font size (sans-serif), to fit text into a part */
const GLYPH = 0.6

/**
 * One sheet as SVG. Each part shows its label ("Regal 2", utils/partLabel) as large
 * as the part allows, and below it as much of its name as fits.
 * `labels`: part labels by board id; without one the name stands alone, as before.
 * `notes`: lines written below the sheet (the parts of its group that fit on no sheet), so an
 * exported sheet does not hide them.
 */
export function nestingToSvg(sheet: NestingSheet, scale = 0.15, labels?: Map<string, string>, notes: string[] = []): string {
  const W = sheet.width * scale
  const NOTE_PX = 10
  const sheetH = sheet.height * scale
  const H = sheetH + (notes.length ? notes.length * NOTE_PX + 4 : 0)
  const rects = sheet.placed.map((p) => {
    const x = p.x * scale, y = p.y * scale
    const w = p.w * scale, h = p.h * scale
    const cx = (x + w / 2).toFixed(1)
    const rotMark = p.rotated ? ' ↺' : ''
    const box = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#dbeafe" stroke="#2563eb" stroke-width="0.5"/>`
    const label = labels?.get(p.boardId)
    // rendered via innerHTML in NestingPanel: every text is escaped
    if (!label) {
      return `${box}
<text x="${cx}" y="${(y + h / 2).toFixed(1)}" font-size="6" text-anchor="middle" dominant-baseline="middle" fill="#1e40af">${escapeHtml(p.name.slice(0, 18))}${rotMark}</text>`
    }
    const labelText = label + rotMark
    const big = Math.max(3, Math.min(16, h * 0.45, (w * 0.9) / (labelText.length * GLYPH)))
    const small = Math.min(5, big * 0.6)
    const nameFits = h >= big + small * 2.2
    const nameChars = Math.floor((w * 0.92) / (small * GLYPH))
    const name = p.name.length > nameChars ? `${p.name.slice(0, Math.max(0, nameChars - 1))}…` : p.name
    const labelY = nameFits ? y + h / 2 - small * 0.6 : y + h / 2
    return `${box}
<text x="${cx}" y="${labelY.toFixed(1)}" font-size="${big.toFixed(1)}" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="#1e3a8a">${escapeHtml(labelText)}</text>${
  nameFits && nameChars >= 4 ? `
<text x="${cx}" y="${(labelY + big * 0.55 + small * 0.9).toFixed(1)}" font-size="${small.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#1e40af">${escapeHtml(name)}</text>` : ''}`
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}">
<rect width="${W.toFixed(0)}" height="${sheetH.toFixed(0)}" fill="#f8f9fa" stroke="#666" stroke-width="1"/>
${rects}${notes.map((n, i) => `
<text x="2" y="${(sheetH + 4 + (i + 0.8) * NOTE_PX).toFixed(1)}" font-size="8" fill="${STATE_COLORS.critical.print}" data-note="unplaced">${escapeHtml(n)}</text>`).join('')}
</svg>`
}
