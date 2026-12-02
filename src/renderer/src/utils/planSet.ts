import type { Board, Material, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardCorners3D } from './projection'
import { hasEndCuts } from './endCuts'
import { bodyEdges, partBody } from './partBody'
import { boardFace } from './boardFace'
import { roomAxisOfDim } from './machiningFace'
import { getMaterialById } from '../data/materials'
import { partLabelsIn } from './partLabel'
import { escapeHtml } from './textSafety'
import { printTextsOf, type PrintTexts } from './textMarks'
import { textsOf, type Texts } from './texts'
import { printTextsHtml } from './binderDrawings'
import { markSvgText, withReleaseMark, type ReleaseMark } from './releaseText'
import type { RoomAxis } from './cutoutPlace'
import { faceOnSheet, roomChain, roomOnSheet, type Basis, type Known, type RoomChain, type RoomOnSheet } from './planSetRoom'
import { STATE_COLORS } from './stateColors'

/**
 * Plan sets from the model (story #9 of the fork, decision 0103): the parts that count, seen from the front, the side
 * and above as the 2D views of the app show them, and simple sections across a chosen plane, with dimension chains
 * (overall, per bay, per part), as SVG for the plan set panel and the workshop binder. Drawn from the parts as they
 * are now; nothing here is stored. Line rules: edges in the material's dark tone, hidden edges dashed, labels thin,
 * cut faces hatched, red only for what is open.
 * The room (decision 0201, utils/planSetRoom): the walls and the floor beside the piece as lines with their body, the
 * sockets, connections and other elements as outlines over the parts, and dimensions running from the room corner to
 * the piece and to each element, each with how its value is known. Reference geometry: shown, never counted.
 * In one language (spec 13, decision 0433): the project's name, the part labels and the room's elements through the
 * print's resolver (utils/textMarks printTextsOf); the set says in its head line the language of its texts.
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
    // a part whose ends are sawn at an angle is drawn as its real body (utils/partBody, decision 0379); every other
    // part as the corners of its box, as before
    const body = hasEndCuts(board) ? partBody(board) : null
    const corners = body ? body.points.map(([x, y, z]) => ({ x, y, z })) : boardCorners3D(board)
    const edges = body ? bodyEdges(body) : EDGES
    const depth = corners.map((c) => c[f.d])
    if (spec.section === undefined) {
      out.push({ board, outline: hull(corners.map(flat)), near: Math.max(...depth) })
      continue
    }
    const at = spec.section
    if (depth.every((d) => d >= at - EPS)) continue                       // between the viewer and the plane
    if (depth.every((d) => d <= at + EPS)) { out.push({ board, outline: hull(corners.map(flat)), near: Math.max(...depth) }); continue }
    const cutPts: P2[] = []
    for (const [i, j] of edges) {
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
  /** The words for the room on the sheet; missing: the room is not drawn (a project without one) */
  room?: RoomSheetWords
  /** The texts of the sheet — the part labels, the room's elements — in its language (utils/texts; a print's, utils/
   *  textMarks printTextsOf, counts them); missing: the project's texts in `lang` */
  tx?: Texts
}

/** A status a dimension from the room is marked with: everything but a measured value */
export type MarkedKnown = Exclude<Known, 'model' | 'measured'>

export interface RoomSheetWords {
  /** "Raum": the chain of dimensions from the room corner, for the legend */
  chain: string
  /** "Maße ab Wand links, Boden" */
  from: (names: string) => string
  /** the mark after a dimension that is not measured ("g"), and what it means ("geschätzt") */
  mark: Record<MarkedKnown, string>
  status: Record<MarkedKnown, string>
  /** "zu prüfen": a value marked to be checked again, shown as "?" */
  toCheck: string
  /** "Nicht gezeichnet, Wert offen: …" */
  open: (names: string) => string
  /** "Außerhalb des Blatts: …" */
  outside: (names: string) => string
}

// ── Labels that give way ──────────────────────────────────────────────────────

/** A label's box on the sheet, px: from its left end to its right, from its top to just below its baseline */
export interface LabelBox { x0: number; y0: number; x1: number; y1: number }

/** How wide a label of this text is at this font size, px (an estimate for Arial; the drawing has no text metrics) */
export const labelWidth = (text: string, size: number): number => text.length * size * 0.55

