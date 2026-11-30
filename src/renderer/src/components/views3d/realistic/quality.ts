/**
 * How fully the realistic look is drawn (spec 12, part 5; decision 0373). On a machine that cannot draw it smoothly the
 * look lowers its own quality instead of freezing the window, the shadows' detail first, and says so. A saved picture
 * is always drawn in full: it is one frame.
 *
 * Plain numbers, no three.js: the unit tests hold the rule.
 */
export interface Quality {
  /** The side of the main light's shadow picture, px; 0: no shadows */
  shadowMap: number
  /** The darkening where parts meet and where the piece stands on the floor */
  contact: boolean
  /** The share of the screen's resolution that is drawn, 1 or less */
  scale: number
}

/** From full to least: first the shadows' detail, then the contact darkening, then the resolution, last the shadows */
export const QUALITY_TIERS: readonly Quality[] = Object.freeze([
  { shadowMap: 4096, contact: true, scale: 1 },
  { shadowMap: 2048, contact: true, scale: 1 },
  { shadowMap: 1024, contact: true, scale: 1 },
  { shadowMap: 1024, contact: false, scale: 1 },
  { shadowMap: 1024, contact: false, scale: 0.7 },
  { shadowMap: 0, contact: false, scale: 0.7 }
])
export const FULL_QUALITY = QUALITY_TIERS[0]
export const LOWEST_TIER = QUALITY_TIERS.length - 1

/** A frame that takes longer than this is not smooth: fewer than 20 a second */
export const SMOOTH_MS = 50
/** Two frames in a row this slow say enough: the machine draws without a graphics card. Straight to the least. */
export const HOPELESS_MS = 400
/** Frames measured before the tier is judged, after the first two are left out (they compile and upload) */
export const MEASURED_FRAMES = 4
export const SKIPPED_FRAMES = 2

/** The tier after frames that took `avgMs` on average: the same while smooth, lower by more the slower they were */
export function nextTier(tier: number, avgMs: number): number {
  const by = avgMs <= SMOOTH_MS ? 0 : avgMs <= SMOOTH_MS * 2.2 ? 1 : avgMs <= SMOOTH_MS * 4.5 ? 2 : avgMs < HOPELESS_MS ? 3 : LOWEST_TIER
  return Math.max(0, Math.min(LOWEST_TIER, Math.round(tier) + by))
}

/** What a tier leaves out against the full look, as words of i18n (look.quality.*), in the order it was given up */
export type Lowered = 'softShadows' | 'noContact' | 'lowResolution' | 'noShadows'
export function loweredOf(tier: number): Lowered[] {
  const q = QUALITY_TIERS[Math.max(0, Math.min(LOWEST_TIER, Math.round(tier)))]
  const out: Lowered[] = []
  if (q.shadowMap === 0) out.push('noShadows')
  else if (q.shadowMap < FULL_QUALITY.shadowMap) out.push('softShadows')
  if (!q.contact) out.push('noContact')
  if (q.scale < 1) out.push('lowResolution')
  return out
}
