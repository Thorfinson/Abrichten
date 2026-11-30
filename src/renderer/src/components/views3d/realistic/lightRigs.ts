import type { LightSetting } from '../../../utils/viewLook'
import type { AABB3D } from '../../../utils/collision'

/**
 * What each light setting of the realistic look means in numbers (spec 12, part 3; decision 0372): light from all
 * round — a sky above, a paler horizon, the floor's bounce from below — and one main light that casts the shadows.
 * The surrounding light is made in code (environment.ts), no picture of a sky is loaded.
 *
 * Directions are in the room's axes: x from left to right, y up, z from the back wall to the front. "From the left"
 * is a window in the left wall, a little in front of the piece.
 */
export interface LightRig {
  /** From the piece towards the main light */
  from: readonly [number, number, number]
  sun: { color: string; intensity: number }
  /** The light from all round: above, at the horizon, from below; and how strongly it lights */
  sky: { zenith: string; horizon: string; ground: string; intensity: number }
  /** How wide the soft edge of a shadow is on what it falls on, mm (as far as the shadow picture's detail allows) */
  shadowSoftnessMm: number
  /** What is seen where there is neither part nor room */
  background: string
  /** The plain floor under a piece without a room, and the walls and floor of a room that name no colour */
  floor: string
  wall: string
  exposure: number
}

const DAY = {
  sun: { color: '#fff6e8', intensity: 2.4 },
  sky: { zenith: '#c4d6ee', horizon: '#f4f2ec', ground: '#b0a89c', intensity: 1.1 },
  shadowSoftnessMm: 7,
  background: '#e3e5e7',
  floor: '#a69c8d',
  wall: '#ece8e0',
  exposure: 0.92
} as const

export const LIGHT_RIGS: Readonly<Record<LightSetting, LightRig>> = Object.freeze({
  dayLeft: { ...DAY, from: [-0.8, 0.95, 0.6] },
  dayRight: { ...DAY, from: [0.8, 0.95, 0.6] },
  dayFront: { ...DAY, from: [0.18, 0.9, 1], sun: { color: '#fff6e8', intensity: 2.1 } },
  // a low, warm sun; what it does not reach is lit by a cooler sky, so a colour stays its own in the shade
  evening: {
    from: [-0.95, 0.36, 0.55],
    sun: { color: '#ffcf9e', intensity: 1.9 },
    sky: { zenith: '#96a0be', horizon: '#eccdb0', ground: '#a0958c', intensity: 0.95 },
    shadowSoftnessMm: 12,
    background: '#a9a5ad',
    floor: '#a69c8d',
    wall: '#ece8e0',
    exposure: 0.9
  }
})

/** The smallest scene the light is set up for, mm (a single small part) */
export const MIN_RADIUS_MM = 400

/** How far the parts reach from their middle, mm: half the diagonal of where they lie; without a part 1 m */
export function sceneRadius(extent: AABB3D | null): number {
  if (!extent) return 1000
  return Math.max(MIN_RADIUS_MM, Math.hypot(extent.maxX - extent.minX, extent.maxY - extent.minY, extent.maxZ - extent.minZ) / 2)
}

/** The haze the plain floor ends in, in radii of the scene: where it starts and where nothing shows through it; and how
 *  far the plain floor reaches (beyond the haze, so its edge is never seen) */
export const HAZE_RADII = { from: 9, to: 34 } as const
export const PLAIN_FLOOR_RADII = 90