const boxAt = (x: number, y: number, w: number, size: number): LabelBox => ({ x0: x, x1: x + w, y0: y - size, y1: y + size * 0.25 })
const overlaps = (a: LabelBox, b: LabelBox): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/**
 * Where a label goes on a sheet so that it overprints none placed before (decision 0271): the first of `wishes` (its
 * baseline's left end) whose box is free and on the sheet; if none is, the first wish moved up — or down where the
 * sheet's top is in the way — a line at a time until it is free, with a leader line back to `anchor`, the point it
 * names. The box it takes is added to `taken`, so the next label gives way to it. Only where no place is free at all
 * does it stand at its first wish.
 */
export function placeLabel(taken: LabelBox[], w: number, size: number, wishes: { x: number; y: number }[], anchor: { x: number; y: number },
  bounds?: LabelBox): { x: number; y: number; leader?: { x1: number; y1: number; x2: number; y2: number } } {
  const inside = (b: LabelBox): boolean => !bounds || (b.x0 >= bounds.x0 && b.x1 <= bounds.x1 && b.y0 >= bounds.y0 && b.y1 <= bounds.y1)
  const free = (b: LabelBox): boolean => inside(b) && !taken.some((t) => overlaps(t, b))
  for (const p of wishes) {
    const b = boxAt(p.x, p.y, w, size)
    if (free(b)) { taken.push(b); return { x: p.x, y: p.y } }
  }
  const first = wishes[0]
  for (let k = 1; k <= 60; k++) {
    for (const dir of [-1, 1]) {
      const y = first.y + dir * k * (size + 2)
      const b = boxAt(first.x, y, w, size)
      if (!free(b)) continue
      taken.push(b)
      // the leader runs from the point named to the label's near end
      return { x: first.x, y, leader: { x1: anchor.x, y1: anchor.y, x2: first.x, y2: dir < 0 ? b.y1 : b.y0 } }
    }
  }
  taken.push(boxAt(first.x, first.y, w, size))
  return { x: first.x, y: first.y }
}

const leaderSvg = (l: { x1: number; y1: number; x2: number; y2: number } | undefined): string =>
  l ? `<line x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}" stroke="#888" stroke-width="0.4" data-leader/>` : ''

/** The usable drawing area of a sheet, px (A4 landscape less the margins) */
const SHEET_W = 1000, SHEET_H = 640
const SHEET_MARGIN = { left: 110, right: 24, top: 36, bottom: 120 }
const CHAIN_GAP = 22

/**
 * One sheet as SVG: the parts in their material's tone (far first, nearer ones covering them), every outline once more
 * dashed and thin on top so hidden edges show, cut faces hatched, part labels thin where they fit, dimension chains
 * below and on the left, a title block with the project, the sheet, the scale, the revision line and the release mark.
 */
