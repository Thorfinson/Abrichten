/**
 * Where the project store takes the id of something new and the time of a change from. In the window: a random id
 * and the clock. A script (scripts/edit-project.mjs) may name the ids of what its request creates and the time of
 * the change, so one request can create parts and join them, and the same request on the same file gives the same
 * file. Set for one action and taken back after it; nothing else sets them.
 */

/** A random id, as the store has always given (8 characters, letters and digits) */
export const randomId = (): string => Math.random().toString(36).slice(2, 10)

let idSource: (() => string | undefined) | null = null
let clock: (() => string) | null = null

/** The ids the next new things get, one call each; undefined from it (or no source): a random one */
export function setIdSource(fn: (() => string | undefined) | null): void {
  idSource = fn
}

/** The time every change is stamped with (an ISO string); null: the clock */
export function setClock(fn: (() => string) | null): void {
  clock = fn
}

/** The id of something new */
export const newId = (): string => idSource?.() ?? randomId()

/** The time of a change, as the project file holds it */
export const nowIso = (): string => clock?.() ?? new Date().toISOString()
