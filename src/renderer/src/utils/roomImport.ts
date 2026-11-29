import type { Room, RoomElement } from '../types/furniture'
import { validateRoom, validateRoomElement } from './roomModel'
import { describeLoadChanges, formatLoadChange } from './loadChanges'
import { isRepair } from './changedFile'

/**
 * A room from a JSON description, in the window as without it (spec 07 item 8): the same reading as a file and the
 * same refusal as the headless path (scripts/edit-project.mjs). A description that reading would change — a value
 * without a known status, an unusable number, an unknown kind — is not taken silently: what would change is said,
 * in the load report's words (utils/loadChanges), and that element is refused. Unknown fields are kept and said.
 */

/** What reading a room description would change in it, each change in the load report's words; empty: nothing */
export function roomReadingChanges(room: unknown, lang: string): string[] {
  const raw = { room }
  const cleaned = { room: validateRoom(structuredClone(room)) }
  return describeLoadChanges(raw, cleaned).filter(isRepair).map((c) => formatLoadChange(c, lang))
}

/** What reading would keep but say: an unknown field kept as it is */
function roomReadingNotes(room: unknown, lang: string): string[] {
  const cleaned = { room: validateRoom(structuredClone(room)) }
  return describeLoadChanges({ room }, cleaned).filter((c) => c.kind === 'unknown').map((c) => formatLoadChange(c, lang))
}

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface RoomImportEntry {
  /** Its place in the description, from 1 */
  n: number
  /** The element as it will be stored; null when it is refused before it could be read */
  element: RoomElement | null
  /** Its name in the description, or its place */
  name: string
  /** Why it is refused (one line each); empty: it is taken */
  refused: string[]
  /** What is said but not refused: an unknown field kept, an id given */
  notes: string[]
  /** An element with its id is in the room now: adding replaces it (keeping replaced values in their history) */
  replaces: boolean
}

export type RoomImportRead =
  | { ok: true; entries: RoomImportEntry[]; /** fields of the room besides its elements, kept on replacing */ rest: Record<string, unknown> }
  | { ok: false; error: string }

/** Longest description read, characters (a real room is a few kB) */
export const MAX_ROOM_DESCRIPTION_CHARS = 5_000_000

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A description as text: a room `{ "elements": [...] }`, a list of elements `[...]`, or a project file whose room
 * is taken. `current`: the room now, to say which element replaces one. `newId` gives an element without an id
 * its id here, once, so what is shown is what is stored.
 */
export function readRoomDescription(text: string, current: Room | undefined, t: Translate, lang: string, newId: () => string = () => crypto.randomUUID()): RoomImportRead {
  if (text.length > MAX_ROOM_DESCRIPTION_CHARS) return { ok: false, error: t('room.import.tooLarge') }
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch (e) { return { ok: false, error: t('room.import.notJson', { reason: (e as Error).message }) } }
  const room = Array.isArray(parsed) ? { elements: parsed }
    : isRecord(parsed) && Array.isArray(parsed.elements) ? parsed
    : isRecord(parsed) && isRecord(parsed.room) && Array.isArray(parsed.room.elements) ? parsed.room
    : null
  if (!room) return { ok: false, error: t('room.import.noRoom') }
  const { elements, ...rest } = room as Record<string, unknown> & { elements: unknown[] }
  const now = new Set((current?.elements ?? []).map((e) => e.id))
  const seen = new Set<string>()
  const entries = elements.map((raw, i): RoomImportEntry => {
    const n = i + 1
    if (!isRecord(raw)) return { n, element: null, name: t('room.import.entry', { n }), refused: [t('room.import.notObject')], notes: [], replaces: false }
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name : t('room.import.entry', { n })
    const notes: string[] = []
    let given = raw
    if (typeof raw.id !== 'string' || !raw.id) {
      given = { ...raw, id: newId() }
      notes.push(t('room.import.idGiven', { id: given.id }))
    }
    const id = given.id as string
    if (seen.has(id)) return { n, element: null, name, refused: [t('room.import.idTwice', { id })], notes, replaces: false }
    seen.add(id)
    const one = { elements: [given] }
    const refused = roomReadingChanges(one, lang)
    notes.push(...roomReadingNotes(one, lang))
    const element = refused.length ? null : validateRoomElement(structuredClone(given))
    return { n, element, name, refused, notes, replaces: !!element && now.has(element.id) }
  })
  return { ok: true, entries, rest }
}

/** The elements a read takes (not refused) */
export const takenElements = (entries: RoomImportEntry[]): RoomElement[] => entries.flatMap((e) => (e.element && !e.refused.length ? [e.element] : []))

/**
 * The room after the import: `replace` the whole room by the elements taken (with the description's own room
 * fields), or `merge` them into the room now — an element with an id the room has replaces it, the others are
 * added at the end. The store keeps every replaced value in its history (useProjectStore setRoom).
 */
export function importedRoom(current: Room | undefined, read: Extract<RoomImportRead, { ok: true }>, mode: 'replace' | 'merge'): Room {
  const taken = takenElements(read.entries)
  if (mode === 'replace') return { ...read.rest, elements: taken }
  const byId = new Map(taken.map((e) => [e.id, e]))
  const list = current?.elements ?? []
  const ids = new Set(list.map((e) => e.id))
  return { ...(current ?? {}), elements: [...list.map((e) => byId.get(e.id) ?? e), ...taken.filter((e) => !ids.has(e.id))] }
}
