import { create } from 'zustand'

/**
 * What the realistic look says about itself while it is shown: how fully it is drawn, which materials have no look,
 * what of the room it leaves out. The scene (inside the canvas) writes it, the strip over the canvas reads it
 * (RealisticControls.tsx). And the one call the strip makes into the scene: a picture of the current camera.
 */
export interface NoLookEntry { id: string; name?: string; nameEn?: string }

export interface RealisticStatus {
  /** The first frame is drawn */
  ready: boolean
  /** The quality tier (quality.ts QUALITY_TIERS); 0 is the full look */
  tier: number
  /** The materials of the parts drawn that have no look: grey, and named */
  noLook: NoLookEntry[]
  /** Room elements with an open value, which the look does not draw */
  roomNotDrawn: number
}

export const useRealisticStatus = create<RealisticStatus>(() => ({ ready: false, tier: 0, noLook: [], roomNotDrawn: 0 }))

/** A picture of the scene as the camera sees it now, in full quality: RGBA, sRGB, the top row first */
export type Snapshot = (width: number, height: number) => Uint8ClampedArray

export const scene: { snapshot: Snapshot | null; frames: number; lower: ((tier: number) => void) | null } = { snapshot: null, frames: 0, lower: null }

/** The tier found on this machine: the look starts there when it is chosen again */
export const remembered = { tier: 0 }

declare global { interface Window { __realistic?: unknown } }
if (typeof window !== 'undefined') {
  // for the end-to-end tests, as window.__r3f is: what is drawn, never how fast
  window.__realistic = {
    status: () => useRealisticStatus.getState(), frames: () => scene.frames,
    snapshot: (w: number, h: number) => scene.snapshot?.(w, h) ?? null,
    // as a slow machine would: draw at this tier or lower (the tier never rises)
    lower: (tier: number) => scene.lower?.(tier)
  }
}
