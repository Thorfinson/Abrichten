import type { Assembly } from '../../types/furniture'
import type { NestingResult } from '../../utils/nesting'
import { partLabels, partLabelsIn, partOrder } from '../../utils/partLabel'
import type { Texts } from '../../utils/texts'

/*
 * The data side of the link between a row and its part (decision 0328) — pure, free of React, so a unit test can
 * import it (tests/unit/part-row-link.test.mjs). A row names its part in the attribute `data-part-id`: one part id, or
 * several with a space between for a row that stands for several identical parts. The docked frame's hook
 * (partRowLink usePartRowLink) reads it; a panel only writes it.
 */

/** A row that names its part */
export const PART_ROW = '[data-part-id]'

/** The parts a row's attribute names, among the parts there are: the whole value when it is one id, else its words */
export function partIdsOfValue(value: string | null | undefined, known: ReadonlySet<string>): string[] {
  const raw = value ?? ''
  return known.has(raw) ? [raw] : raw.split(' ').filter((id) => known.has(id))
}

/** A list row as the cut list has it: its part label(s) and its sort key (utils/partLabel partOrder) */
export interface LabelledRow { labels?: string[]; label?: string; nr?: number }

/**
 * The `data-part-id` of a row that knows its parts by their labels (the cut list's rows): one id, or several with a
 * space between for a row of identical parts. Two parts may share a label (two assemblies with the same short word);
 * a row of one part is then told apart by its sort key `nr`. A row whose label names no part gets none. `tx`: the
 * resolver of the list's language, whose labels its rows carry (spec 13: the word follows the language); without it the
 * labels as the file holds them.
 */
export function partIdsByRow(assemblies: Assembly[], tx?: Texts): (row: LabelledRow) => string | undefined {
  const byLabel = new Map<string, string[]>()
  // text-ok: without the list's resolver, the labels as the file holds them (a key a row is matched by)
  const labels = tx ? partLabelsIn(assemblies, tx) : partLabels(assemblies)
  for (const [id, label] of labels) byLabel.set(label, [...(byLabel.get(label) ?? []), id])
  const byNr = new Map<number, string[]>()
  for (const [id, nr] of partOrder(assemblies)) byNr.set(nr, [...(byNr.get(nr) ?? []), id])
  return (row) => {
    const labels = row.labels ?? (row.label ? [row.label] : [])
    const ids = [...new Set(labels.flatMap((l) => byLabel.get(l) ?? []))]
    if (labels.length === 1 && ids.length > 1 && row.nr !== undefined) {
      const exact = (byNr.get(row.nr) ?? []).filter((id) => ids.includes(id))
      if (exact.length === 1) return exact[0]
    }
    return ids.length ? ids.join(' ') : undefined
  }
}

/** Where the sheet layout lays a part: the group and the sheet, by their places in the result; null when it is on none */
export function sheetOfPart(result: Pick<NestingResult, 'groups'> | null, partId: string | null): { group: number; sheet: number } | null {
  if (!result || !partId) return null
  for (const [group, g] of result.groups.entries()) {
    const sheet = g.sheets.findIndex((s) => s.placed.some((p) => p.boardId === partId))
    if (sheet >= 0) return { group, sheet }
  }
  return null
}
