import type { Board } from '../types/furniture'

export type BoardAxis = 'width' | 'height' | 'depth'

/** The three sizes, and the dimension the part says is its thickness (Board.thicknessAxis) if it says one */
type Dims = Pick<Board, 'width' | 'height' | 'depth'> & { thicknessAxis?: BoardAxis }

export interface BoardFace {
  /** The panel thickness: the dimension the part names, else the smallest */
  thicknessAxis: BoardAxis
  thickness: number
  /** First face axis; edge banding E1/E2 runs along it */
  uAxis: BoardAxis
  u: number
  /** Second face axis; edge banding E3/E4 runs along it */
  vAxis: BoardAxis
  v: number
}

const AXIS_ORDER: BoardAxis[] = ['width', 'height', 'depth']
// Equal smallest dimensions: prefer height (lying parts), then depth (backs, fronts)
const THICKNESS_PREFERENCE: BoardAxis[] = ['height', 'depth', 'width']

/**
 * The one rule for which dimension is the thickness: the one the part names (Board.thicknessAxis,
 * an apron 15 mm high from 18 mm sheet), else the smallest one (decision 0028, before 0001). The
 * face is the other two in fixed axis order width, height, depth — lying parts get width × depth,
 * side panels height × depth, backs and fronts width × height. A part that names no axis gets
 * exactly what it got before.
 */
export function boardFace(b: Dims): BoardFace {
  let thicknessAxis = THICKNESS_PREFERENCE[0]
  for (const axis of THICKNESS_PREFERENCE) if (b[axis] < b[thicknessAxis]) thicknessAxis = axis
  if (b.thicknessAxis && AXIS_ORDER.includes(b.thicknessAxis)) thicknessAxis = b.thicknessAxis
  const [uAxis, vAxis] = AXIS_ORDER.filter((axis) => axis !== thicknessAxis)
  return { thicknessAxis, thickness: b[thicknessAxis], uAxis, u: b[uAxis], vAxis, v: b[vAxis] }
}

/** Face area in m² (what is bought and cut). */
export function faceAreaSqm(b: Dims): number {
  const f = boardFace(b)
  return (f.u * f.v) / 1_000_000
}

/** Edge banding length in mm: E1/E2 along the first face axis, E3/E4 along the second. */
export function edgeBandingLengthMm(b: Dims & Pick<Board, 'edgeBanding'>): number {
  const eb = b.edgeBanding
  if (!eb) return 0
  const f = boardFace(b)
  return (eb.e1 ? f.u : 0) + (eb.e2 ? f.u : 0) + (eb.e3 ? f.v : 0) + (eb.e4 ? f.v : 0)
}
