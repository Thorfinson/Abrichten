import type { Board, BoardCutout, Material } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { clampCutouts, cutoutLayout, cutoutWarnings, notchedOutline, type CutoutProblem } from './geometry'
import { boardFace } from './boardFace'
import { cutFace, cuttingDims, isSawn } from './cuttingDims'
import { bandedEdges, cutoutOnSheet, edgeSegment, faceDrawing } from './faceDrawing'
import type { EdgeName } from './cutoutPlace'
import type { Drilling } from './drillings'
import { isBuilt, partMachining, type JointMachining } from './machining'
import { shownFace } from './machiningFace'
import { clipOutline, faceCuts } from './endCuts'

/** DXF is line based (group code, value): CR, LF or other control characters in a
 *  value would start new groups, e.g. extra entities or an early `0 EOF`. */
function dxfText(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, ' ')
}

/** Words the DXF text uses: the room's names of the edges, and the note for a grain set along the
 *  thickness. English when the caller gives none. */
export interface DxfWords {
  edge: (name: EdgeName) => string
  grainThickness: string
  /** The note for a grain direction the structural check relies on (utils/cuttingDims grainRequired); English without */
  grainRequired?: string
  /** A cutout that is cut back or not built (geometry cutoutWarnings), as one line */
  cutoutWarning?: (w: { n: number; problem: CutoutProblem; other?: number }) => string
  /** What a cutout of a part is for ("für Steckdose", utils/roomText cutoutPurposeText, spec 07); without it the
   *  cutout's own purpose is written as it is */
  cutoutPurpose?: (c: BoardCutout, board: Board) => string | undefined
  /** A part's name as the DXF says it: in the document's language, with its tag where it has none there (spec 13,
   *  utils/dxfDocument); without it, as the file holds it */
  partName?: (board: Board) => string
}
const ENGLISH: DxfWords = {
  edge: (name) => name,
  grainThickness: 'grain along the thickness?',
  grainRequired: 'grain direction required (statics)',
  cutoutWarning: (w) => `cut-out ${w.n}: ${w.problem === 'beyond' ? 'cut back at the edge' : w.problem === 'web' ? 'thin web to the edge' : 'not built'}`
}

/** What the workshop needs on each part besides its outline (spec 05, 08): its drillings from the one list
 *  (utils/drillings collectDrillings), the steps its joints ask for (utils/machining jointMachining; its own steps
 *  are on the part), and lines of text under it: its machining and drillings in words, in the UI language. */
export interface DxfWorkshop {
  drillings?: Map<string, Drilling[]>
  fromJoints?: JointMachining
  lines?: Map<string, string[]>
}

/** What exportDxf reads besides the parts, their labels and the words. */
export interface DxfOptions {
  /** The project's own materials, to tell a required grain direction of their parts (built-in ones are known without) */
  customMaterials?: Material[]
  /** Drillings, the machining the joints ask for, and the lines of text below each part (spec 05, 08) */
  workshop?: DxfWorkshop
  /** The document's head lines (spec 13: the language of its texts and what it marked, what "†" means), asked for once
   *  every part is written: as comments (group 999) at the top and as text above the parts. None: nothing is added. */
  head?: () => string[]
}

/** The layers of the DXF with their ACI colours (7 white/black, 4 cyan, 2 yellow, 1 red, 3 green, 5 blue, 6 magenta, 30 orange).
 *  The table lists exactly these, and its count is their number. */
export const DXF_LAYERS: readonly (readonly [string, number])[] = [
  ['OUTLINE', 7], ['CUTOUT', 3], ['EDGEBAND', 4], ['GRAIN', 2], ['GRAIN_REQUIRED', 1], ['TEXT', 1],
  ['DRILL_FACE', 5], ['DRILL_REVERSE', 5], ['DRILL_EDGE', 5], ['DRILL', 5],
  ['MACHINING_FACE', 6], ['MACHINING_REVERSE', 6], ['MITER', 30]
]

