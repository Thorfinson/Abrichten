/**
 * The keys of a tree of rows (the parts column, decision 0297), as the WAI-ARIA tree pattern has them: ↑ ↓ move to the
 * row above or below, Home and End to the first and the last, → opens a closed row or moves into an open one, ← closes
 * an open row or moves to the row it belongs to, Enter and Space choose the row (as a click does). Moving does not
 * choose: a row is chosen by Enter, Space or a click. Pure, so unit tests can import it.
 */

export interface TreeRow {
  /** 1 for a top-level row */
  level: number
  /** open or closed for a row with rows under it; undefined for a leaf */
  expanded?: boolean
}

export interface TreeStep {
  /** the row to move the focus to */
  focus?: number
  /** open or close the row */
  toggle?: true
  /** choose the row */
  choose?: true
}

/** What a key does at row `at` of `rows` (visible rows, top to bottom); null when the key is not the tree's */
export function treeStep(rows: readonly TreeRow[], at: number, key: string): TreeStep | null {
  if (at < 0 || at >= rows.length) return null
  const row = rows[at]
  switch (key) {
    case 'ArrowDown': return { focus: Math.min(rows.length - 1, at + 1) }
    case 'ArrowUp': return { focus: Math.max(0, at - 1) }
    case 'Home': return { focus: 0 }
    case 'End': return { focus: rows.length - 1 }
    case 'ArrowRight':
      if (row.expanded === false) return { toggle: true }
      if (row.expanded === true && rows[at + 1]?.level > row.level) return { focus: at + 1 }
      return {}
    case 'ArrowLeft': {
      if (row.expanded === true) return { toggle: true }
      for (let i = at - 1; i >= 0; i--) if (rows[i].level < row.level) return { focus: i }
      return {}
    }
    case 'Enter':
    case ' ':
      return { choose: true }
    default:
      return null
  }
}
