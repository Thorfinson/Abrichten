import { useMemo, useState } from 'react'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { chipLineText, chipLines, chipState, type ChipItem, type ChipLine } from '../../utils/stateChipItems'

/**
 * One state in one chip: a dot and a count in the state's colour (utils/stateColors, decision 0181), a short word, and
 * the items it stands for — each once, an entry of the design module by its id with its title where the panel knows it
 * (`titleOf`: the panels that mount the design module hand it in; this component does not read the module) — in the tooltip and, on a click, as a list below. For the per-row states of the workshop lists (the cut
 * list, the order list), where the same entry ids used to be repeated as text in every row.
 *
 *   <StateChip items={[{ id: 'E15', note: 'ungeprüft' }, { id: 'E15', note: 'unsicher' }]} state="unknown" word="offen" />
 *   → ● 1 offen   (tooltip: "E15 Gerät einbauen – ungeprüft, unsicher")
 *
 * The state is the worst of the items' own states, else `state`. Colours only through STATE_CLASSES.
 */
export interface StateChipProps {
  /** what it stands for; the same item twice is counted once */
  items: readonly ChipItem[]
  /** the state when no item says one of its own */
  state: UiState
  /** the word after the count ("offen") */
  word: string
  /** the count shown; missing: the items once each */
  count?: number
  /** a line on top of the list and the tooltip ("Offene Einträge zu diesem Teil") */
  heading?: string
  /** an entry's title by its id; undefined where it is not known (the id then stands alone) */
  titleOf?: (id: string) => string | undefined
  testId?: string
  className?: string
}

/** The items as lines, once each, with titles resolved (utils/stateChipItems chipLines) */
export function useChipLines(items: readonly ChipItem[], titleOf?: (id: string) => string | undefined): ChipLine[] {
  return useMemo(() => chipLines(items, titleOf), [items, titleOf])
}

export function StateChip({ items, state: fallback, word, count, heading, titleOf, testId, className = '' }: StateChipProps) {
  const lines = useChipLines(items, titleOf)
  const [open, setOpen] = useState(false)
  if (lines.length === 0 && count === undefined) return null
  const state = chipState(lines, fallback)
  const c = STATE_CLASSES[state]
  const n = count ?? lines.length
  const tip = [heading, ...lines.map(chipLineText)].filter(Boolean).join('\n')
  return (
    <span className={`inline-flex max-w-full flex-col items-start ${className}`} data-testid={testId} data-state={state} data-count={n}>
      <button type="button" title={tip} aria-expanded={open} onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-px text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-action ${c.border} ${c.bg} ${c.soft}`}>
        <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${c.dot}`} aria-hidden="true" />
        <span className="tabular-nums">{n}</span> {word}
      </button>
      {open && lines.length > 0 && (
        <ul className="mt-1 max-w-xs space-y-0.5 text-[11px] text-chrome-secondary" data-testid={testId ? `${testId}-list` : undefined}>
          {heading && <li className="text-chrome-muted">{heading}</li>}
          {lines.map((l) => (
            <li key={l.key} className="break-words">
              {l.state && <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle ${STATE_CLASSES[l.state].dot}`} aria-hidden="true" />}
              {chipLineText(l)}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}
