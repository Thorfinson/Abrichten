import type { Board } from '../types/furniture'
import { evalFormula } from './formulaEval'

/**
 * A board's size and its formula belong together (decision 0015): a size with a formula is what the
 * formula gives with the project's parameters. The one place for that rule, used by the store
 * (a parameter set or renamed, a size set by hand) and by the check on loading (utils/validateProject).
 */

/** Each size and the field that holds its formula. */
export const FORMULA_FIELDS = [['width', 'widthFormula'], ['height', 'heightFormula'], ['depth', 'depthFormula']] as const

/** Largest usable size in mm, as in utils/validateProject MAX_MM (kept here to avoid an import cycle). */
const MAX_SIZE_MM = 100_000

/** What a formula gives as a size: rounded to tenths of a mm like the size field, or null when unusable. */
export function formulaSize(formula: string, params: Record<string, number>): number | null {
  const v = evalFormula(formula, params)
  const mm = v === null ? null : Math.round(v * 10) / 10
  return mm !== null && Number.isFinite(mm) && mm > 0 && mm <= MAX_SIZE_MM ? mm : null
}

/** The board with every size that has a formula set to what it gives; the same board when nothing changes.
 *  A formula that gives no usable size (an unknown parameter, say) leaves its size as it is. */
export function evaluateFormulas<B extends Board>(b: B, params: Record<string, number>): B {
  let out = b
  for (const [dim, key] of FORMULA_FIELDS) {
    const f = b[key]
    const mm = typeof f === 'string' && f ? formulaSize(f, params) : null
    if (mm !== null && mm !== out[dim]) out = { ...out, [dim]: mm }
  }
  return out
}

/** `fn` applied to each formula string of the board; the same board when none changed. */
export function mapFormulas<B extends Board>(b: B, fn: (formula: string) => string | undefined): B {
  let out = b
  for (const [, key] of FORMULA_FIELDS) {
    const f = b[key]
    if (!f) continue
    const next = fn(f)
    if (next !== f) out = { ...out, [key]: next }
  }
  return out
}

/**
 * An update to a board, with the rule that a size set by hand replaces its formula: a handle, the
 * arrow keys, a calculator or a typed number that changes a size without giving a formula for it
 * drops that size's formula, so the next parameter change cannot put the old size back unasked.
 * An update that brings its own formula (the size field with "=H-18") keeps it.
 */
export function withSizeRule(b: Board, updates: Partial<Board>): Partial<Board> {
  let out = updates
  for (const [dim, key] of FORMULA_FIELDS) {
    if (!(dim in updates) || updates[dim] === b[dim] || key in updates || b[key] === undefined) continue
    out = { ...out, [key]: undefined }
  }
  return out
}