/**
 * Generates a DXF file (R12/AC1009) with proper machining layers.
 *
 * Layers:
 *   OUTLINE   – board outer profile (router/saw cut line): one closed polyline per part, with its
 *               notches (Ausklinkungen) cut into it, the way the part is cut
 *   CUTOUT    – through-thickness openings inside the outline, e.g. cooktop/sink (cut line)
 *   EDGEBAND  – edges with edge banding (cyan, informational)
 *   GRAIN     – grain direction indicator (not cut)
 *   GRAIN_REQUIRED – the same, for a direction the structural check relies on: cut it so (not cut)
 *   TEXT      – part labels, in a cutout what it is for, the numbers of drillings and machining steps,
 *               and below each part its machining and drillings in words (not cut)
 *   DRILL_FACE    – drillings into the face the DXF shows (circles, their diameter)
 *   DRILL_REVERSE – drillings from the other face, seen through it
 *   DRILL_EDGE    – drillings into an edge: the bore seen through the face, from the edge inward as deep as it goes
 *   DRILL         – drillings whose face is not known (the drilling list says so)
 *   MACHINING_FACE / MACHINING_REVERSE – grooves and rebates (their outline), chamfers and rounds (the line where
 *               they start on the face), on the face shown / on the other face
 *   MITER     – the cut line of a miter: across the face from the long to the short point, or where a miter
 *               through the thickness meets the face; and where an end sawn at an angle across the thickness
 *               (Board.endCuts) meets a face with its short point — across the width such a cut is in the OUTLINE
 *
 * Each part lies as the shop drawing shows it (utils/faceDrawing): a standing part upright, a
 * lying one from above with the wall side on top. Parts are laid out in a row separated by a
 * 50 mm gap. Parts that are not sawn (appliances, bought parts: utils/cuttingDims isSawn) are left
 * out. The text gives label, name, length × width × thickness (as the cut list) and the banded
 * edges by their names in the room.
 * `labels`: the part labels ("Regal 2", utils/partLabel) by board id, put in front of the names.
 * `words`: the language of the edge names (English without).
 * `options`: the project's own materials, to tell a required grain direction of their parts (built-in ones are
 * known without), and the workshop's drillings and machining (DxfOptions).
 */