export function planSheetSvg(project: Pick<Project, 'assemblies' | 'customMaterials'> & Partial<Pick<Project, 'room' | 'textLanguage'>>, spec: PlanSheetSpec, words: SheetWords): string {
  const f = VIEW_FRAME[spec.view]
  // the room as this sheet shows it (reference geometry, never a part); without its words it is not drawn
  const on: RoomOnSheet = words.room ? roomOnSheet(project.room, f, spec.section) : { faces: [], shapes: [], open: [] }
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const parts = drawnParts(boards, spec)
  // the sheet's texts in its language: the labels' words, and an element of the room by its id when it is drawn
  const tx = words.tx ?? textsOf(project, words.lang === 'en' ? 'en' : 'de')
  const labels = partLabelsIn(project.assemblies, tx)
  const elements = new Map((project.room?.elements ?? []).map((el) => [el.id, el]))
  const nameOf = (x: { id: string; name: string }): string => { const el = elements.get(x.id); return el ? tx('roomElement', el, 'name') : x.name }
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
  // the ends of the parts, and the sheet's window: the parts and the room faces the dimensions run from, when near
  const partsH: [number, number] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))]
  const partsV: [number, number] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))]
  const refs = [roomChain(on, 0, partsH[0], partsH[1]), roomChain(on, 1, partsV[0], partsV[1])]
  const windowOf = (chain: RoomChain | null, ends: [number, number]): [number, number] => {
    if (!chain) return ends
    const near = [chain.from.at, ...chain.ticks.filter((t) => t.what === 'face').map((t) => t.at)]
      .filter((at) => faceOnSheet({ ...chain.from, at }, ends[0], ends[1]))
    return [Math.min(ends[0], ...near), Math.max(ends[1], ...near)]
  }
  const [minH, maxH] = windowOf(refs[0], partsH), [minV, maxV] = windowOf(refs[1], partsV)
  const window: [number, number, number, number] = [minH, minV, maxH, maxV]
  const inWindow = (s: { box: [number, number, number, number] }): boolean => s.box[2] >= minH && s.box[0] <= maxH && s.box[3] >= minV && s.box[1] <= maxV
  const within = (at: number, lo: number, hi: number): boolean => at >= lo - 0.5 && at <= hi + 0.5
  const roomH = roomChain(on, 0, partsH[0], partsH[1], window), roomV = roomChain(on, 1, partsV[0], partsV[1], window)
  const spanH = Math.max(1, maxH - minH), spanV = Math.max(1, maxV - minV)
  // the running dimensions from the room corner need room for their numbers, below and on the left
  const MARGIN = { ...SHEET_MARGIN, left: SHEET_MARGIN.left + (roomV ? 34 : 0), bottom: SHEET_MARGIN.bottom + (roomH ? 30 : 0) }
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
    return `<text x="${cx.toFixed(1)}" y="${(cy + size / 3).toFixed(1)}" font-size="${size}" font-weight="300" fill="#444" text-anchor="middle"${vertical ? ` transform="rotate(-90,${cx.toFixed(1)},${cy.toFixed(1)})"` : ''} data-plan-label>${e(label)}</text>`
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
  // ── the room: faces, shapes, and the dimensions running from the room corner ──
  const rw = words.room
  const used = new Set<MarkedKnown>()
  let anyToCheck = false
  const markOf = (b: Basis): string => {
    if (b.toCheck) anyToCheck = true
    if (b.known === 'model' || b.known === 'measured') return b.toCheck ? ' ?' : ''
    used.add(b.known)
    return ` ${rw!.mark[b.known]}${b.toCheck ? '?' : ''}`
  }
  const STRIP = 7
  const faces = on.faces.filter((face) => (face.axis === 0 ? within(face.at, minH, maxH) : within(face.at, minV, maxV)))
  // the names of the walls and of the room's elements give way to the part labels and to each other (decision 0271)
  const sheetBounds: LabelBox = { x0: 0, y0: 0, x1: W, y1: H }
  const facesSvg = faces.map((face) => {
    const name = nameOf(face)
    if (face.axis === 0) {
      const x = X(face.at), x2 = x + face.body * STRIP
      const w = labelWidth(name, 7.5)
      const at = placeLabel(placed, w, 7.5, [{ x: x - w / 2, y: Y(maxV) - 4 }], { x, y: Y(maxV) }, sheetBounds)
      return `<g data-room-face="${e(face.id)}"><rect x="${Math.min(x, x2).toFixed(2)}" y="${Y(maxV).toFixed(2)}" width="${STRIP}" height="${(Y(minV) - Y(maxV)).toFixed(2)}" fill="url(#wall)"/>` +
        `<line x1="${x.toFixed(2)}" y1="${Y(maxV).toFixed(2)}" x2="${x.toFixed(2)}" y2="${Y(minV).toFixed(2)}" stroke="#444" stroke-width="1"/>` +
        `<text x="${x.toFixed(2)}" y="${at.y.toFixed(2)}" font-size="7.5" font-weight="300" text-anchor="middle" fill="#555" data-face-label>${e(name)}</text>${leaderSvg(at.leader)}</g>`
    }
    // body < 0: toward smaller v, which is down on the sheet
    const y = Y(face.at), y2 = y - face.body * STRIP
    const lx = X(maxH) + 9
    return `<g data-room-face="${e(face.id)}"><rect x="${X(minH).toFixed(2)}" y="${Math.min(y, y2).toFixed(2)}" width="${(X(maxH) - X(minH)).toFixed(2)}" height="${STRIP}" fill="url(#wall)"/>` +
      `<line x1="${X(minH).toFixed(2)}" y1="${y.toFixed(2)}" x2="${X(maxH).toFixed(2)}" y2="${y.toFixed(2)}" stroke="#444" stroke-width="1"/>` +
      `<text x="${lx.toFixed(2)}" y="${y.toFixed(2)}" font-size="7.5" font-weight="300" text-anchor="middle" fill="#555" transform="rotate(-90,${lx.toFixed(2)},${y.toFixed(2)})">${e(name)}</text></g>`
  }).join('')
  const shown = on.shapes.filter(inWindow)
  const outside = on.shapes.filter((s) => !inWindow(s))
  const shapesSvg = shown.map((s) => {
    const x0 = X(s.box[0]), x1 = X(s.box[2]), y0 = Y(s.box[3]), y1 = Y(s.box[1])
    const name = nameOf(s)
    // just above the outline's corner; else below it, above its right end, or inside its top; else stacked with a leader
    const w = labelWidth(name, 7)
    const at = placeLabel(placed, w, 7, [{ x: x0, y: y0 - 2 }, { x: x0, y: y1 + 9 }, { x: x1 - w, y: y0 - 2 }, { x: x0 + 2, y: y0 + 8 }], { x: x0, y: y0 }, sheetBounds)
    return `<g data-room-shape="${e(s.id)}"><rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${Math.max(1, x1 - x0).toFixed(2)}" height="${Math.max(1, y1 - y0).toFixed(2)}" fill="none" stroke="#555" stroke-width="0.8" stroke-dasharray="6 2 1 2"/>` +
      `<text x="${at.x.toFixed(2)}" y="${at.y.toFixed(2)}" font-size="7" font-weight="300" fill="#555" data-shape-label>${e(name)}</text>${leaderSvg(at.leader)}</g>`
  }).join('')
  /** The dimensions from a room face: a line from the face (an arrow when the face is off the sheet), a tick per point
   *  with its distance from the face and how it is known; `level`: the chains already stacked on that side */
  const roomChainSvg = (chain: RoomChain | null, level: number): string => {
    if (!chain || !rw) return ''
    const across = chain.axis === 0
    const [lo, hi] = across ? [minH, maxH] : [minV, maxV]
    const ticks = chain.ticks.filter((t) => within(t.at, lo, hi))
    if (!ticks.length) return ''
    const onSheet = within(chain.from.at, lo, hi)
    const start = onSheet ? chain.from.at : chain.from.at < lo ? lo : hi
    const ends = [start, ...ticks.map((t) => t.at)]
    const a = Math.min(...ends), b = Math.max(...ends)
    let last = -Infinity
    if (across) {
      const y = Y(minV) + 18 + level * CHAIN_GAP
      const origin = onSheet
        ? `<circle cx="${X(start).toFixed(2)}" cy="${y.toFixed(2)}" r="2.6" fill="#fff" stroke="#222" stroke-width="0.8" data-room-origin/>`
        : `<path d="M${(X(start) - 9).toFixed(2)},${y.toFixed(2)}l6,-3v6z" fill="#222" data-room-origin="off"/>`
      const marks = ticks.map((t) => {
        const x = X(t.at)
        const text = `${mm(t.distance, words.lang)}${markOf(t.basis)}`
        const up = t.reach !== undefined ? Y(t.reach) : Y(minV) + 3
        const label = Math.abs(x - last) >= 9 ? `<text x="${(x + 3).toFixed(2)}" y="${(y + 6).toFixed(2)}" font-size="8.5" text-anchor="end" fill="#222" transform="rotate(-90,${(x + 3).toFixed(2)},${(y + 6).toFixed(2)})">${e(text)}</text>` : ''
        if (label) last = x
        return `<g data-room-tick="${t.what}"><line x1="${x.toFixed(2)}" y1="${(y + 4).toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y - 4).toFixed(2)}" stroke="#222" stroke-width="0.8"/>` +
          `<line x1="${x.toFixed(2)}" y1="${up.toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y - 4).toFixed(2)}" stroke="#888" stroke-width="0.3" stroke-dasharray="${t.what === 'element' ? '2 2' : ''}"/>${label}</g>`
      }).join('')
      return `<g data-chain="room" data-axis="h"><line x1="${X(a).toFixed(2)}" y1="${y.toFixed(2)}" x2="${X(b).toFixed(2)}" y2="${y.toFixed(2)}" stroke="#222" stroke-width="0.6"/>${origin}${marks}</g>`
    }
    const x = X(minH) - 18 - level * CHAIN_GAP
    const origin = onSheet
      ? `<circle cx="${x.toFixed(2)}" cy="${Y(start).toFixed(2)}" r="2.6" fill="#fff" stroke="#222" stroke-width="0.8" data-room-origin/>`
      : `<path d="M${x.toFixed(2)},${(Y(start) + 9).toFixed(2)}l-3,-6h6z" fill="#222" data-room-origin="off"/>`
    const marks = ticks.map((t) => {
      const y = Y(t.at)
      const text = `${mm(t.distance, words.lang)}${markOf(t.basis)}`
      const right = t.reach !== undefined ? X(t.reach) : X(minH) - 3
      const label = Math.abs(y - last) >= 9 ? `<text x="${(x - 6).toFixed(2)}" y="${(y + 3).toFixed(2)}" font-size="8.5" text-anchor="end" fill="#222">${e(text)}</text>` : ''
      if (label) last = y
      return `<g data-room-tick="${t.what}"><line x1="${(x - 4).toFixed(2)}" y1="${y.toFixed(2)}" x2="${(x + 4).toFixed(2)}" y2="${y.toFixed(2)}" stroke="#222" stroke-width="0.8"/>` +
        `<line x1="${(x + 4).toFixed(2)}" y1="${y.toFixed(2)}" x2="${right.toFixed(2)}" y2="${y.toFixed(2)}" stroke="#888" stroke-width="0.3" stroke-dasharray="${t.what === 'element' ? '2 2' : ''}"/>${label}</g>`
    }).join('')
    return `<g data-chain="room" data-axis="v"><line x1="${x.toFixed(2)}" y1="${Y(a).toFixed(2)}" x2="${x.toFixed(2)}" y2="${Y(b).toFixed(2)}" stroke="#222" stroke-width="0.6"/>${origin}${marks}</g>`
  }
  const stack = (c: Chains, across: boolean, room: RoomChain | null): string => {
    const list = [['parts', c.parts], ['bays', c.bays], ['overall', c.overall]] as const
    let level = 0
    return list.map(([name, vals]) => (vals.length >= 2 ? chainSvg(vals, level++, across, name) : '')).join('') + roomChainSvg(room, level)
  }
  const hStack = stack(hChains, true, roomH), vStack = stack(vChains, false, roomV)
  const legend = `<text x="${W - MARGIN.right}" y="${SHEET_MARGIN.top - 14}" font-size="8" text-anchor="end" fill="#777">${e(`${words.chainNames.parts} · ${words.chainNames.bays} · ${words.chainNames.overall}${rw && (roomH || roomV) ? ` · ${rw.chain}` : ''}`)}</text>`
  // what the dimensions from the room run from, the marks used on this sheet, and what of the room is not on it
  const fromNames = [roomH, roomV].flatMap((c) => (c ? [nameOf(c.from)] : []))
  const marksUsed = [...used].map((k) => `${rw!.mark[k]} ${rw!.status[k]}`)
  const roomLegend = rw && fromNames.length
    ? `<text x="8" y="${SHEET_MARGIN.top - 14}" font-size="8" fill="#555" data-room-legend>${e([rw.from(fromNames.join(', ')), ...marksUsed, ...(anyToCheck ? [`? ${rw.toCheck}`] : [])].join(' · '))}</text>` : ''
  const roomNotes = rw ? [
    on.open.length ? `<text x="8" y="${H - 18}" font-size="8" fill="${STATE_COLORS.unknown.print}" data-room-open>${e(rw.open(on.open.map((o) => `${nameOf(o)} (${o.values.join(', ')})`).join('; ')))}</text>` : '',
    outside.length ? `<text x="8" y="${H - 7}" font-size="8" fill="#777" data-room-outside>${e(rw.outside(outside.map((s) => nameOf(s)).join(', ')))}</text>` : ''
  ].join('') : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total.w}" height="${total.h}" viewBox="0 0 ${total.w} ${total.h}" font-family="Arial,sans-serif" data-plan-sheet="${spec.view}${spec.section === undefined ? '' : '-section'}">
  <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="6" stroke="#555" stroke-width="1"/></pattern>${faces.length ? '<pattern id="wall" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#eee"/><line x1="0" y1="0" x2="0" y2="4" stroke="#999" stroke-width="0.6"/></pattern>' : ''}</defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="#fff" stroke="#333" stroke-width="0.8"/>
  ${legend}${roomLegend}${faces.length ? `
  <g data-room-faces>${facesSvg}</g>` : ''}
  <g data-parts>${fills}</g>
  <g data-hidden-edges>${hidden}</g>
  <g data-labels>${tags}</g>${shown.length ? `
  <g data-room-shapes>${shapesSvg}</g>` : ''}
  ${hStack}
  ${vStack}${roomNotes}${titleBlock(words.scale(n))}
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
  /** The print's texts in `lang` (utils/textMarks printTextsOf), handed in by a document that holds the set (the
   *  binder) or counts its texts (utils/documentSet); missing: the set makes its own */
  tx?: PrintTexts
}

