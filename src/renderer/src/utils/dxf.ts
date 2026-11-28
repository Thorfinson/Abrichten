import type { Board, BoardCutout, Material } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { clampCutouts, cutoutWarnings, isNotch, notchedOutline, type CutoutProblem } from './geometry'
import { boardFace } from './boardFace'
import { cutFace, cuttingDims, isSawn } from './cuttingDims'
import { bandedEdges, cutoutOnSheet, edgeSegment, faceDrawing } from './faceDrawing'
import type { EdgeName } from './cutoutPlace'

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
  /** What a cutout is for ("für Steckdose", utils/roomText cutoutPurposeText, spec 07); without it the
   *  cutout's own purpose is written as it is */
  cutoutPurpose?: (c: BoardCutout) => string | undefined
}
const ENGLISH: DxfWords = {
  edge: (name) => name,
  grainThickness: 'grain along the thickness?',
  grainRequired: 'grain direction required (statics)',
  cutoutWarning: (w) => `cut-out ${w.n}: ${w.problem === 'beyond' ? 'cut back at the edge' : w.problem === 'web' ? 'thin web to the edge' : 'not built'}`
}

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
 *   TEXT      – part labels, and in a cutout what it is for (not cut)
 *
 * Each part lies as the shop drawing shows it (utils/faceDrawing): a standing part upright, a
 * lying one from above with the wall side on top. Parts are laid out in a row separated by a
 * 50 mm gap. Parts that are not sawn (appliances, bought parts: utils/cuttingDims isSawn) are left
 * out. The text gives label, name, length × width × thickness (as the cut list) and the banded
 * edges by their names in the room.
 * `labels`: the part labels ("Regal 2", utils/partLabel) by board id, put in front of the names.
 * `words`: the language of the edge names (English without).
 * `customMaterials`: the project's own materials, to tell a required grain direction of their parts (built-in ones
 * are known without).
 */
export function exportDxf(boards: Board[], labels?: Map<string, string>, words: DxfWords = ENGLISH, customMaterials?: Material[]): string {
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
  lines.push('0', 'TABLE', '2', 'LAYER', '70', '6')

  const layerDef = (name: string, color: number) => [
    '0', 'LAYER',
    '2', name,
    '70', '0',
    '62', String(color),
    '6', 'CONTINUOUS'
  ]
  // ACI colors: 7=white/black, 4=cyan, 2=yellow, 1=red, 3=green
  lines.push(...layerDef('OUTLINE',  7))
  lines.push(...layerDef('CUTOUT',   3))
  lines.push(...layerDef('EDGEBAND', 4))
  lines.push(...layerDef('GRAIN',    2))
  lines.push(...layerDef('GRAIN_REQUIRED', 1))
  lines.push(...layerDef('TEXT',     1))
  lines.push('0', 'ENDTAB')
  lines.push('0', 'ENDSEC')

  // ── ENTITIES ────────────────────────────────────────────────────────────
  lines.push('0', 'SECTION', '2', 'ENTITIES')

  const GAP = 50
  let offsetX = 0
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

    // ── Outline (OUTLINE layer): one closed loop, the notches cut into it ──
    // as sawn: with a band thickness each banded edge lies that much inside the finished face (cutFace);
    // holes keep their place, so they move by the band relative to the sawn edge, as they must
    const cut = cutFace(board)
    const { u0, v0 } = cut.inset
    const sawnNotches = cuts.filter((c) => isNotch(board, c)).flatMap((c) => {
      const x = Math.max(0, c.x - u0), z = Math.max(0, c.z - v0)
      const w = Math.min(cut.u, c.x + c.width - u0) - x, d = Math.min(cut.v, c.z + c.depth - v0) - z
      return w > 0 && d > 0 ? [{ ...c, x, z, width: w, depth: d }] : []
    })
    const loop = notchedOutline(cut.u, cut.v, sawnNotches).map(([pu, pv]) => at(pu + u0, pv + v0))
    const outline: [number, number][] = loop.length >= 3 ? loop : [at(u0, v0), at(u0 + cut.u, v0), at(u0 + cut.u, v0 + cut.v), at(u0, v0 + cut.v)]
    // counter-clockwise, as CAM programs expect an outer contour (the drawing may mirror the face)
    const area = outline.reduce((s, [ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length]; return s + ax * by - bx * ay }, 0)
    polyline('OUTLINE', area < 0 ? [...outline].reverse() : outline)

    // ── Holes inside the outline (CUTOUT layer) ───────────────────────────
    for (const c of cuts) {
      if (c.shape === 'circle') {
        const r = c.width / 2
        const [cx, cy] = at(c.x + r, c.z + r)
        lines.push('0', 'CIRCLE', '8', 'CUTOUT', '10', cx.toFixed(3), '20', cy.toFixed(3), '30', '0.0', '40', r.toFixed(3))
        continue
      }
      if (isNotch(board, c)) continue   // part of the outline
      const s = cutoutOnSheet(drawing, c)
      polyline('CUTOUT', [[x0 + s.x, H - s.y - s.h], [x0 + s.x + s.w, H - s.y - s.h], [x0 + s.x + s.w, H - s.y], [x0 + s.x, H - s.y]])
    }

    // ── What a cutout is for (TEXT layer, no cut; spec 07): written into it ──
    for (const c of cuts) {
      const purpose = words.cutoutPurpose ? words.cutoutPurpose(c) : c.purpose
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

    // ── Part label (TEXT layer, no cut) ───────────────────────────────────
    lines.push('0', 'TEXT', '8', 'TEXT')
    lines.push('10', (x0 + 4).toFixed(3), '20', '4.000', '30', '0.0')
    lines.push('40', '8')
    const label = labels?.get(board.id) // part-name-ok: the label goes in front of the name below
    const edges = banded.map((e) => `${e.key.toUpperCase()} ${words.edge(e.room)}`).join(', ')
    const grainNote = dims.grain === 'thickness' ? `  ${words.grainThickness}` : dims.grainRequired ? `  ${words.grainRequired ?? ENGLISH.grainRequired}` : ''
    // part-name-ok: the label stands in front of the name
    lines.push('1', dxfText(`${label ? `${label}  ` : ''}${board.name}  ${dims.length}x${dims.width}x${dims.thickness}mm${edges ? `  ${edges}` : ''}${grainNote}`))
    // a cutout a resize cut back or left out: said below the part, not only left out of the outline
    const warnings = cutoutWarnings(board).map(words.cutoutWarning ?? ENGLISH.cutoutWarning!)
    if (warnings.length) {
      lines.push('0', 'TEXT', '8', 'TEXT')
      lines.push('10', (x0 + 4).toFixed(3), '20', '-12.000', '30', '0.0')
      lines.push('40', '8')
      lines.push('1', dxfText(warnings.join('; ')))
    }

    offsetX += W + GAP
  }

  lines.push('0', 'ENDSEC')
  lines.push('0', 'EOF')

  return lines.join('\n')
}
