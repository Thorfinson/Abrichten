import type { Board, Material, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardCorners3D } from './projection'
import { boardFace } from './boardFace'
import { roomAxisOfDim } from './machiningFace'
import { getMaterialById } from '../data/materials'
import { partLabels } from './partLabel'
import { escapeHtml } from './textSafety'
import { markSvgText, withReleaseMark, type ReleaseMark } from './releaseText'
import type { RoomAxis } from './cutoutPlace'

/**
 * Plan sets from the model (story #9 of the fork, decision 0103): the parts that count, seen from the front, the side
 * and above as the 2D views of the app show them, and simple sections across a chosen plane, with dimension chains
 * (overall, per bay, per part), as SVG for the plan set panel and the workshop binder. Drawn from the parts as they
 * are now; nothing here is stored. Line rules: edges in the material's dark tone, hidden edges dashed, labels thin,
 * cut faces hatched, red only for what is open.
 */

export type PlanView = 'front' | 'side' | 'top'
export const PLAN_VIEWS: PlanView[] = ['front', 'side', 'top']

/** A sheet: a view, or a section across the view's depth axis at `at` mm (looking from the same side as the view). */
export interface PlanSheetSpec {
  view: PlanView
  section?: number
}

type P2 = [number, number]

/** How a view sees the room, as the app's 2D views do (components/CameraController ORTHO_CONFIGS): the room axis
 *  that runs to the right (h) and up (v) on the sheet, with its sign, and the axis toward the viewer (d). */
export const VIEW_FRAME: Record<PlanView, { h: RoomAxis; hs: 1 | -1; v: RoomAxis; vs: 1 | -1; d: RoomAxis }> = {
  front: { h: 'x', hs: 1, v: 'y', vs: 1, d: 'z' },   // from the front (+z), x to the right, y up
  side: { h: 'z', hs: -1, v: 'y', vs: 1, d: 'x' },   // from the right (+x), the back on the right, y up
  top: { h: 'x', hs: 1, v: 'z', vs: -1, d: 'y' }     // from above (+y), the wall side at the top
}

const EPS = 1e-6