type PlanProject = Pick<Project, 'name' | 'assemblies' | 'customMaterials'> & Partial<Pick<Project, 'room' | 'textLanguage'>>
const printLang = (lang: string): 'de' | 'en' => (lang === 'en' ? 'en' : 'de')

/** The sheets of a plan set as SVG, their texts said through `tx` */
function planSheets(project: PlanProject, specs: PlanSheetSpec[], ctx: PlanSetContext, tx: Texts): string[] {
  const { t, lang } = ctx
  // a project with a room shows it on every sheet (decision 0201); one without is drawn as before
  const room = project.room?.elements.length ? roomSheetWords(t) : undefined
  const projectName = tx('project', project, 'name')
  return specs.map((spec) => planSheetSvg(project, spec, {
    title: sheetTitle(spec, t, lang), revision: ctx.revision, release: ctx.release, projectName, lang, tx,
    scale: (n) => t('planSet.scale', { n }), empty: t('planSet.empty'),
    chainNames: { overall: t('planSet.chain.overall'), bays: t('planSet.chain.bays'), parts: t('planSet.chain.parts') },
    ...(room ? { room } : {})
  }))
}

/** Sheets on landscape pages; `lead` stands on the first one, above its drawing (a line before the sheets would be a
 *  page of its own: they are on pages of another name) */
