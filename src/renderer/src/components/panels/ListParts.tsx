import type { ReactNode } from 'react'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { nameEnds } from '../../utils/listRows'

/*
 * The pieces a workshop list's rows are made of (decision 0331): a row is one line, a state is a dot with a number,
 * a property that only some rows have is a flag, and what a cell cannot hold unfolds below its row. For the cutting
 * list, the drilling list and the order list. A state's colour comes from the one palette (utils/stateColors) and
 * colours the marker only, never the text (decision 0323).
 */

/** A cell of a row: one line, dense — a list's rows are read down a column, not across a paragraph */
export const ROW_TD = 'border-b border-chrome-border px-1.5 py-0.5 whitespace-nowrap'
/** A column's head in such a table; it may break between its words where the pane is narrow */
export const ROW_TH = 'border-b border-chrome-border bg-chrome-deep px-1.5 py-1 text-left align-bottom text-meta font-medium text-chrome-muted'
/** A number in a row */
export const ROW_NUM = `${ROW_TD} text-right font-mono tabular-nums`
/** The cell under a row that holds what the row's cells cannot: it wraps, and its text can be marked and copied */
export const ROW_DETAIL_TD = 'border-b border-chrome-border bg-chrome-deep/50 px-3 py-1.5 whitespace-normal'

/**
 * A text on one line that keeps its end in view (utils/listRows nameEnds): where the cell is too narrow the middle is
 * cut with "…", and the whole text is the tooltip. Its two pieces are the text, character for character, so it reads,
 * marks and copies as one.
 */
export function OneLine({ text, width, title, className = '', testId }: { text: string; width?: string; title?: string; className?: string; testId?: string }) {
  const { head, tail } = nameEnds(text)
  // `width`: in a table cell — a table gives a cell the width of its content, so a long name would take its whole
  // width; with a width of its own (a CSS length) the text is cut to it. `title`: a longer text than the one shown
  return (
    <span className={`flex min-w-0 ${className}`} style={width ? { width } : undefined} title={title ?? text} data-testid={testId}>
      <span className="min-w-0 truncate">{head}</span>
      {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
    </span>
  )
}

/** The dot of a state, for a marker that is part of a button (the button says the state in its own name) */
export function Dot({ state, className = '' }: { state: UiState; className?: string }) {
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${STATE_CLASSES[state].dot} ${className}`} aria-hidden="true" data-state-dot={state} />
}

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-action'

/**
 * A flag in a row: a letter for something only some rows have (cut-outs, machining), with what it is and its text as
 * tooltip and accessible name. A click unfolds the row's details, where the text can be read and copied. `state`: the
 * flag asks for attention (a step that does not fit) and takes that state's colour; else it is neutral. `testId` names
 * the text the flag stands for (read by a screen reader and by the tests), `<testId>-flag` the button.
 */
export function ListFlag({ mark, label, text, state, open, onToggle, testId }: {
  mark: string; label: string; text: string; state?: UiState; open?: boolean; onToggle?: () => void; testId?: string
}) {
  const tone = state ? `${STATE_CLASSES[state].bg} ${STATE_CLASSES[state].soft}` : 'bg-white/10 text-chrome-secondary hover:bg-white/20 hover:text-chrome-text'
  return (
    <button type="button" className={`inline-block rounded px-1 align-top font-mono text-meta leading-4 ${tone} ${FOCUS}`} title={`${label}: ${text}`}
      aria-expanded={open} onClick={onToggle} data-testid={testId ? `${testId}-flag` : undefined} data-flag={mark} data-state={state}>
      <span aria-hidden="true">{mark}</span><span className="sr-only">{label}: <span data-testid={testId}>{text}</span></span>
    </button>
  )
}

/**
 * A state and a number: the dot in the state's colour and how many — no word, no frame. `label` says it in words for a
 * screen reader ("4 open design entries"), `title` lists what it counts. A click unfolds the row's details.
 */
export function CountMark({ count, state, label, title, open, onToggle, testId }: {
  count: number; state: UiState; label: string; title?: string; open?: boolean; onToggle?: () => void; testId?: string
}) {
  return (
    <button type="button" className={`inline-flex items-center gap-1 rounded px-0.5 align-top font-mono text-meta leading-4 tabular-nums text-chrome-secondary hover:text-chrome-text ${FOCUS}`}
      title={title ?? label} aria-label={label} aria-expanded={open} onClick={onToggle} data-testid={testId} data-state={state} data-count={count}>
      <Dot state={state} />{count}
    </button>
  )
}

/** A line of a row's details: what it is, then its text */
export function DetailLine({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="flex gap-2 text-meta leading-4" data-testid={testId}>
      <span className="w-28 shrink-0 text-chrome-muted">{label}</span>
      <span className="min-w-0 flex-1 break-words text-chrome-secondary">{children}</span>
    </div>
  )
}

/** The small button that opens and closes a list said once above a table ("which ▸") */
export function FoldButton({ open, onToggle, children, testId }: { open: boolean; onToggle: () => void; children: ReactNode; testId?: string }) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} data-testid={testId}
      className={`rounded px-1 text-meta text-info underline-offset-2 hover:underline ${FOCUS}`}>
      {children} <span aria-hidden="true" className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
    </button>
  )
}
