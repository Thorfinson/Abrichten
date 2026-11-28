import type { ViewMode } from '../types/measurement'

/** An axis-aligned box in world mm (utils/collision board3DAABB gives a board's). */
export interface Box3 {
  minX: number; maxX: number
  minY: number; maxY: number
  minZ: number; maxZ: number
}

/**
 * The two lengths a view's dimension lines measure: the box's extent along the view's horizontal and
 * vertical axis (front: x and y, side: z and y, top: x and z, 3D: x and y). The number is always the
 * length of the line it stands at. For a part turned in 90° steps that is its size on that axis (a 500 mm
 * wide side panel turned 90° gets 18 mm across); turned by another angle it is the size of its box.
 * Before, a board's line carried its own width or height whatever the rotation.
 */
export function viewLengths(box: Box3, view: ViewMode): { h: number; v: number } {
  const x = box.maxX - box.minX, y = box.maxY - box.minY, z = box.maxZ - box.minZ
  switch (view) {
    case 'side': return { h: z, v: y }
    case 'top': return { h: x, v: z }
    default: return { h: x, v: y }
  }
}
