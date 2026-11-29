import { STATE_CLASSES, type UiState } from '../../utils/stateColors'

/**
 * How a light in the HUD looks, in one place for every light (ContextHUD, RoomHudPill, the findings light): its colour
 * is the worst state it counts (utils/stateColors, decision 0181) — red only for what is critical, amber for a warning,
 * never green for what is not known; an overlay switched on is the action blue (a switch, not a state).
 * `state`: the state to show, null when it counts nothing to look at.
 */
export function lightClass(state: UiState | null, on: boolean): string {
  const base = 'h-5 flex items-center gap-1 px-1.5 text-[10px] font-semibold uppercase tracking-wide cursor-pointer transition-colors'
  if (state && state !== 'ok') {
    const c = STATE_CLASSES[state]
    return `${base} ${c.text} ${on ? c.bg : ''} hover:bg-chrome-surface`
  }
  return `${base} ${on ? 'bg-action/25 text-chrome-text hover:bg-action/35' : 'text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface'}`
}

/** The dot in front of a light's label */
export function lightDot(state: UiState | null, on: boolean): string {
  if (state && state !== 'ok') return `w-1.5 h-1.5 rounded-full ${STATE_CLASSES[state].dot}`
  return `w-1.5 h-1.5 rounded-full ${on ? 'bg-action' : 'border border-chrome-hint'}`
}

/** The "?N" of what a light cannot decide (not checked, unsure, a value open) */
export const UNKNOWN_COUNT = `font-mono tabular-nums ${STATE_CLASSES.unknown.soft}`

/** The dot of a light whose check is being worked out (decision 0260): it pulses until the result of the model now is
 *  there (not where the person asked for less motion); the light's title says it in words */
export const COMPUTING_DOT = 'motion-safe:animate-pulse'
