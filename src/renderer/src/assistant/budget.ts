/*
 * The budget of a tool's answer (spec 11 parts 2 and 10): a tool answers within a stated number of characters and
 * names what it left out — never cut silently, so the assistant knows that there is more and how to ask for it.
 */

/** How much the items of a tool's answer may take, in characters; said in the answer where it cuts */
export const TOOL_BUDGET = 6000

export interface Budgeted {
  text: string
  /** the items in the answer, and those left out */
  shown: number
  leftOut: number
}

/**
 * An answer within its budget: the head's lines always, the items in their order while they fit (an item is one line
 * or a block of lines), then one line that names how many were left out and how to ask for them, then the tail's
 * lines. An item that does not fit is passed over and counted, as the findings' context does (utils/findingsContext).
 * `what`: the items' name in the plural ("parts"); `narrow`: how to ask for the rest.
 */
export function withinBudget(head: readonly string[], items: readonly (string | readonly string[])[], o: { what: string; narrow: string; budget?: number; tail?: readonly string[] }): Budgeted {
  const budget = o.budget ?? TOOL_BUDGET
  const out = [...head]
  let used = 0
  let leftOut = 0
  for (const item of items) {
    const lines = typeof item === 'string' ? [item] : item
    const size = lines.reduce((n, l) => n + l.length + 1, 0)
    if (used + size > budget) { leftOut++; continue }
    used += size
    out.push(...lines)
  }
  if (leftOut) out.push(`… ${leftOut} of ${items.length} ${o.what} left out: this answer holds ${budget} characters of them. ${o.narrow}`)
  out.push(...(o.tail ?? []))
  return { text: out.join('\n'), shown: items.length - leftOut, leftOut }
}
