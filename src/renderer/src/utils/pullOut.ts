import type { Board } from '../types/furniture'
import { dimDirection } from './projection'

/**
 * The way a drawer pulls out, one rule for the statics (services/static-sim bindRunners) and the pulled-out check
 * (utils/drawerTravel drawerMotion).
 *
 * Decision 0302: toward the front the part that carries the runner states (Board.front, its own or its assembly's, as
 * utils/partFront withFronts hands it on) — a drawer in a run along a side wall pulls out toward the room whichever way
 * its parts were drawn. A part that states no front pulls out as decision 0051 has it: along its own depth axis (local
 * +z) toward the far end, turned with the part, which on an unturned box is +z, where the drawer generator puts the front.
 * Not known (null): a part with a front turned by other than 90° steps, or one without a front turned so that its depth
 * axis is not level and along x or z.
 */

/** The room axes a drawer may run along */
export type TravelAxis = '+x' | '-x' | '+z' | '-z'

const unit = (v: number): boolean => v === 0 || Math.abs(v) === 1

/** Where this part pulls out, as a room axis; null when it cannot be told */
export function pullOutAxis(board: Pick<Board, 'rotation' | 'front'>): TravelAxis | null {
  const along = (dim: 'width' | 'height' | 'depth'): { x: number; y: number; z: number } => dimDirection(board as Board, dim)
  // toward its front, unless it is turned by other than 90° steps: then there is no level axis to run along
  if (board.front) return (['width', 'height', 'depth'] as const).every((dim) => { const d = along(dim); return unit(d.x) && unit(d.y) && unit(d.z) }) ? board.front : null
  // along its own depth axis, where that is level and along x or z
  const d = along('depth')
  if (d.y !== 0) return null
  return d.x === 1 ? '+x' : d.x === -1 ? '-x' : d.z === 1 ? '+z' : d.z === -1 ? '-z' : null
}
