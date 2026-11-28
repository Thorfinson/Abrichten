import type { Board, Material } from '../types/furniture'
import { grainDependent, missingValues } from '../data/materials'
import { boardFace } from './boardFace'

/**
 * How the structural check uses a part's grain direction (decisions 0060–0062):
 *  none       it computes the part the same in every direction: its material has one value for both (or is not known,
 *             or lacks a value the check needs, so it is not computed at all)
 *  required   it computes the part with its grain direction: turned by 90° the part has other numbers. The cut list and
 *             the DXF mark the direction as required, and nesting never turns the part, whatever "allow rotation" says
 *  missing    its material differs along and across the grain, and the part has no direction: the check computes it
 *             both ways and rates it only where both agree (services/static-sim solveMember)
 *  thickness  the direction lies along the part's thickness, where it means nothing: as missing, and the outputs say so
 * The thickness here is the one the statics bends the part about: its smallest size (services/static-sim buildMember),
 * not the sheet thickness a part may name for the workshop (Board.thicknessAxis).
 * Derived each time from the part and its material, never stored on the part (decision 0062).
 */
export type GrainUse = 'none' | 'required' | 'missing' | 'thickness'

export function grainUse(b: Pick<Board, 'width' | 'height' | 'depth' | 'grainDirection'>, material: Material | undefined): GrainUse {
  if (!material || missingValues(material).length > 0 || !grainDependent(material)) return 'none'
  if (!b.grainDirection) return 'missing'
  return b.grainDirection === boardFace({ width: b.width, height: b.height, depth: b.depth }).thicknessAxis ? 'thickness' : 'required'
}