/** Convex hull (monotone chain) of points on the sheet. */
function hull(points: P2[]): P2[] {
  const pts = [...new Map(points.map((p) => [`${p[0].toFixed(4)},${p[1].toFixed(4)}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: P2[] = [], upper: P2[] = []
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= EPS) lower.pop(); lower.push(p) }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= EPS) upper.pop(); upper.push(p) }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

/** The 12 edges of a box, as pairs of corner indices (utils/projection boardCorners3D order). */
const EDGES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]

/** A part as a sheet draws it: its outline, how near it is (for the order), and its cut face in a section. */
export interface DrawnPart {
  board: Board
  outline: P2[]
  near: number
  cut?: P2[]
}

/**
 * The parts of a sheet: each part's outline on the sheet (sheet coordinates in mm, h to the right, v up), its
 * nearest point toward the viewer, and in a section the face where the plane cuts it. A section leaves out what
 * lies between the viewer and the plane; a part the plane cuts is drawn from the plane back.
 */
export function drawnParts(boards: Board[], spec: PlanSheetSpec): DrawnPart[] {
  const f = VIEW_FRAME[spec.view]
  const flat = (p: { x: number; y: number; z: number }): P2 => [f.hs * p[f.h] + 0, f.vs * p[f.v] + 0]   // + 0: no -0
  const out: DrawnPart[] = []
  for (const board of boards) {
    const corners = boardCorners3D(board)
    const depth = corners.map((c) => c[f.d])
    if (spec.section === undefined) {
      out.push({ board, outline: hull(corners.map(flat)), near: Math.max(...depth) })
      continue
    }
    const at = spec.section
    if (depth.every((d) => d >= at - EPS)) continue                       // between the viewer and the plane
    if (depth.every((d) => d <= at + EPS)) { out.push({ board, outline: hull(corners.map(flat)), near: Math.max(...depth) }); continue }
    const cutPts: P2[] = []
    for (const [i, j] of EDGES) {
      const a = depth[i], b = depth[j]
      if ((a - at) * (b - at) > 0 || a === b) continue
      const s = (at - a) / (b - a)
      const p = { x: corners[i].x + s * (corners[j].x - corners[i].x), y: corners[i].y + s * (corners[j].y - corners[i].y), z: corners[i].z + s * (corners[j].z - corners[i].z) }
      cutPts.push(flat(p))
    }
    const behind = corners.filter((_, i) => depth[i] <= at).map(flat)
    out.push({ board, outline: hull([...behind, ...cutPts]), near: at, cut: hull(cutPts) })
  }
  // far first, so nearer parts cover what they hide; cut faces last
  return out.sort((a, b) => a.near - b.near || Number(!!a.cut) - Number(!!b.cut))
}

/** The dimension chains of a sheet along one sheet axis: overall, per bay (between the panels that divide it along
 *  that axis), per part (every part's ends). Values in sheet mm along the axis, sorted; a chain that repeats a
 *  shorter one is left out. */
export interface Chains {
  overall: number[]
  bays: number[]
  parts: number[]
}

const uniq = (vals: number[]): number[] => {
  const s = [...vals].sort((a, b) => a - b)
  return s.filter((v, i) => i === 0 || v - s[i - 1] > 0.5)
}

export function dimensionChains(parts: DrawnPart[], axis: 0 | 1, roomAxis: RoomAxis): Chains {
  if (parts.length === 0) return { overall: [], bays: [], parts: [] }
  const ext = parts.map((p) => {
    const vals = p.outline.map((q) => q[axis])
    return [Math.min(...vals), Math.max(...vals)] as [number, number]
  })
  const lo = Math.min(...ext.map((e) => e[0])), hi = Math.max(...ext.map((e) => e[1]))
  const other = parts.map((p) => {
    const vals = p.outline.map((q) => q[1 - axis])
    return Math.max(...vals) - Math.min(...vals)
  })
  const span = Math.max(...other)
  // a divider: its thickness runs along this axis, and it stands across at least a third of the drawing
  const dividers = parts.flatMap((p, i) => (roomAxisOfDim(p.board, boardFace(p.board).thicknessAxis).room === roomAxis && other[i] >= span / 3 ? [ext[i]] : []))
  const overall = [lo, hi]
  const bays = dividers.length ? uniq([lo, hi, ...dividers.flat()]) : []
  const each = uniq(ext.flat())
  const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 0.5)
  return {
    overall,
    bays: bays.length > 2 && !same(bays, overall) ? bays : [],
    parts: !same(each, overall) && !same(each, bays) ? each : []
  }
}

// ── Drawing ───────────────────────────────────────────────────────────────────

/** Nominal scales, as a drawing office picks them */
const SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200]
/** SVG px per mm of paper (96 dpi) */
const PX_PER_MM = 96 / 25.4

/** "#a0522d" mixed toward black (k < 1) or white (k > 1). */
function tone(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const rgb = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [160, 140, 110]
  const mix = rgb.map((c) => Math.round(k < 1 ? c * k : c + (255 - c) * (k - 1)))
  return `#${mix.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`
}

const mm = (v: number, lang: string): string => (Math.round(v * 10) / 10).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1, useGrouping: false })

export interface SheetWords {
  /** "Ansicht von vorn", "Schnitt z = 150 (von vorn)" */
  title: string
  /** the revision line (utils/planSetLog revisionLine) */
  revision: string
  /** The release mark of the project (utils/releaseText releaseMarkOf), in the title block whatever its state */
  release: ReleaseMark
  projectName: string
  /** "M 1:20 (bei 100 % Druck)" */
  scale: (n: number) => string
  /** "Gesamt", "Fächer", "Teile": the chains, for the legend */
  chainNames: { overall: string; bays: string; parts: string }
  /** a sheet with nothing on it */
  empty: string
  lang: string
}

/** The usable drawing area of a sheet, px (A4 landscape less the margins) */
const SHEET_W = 1000, SHEET_H = 640
const MARGIN = { left: 110, right: 24, top: 36, bottom: 120 }
const CHAIN_GAP = 22

/**
 * One sheet as SVG: the parts in their material's tone (far first, nearer ones covering them), every outline once more
 * dashed and thin on top so hidden edges show, cut faces hatched, part labels thin where they fit, dimension chains
 * below and on the left, a title block with the project, the sheet, the scale, the revision line and the release mark.
 */
export function planSheetSvg(project: Pick<Project, 'assemblies' | 'customMaterials'>, spec: PlanSheetSpec, words: SheetWords): string {
  const f = VIEW_FRAME[spec.view]
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const parts = drawnParts(boards, spec)
  const labels = partLabels(project.assemblies)
  const W = SHEET_W, H = SHEET_H
  const tb = 52
  const total = { w: W, h: H + tb }
  const e = escapeHtml
  const titleBlock = (scaleText: string): string => `
  <g data-title-block>
    <rect x="0.5" y="${H + 0.5}" width="${W - 1}" height="${tb - 1}" fill="#fafafa" stroke="#333" stroke-width="0.8"/>
    <line x1="${W * 0.62}" y1="${H}" x2="${W * 0.62}" y2="${H + tb}" stroke="#bbb" stroke-width="0.5"/>
    <text x="8" y="${H + 16}" font-size="12" font-weight="bold" fill="#111">${e(words.projectName)}</text>
    <text x="8" y="${H + 31}" font-size="11" fill="#333">${e(words.title)}</text>
    <text x="8" y="${H + 45}" font-size="8.5" fill="#555" data-revision>${e(words.revision)}</text>
    <text x="${W * 0.62 + 8}" y="${H + 16}" font-size="10" fill="#333">${e(scaleText)}</text>
    ${markSvgText(words.release, W * 0.62 + 8, H + 33, 11)}
  </g>`
  if (parts.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${total.w}" height="${total.h}" viewBox="0 0 ${total.w} ${total.h}" data-plan-sheet="${spec.view}${spec.section === undefined ? '' : '-section'}">
  <text x="${W / 2}" y="${H / 2}" font-size="13" text-anchor="middle" fill="#888">${e(words.empty)}</text>${titleBlock('')}
</svg>`
  }
  const all = parts.flatMap((p) => p.outline)
  const minH = Math.min(...all.map((p) => p[0])), maxH = Math.max(...all.map((p) => p[0]))
  const minV = Math.min(...all.map((p) => p[1])), maxV = Math.max(...all.map((p) => p[1]))
  const spanH = Math.max(1, maxH - minH), spanV = Math.max(1, maxV - minV)
  const availW = W - MARGIN.left - MARGIN.right, availH = H - MARGIN.top - MARGIN.bottom
  // the smallest nominal scale 1:n at which the drawing fits (on paper at 100 %)
  const fit = Math.max(spanH / (availW / PX_PER_MM), spanV / (availH / PX_PER_MM))
  const n = SCALES.find((s) => s >= fit) ?? Math.ceil(fit / 100) * 100
  const k = PX_PER_MM / n
  const ox = MARGIN.left + (availW - spanH * k) / 2, oy = MARGIN.top + (availH - spanV * k) / 2
  const X = (h: number): number => ox + (h - minH) * k
  const Y = (v: number): number => oy + (maxV - v) * k
  const path = (poly: P2[]): string => `M${poly.map((p) => `${X(p[0]).toFixed(2)},${Y(p[1]).toFixed(2)}`).join('L')}Z`
  const mat = (b: Board): Material | undefined => getMaterialById(b.materialId, project.customMaterials)
  const colourOf = (b: Board): string => mat(b)?.color ?? b.color ?? '#c8b08a'

  const fills = parts.map((p) => {
    const c = colourOf(p.board)
    const body = `<path d="${path(p.outline)}" fill="${tone(c, 1.72)}" stroke="${tone(c, 0.42)}" stroke-width="1"/>`
    const cut = p.cut && p.cut.length > 2 ? `<path d="${path(p.cut)}" fill="url(#hatch)" stroke="${tone(c, 0.3)}" stroke-width="1.4" data-cut/>` : ''
    return `<g data-part="${e(p.board.id)}">${body}${cut}</g>`
  }).join('')
  const hidden = parts.map((p) => `<path d="${path(p.outline)}" fill="none" stroke="#666" stroke-width="0.45" stroke-dasharray="3 2.5" opacity="0.7"/>`).join('')
  // part labels, thin, where the outline is wide and high enough on the sheet; nearest parts first, and a label
  // that would lie on one already placed is left out (parts above each other in a plan share their middle)
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = []
  const tags = [...parts].reverse().map((p) => {
    const label = labels.get(p.board.id)
    if (!label) return ''
    const hs = p.outline.map((q) => X(q[0])), vs = p.outline.map((q) => Y(q[1]))
    const w = Math.max(...hs) - Math.min(...hs), h = Math.max(...vs) - Math.min(...vs)
    const size = 8
    const vertical = h > w
    const room = vertical ? h : w
    const len = label.length * size * 0.55
    if (room < len + 4 || (vertical ? w : h) < size + 2) return ''
    const cx = (Math.max(...hs) + Math.min(...hs)) / 2, cy = (Math.max(...vs) + Math.min(...vs)) / 2
    const box = vertical ? { x0: cx - size / 2, x1: cx + size / 2, y0: cy - len / 2, y1: cy + len / 2 } : { x0: cx - len / 2, x1: cx + len / 2, y0: cy - size / 2, y1: cy + size / 2 }
    if (placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) return ''
    placed.push(box)
    return `<text x="${cx.toFixed(1)}" y="${(cy + size / 3).toFixed(1)}" font-size="${size}" font-weight="300" fill="#444" text-anchor="middle"${vertical ? ` transform="rotate(-90,${cx.toFixed(1)},${cy.toFixed(1)})"` : ''}>${e(label)}</text>`
  }).join('')

  // dimension chains: across below the drawing, up on its left; nearest the drawing per part, then bays, then overall
  const hChains = dimensionChains(parts, 0, f.h), vChains = dimensionChains(parts, 1, f.v)
  const chainSvg = (vals: number[], level: number, across: boolean, name: string): string => {
    if (vals.length < 2) return ''
    const text = (a: number, b: number): string => mm(Math.abs(b - a), words.lang)
    if (across) {
      const y = Y(minV) + 18 + level * CHAIN_GAP
      const ticks = vals.map((v) => `<line x1="${X(v).toFixed(2)}" y1="${(y + 4).toFixed(2)}" x2="${X(v).toFixed(2)}" y2="${(y - 4).toFixed(2)}" stroke="#222" stroke-width="0.8"/>` +
        `<line x1="${X(v).toFixed(2)}" y1="${(Y(minV) + 3).toFixed(2)}" x2="${X(v).toFixed(2)}" y2="${(y + 4).toFixed(2)}" stroke="#999" stroke-width="0.3"/>`).join('')
      const labelsSvg = vals.slice(1).map((v, i) => {
        const a = vals[i], px = (X(v) - X(a))
        const t = text(a, v)
        return px >= t.length * 5.2 + 4 ? `<text x="${((X(a) + X(v)) / 2).toFixed(2)}" y="${(y - 3).toFixed(2)}" font-size="9" text-anchor="middle" fill="#222">${t}</text>` : ''
      }).join('')
      return `<g data-chain="${name}" data-axis="h"><line x1="${X(vals[0]).toFixed(2)}" y1="${y.toFixed(2)}" x2="${X(vals[vals.length - 1]).toFixed(2)}" y2="${y.toFixed(2)}" stroke="#222" stroke-width="0.6"/>${ticks}${labelsSvg}</g>`
    }
    const x = X(minH) - 18 - level * CHAIN_GAP
    const ticks = vals.map((v) => `<line x1="${(x - 4).toFixed(2)}" y1="${Y(v).toFixed(2)}" x2="${(x + 4).toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="#222" stroke-width="0.8"/>` +
      `<line x1="${(x - 4).toFixed(2)}" y1="${Y(v).toFixed(2)}" x2="${(X(minH) - 3).toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="#999" stroke-width="0.3"/>`).join('')
    const labelsSvg = vals.slice(1).map((v, i) => {
      const a = vals[i], px = Math.abs(Y(a) - Y(v))
      const t = text(a, v)
      const cy = (Y(a) + Y(v)) / 2
      return px >= t.length * 5.2 + 4 ? `<text x="${(x - 3).toFixed(2)}" y="${cy.toFixed(2)}" font-size="9" text-anchor="middle" fill="#222" transform="rotate(-90,${(x - 3).toFixed(2)},${cy.toFixed(2)})">${t}</text>` : ''
    }).join('')
    return `<g data-chain="${name}" data-axis="v"><line x1="${x.toFixed(2)}" y1="${Y(vals[0]).toFixed(2)}" x2="${x.toFixed(2)}" y2="${Y(vals[vals.length - 1]).toFixed(2)}" stroke="#222" stroke-width="0.6"/>${ticks}${labelsSvg}</g>`
  }
  const stack = (c: Chains, across: boolean): string => {
    const list = [['parts', c.parts], ['bays', c.bays], ['overall', c.overall]] as const
    let level = 0
    return list.map(([name, vals]) => (vals.length >= 2 ? chainSvg(vals, level++, across, name) : '')).join('')
  }
  const legend = `<text x="${W - MARGIN.right}" y="${MARGIN.top - 14}" font-size="8" text-anchor="end" fill="#777">${e(`${words.chainNames.parts} · ${words.chainNames.bays} · ${words.chainNames.overall}`)}</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total.w}" height="${total.h}" viewBox="0 0 ${total.w} ${total.h}" font-family="Arial,sans-serif" data-plan-sheet="${spec.view}${spec.section === undefined ? '' : '-section'}">
  <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="#555" stroke-width="1"/></pattern></defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="#fff" stroke="#333" stroke-width="0.8"/>
  ${legend}
  <g data-parts>${fills}</g>
  <g data-hidden-edges>${hidden}</g>
  <g data-labels>${tags}</g>
  ${stack(hChains, true)}
  ${stack(vChains, false)}${titleBlock(words.scale(n))}
</svg>`
}

/** The sheets of a plan set: the three views, then the sections asked for. */
export function planSetSpecs(sections: PlanSheetSpec[] = []): PlanSheetSpec[] {
  return [...PLAN_VIEWS.map((view) => ({ view })), ...sections.filter((s) => s.section !== undefined)]
}

/** Where the parts that count reach along a view's depth axis (for a section's default and its field). */
export function depthRange(project: Pick<Project, 'assemblies'>, view: PlanView): [number, number] | null {
  const d = VIEW_FRAME[view].d
  const vals = activeAssemblies(project).flatMap((a) => a.boards).flatMap((b) => boardCorners3D(b).map((c) => c[d]))
  return vals.length ? [Math.min(...vals), Math.max(...vals)] : null
}

// ── The plan set as a document ────────────────────────────────────────────────

type T = (key: string, options?: Record<string, unknown>) => string

/** "Ansicht von vorn", "Schnitt bei z = 150 mm, von vorn gesehen" */
export function sheetTitle(spec: PlanSheetSpec, t: T, lang: string): string {
  if (spec.section === undefined) return t(`planSet.view.${spec.view}`)
  return t('planSet.section', { axis: VIEW_FRAME[spec.view].d, at: mm(spec.section, lang), view: t(`planSet.from.${spec.view}`) })
}

export interface PlanSetContext {
  t: T
  lang: string
  /** the release mark of the project (utils/releaseText releaseMarkOf): the one release state of every workshop output */
  release: ReleaseMark
  /** the revision line of this set (utils/planSetLog revisionLine) */
  revision: string
}

/** The sheets of a plan set, each on its own landscape page, for the plan set print and the binder. */
export function planSetSection(project: Pick<Project, 'name' | 'assemblies' | 'customMaterials'>, specs: PlanSheetSpec[], ctx: PlanSetContext): string {
  const { t, lang } = ctx
  return specs.map((spec) => `<div class="plan-sheet">${planSheetSvg(project, spec, {
    title: sheetTitle(spec, t, lang), revision: ctx.revision, release: ctx.release, projectName: project.name, lang,
    scale: (n) => t('planSet.scale', { n }), empty: t('planSet.empty'),
    chainNames: { overall: t('planSet.chain.overall'), bays: t('planSet.chain.bays'), parts: t('planSet.chain.parts') }
  })}</div>`).join('')
}

/** The styles a plan sheet needs on paper: a landscape page each, the drawing as wide as the page. */
export const PLAN_SET_STYLE = `
  .plan-sheet{break-after:page;page-break-after:always;page:landscape}
  .plan-sheet:last-child{break-after:auto;page-break-after:auto}
  .plan-sheet svg{display:block;width:100%;height:auto;max-height:180mm}
  @page landscape{size:A4 landscape}`

/**
 * The whole plan set as a printable document (utils/printHtml): no scripts, nothing from outside, every text escaped;
 * the release mark on top, in every sheet's title block and at the foot of every printed page (utils/releaseText).
 */
export function planSetHtml(project: Pick<Project, 'name' | 'assemblies' | 'customMaterials'>, specs: PlanSheetSpec[], ctx: PlanSetContext): string {
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(project.name)} – ${escapeHtml(ctx.t('planSet.title'))}</title>
<style>body{font-family:Arial,sans-serif;margin:0;background:#fff;color:#111}${PLAN_SET_STYLE}
@page{size:A4 landscape;margin:10mm}</style></head>
<body>${planSetSection(project, specs, ctx)}</body></html>`, ctx.release)
}
