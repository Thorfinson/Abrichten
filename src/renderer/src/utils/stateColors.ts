/**
 * One colour per state, the same in every light, overlay, table and print (decision 0181). A state says what a check
 * found, or whether an output is released:
 *
 * - critical: does not hold, collides, cannot be put in, out of a limit — must change before it is built;
 * - warning: holds with care, to look at (a temporary support, two people, closer than a tolerance);
 * - unknown: the check cannot decide (a value is open, the result is unsure) — never read as ok;
 * - notChecked: the app does not check it here (no rating, a check it does not make);
 * - ok: checked, nothing found — no proof, so grey, never green (decision 0082);
 * - draft: a workshop output not released for cutting — "open: do not cut from it as it is", the same meaning as
 *   critical, and so its colour (SAME_MEANING);
 * - released: released for cutting, and the release holds — the one green: a person's release, not a check.
 *
 * `screen` is the colour on the dark chrome and the canvas, `soft` the lighter one for running text there, `print`
 * the colour on white paper. index.css mirrors `screen` and `soft` as `--color-state-*` for the classes below
 * (tests/unit/state-colors.test.mjs keeps the two the same, and keeps raw state colours out of the views it covers).
 */
export const UI_STATES = ['critical', 'warning', 'unknown', 'notChecked', 'ok', 'draft', 'released'] as const
export type UiState = (typeof UI_STATES)[number]

export interface StateColor {
  screen: string
  soft: string
  print: string
}

const CRITICAL: StateColor = { screen: '#ef4444', soft: '#fca5a5', print: '#b91c1c' }

export const STATE_COLORS: Record<UiState, StateColor> = {
  critical: CRITICAL,
  warning: { screen: '#f59e0b', soft: '#fcd34d', print: '#b45309' },
  unknown: { screen: '#a78bfa', soft: '#c4b5fd', print: '#6d28d9' },
  notChecked: { screen: '#94a3b8', soft: '#cbd5e1', print: '#64748b' },
  ok: { screen: '#a1a1aa', soft: '#d4d4d8', print: '#52525b' },
  draft: CRITICAL,
  released: { screen: '#34d399', soft: '#6ee7b7', print: '#15803d' }
}

/** States that share a colour because they mean the same: "open — not to be built or cut as it is" */
export const SAME_MEANING: readonly (readonly UiState[])[] = [['critical', 'draft']]

/** The Tailwind classes of a state on the dark chrome: text, soft text, a dot, a tinted background, a border */
export interface StateClasses {
  text: string
  soft: string
  dot: string
  bg: string
  border: string
}

// written out in full, so Tailwind finds every class in this file
export const STATE_CLASSES: Record<UiState, StateClasses> = {
  critical: { text: 'text-state-critical', soft: 'text-state-critical-soft', dot: 'bg-state-critical', bg: 'bg-state-critical/15', border: 'border-state-critical/60' },
  warning: { text: 'text-state-warning', soft: 'text-state-warning-soft', dot: 'bg-state-warning', bg: 'bg-state-warning/15', border: 'border-state-warning/60' },
  unknown: { text: 'text-state-unknown', soft: 'text-state-unknown-soft', dot: 'bg-state-unknown', bg: 'bg-state-unknown/15', border: 'border-state-unknown/60' },
  notChecked: { text: 'text-state-not-checked', soft: 'text-state-not-checked-soft', dot: 'bg-state-not-checked', bg: 'bg-state-not-checked/15', border: 'border-state-not-checked/60' },
  ok: { text: 'text-state-ok', soft: 'text-state-ok-soft', dot: 'bg-state-ok', bg: 'bg-state-ok/15', border: 'border-state-ok/60' },
  draft: { text: 'text-state-critical', soft: 'text-state-critical-soft', dot: 'bg-state-critical', bg: 'bg-state-critical/15', border: 'border-state-critical/60' },
  released: { text: 'text-state-released', soft: 'text-state-released-soft', dot: 'bg-state-released', bg: 'bg-state-released/15', border: 'border-state-released/60' }
}

/** The CSS variable of a state's screen colour (for inline styles that should follow the theme) */
export const stateVar = (s: UiState): string => `var(--color-state-${s === 'draft' ? 'critical' : s === 'notChecked' ? 'not-checked' : s})`

/** The worst first: what a list sorts by and a light shows */
export const STATE_RANK: Record<UiState, number> = { critical: 0, draft: 0, warning: 1, unknown: 2, notChecked: 3, ok: 4, released: 5 }

/** The state of a light that counts: critical when any critical, else warning when any warning, else unknown, else ok */
export function worstState(counts: Partial<Record<UiState, number>>): UiState {
  for (const s of ['critical', 'warning', 'unknown', 'notChecked'] as const) if ((counts[s] ?? 0) > 0) return s
  return 'ok'
}