const sheetPages = (svgs: string[], lead = ''): string => svgs.map((svg, i) => `<div class="plan-sheet">${i === 0 ? lead : ''}${svg}</div>`).join('')

/** The sheets of a plan set, each on its own landscape page, for the plan set print and the binder. */
export function planSetSection(project: PlanProject, specs: PlanSheetSpec[], ctx: PlanSetContext): string {
  return sheetPages(planSheets(project, specs, ctx, ctx.tx ?? printTextsOf(project, printLang(ctx.lang))))
}

const MARKED: MarkedKnown[] = ['computed', 'photo', 'estimated', 'assumed']
/** The words for the room on a sheet: the statuses in the room list's own words */
export function roomSheetWords(t: T): RoomSheetWords {
  const each = (key: (k: MarkedKnown) => string): Record<MarkedKnown, string> => Object.fromEntries(MARKED.map((k) => [k, key(k)])) as Record<MarkedKnown, string>
  return {
    chain: t('planSet.room.chain'),
    from: (names) => t('planSet.room.from', { names }),
    mark: each((k) => t(`planSet.room.mark.${k}`)),
    status: each((k) => t(`room.status.${k}`)),
    toCheck: t('planSet.room.toCheck'),
    open: (names) => t('planSet.room.open', { names }),
    outside: (names) => t('planSet.room.outside', { names })
  }
}

