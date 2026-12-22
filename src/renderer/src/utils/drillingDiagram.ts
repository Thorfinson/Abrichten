import type { Board } from '../types/furniture'
import type { Drilling } from './drillings'
import { faceDrawing } from './faceDrawing'

/** Colours of the drilling sources, shared by the drilling diagram, its legend and the shop drawing. */
export const SOURCE_COLOR = { rowLeft: '#60a5fa', rowRight: '#f59e0b', hardware: '#10b981', joint: '#a855f7' } as const
export const drillingColor = (d: Drilling): string =>
  d.source.kind === 'row' ? (d.source.side === 'left' ? SOURCE_COLOR.rowLeft : SOURCE_COLOR.rowRight) : SOURCE_COLOR[d.source.kind]

/** A drilling on the drawing of its part (px, y down from the top-left corner of the part): a circle, dashed
 *  when it is drilled from the face the drawing does not show; for a drilling into an edge a stroke from the
 *  outline inward, as long as it is deep. */
export interface DiagramMark {
  d: Drilling
  cx: number
  cy: number
  r: number
  dashed: boolean
  stroke?: { x2: number; y2: number }
  /** The number beside it: its own, or of all holes drawn at this place, "9, 10" on the first of them and '' on the others */
  label: string
}

/** The marks of a part's drillings at `scale` px per mm (one rule for the drilling panel and the shop drawing). */
export function drillingMarks(board: Board, drillings: Drilling[], scale: number, minR = 1.5): DiagramMark[] {
  const H = faceDrawing(board).height
  // holes into an edge one above the other through the thickness, or into both faces, lie at one place of the drawing
  const at = new Map<string, number[]>()
  for (const d of drillings) at.set(`${d.x}|${d.y}`, [...(at.get(`${d.x}|${d.y}`) ?? []), d.n])
  return drillings.map((d) => {
    const here = at.get(`${d.x}|${d.y}`)!
    const label = here[0] === d.n ? here.join(', ') : ''
    const cx = d.x * scale, cy = (H - d.y) * scale
    const r = Math.max(minR, (d.diameter * scale) / 2)
    if ('edge' in d.into) {
      const len = Math.max(3, (d.depth ?? 0) * scale)
      const dir = d.into.side === 'left' ? [1, 0] : d.into.side === 'right' ? [-1, 0] : d.into.side === 'top' ? [0, 1] : [0, -1]
      return { d, cx, cy, label, r: Math.max(minR, r / 2), dashed: false, stroke: { x2: cx + dir[0] * len, y2: cy + dir[1] * len } }
    }
    return { d, cx, cy, label, r, dashed: d.shown === false }
  })
}
