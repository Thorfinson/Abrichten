import type { RoomDrawnShape } from './roomDrawing'

/**
 * The labels of the room's open values on the model (decision 0295), calm as the key dimensions' (0250) and the
 * statics' (0285): short by default — the element's name, shortened, and a small "open" mark —, the full sentence
 * ("Wand hinten – offen: Breite, Höhe · bis über das Modell gezeichnet") while the pointer rests on it and while its
 * element is the one the room list has open. The labels give way to each other (components/layout/layoutRules
 * placeLabels); one that finds no room is a dot whose sentence opens on hover. Pure, so unit tests can import it.
 */

/** A short label keeps at most this many characters of the element's name */
export const ROOM_LABEL_MAX_CHARS = 18

/**
 * The element's name as a short label says it: the whitespace folded, a trailing remark in brackets dropped
 * ("Abfluss Ø 80 (Wanddurchführung)" → "Abfluss Ø 80"), and a name still longer than `max` cut at the last word
 * boundary that fits, with "…". A name that is all one long word is cut inside it. Never empty while the name is not.
 */
export function roomShortName(name: string, max = ROOM_LABEL_MAX_CHARS): string {
  const folded = name.replace(/\s+/g, ' ').trim()
  const bare = folded.replace(/\s*\([^()]*\)\s*$/, '').trim() || folded
  if (bare.length <= max) return bare
  const head = bare.slice(0, max - 1)
  const cut = head.search(/[\s,;:–-]+\S*$/)
  const word = cut > max / 3 ? head.slice(0, cut) : head
  return `${word.replace(/[\s,;:–-]+$/, '')}…`
}

export interface RoomLabelEntry {
  id: string
  shape: Exclude<RoomDrawnShape, 'box'>
  name: string
}

/**
 * The order the labels take their places in, so the same room always looks the same: the element the room list has
 * open first, then the markers (a connection is where a piece meets it), then the walls and the floor, each by name and
 * id. The first has the right of way.
 */
export function roomLabelOrder<T extends RoomLabelEntry>(entries: readonly T[], focused: string | null): T[] {
  const rank = (e: T): number => (e.id === focused ? 0 : e.shape === 'marker' ? 1 : 2)
  return [...entries].sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}
