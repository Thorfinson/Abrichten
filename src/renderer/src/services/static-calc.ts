// Rating rules and the utilisation colour scale of the load simulation (services/static-sim.ts).
// The 3D heat map, its legend, the static summary and the AI context all use these.

export type StaticRating = 'ok' | 'warning' | 'critical'
/**
 * A rating, or one of the two states that are not rated: no adequate support, and not checked (the model
 * cannot rate the board, with the reason in BoardStatic.notChecked: its material or a value of it is missing).
 */
export type StaticStatus = StaticRating | 'unsupported' | 'notChecked'

export const GRAVITY = 9.81
/** Load factor k for the minimum thickness: a 20 % load margin. */
export const LOAD_FACTOR = 1.2
/** Furniture deflection limit: span/300; beyond span/200 a shelf visibly sags. */
export const DEFLECTION_WARNING_RATIO = 300
export const DEFLECTION_CRITICAL_RATIO = 200

/** Deflection limits as span divisors: a warning beyond span/warning, critical beyond span/critical */
export interface DeflectionLimits { warning: number; critical: number }
export const DEFLECTION_LIMITS: DeflectionLimits = { warning: DEFLECTION_WARNING_RATIO, critical: DEFLECTION_CRITICAL_RATIO }
/**
 * Stone is brittle and does not follow a sagging support: a stone part and every part that carries stone (a timber
 * carrier under a slate top, the rails under it) get the limit for natural stone on a timber substructure, span/720,
 * critical at span/480 (the same 1.5 between the two as 300/200).
 */
export const STONE_DEFLECTION_LIMITS: DeflectionLimits = { warning: 720, critical: 480 }

/**
 * Rating from the maximum utilisation u = σ/f (1 = breaks) and the deflection as a share
 * of the span it occurs in:
 *  - critical: u ≥ 1, or deflection > span/critical (200; stone and what carries it 480)
 *  - warning:  u ≥ 1/γ_M (the material safety margin is used up), or deflection > span/warning (300; 720)
 */
export function rateMember(uMax: number, deflectionPerSpan: number, gammaM: number, limits: DeflectionLimits = DEFLECTION_LIMITS): StaticRating {
  if (uMax >= 1 || deflectionPerSpan > 1 / limits.critical) return 'critical'
  if (uMax >= 1 / gammaM || deflectionPerSpan > 1 / limits.warning) return 'warning'
  return 'ok'
}

/** The thickest board the minimum-thickness advice looks at, as a multiple of the current one */
const MAX_THICKNESS_FACTOR = 20

/**
 * The smallest whole-mm thickness from `h` up at which `passes` holds, for the minimum-thickness advice; null when
 * the current one passes, Infinity when no thickness up to MAX_THICKNESS_FACTOR × h does (thicker does not help:
 * a part loaded mostly by its own weight, in compression).
 */
function thicknessThatPasses(h: number, passes: (k: number) => boolean): number | null {
  if (passes(1)) return null
  for (let t = Math.floor(h) + 1; t <= MAX_THICKNESS_FACTOR * h; t++) if (passes(h / t)) return t
  return Infinity
}

/**
 * Thickness that passes with a 20 % load margin, rounded up to whole mm; null when the current one does, Infinity
 * when thicker does not help. `selfShare`: the part of the load that is the board's own weight, which grows with the
 * thickness: stress from it scales with 1/h, from the rest with 1/h²; deflection with 1/h² and 1/h³. (0: the
 * self-weight held constant, as before; it made the advice too thin for stone and thick panels.)
 */
export function minBeamThickness(h: number, uMax: number, gammaM: number, deflectionMm: number, allowableMm: number, selfShare = 0): number | null {
  const s = Math.min(1, Math.max(0, selfShare))
  // k = h / h' (a thicker board: k < 1)
  return thicknessThatPasses(h, (k) =>
    LOAD_FACTOR * uMax * gammaM * (s * k + (1 - s) * k * k) < 1 + 1e-9 &&
    (allowableMm <= 0 || LOAD_FACTOR * deflectionMm * (s * k * k + (1 - s) * k ** 3) <= allowableMm * (1 + 1e-9)))
}

/**
 * Minimum thickness of a standing panel, post or rail on edge, as minBeamThickness: stresses in its plane
 * (compression, in-plane bending) scale with 1/t for the load it carries and not at all for its own weight; Euler
 * buckling about the weak axis with 1/t³ for the load and 1/t² for its own weight; the in-plane deflection as the
 * stress.
 */
export function minPanelThickness(
  t: number, uCompression: number, uBuckling: number, gammaM: number, deflectionMm = 0, allowableMm = 0, selfShare = 0
): number | null {
  const s = Math.min(1, Math.max(0, selfShare))
  return thicknessThatPasses(t, (k) =>
    LOAD_FACTOR * uCompression * gammaM * (s + (1 - s) * k) < 1 + 1e-9 &&
    LOAD_FACTOR * uBuckling * gammaM * (s * k * k + (1 - s) * k ** 3) < 1 + 1e-9 &&
    (allowableMm <= 0 || LOAD_FACTOR * deflectionMm * (s + (1 - s) * k) <= allowableMm * (1 + 1e-9)))
}

// ── Colour scale (the one place it is defined) ─────────────────────────────

/** Utilisation → colour: green 0 % → yellow 50 % → orange 80 % → red from 100 % (breaks). */
export const UTILISATION_STOPS: readonly { at: number; color: string }[] = [
  { at: 0, color: '#22c55e' },
  { at: 0.5, color: '#facc15' },
  { at: 0.8, color: '#f97316' },
  { at: 1, color: '#ef4444' }
]

/** Boards without adequate support; not on the utilisation scale. */
export const UNSUPPORTED_COLOR = '#a855f7'
/** Supports of the selected board: resting contacts (cones) and joints (squares). */
export const SUPPORT_COLOR = '#38bdf8'
export const JOINT_COLOR = '#f472b6'
/** …and where a wall fixing holds it (flat plates on its face toward the wall, decision 0091) */
export const WALL_COLOR = '#facc15'

/** Boards the model cannot check (BoardStatic.notChecked): neutral. */
export const NEUTRAL_COLOR = '#71717a'

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const STOP_RGB = UTILISATION_STOPS.map((s) => ({ at: s.at, rgb: hexRgb(s.color) }))

/** sRGB colour (0…1 per channel) for a utilisation; values beyond 100 % stay red. */
export function utilisationRgb(u: number): [number, number, number] {
  const v = Math.max(0, Number.isFinite(u) ? u : 1)
  for (let i = 1; i < STOP_RGB.length; i++) {
    const a = STOP_RGB[i - 1], b = STOP_RGB[i]
    if (v <= b.at) {
      const f = (v - a.at) / (b.at - a.at)
      return [0, 1, 2].map((k) => a.rgb[k] + (b.rgb[k] - a.rgb[k]) * f) as [number, number, number]
    }
  }
  return STOP_RGB[STOP_RGB.length - 1].rgb
}

/** CSS colour for a utilisation (labels, table cells). */
export function utilisationCss(u: number): string {
  const [r, g, b] = utilisationRgb(u).map((c) => Math.round(c * 255))
  return `rgb(${r}, ${g}, ${b})`
}

/** The same scale as a CSS gradient over 0…100 % (legend bar). */
export const UTILISATION_GRADIENT_CSS =
  `linear-gradient(to right, ${UTILISATION_STOPS.map((s) => `${s.color} ${s.at * 100}%`).join(', ')})`
