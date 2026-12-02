import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { showFindingPart } from '../findings/findingJump'
import { PART_ROW, partIdsByRow, partIdsOfValue, type LabelledRow } from './partRows'
import type { Texts } from '../../utils/texts'

/*
 * A row and its part are linked (decision 0328). In an output docked in the manufacturing workspace, a row that names
 * its part with `data-part-id` chooses that part: a click selects it in the model and frames it, as a click on a
 * finding does; a part selected in the model marks its row and scrolls it into view.
 *
 * The whole link is this hook, used once by the docked frame (OutputFrame). A panel only writes `data-part-id` on its
 * rows — one id, or several with a space between for a row of identical parts (partRows) — so a panel that rebuilds
 * its rows keeps the link by keeping the attribute. In a dialog (the design and assembly workspaces) nothing reads it.
 */

/** What a click in a row belongs to before the row: a control keeps its own click */
const CONTROL = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="menuitem"], [contenteditable="true"]'

const knownParts = (): Set<string> => new Set(useProjectStore.getState().project.assemblies.flatMap((a) => a.boards.map((b) => b.id)))
const partIdsOf = (row: Element, known: ReadonlySet<string>): string[] => partIdsOfValue(row.getAttribute('data-part-id'), known)

/** The rows of the pane that can be seen, in the order they are read */
function rowsIn(pane: Element): HTMLElement[] {
  return [...pane.querySelectorAll<HTMLElement>(PART_ROW)].filter((row) => row.getClientRects().length > 0)
}

/** The nearest ancestor that scrolls up and down */
function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p
  }
  return null
}

/** Brings a marked row into view — to the middle, so a table's sticky head never covers it; a row already in view stays */
function reveal(row: Element): void {
  const scroller = scrollerOf(row)
  if (!scroller) { row.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return }
  const r = row.getBoundingClientRect(), s = scroller.getBoundingClientRect()
  const head = scroller.querySelector('thead')?.getBoundingClientRect().height ?? 0
  // a group taller than half the pane (a part with many holes) is shown from its top, and is in view while its top is
  const tall = r.height > scroller.clientHeight / 2
  if (r.top >= s.top + head && (tall ? r.top + 48 : r.bottom) <= s.bottom) return
  row.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' })
}

/**
 * The link of a docked pane. Put `onClick` and `onKeyDown` on the pane's element and give the element (kept in state,
 * so the link starts when the pane is there).
 *
 * - A click on a row (not on a control in it, not the end of a text selection) chooses its part.
 * - The rows share one tab stop; with a row focused ↑ ↓ Home End move, Enter or Space chooses — moving does not choose,
 *   as in the parts tree.
 * - The rows of the selected parts carry `aria-current` and `data-part-selected` (PART_ROW_CLASSES show it); the marks
 *   follow the rows when the panel renders them anew.
 * - Arrows and the page keys pressed in the pane are the pane's: they move or scroll in it and never nudge the model's
 *   selection. Esc is not taken: it keeps its meaning for the model.
 */
