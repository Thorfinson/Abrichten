/*
 * The command palette's order and its words for a board preset (components/layout/CommandPalette.tsx).
 * - With an empty query a person looks for a panel or a tool: the selection's commands first, then the checks, the
 *   calculators, the tools, the workshop outputs, the views and the file; the eleven board presets come last, after
 *   all of them. A search keeps the same order, so the arrows walk the list as it is drawn.
 * - The workshop outputs are one category, as they are one group in the Panels menu and one list in the manufacturing
 *   workspace's column (components/manufacturing/workshopOutputs, decision 0388): a search no longer shows the order
 *   list under "Analyse" and the bar plan under "Export".
 * - A preset's size says which number is the thickness: the two larger sides, the longer first, then the thickness
 *   (the smallest dimension, decision 0001): "600 × 400 mm, 18 mm stark", never "600 × 18 × 400".
 * Guard: tests/unit/palette-order.test.mjs.
 */

export type PaletteCategory = 'board' | 'analyse' | 'calc' | 'create' | 'outputs' | 'view' | 'file' | 'preset'

export const CATEGORY_ORDER: readonly PaletteCategory[] = ['board', 'analyse', 'calc', 'create', 'outputs', 'view', 'file', 'preset']

/** The commands in the order of their categories; within one category as they were listed */
export function orderByCategory<T extends { category: PaletteCategory }>(commands: readonly T[]): T[] {
  const rank = (c: PaletteCategory): number => CATEGORY_ORDER.indexOf(c)
  return commands.map((c, i) => ({ c, i })).sort((x, y) => rank(x.c.category) - rank(y.c.category) || x.i - y.i).map(({ c }) => c)
}

/** A preset's sides as a builder reads them: the two larger, the longer first, and the thickness */
export function presetSides(p: { width: number; height: number; depth: number }): { a: number; b: number; t: number } {
  const [t, b, a] = [p.width, p.height, p.depth].sort((x, y) => x - y)
  return { a, b, t }
}
