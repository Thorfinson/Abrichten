import type { SizeRange } from '../types/furniture'

/**
 * Limits of a size, for every check that judges a measured value against what is allowed (decision 0222): a key
 * dimension's target with its tolerance, an appliance's niche range, a free gap. One type (a smallest and a largest
 * value, either may be missing), one judgement and one way to write them, so the checks cannot differ in what "within"
 * means. A value that cannot be measured, and limits that are not given, are "not known" — never ok.
 */
export type Limits = SizeRange

/** Values this close (mm) to a limit are on it */
export const LIMIT_EPS_MM = 1e-6

export type LimitState = 'ok' | 'out' | 'unknown'

export const hasLimits = (l: Limits | null | undefined): l is Limits => !!l && (l.min !== undefined || l.max !== undefined)

/** Whether a value lies within the limits */
export function limitState(value: number | null | undefined, limits: Limits | null | undefined): LimitState {
  if (value === null || value === undefined || !Number.isFinite(value) || !hasLimits(limits)) return 'unknown'
  const low = limits.min === undefined || value >= limits.min - LIMIT_EPS_MM
  const high = limits.max === undefined || value <= limits.max + LIMIT_EPS_MM
  return low && high ? 'ok' : 'out'
}

/** How far a value lies outside the limits, mm: below the smallest negative, above the largest positive, within 0 */
export function limitExcess(value: number, limits: Limits): number {
  if (limits.min !== undefined && value < limits.min - LIMIT_EPS_MM) return value - limits.min
  if (limits.max !== undefined && value > limits.max + LIMIT_EPS_MM) return value - limits.max
  return 0
}

/**
 * A target with how far below and above it the value may lie; null while either side is not given. A limit on one side
 * only (`limit`, decision 0225): 'atLeast' not smaller than target − minus and open above, 'atMost' not larger than
 * target + plus and open below; the side it does state takes 0 when not given ("at least 3").
 */
export function toleranceLimits(dim: { target: number; minus?: number; plus?: number; limit?: 'atLeast' | 'atMost' }): Limits | null {
  if (dim.limit === 'atLeast') return { min: dim.target - (dim.minus ?? 0) }
  if (dim.limit === 'atMost') return { max: dim.target + (dim.plus ?? 0) }
  return dim.minus === undefined || dim.plus === undefined ? null : { min: dim.target - dim.minus, max: dim.target + dim.plus }
}

/** "560–568", "≥ 550", "≤ 600"; `text` writes a number */
export function limitsText(l: Limits, text: (v: number) => string = String): string {
  return l.min !== undefined && l.max !== undefined ? `${text(l.min)}–${text(l.max)}` : l.min !== undefined ? `≥ ${text(l.min)}` : l.max !== undefined ? `≤ ${text(l.max)}` : ''
}
