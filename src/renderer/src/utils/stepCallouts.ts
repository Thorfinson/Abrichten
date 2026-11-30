import type { Board } from '../types/furniture'
import { board3DAABB } from './collision'

/*
 * The numbers on the parts of the shown step in the step view (components/views3d/StepPicture3D.tsx, decision 0350):
 * each part of the step carries its part label — the one the cutting list and the printed instruction call it by
 * (utils/partLabel) — as a small callout with a short leader. Which parts carry one, in which order they take their
 * places, and where a leader starts: the rules, without a window, so they can be tested.
 */

export type Point = [number, number, number]
export interface ScreenPoint { x: number; y: number }
export interface ScreenSize { width: number; height: number }

/** Up to this many parts of a step all carry their number. A step of more parts shows a number only where it is asked
 *  for — on the part under the pointer and on the selected parts — and never more than this many at once. */
export const CALLOUTS_MAX = 12

/**
 * The parts of the shown step that carry a callout, in the order in which they take their places (the first has the
 * right of way, components/layout/layoutRules placeLabels): the part under the pointer, the selected parts, then the
 * others in the step's order. A step of more than `max` parts shows only the first two kinds, at most `max` of them:
 * the band says how many parts the step has.
 */
export function calloutIds(stepIds: readonly string[], selected: ReadonlySet<string>, pointed: string | null, max = CALLOUTS_MAX): string[] {
  const first = stepIds.filter((id) => id === pointed)
  const chosen = stepIds.filter((id) => id !== pointed && selected.has(id))
  if (stepIds.length > max) return [...first, ...chosen].slice(0, max)
  return [...first, ...chosen, ...stepIds.filter((id) => id !== pointed && !selected.has(id))]
}

/** Where a part's callout points: the middle of the part as it stands in the room (of the box around it) */
export function partMiddle(board: Board): Point {
  const b = board3DAABB(board)
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2]
}

/**
 * Where a leader leaves its label (px): the point of the label's box nearest to what the label points at, so the
 * leader is as short as it can be wherever the label had to move to. Inside the box (the label lies on its point)
 * there is no leader: null.
 */
export function leaderStart(centre: ScreenPoint, size: ScreenSize, to: ScreenPoint): ScreenPoint | null {
  const x0 = centre.x - size.width / 2, x1 = centre.x + size.width / 2
  const y0 = centre.y - size.height / 2, y1 = centre.y + size.height / 2
  if (to.x >= x0 && to.x <= x1 && to.y >= y0 && to.y <= y1) return null
  return { x: Math.min(x1, Math.max(x0, to.x)), y: Math.min(y1, Math.max(y0, to.y)) }
}
