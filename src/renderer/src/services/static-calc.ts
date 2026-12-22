// Rating rules and the utilisation colour scale of the load simulation (services/static-sim.ts).
// The 3D heat map, its legend, the static summary and the AI context all use these.
import { DEFLECTION_CASES as CASES, type DeflectionCase } from '../types/furniture'

export type StaticRating = 'ok' | 'warning' | 'critical'
/**
 * A rating, or one of the two states that are not rated: no adequate support, and not checked (the model
 * cannot rate the board, with the reason in BoardStatic.notChecked: its material or a value of it is missing).
 */
export type StaticStatus = StaticRating | 'unsupported' | 'notChecked'

export const GRAVITY = 9.81
/** The payload on every shelf a run starts with, kg: the statics view, a script, the AI context and the papers alike */
export const DEFAULT_PAYLOAD_KG = 20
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
 * The deflection limit of each case a part can name (Board.deflectionLimit, decision 0163), with its source. Every limit
 * is held against the final sag, creep included (permanentMaterial), which is stricter than a limit meant for the sag
 * under the load as it is put on.
 *  general  span/300 and span/200: the furniture limit the check has always used (no public furniture standard gives
 *           one; EN 16122 and EN 14749 test fixed loads and set their own pass marks)
 *  shelf    span/400: the span tables of Fine Woodworking ("Building Bookshelves to Last") limit a shelf to 1/400 of
 *           its span, near the 1/32 in per foot (span/384) at which the eye notices a sag; the WoodBin "Sagulator"
 *           keeps the first sag to 0.02 in per foot (span/600) so that it stays below that with 50 % creep
 *  tile     span/360: ceramic tile bonded to its substrate (TCNA handbook, ANSI A108.01)
 *  stone    span/720: natural stone on a framed substrate (Natural Stone Institute, TCNA); critical span/480, the most
 *           some setting-material makers allow for stone
 * Critical is the warning divisor over 1.5 where no source gives one, the same step as 300 / 200 and 720 / 480.
 */
export const DEFLECTION_CASES: Record<DeflectionCase, DeflectionLimits> = {
  general: DEFLECTION_LIMITS,
  shelf: { warning: 400, critical: 400 / 1.5 },
  tile: { warning: 360, critical: 240 },
  stone: STONE_DEFLECTION_LIMITS
}
/** A part's own deflection limit, span/N for a warning: N from this to … */
export const OWN_DEFLECTION_RANGE: readonly [number, number] = [50, 2000]
/** A value a part may give as its deflection limit: a case, or its own span divisor in OWN_DEFLECTION_RANGE */
export function isDeflectionLimit(v: unknown): v is DeflectionCase | number {
  return (typeof v === 'string' && (CASES as readonly string[]).includes(v))
    || (typeof v === 'number' && Number.isFinite(v) && v >= OWN_DEFLECTION_RANGE[0] && v <= OWN_DEFLECTION_RANGE[1])
}
/** The limits of what a part names: a case, or its own warning divisor (critical a 1.5 lower) */
export function deflectionLimitsOf(v: DeflectionCase | number): DeflectionLimits {
  return typeof v === 'number' ? { warning: v, critical: v / 1.5 } : DEFLECTION_CASES[v]
}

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

/**
 * A utilisation in whole per cent as a person reads it beside its rating (decision 0401): rounded, but never across a limit
 * of rateMember: below the warning limit 1/γ_M at most the whole per cent under it (wood warns from 77 %: an ok reads at most
 * 76 %), from there below 100 % at least that and at most 99 %, from 100 % at least 100. "Warning: max. 100 %" at 99.5 %
 * read as broken beside a rating that says it is not.
 */
export function shownPercent(u: number, gammaM: number): number {
  const p = Math.round(u * 100)
  if (!(u < 1)) return Math.max(100, p)
  const warnFrom = Math.ceil(100 / gammaM - 1e-9)
  return u >= 1 / gammaM ? Math.min(99, Math.max(warnFrom, p)) : Math.min(warnFrom - 1, p)
}

/**
 * How many decimals a sag and its allowed value are shown with (decision 0401): `digits`, and more, up to four, while a
 * sag over its limit would read as no more than it ("Sag 4 mm (allowed 4)" as a warning reads 4.001 and 4). A sag within
 * its limit never reads over it: rounding keeps the order.
 */
export function sagDigits(deflectionMm: number, allowableMm: number, digits = 1): number {
  let d = digits
  const at = (v: number, k: number): number => Math.round(v * 10 ** k)
  while (d < 4 && deflectionMm > allowableMm && at(deflectionMm, d) <= at(allowableMm, d)) d++
  return d
}