/** The styles a plan sheet needs on paper: a landscape page each, the drawing as wide as the page. */
export const PLAN_SET_STYLE = `
  .plan-sheet{break-after:page;page-break-after:always;page:landscape}
  .plan-sheet:last-child{break-after:auto;page-break-after:auto}
  .plan-sheet svg{display:block;width:100%;height:auto;max-height:180mm}
  @page landscape{size:A4 landscape}`

/**
 * The whole plan set as a printable document (utils/printHtml): no scripts, nothing from outside, every text escaped;
 * the release mark on top, in every sheet's title block and at the foot of every printed page (utils/releaseText). The
 * language of its texts and what it marked, and what "†" means, on the first sheet above its drawing (spec 13).
 */
export function planSetHtml(project: PlanProject, specs: PlanSheetSpec[], ctx: PlanSetContext): string {
  const tx = ctx.tx ?? printTextsOf(project, printLang(ctx.lang))
  const projectName = tx('project', project, 'name')
  const svgs = planSheets(project, specs, ctx, tx)
  const texts = printTextsHtml(tx, ctx.t, 'font-size:9px;color:#555;margin:0 0 1mm')
  return withReleaseMark(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${escapeHtml(projectName)} – ${escapeHtml(ctx.t('planSet.title'))}</title>
<style>body{font-family:Arial,sans-serif;margin:0;background:#fff;color:#111}${PLAN_SET_STYLE}
@page{size:A4 landscape;margin:10mm}</style></head>
<body>${sheetPages(svgs, `${texts.head}${texts.foot}`)}</body></html>`, ctx.release)
}