export function usePartRowLink(pane: HTMLElement | null): { onClick: (e: MouseEvent) => void; onKeyDown: (e: KeyboardEvent) => void } {
  const selected = useUIStore((s) => s.selectedBoardIds)
  // a selection whose row is not shown yet (a panel that first turns to the part's sheet) is revealed when its row comes
  const toReveal = useRef(false)

  useEffect(() => {
    const el = pane
    if (!el) return
    toReveal.current = selected.length > 0
    const sync = (): void => {
      const known = knownParts()
      const chosen = new Set(selected)
      const rows = [...el.querySelectorAll<HTMLElement>(PART_ROW)]
      let first: HTMLElement | null = null
      for (const row of rows) {
        const on = partIdsOf(row, known).some((id) => chosen.has(id))
        if (on) { row.setAttribute('aria-current', 'true'); row.setAttribute('data-part-selected', ''); first ??= row }
        else if (row.hasAttribute('data-part-selected')) { row.removeAttribute('aria-current'); row.removeAttribute('data-part-selected') }
      }
      // one tab stop for all rows: the focused row, else the marked one, else the first
      const active = document.activeElement
      const stop = rows.find((row) => row === active) ?? first ?? rows[0]
      for (const row of rows) { const v = row === stop ? '0' : '-1'; if (row.getAttribute('tabindex') !== v) row.setAttribute('tabindex', v) }
      if (toReveal.current && first) {
        toReveal.current = false
        // the row the person just chose is where they look already
        if (!first.contains(active)) reveal(first)
      }
    }
    sync()
    // the panel renders its rows anew (a sort, a filter, another sheet): the marks follow
    const observer = new MutationObserver(sync)
    observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-part-id'] })
    return () => observer.disconnect()
  }, [pane, selected])

  const choose = (row: HTMLElement): void => {
    const ids = partIdsOf(row, knownParts())
    if (!ids.length) return
    row.focus({ preventScroll: true })
    showFindingPart({ partIds: ids })
  }

  return {
    onClick: (e) => {
      const target = e.target as Element
      const row = target.closest<HTMLElement>(PART_ROW)
      if (!row || !pane?.contains(row)) return
      const control = target.closest(CONTROL)
      if (control && row.contains(control)) return
      // text marked in the row to copy it is no click on the row
      const marked = window.getSelection()
      if (marked && !marked.isCollapsed) return
      choose(row)
    },
    onKeyDown: (e) => {
      if (e.defaultPrevented) return
      const target = e.target as HTMLElement
      if (target.matches(PART_ROW)) {
        const rows = pane ? rowsIn(pane) : []
        const at = rows.indexOf(target)
        const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1
        if (at >= 0 && to >= 0 && to < rows.length && to !== at) {
          e.preventDefault()
          for (const row of rows) row.setAttribute('tabindex', row === rows[to] ? '0' : '-1')
          rows[to].focus()
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          choose(target)
        }
      }
      // the pane's own keys never reach the model's shortcuts (hooks/useKeyboard nudges the selection with the arrows)
      if (/^(Arrow|Page)/.test(e.key) || e.key === 'Home' || e.key === 'End') e.stopPropagation()
    }
  }
}

/** The classes of the pane that show a row one can choose, a marked row and a focused row: a table row, a group of rows */
export const PART_ROW_CLASSES = [
  '[&_[data-part-id]]:cursor-pointer',
  '[&_[data-part-id]]:outline-none',
  // a row shown from its top clears a table's sticky head
  '[&_[data-part-id]]:scroll-mt-10',
  '[&_tr[data-part-selected]>*]:bg-action/20',
  '[&_tbody[data-part-selected]>tr>*]:bg-action/20',
  '[&_tr[data-part-id]:focus-visible>*]:bg-action/30',
  '[&_tbody[data-part-id]:focus-visible>tr:first-child>*]:bg-action/30'
].join(' ')

/** In a docked output: the one part selected in the model, for a panel that turns to that part's sheet; null in a
 *  dialog, with none selected, or with several */
export function useLinkedPart(): string | null {
  return useUIStore((s) => (s.workspace === 'manufacturing' && s.selectedBoardIds.length === 1 ? s.selectedBoardIds[0] : null))
}

/** Chooses a part from a panel's own control (a part picker), as a click on its row does; null deselects. Nothing in a dialog. */
export function chooseLinkedPart(id: string | null): void {
  const ui = useUIStore.getState()
  if (ui.workspace !== 'manufacturing') return
  if (id) showFindingPart({ partIds: [id] })
  else ui.deselectAll()
}

/** The `data-part-id` of a list row that knows its parts by their labels (partRows partIdsByRow), for the project as it
 *  is; `tx`: the list's resolver, whose labels its rows carry (spec 13) */
export function usePartIdsOf(tx?: Texts): (row: LabelledRow) => string | undefined {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  return useMemo(() => partIdsByRow(assemblies, tx), [assemblies, tx])
}
