import { keyDimensionsAtStep, mmText, namesPart, type KeyDimCheck, type KeyDimState } from './keyDims'

/**
 * Which key dimensions the views draw, and how their labels read (decision 0250). One place for it: the 3D overlay,
 * the HUD light and the command palette read it here. Nothing here changes what a key dimension is or how it is
 * checked (utils/keyDims, decision 0102); the panel, the findings and the documents do not read it.
 */

/** What the views draw in the design and the manufacturing workspace: none, only those not within their limits (out
 *  of them, to mark, not checked), or all. The key dimensions of a selected part are drawn whatever the setting. */
export const KEY_DIMS_SHOWN = ['none', 'open', 'all'] as const
export type KeyDimsShown = (typeof KEY_DIMS_SHOWN)[number]
/** Calm by default: what still needs a look */
export const DEFAULT_KEY_DIMS_SHOWN: KeyDimsShown = 'open'
export const isKeyDimsShown = (v: unknown): v is KeyDimsShown => KEY_DIMS_SHOWN.includes(v as KeyDimsShown)
/** The light steps through the settings: from the default to all, to none, back to the default */
export const nextKeyDimsShown = (s: KeyDimsShown): KeyDimsShown => (s === 'open' ? 'all' : s === 'all' ? 'none' : 'open')

/** Within its limits: the one state the default leaves out. To mark and not checked are not within them (never ok). */
export const withinLimits = (c: Pick<KeyDimCheck, 'state'>): boolean => c.state === 'ok'

/** Whether a key dimension names one of the selected parts (utils/keyDims namesPart: an end, or the part that takes
 *  up a deviation) */
export const ofSelected = (c: Pick<KeyDimCheck, 'dim'>, selected: ReadonlySet<string>): boolean => [...selected].some((id) => namesPart(c, id))

/**
 * The key dimensions a view draws, in the project's order. `stepId`: the step the assembly workspace shows, null
 * outside it. The assembly workspace keeps its own rule — those checked at the shown step, whatever the setting;
 * elsewhere those the setting asks for, and every one of a selected part.
 */
export function keyDimsInView(checks: KeyDimCheck[], o: { shown: KeyDimsShown; selected: ReadonlySet<string>; stepId: string | null }): KeyDimCheck[] {
  if (o.stepId !== null) return keyDimensionsAtStep(checks, o.stepId)
  return checks.filter((c) => o.shown === 'all' || (o.shown === 'open' && !withinLimits(c)) || ofSelected(c, o.selected))
}

/** The mark of each state on a short label, beside its colour (decision 0181), so the state reads without it */
export const KEY_DIM_MARK: Record<KeyDimState, string> = { ok: '✓', out: '✗', mark: '✎', unknown: '?' }

/** The short label in a view: its number, the value in the model and the mark of its state — "K2 284 ✗", "K1 282 ✓",
 *  "K3 284 ✎", "K4 584 ?", "K5 – ?" when there is nothing to measure. The full line (utils/keyDims keyDimensionLine) shows on hover
 *  and while a part it names is selected. */
export function keyDimShortText(c: Pick<KeyDimCheck, 'n' | 'actual' | 'state'>, lang: string): string {
  return `K${c.n} ${c.actual === null ? '–' : mmText(c.actual, lang)} ${KEY_DIM_MARK[c.state]}`
}

const RANK: Record<KeyDimState, number> = { out: 0, unknown: 1, mark: 2, ok: 3 }

/**
 * The order in which labels take their place in a view (components/layout/layoutRules placeLabels): those shown in
 * full (of a selected part) first, then by state — out of limits, not checked, to mark, within — and by number. The
 * first that wants a place gets it; a later one gives way. The pointer changes nothing in the order: the label under
 * it opens in full where it is, on top, so nothing moves away from under the pointer.
 */
export function labelOrder(checks: KeyDimCheck[], full: ReadonlySet<string>): KeyDimCheck[] {
  const key = (c: KeyDimCheck): number[] => [full.has(c.dim.id) ? 0 : 1, RANK[c.state], c.n]
  return [...checks].sort((a, b) => {
    const ka = key(a), kb = key(b)
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i]
    return 0
  })
}

/** The light's counts: out of limits (critical), not checked (unknown); to mark is said in its title, as the list of
 *  findings keeps it for the record (decision 0180) */
export function keyDimCounts(checks: KeyDimCheck[]): { out: KeyDimCheck[]; unknown: KeyDimCheck[]; mark: KeyDimCheck[] } {
  return { out: checks.filter((c) => c.state === 'out'), unknown: checks.filter((c) => c.state === 'unknown'), mark: checks.filter((c) => c.state === 'mark') }
}