/**
 * A standing part as a column (decision 0400): the axial force N and the bending moment M in its plane that act together in
 * its unbraced stretch (N, N·mm), its width in that plane La, its thickness t and the thickness it buckles with tb (mm),
 * the stretch's length (mm); its strengths in compression and bending along its height under permanent load (N/mm²); the
 * ratio f_c,k / E_0,05 of its characteristic values that turns a slenderness into a relative one; its column curve
 * (data/materials ColumnCurve). `widthIsThickness`: its width in that plane La is the board's own thickness, as for a post
 * read in the plane across its own (decision 0432); else t is.
 */
export interface ColumnCheck {
  N: number; M: number; La: number; t: number; tb: number; length: number
  fc: number; fm: number; fckOverE05: number
  beta: number; lambda0: number; km: number
  widthIsThickness?: true
}

/** The reduction factor k_c (χ) for a relative slenderness, EN 1995-1-1 (6.25)–(6.29), EN 1993-1-1 (6.49): 1 up to λ0 */
export function columnFactor(lambdaRel: number, beta: number, lambda0: number): number {
  if (lambdaRel <= lambda0) return 1
  const k = 0.5 * (1 + beta * (lambdaRel - lambda0) + lambdaRel * lambdaRel)
  return Math.min(1, 1 / (k + Math.sqrt(k * k - lambdaRel * lambdaRel)))
}

/**
 * A column's utilisation by EN 1995-1-1 6.3.2, in the app's convention (strengths × k_mod, no partial factors): the
 * larger of buckling across its plane, σ_c / (k_c,z f_c) + k_m σ_m / f_m (6.24), and in its plane, σ_c / (k_c,y f_c) +
 * σ_m / f_m (6.23); where a relative slenderness is no more than λ0 that way does not buckle and its term is (σ_c / f_c)²
 * (6.19, 6.20). σ_c = N / (La t), σ_m = M / (t La² / 6). `scale` k = t / t′ reads the same column at the thickness t′
 * (the minimum-thickness advice): the stresses grow with 1/t′, the slenderness across with 1/t′, and the share `selfShare`
 * of N and M that is the part's own weight grows with t′; `factor` scales the load (the advice's margin). Where La is the
 * board's thickness (`widthIsThickness`, decision 0432) La is read at La′ = La / k instead, and M grows with it, as the
 * lever of a load on the face that moves out does: σ_c and σ_m grow with 1/La′, the slenderness in its plane with 1/La′.
 */
export function columnUtilisation(c: ColumnCheck, scale = 1, selfShare = 0, factor = 1): number {
  const s = Math.min(1, Math.max(0, selfShare))
  const grow = factor * (1 - s + s / scale)
  const w = c.widthIsThickness === true
  const t = w ? c.t : c.t / scale, tb = w ? c.tb : c.tb / scale, La = w ? c.La / scale : c.La
  const sc = (c.N * grow) / (La * t), sm = (c.M * grow * (w ? 1 / scale : 1)) / ((t * La * La) / 6)
  // the slenderness L / i with the radius of gyration √(I / A): across, I = La tb³ / 12 over A = La t (parts screwed beside
  // each other buckle each about its own middle: tb is the thickness of their summed stiffness, t of their summed area)
  const rel = (i: number): number => (c.length / i / Math.PI) * Math.sqrt(c.fckOverE05)
  const press = (lambdaRel: number): number => (lambdaRel <= c.lambda0 ? (sc / c.fc) ** 2 : sc / (columnFactor(lambdaRel, c.beta, c.lambda0) * c.fc))
  const across = press(rel(Math.sqrt(tb ** 3 / (12 * t)))) + (c.km * sm) / c.fm
  const inPlane = press(rel(La / Math.sqrt(12))) + sm / c.fm
  return Math.max(across, inPlane)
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
 * (compression, in-plane bending) scale with 1/t for the load it carries and not at all for its own weight; buckling by
 * the column rule itself at each thickness (`column`, columnUtilisation, decision 0400), else as Euler's, with 1/t³ for the
 * load and 1/t² for its own weight; the in-plane deflection as the stress. A post read in the plane across its own grows in
 * that plane (ColumnCheck.widthIsThickness, decision 0432): its stress and sag there fall at least as fast, so they are
 * taken as above, on the safe side.
 */
export function minPanelThickness(
  t: number, uCompression: number, uBuckling: number, gammaM: number, deflectionMm = 0, allowableMm = 0, selfShare = 0, column?: ColumnCheck
): number | null {
  const s = Math.min(1, Math.max(0, selfShare))
  return thicknessThatPasses(t, (k) =>
    LOAD_FACTOR * uCompression * gammaM * (s + (1 - s) * k) < 1 + 1e-9 &&
    (column ? columnUtilisation(column, k, s, LOAD_FACTOR) * gammaM : LOAD_FACTOR * uBuckling * gammaM * (s * k * k + (1 - s) * k ** 3)) < 1 + 1e-9 &&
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