export function exportDxf(boards: Board[], labels?: Map<string, string>, words: DxfWords = ENGLISH, options: DxfOptions = {}): string {
  const { customMaterials, workshop = {} } = options
  const lines: string[] = []

  // ── HEADER ──────────────────────────────────────────────────────────────
  lines.push(
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER',
    '1', 'AC1009',
    '0', 'ENDSEC'
  )

  // ── TABLES (layer definitions) ──────────────────────────────────────────
  lines.push('0', 'SECTION', '2', 'TABLES')
  lines.push('0', 'TABLE', '2', 'LAYER', '70', String(DXF_LAYERS.length))

  const layerDef = (name: string, color: number) => [
    '0', 'LAYER',
    '2', name,
    '70', '0',
    '62', String(color),
    '6', 'CONTINUOUS'
  ]
  for (const [name, color] of DXF_LAYERS) lines.push(...layerDef(name, color))
  lines.push('0', 'ENDTAB')
  lines.push('0', 'ENDSEC')

  // ── ENTITIES ────────────────────────────────────────────────────────────
  lines.push('0', 'SECTION', '2', 'ENTITIES')

  const GAP = 50
  let offsetX = 0
  // the height of the tallest part: the head lines stand above it
  let top = 0
  const polyline = (layer: string, pts: [number, number][]): void => {
    lines.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1')
    for (const [px, py] of pts) {
      lines.push('0', 'VERTEX', '8', layer)
      lines.push('10', px.toFixed(3), '20', py.toFixed(3), '30', '0.0')
    }
    lines.push('0', 'SEQEND')
  }
  const line = (layer: string, [x1, y1]: [number, number], [x2, y2]: [number, number]): void => {
    lines.push('0', 'LINE', '8', layer)
    lines.push('10', x1.toFixed(3), '20', y1.toFixed(3), '30', '0.0')
    lines.push('11', x2.toFixed(3), '21', y2.toFixed(3), '31', '0.0')
  }

  for (const raw of boards.filter(isSawn)) {
    // a board from a script may come without a rotation: unrotated
    const board = raw.rotation ? raw : { ...raw, rotation: { x: 0, y: 0, z: 0 } }
    const face = boardFace(board)
    const drawing = faceDrawing(board)
    const W = drawing.width
    const H = drawing.height
    const x0 = offsetX
    // a point on the face (u, v) in the DXF: as the drawing lays it, y up (the drawing's y runs down)
    const at = (pu: number, pv: number): [number, number] => {
      const r = drawing.rect(pu, pv, 0, 0)
      return [x0 + r.x, H - r.y]
    }
    const cuts = clampCutouts(board)
    // notches and the holes joined to them in the outline; holes joined along an edge as one contour (decision 0132)
    const layout = cutoutLayout(board)

    // ── Outline (OUTLINE layer): one closed loop, the notches cut into it ──
    // as sawn: with a band thickness each banded edge lies that much inside the finished face (cutFace);
    // holes keep their place, so they move by the band relative to the sawn edge, as they must
    const cut = cutFace(board)
    const { u0, v0 } = cut.inset
    const sawnNotches = layout.outline.flatMap((c) => {
      const x = Math.max(0, c.x - u0), z = Math.max(0, c.z - v0)
      const w = Math.min(cut.u, c.x + c.width - u0) - x, d = Math.min(cut.v, c.z + c.depth - v0) - z
      return w > 0 && d > 0 ? [{ ...c, x, z, width: w, depth: d }] : []
    })
    // ends sawn at an angle across the width (decision 0379) cut the outline too: the saw line, from long to short point
    const endCuts = faceCuts(board)
    const sawn = notchedOutline(cut.u, cut.v, sawnNotches).map(([pu, pv]): [number, number] => [pu + u0, pv + v0])
    const onFace: [number, number][] = sawn.length >= 3 ? sawn : [[u0, v0], [u0 + cut.u, v0], [u0 + cut.u, v0 + cut.v], [u0, v0 + cut.v]]
    const outline: [number, number][] = (endCuts.halfPlanes.length ? clipOutline(onFace, endCuts.halfPlanes) : onFace).map(([pu, pv]) => at(pu, pv))
    // counter-clockwise, as CAM programs expect an outer contour (the drawing may mirror the face)
    const area = outline.reduce((s, [ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length]; return s + ax * by - bx * ay }, 0)
    polyline('OUTLINE', area < 0 ? [...outline].reverse() : outline)

    // ── Holes inside the outline (CUTOUT layer) ───────────────────────────
    for (const c of layout.circles) {
      const r = c.width / 2
      const [cx, cy] = at(c.x + r, c.z + r)
      lines.push('0', 'CIRCLE', '8', 'CUTOUT', '10', cx.toFixed(3), '20', cy.toFixed(3), '30', '0.0', '40', r.toFixed(3))
    }
    for (const { cuts: group, loop } of layout.holes) {
      if (group.length === 1) {
        const s = cutoutOnSheet(drawing, group[0])
        polyline('CUTOUT', [[x0 + s.x, H - s.y - s.h], [x0 + s.x + s.w, H - s.y - s.h], [x0 + s.x + s.w, H - s.y], [x0 + s.x, H - s.y]])
        continue
      }
      // holes joined along an edge: one stepped contour, counter-clockwise as the single holes
      const pts = loop.map(([pu, pv]) => at(pu, pv))
      const a = pts.reduce((s, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; return s + ax * by - bx * ay }, 0)
      polyline('CUTOUT', a < 0 ? [...pts].reverse() : pts)
    }

    // ── What a cutout is for (TEXT layer, no cut; spec 07): written into it ──
    for (const c of cuts) {
      // text-ok: without the document's words (a caller that names no language), the purpose as written
      const purpose = words.cutoutPurpose ? words.cutoutPurpose(c, board) : c.purpose
      if (!purpose) continue
      const s = cutoutOnSheet(drawing, c)
      lines.push('0', 'TEXT', '8', 'TEXT')
      lines.push('10', (x0 + s.x + 2).toFixed(3), '20', (H - s.y - s.h / 2).toFixed(3), '30', '0.0')
      lines.push('40', '5')
      lines.push('1', dxfText(purpose))
    }

    // ── Edge banding marks (EDGEBAND layer) ───────────────────────────────
    const banded = bandedEdges(board)
    for (const { key } of banded) {
      const [pu, pv, du, dv] = edgeSegment(board, key)
      line('EDGEBAND', at(pu, pv), at(pu + du, pv + dv))
    }

    // ── Grain direction arrow (GRAIN layer) ───────────────────────────────
    // a direction the structural check relies on goes on a layer of its own, and the text says it (utils/grainUse)
    const dims = cuttingDims(board, getMaterialById(board.materialId, customMaterials))
    const grainLayer = dims.grainRequired ? 'GRAIN_REQUIRED' : 'GRAIN'
    const grainSheet = board.grainDirection === face.uAxis ? drawing.sheetAxis.u : board.grainDirection === face.vAxis ? drawing.sheetAxis.v : null
    if (grainSheet) {
      const cx = x0 + W / 2, cy = H / 2, len = Math.min(W, H) * 0.3
      if (grainSheet === 'x') line(grainLayer, [cx - len, cy], [cx + len, cy])
      else line(grainLayer, [cx, cy - len], [cx, cy + len])
    }

    // ── Drillings (DRILL_* layers), from the one list ────────────────────
    const text = (x: number, y: number, h: number, s: string): void => {
      lines.push('0', 'TEXT', '8', 'TEXT', '10', x.toFixed(3), '20', y.toFixed(3), '30', '0.0', '40', String(h), '1', dxfText(s))
    }
    for (const d of workshop.drillings?.get(board.id) ?? []) {
      const r = d.diameter / 2
      const cx = x0 + d.x, cy = d.y
      if ('edge' in d.into) {
        // the bore seen through the face: as wide as its diameter, from the edge inward as deep as it goes
        const len = d.depth ?? 0
        const side = d.into.side
        const [ix, iy] = side === 'left' ? [1, 0] : side === 'right' ? [-1, 0] : side === 'top' ? [0, -1] : [0, 1]
        const [px, py] = [-iy, ix]
        polyline('DRILL_EDGE', [
          [cx + px * r, cy + py * r], [cx + px * r + ix * len, cy + py * r + iy * len],
          [cx - px * r + ix * len, cy - py * r + iy * len], [cx - px * r, cy - py * r]
        ])
      } else {
        const layer = d.into.face === null ? 'DRILL' : d.shown ? 'DRILL_FACE' : 'DRILL_REVERSE'
        lines.push('0', 'CIRCLE', '8', layer, '10', cx.toFixed(3), '20', cy.toFixed(3), '30', '0.0', '40', r.toFixed(3))
      }
      text(cx + r + 1, cy + r + 1, 3, String(d.n))
    }

    // ── Machining steps and miters (MACHINING_*, MITER layers) ────────────
    const shown = shownFace(board)
    for (const st of partMachining(board, workshop.fromJoints)) {
      if (!isBuilt(st)) continue
      const layer = st.step.face === shown ? 'MACHINING_FACE' : 'MACHINING_REVERSE'
      if (st.step.kind === 'groove' || st.step.kind === 'rebate') {
        polyline(layer, [at(st.u0, st.v0), at(st.u1, st.v0), at(st.u1, st.v1), at(st.u0, st.v1)])
      } else {
        // a chamfer or round: the line on the face where it starts, its size in from the edge
        const atMax = st.step.edge === 'e2' || st.step.edge === 'e4'
        const inner = st.along === 'u' ? (atMax ? st.v0 : st.v1) : (atMax ? st.u0 : st.u1)
        line(layer, st.along === 'u' ? at(st.u0, inner) : at(inner, st.v0), st.along === 'u' ? at(st.u1, inner) : at(inner, st.v1))
      }
      const [tx, ty] = at((st.u0 + st.u1) / 2, (st.v0 + st.v1) / 2)
      text(tx + 1, ty + 1, 3, `M${st.n}`)
    }
    for (const m of workshop.fromJoints?.miters.get(board.id) ?? []) {
      const L = m.lengthAxis === 'u' ? face.u : face.v
      const C = m.lengthAxis === 'u' ? face.v : face.u
      // a length from the far end, on the face
      const pos = (p: number): number => (m.atMax ? p : L - p)
      const point = (along: number, across: number): [number, number] => (m.lengthAxis === 'u' ? at(along, across) : at(across, along))
      if (m.across === 'face') {
        const out = m.outsideAtMax ? C : 0, inn = m.outsideAtMax ? 0 : C
        line('MITER', point(pos(m.longPoint), out), point(pos(m.shortPoint), inn))
      } else {
        line('MITER', point(pos(m.shortPoint), 0), point(pos(m.shortPoint), C))
      }
    }

    // an end cut across the thickness: where it meets a face with its short point (the outline is the long point)
    for (const l of endCuts.lines) line('MITER', at(l.u0, l.v0), at(l.u1, l.v1))

    // ── Part label (TEXT layer, no cut) ───────────────────────────────────
    lines.push('0', 'TEXT', '8', 'TEXT')
    lines.push('10', (x0 + 4).toFixed(3), '20', '4.000', '30', '0.0')
    lines.push('40', '8')
    const label = labels?.get(board.id) // part-name-ok: the label goes in front of the name below
    const edges = banded.map((e) => `${e.key.toUpperCase()} ${words.edge(e.room)}`).join(', ')
    const grainNote = dims.grain === 'thickness' ? `  ${words.grainThickness}` : dims.grainRequired ? `  ${words.grainRequired ?? ENGLISH.grainRequired}` : ''
    // text-ok: without the document's words (no language named), the name as written; part-name-ok: the label stands in front of it
    const name = words.partName ? words.partName(board) : board.name
    lines.push('1', dxfText(`${label ? `${label}  ` : ''}${name}  ${dims.length}x${dims.width}x${dims.thickness}mm${edges ? `  ${edges}` : ''}${grainNote}`))
    // a cutout a resize cut back or left out: said below the part, not only left out of the outline
    const warnings = cutoutWarnings(board).map(words.cutoutWarning ?? ENGLISH.cutoutWarning!)
    if (warnings.length) {
      lines.push('0', 'TEXT', '8', 'TEXT')
      lines.push('10', (x0 + 4).toFixed(3), '20', '-12.000', '30', '0.0')
      lines.push('40', '8')
      lines.push('1', dxfText(warnings.join('; ')))
    }
    // its machining and drillings in words, one line each, below the part
    const extra = workshop.lines?.get(board.id) ?? []
    extra.forEach((l, i) => text(x0 + 4, -24 - i * 8, 5, l))

    top = Math.max(top, H)
    offsetX += W + GAP
  }

  // the document's head lines, once every part has said its texts: as text above the tallest part, and as comments
  const head = (options.head?.() ?? []).filter(Boolean)
  head.forEach((l, i) => {
    lines.push('0', 'TEXT', '8', 'TEXT', '10', '0.000', '20', (top + 20 + (head.length - 1 - i) * 12).toFixed(3), '30', '0.0', '40', '8', '1', dxfText(l))
  })

  lines.push('0', 'ENDSEC')
  lines.push('0', 'EOF')

  return [...head.flatMap((l) => ['999', dxfText(l)]), ...lines].join('\n')
}
