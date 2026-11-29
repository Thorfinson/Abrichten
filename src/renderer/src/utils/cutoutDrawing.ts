import type { Board, BoardCutout } from '../types/furniture'
import { boardFace } from './boardFace'
import { cutoutLayout, faceCutout, notchedOutline } from './geometry'
import { faceDrawing } from './faceDrawing'
import { placementOf, storedPlacement, type EdgePlacement } from './cutoutPlace'

/**
 * The part drawing as the cutout editor shows it (decision 0158): the outline with its notches, the holes and the round
 * holes, from the same rules the DXF cuts them by (utils/geometry cutoutLayout, notchedOutline), laid on the sheet as
 * the shop drawing lays the part (utils/faceDrawing). And the way back from the sheet: a drag on the sheet moves a
 * cutout on the face, and the cutout keeps the edges it is measured from (its reference edges), so the distances shown
 * are what is stored.
 */

export interface SheetShape { points: [number, number][] }

/** A point of the face (u, v) on the sheet (mm, x right, y down) */
function onSheet(board: Board, u: number, v: number): [number, number] {
  const r = faceDrawing(board).rect(u, v, 0, 0)
  return [r.x, r.y]
}

/** The outline (with notches) and the holes as polygons on the sheet, the round holes as circles: what the DXF cuts */
export function drawingShapes(board: Board): { outline: SheetShape; holes: SheetShape[]; circles: { cx: number; cy: number; r: number; id: string }[] } {
  const f = boardFace(board)
  const layout = cutoutLayout(board)
  const loop = layout.outline.length ? notchedOutline(f.u, f.v, layout.outline) : [[0, 0], [f.u, 0], [f.u, f.v], [0, f.v]] as [number, number][]
  return {
    outline: { points: loop.map(([u, v]) => onSheet(board, u, v)) },
    holes: layout.holes.map((h) => ({ points: h.loop.map(([u, v]) => onSheet(board, u, v)) })),
    circles: layout.circles.map((c) => { const [cx, cy] = onSheet(board, c.x + c.width / 2, c.z + c.width / 2); return { cx, cy, r: c.width / 2, id: c.id } })
  }
}

/** A movement on the sheet (dx right, dy down, mm) as a movement on the face (du, dv) */
export function sheetToFace(board: Board, dx: number, dy: number): { du: number; dv: number } {
  const d = faceDrawing(board)
  const o = d.rect(0, 0, 0, 0), pu = d.rect(1, 0, 0, 0), pv = d.rect(0, 1, 0, 0)
  const ux = pu.x - o.x, uy = pu.y - o.y, vx = pv.x - o.x, vy = pv.y - o.y
  // the face axes lie along the sheet axes (one of each pair is 0)
  const du = ux !== 0 ? dx / ux : uy !== 0 ? dy / uy : 0
  const dv = vx !== 0 ? dx / vx : vy !== 0 ? dy / vy : 0
  return { du, dv }
}

const round1 = (v: number): number => Math.round(v * 10) / 10

/**
 * The cutout moved by (du, dv) on the face, to whole tenths of a mm, kept on the face (it may reach an edge: a notch), and
 * stored from its reference edges as before: the fields `updateCutout` takes.
 */
export function movedCutout(board: Board, raw: BoardCutout, du: number, dv: number): Pick<BoardCutout, 'x' | 'z' | 'uFrom' | 'vFrom'> {
  const f = boardFace(board)
  const c = faceCutout(board, raw)
  const x = round1(Math.min(Math.max(0, c.x + du), f.u - c.width))
  const z = round1(Math.min(Math.max(0, c.z + dv), f.v - c.depth))
  return storedPlacement(c, placementOf(board, { ...c, x, z }))
}

/** The cutout placed at distances from its reference edges (a round hole: to its centre): the fields `updateCutout` takes */
export function placedCutout(raw: Pick<BoardCutout, 'shape' | 'width'>, p: EdgePlacement): Pick<BoardCutout, 'x' | 'z' | 'uFrom' | 'vFrom'> {
  return storedPlacement(raw, p)
}
