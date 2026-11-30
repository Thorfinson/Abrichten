import { STATE_CLASSES, type UiState } from '../../utils/stateColors'

/**
 * How a light in the HUD looks, in one place for every light (ContextHUD, RoomHudPill, the findings light): its colour
 * is the worst state it counts (utils/stateColors, decision 0181) — red only for what is critical, amber for a warning,
 * never green for what is not known; an overlay switched on is the action blue (a switch, not a state).
 * `state`: the state to show, null when it counts nothing to look at.
 * A light never breaks inside itself: the row wraps between lights (decision 0284).
 */
export function lightClass(state: UiState | null, on: boolean): string {
  const base = 'h-5 shrink-0 whitespace-nowrap flex items-center gap-1 px-1.5 text-[10px] font-semibold uppercase tracking-wide cursor-pointer transition-colors'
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

/** A light's count and the word that says what it counts ("12 Teile"): in the light's colour, not in capitals */
export const LIGHT_COUNT = 'font-mono tabular-nums normal-case tracking-normal'

/** The word after a count ("Teile"): what the light counts (decision 0284) */
export const LIGHT_UNIT = 'normal-case tracking-normal font-normal'

/** A count that is no alarm (the joints): the light's own grey, never a state */
export const NEUTRAL_COUNT = `${LIGHT_COUNT} font-normal`

/** The dot between what a light counts and what it cannot decide */
export const LIGHT_SEP = 'normal-case font-normal text-chrome-hint'

/** What a light cannot decide (not checked, unsure, a value open), in the unknown colour with its word: "96 offen" —
 *  never a bare "?96" (decision 0284) */
export const UNKNOWN_COUNT = `${LIGHT_COUNT} font-normal ${STATE_CLASSES.unknown.soft}`

/** The dot of a light whose check is being worked out (decision 0260): it pulses until the result of the model now is
 *  there (not where the person asked for less motion); the light's title says it in words */
export const COMPUTING_DOT = 'motion-safe:animate-pulse'
