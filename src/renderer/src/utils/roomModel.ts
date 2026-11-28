import {
  ROOM_ELEMENT_KINDS, ROOM_FACINGS, ROOM_VALUE_LIVES, ROOM_VALUE_STATUSES,
  type Room, type RoomElement, type RoomElementKind, type RoomFacing, type RoomKeepFree, type RoomValue, type RoomValueLife,
  type RoomValueRecord, type RoomValueStatus
} from '../types/furniture'
import { cleanName, MAX_MM } from './validateProject'

/**
 * The room as reference geometry (spec 07): what a room element is, how its values are read from a file or a
 * script, and where it lies as far as its values are known. The checks against the parts are in
 * utils/roomChecks. The room never counts as a part: nothing that counts (lists, totals, nesting, boring,
 * drawings, statics, assembly steps) reads `Project.room`; a guard test keeps it so
 * (tests/unit/room-never-counts.test.mjs).
 *
 * Axes as for the parts (decision 0040): x from left to right, y up, z from the back wall towards the front;
 * an element is a box along these axes, placed like an unrotated board.
 */

/** Largest tolerance a room element may give, ± mm */
export const MAX_ROOM_TOLERANCE_MM = 1000

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A position: within ±MAX_MM, as a part's */
const isCoordinate = (n: number): boolean => Math.abs(n) <= MAX_MM
/** A size: above 0, at most MAX_MM, as a part's */
const isSize = (n: number): boolean => n > 0 && n <= MAX_MM
/** A depth or margin of a keep-free zone: 0 or more */
const isReach = (n: number): boolean => n >= 0 && n <= MAX_MM

export const isRoomValueStatus = (v: unknown): v is RoomValueStatus => ROOM_VALUE_STATUSES.includes(v as RoomValueStatus)
export const isRoomElementKind = (v: unknown): v is RoomElementKind => ROOM_ELEMENT_KINDS.includes(v as RoomElementKind)
export const isRoomFacing = (v: unknown): v is RoomFacing => ROOM_FACINGS.includes(v as RoomFacing)

const AT: readonly string[] = ['min', 'middle', 'max']
const isLife = (v: unknown): v is RoomValueLife => ROOM_VALUE_LIVES.includes(v as RoomValueLife)

/**
 * A room value as a file or a script gives it: `{ value, status, source?, at?, life?, reason?, history? }`.
 * Every value carries its status: one without a known status is open, and so is one whose number is
 * unusable; an open value keeps no number (never 0). `at` (which side of the element a position gives) only
 * on a position. The earlier values in `history` are read by the same rules. What is dropped the load report
 * says (utils/loadChanges). Unknown fields stay.
 */
export function cleanRoomValue(v: unknown, usable: (n: number) => boolean, position = false): RoomValue {
  if (!isRecord(v)) return { status: 'open' }
  const { history, ...rest } = v
  const records = Array.isArray(history) ? history.filter(isRecord).map((h) => cleanRecord(h, usable, position)) : []
  return { ...cleanRecord(rest, usable, position), ...(records.length ? { history: records } : {}) }
}

function cleanRecord(v: Record<string, unknown>, usable: (n: number) => boolean, position: boolean): RoomValueRecord {
  const { value, status, source, at, life, reason, ...rest } = v
  const src = typeof source === 'string' ? cleanName(source, '') || undefined : undefined
  const why = typeof reason === 'string' ? cleanName(reason, '') || undefined : undefined
  const known = isRoomValueStatus(status) && status !== 'open' && isFiniteNum(value) && usable(value)
  return {
    ...rest,
    ...(known ? { value: value as number, status: status as RoomValueStatus } : { status: 'open' as const }),
    ...(src ? { source: src } : {}),
    ...(position && AT.includes(at as string) ? { at: at as RoomValue['at'] } : {}),
    ...(isLife(life) ? { life } : {}),
    ...(why ? { reason: why } : {})
  }
}

/** One room element from a file or a script; null when it is not an object (it is dropped). */
export function validateRoomElement(raw: unknown): RoomElement | null {
  if (!isRecord(raw)) return null
  const { id, kind, name, position, width, height, depth, facing, tolerance, keepFree, note, ...rest } = raw
  const pos = isRecord(position) ? position : {}
  const { x, y, z, ...posRest } = pos
  return {
    ...rest,
    id: typeof id === 'string' && id ? id : crypto.randomUUID(),
    // an unknown kind is checked as a solid box: reported, never silently waved through
    kind: isRoomElementKind(kind) ? kind : 'box',
    name: cleanName(name, 'Raumelement'),
    position: { ...posRest, x: cleanRoomValue(x, isCoordinate, true), y: cleanRoomValue(y, isCoordinate, true), z: cleanRoomValue(z, isCoordinate, true) },
    width: cleanRoomValue(width, isSize),
    height: cleanRoomValue(height, isSize),
    depth: cleanRoomValue(depth, isSize),
    ...(isRoomFacing(facing) ? { facing } : {}),
    ...(isFiniteNum(tolerance) && tolerance >= 0 && tolerance <= MAX_ROOM_TOLERANCE_MM ? { tolerance } : {}),
    ...(isRecord(keepFree) ? { keepFree: cleanKeepFree(keepFree) } : {}),
    ...(typeof note === 'string' ? { note } : {})
  }
}

function cleanKeepFree(k: Record<string, unknown>): RoomKeepFree {
  const { depth, margin, ...rest } = k
  return { ...rest, depth: cleanRoomValue(depth, isReach), ...(margin !== undefined && margin !== null ? { margin: cleanRoomValue(margin, isReach) } : {}) }
}

/**
 * The room of a file or a script: `{ elements: [...] }`; undefined when it is not an object (dropped and
 * reported). An element without an id gets one, an id used twice a new one (the first keeps it, so a cutout
 * that names it keeps pointing at the first). Unknown fields stay, on the room and on every element.
 */
export function validateRoom(raw: unknown): Room | undefined {
  if (!isRecord(raw)) return undefined
  const { elements, ...rest } = raw
  const seen = new Set<string>()
  const list = (Array.isArray(elements) ? elements : []).flatMap((e): RoomElement[] => {
    const el = validateRoomElement(e)
    if (!el) return []
    const id = seen.has(el.id) ? crypto.randomUUID() : el.id
    seen.add(id)
    return [id === el.id ? el : { ...el, id }]
  })
  return { ...rest, elements: list }
}

// ── Where an element lies, as far as it is known ─────────────────────────────

/** The number of a room value, or null when it is open (also when it is superseded: kept, never used). */
export const valueOf = (v: RoomValue | undefined): number | null =>
  v && v.status !== 'open' && v.life !== 'superseded' && isFiniteNum(v.value) ? v.value : null

export type RoomAxis = 'x' | 'y' | 'z'
export const ROOM_AXES: readonly RoomAxis[] = ['x', 'y', 'z']
/** The size along each axis, as for a board: width along x, height along y, depth along z */
export const SIZE_OF: Record<RoomAxis, 'width' | 'height' | 'depth'> = { x: 'width', y: 'height', z: 'depth' }

/** Where something lies along one axis as far as it is known: `lo`/`hi` null when a value it needs is open;
 *  `open` names those values ("position.x", "depth", "keepFree.depth"). */
export interface Span { lo: number | null; hi: number | null; open: string[] }
export type RoomBox = Record<RoomAxis, Span>

/** The element's box, as far as its values are known. A position gives the side it says (`at`): the min side
 *  (left, bottom, back) at start; the other side then also needs the size, and a middle needs it for both. */
export function elementBox(e: RoomElement): RoomBox {
  const span = (a: RoomAxis): Span => {
    const p = valueOf(e.position[a]), s = valueOf(e[SIZE_OF[a]])
    const at = e.position[a].at ?? 'min'
    const open = [...(p === null ? [`position.${a}`] : []), ...(s === null ? [SIZE_OF[a]] : [])]
    if (p === null) return { lo: null, hi: null, open }
    if (at === 'max') return { lo: s === null ? null : p - s, hi: p, open }
    if (at === 'middle') return { lo: s === null ? null : p - s / 2, hi: s === null ? null : p + s / 2, open }
    return { lo: p, hi: s === null ? null : p + s, open }
  }
  return { x: span('x'), y: span('y'), z: span('z') }
}

/**
 * The element `next` as it replaces `before` (same id): every value whose number, status or side changed keeps
 * the value it replaces in its history, with that value's reason, so a new measurement supersedes the old one
 * and the old one stays (spec 07). A value that brings its own history is taken as it is (the outside tool is
 * the source of the room data then). Values that did not change keep their history.
 */
export function withHistory(before: RoomElement | undefined, next: RoomElement): RoomElement {
  if (!before) return next
  const keep = (old: RoomValue | undefined, now: RoomValue): RoomValue => {
    if (!old || now.history) return now
    const same = old.value === now.value && old.status === now.status && (old.at ?? 'min') === (now.at ?? 'min')
    if (same) return old.history ? { ...now, history: old.history } : now
    // an open value that said nothing else was no reading: nothing to keep
    if (old.status === 'open' && !old.source && !old.reason && !old.history) return now
    const { history: earlier = [], ...record } = old
    return { ...now, history: [...earlier, record] }
  }
  const pos = { ...next.position, x: keep(before.position.x, next.position.x), y: keep(before.position.y, next.position.y), z: keep(before.position.z, next.position.z) }
  return {
    ...next,
    position: pos,
    width: keep(before.width, next.width),
    height: keep(before.height, next.height),
    depth: keep(before.depth, next.depth),
    ...(next.keepFree ? { keepFree: {
      ...next.keepFree,
      depth: keep(before.keepFree?.depth, next.keepFree.depth),
      ...(next.keepFree.margin ? { margin: keep(before.keepFree?.margin, next.keepFree.margin) } : {})
    } } : {})
  }
}

/** Every open value of the box, named once */
export const openOf = (box: RoomBox): string[] => [...new Set(ROOM_AXES.flatMap((a) => box[a].open))]

/** The box as plain numbers, or null while any side of it is open */
export function knownBox(box: RoomBox): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null {
  const { x, y, z } = box
  if (x.lo === null || x.hi === null || y.lo === null || y.hi === null || z.lo === null || z.hi === null) return null
  return { minX: x.lo, maxX: x.hi, minY: y.lo, maxY: y.hi, minZ: z.lo, maxZ: z.hi }
}

/** The box grown by `by` mm on every known side (a tolerance) */
export function grownBox(box: RoomBox, by: number): RoomBox {
  if (!by) return box
  const g = (s: Span): Span => ({ lo: s.lo === null ? null : s.lo - by, hi: s.hi === null ? null : s.hi + by, open: s.open })
  return { x: g(box.x), y: g(box.y), z: g(box.z) }
}

/** The side that faces the room: as given, a floor up when it says none */
export function facingOf(e: Pick<RoomElement, 'facing' | 'kind'>): RoomFacing | undefined {
  return e.facing ?? (e.kind === 'floor' ? '+y' : undefined)
}
/** A facing as an axis and the direction it points to */
export const facingAxis = (f: RoomFacing): { axis: RoomAxis; sign: 1 | -1 } => ({ axis: f[1] as RoomAxis, sign: f[0] === '+' ? 1 : -1 })

/** Solid for the room check: a part may not reach into it. An opening has no body: it frees the wall it is in. */
export const isSolid = (kind: RoomElementKind): boolean => kind !== 'opening'
/** A surface a part keeps a gap to (shown for the selected part): a wall, also a ceiling, and the floor */
export const isSurface = (kind: RoomElementKind): boolean => kind === 'wall' || kind === 'floor'

/**
 * The zone in front of an element that must stay free, as far as its values are known: on the facing side
 * from the element's face out to `keepFree.depth`, and on the other two axes the element's extent with the
 * margin round it. Null when the element has none. Without a facing it is not known where the zone lies.
 */
export function keepFreeBox(e: RoomElement): RoomBox | null {
  if (!e.keepFree) return null
  const f = facingOf(e)
  const box = elementBox(e)
  if (!f) return { x: { lo: null, hi: null, open: ['facing'] }, y: { lo: null, hi: null, open: ['facing'] }, z: { lo: null, hi: null, open: ['facing'] } }
  const { axis, sign } = facingAxis(f)
  const d = valueOf(e.keepFree.depth)
  const m = e.keepFree.margin ? valueOf(e.keepFree.margin) : 0
  const dOpen = d === null ? ['keepFree.depth'] : []
  const mOpen = m === null ? ['keepFree.margin'] : []
  const out = {} as RoomBox
  for (const a of ROOM_AXES) {
    const s = box[a]
    if (a === axis) {
      out[a] = sign > 0
        ? { lo: s.hi, hi: s.hi !== null && d !== null ? s.hi + d : null, open: [...s.open, ...dOpen] }
        : { lo: s.lo !== null && d !== null ? s.lo - d : null, hi: s.lo, open: [...s.open, ...dOpen] }
    } else {
      out[a] = { lo: s.lo !== null && m !== null ? s.lo - m : null, hi: s.hi !== null && m !== null ? s.hi + m : null, open: [...s.open, ...mOpen] }
    }
  }
  return out
}

/** Every open value of an element, by the name the file uses ("position.x", "depth", "keepFree.margin") */
export function openValues(e: RoomElement): string[] {
  const box = openOf(elementBox(e))
  const keep = e.keepFree ? [...(valueOf(e.keepFree.depth) === null ? ['keepFree.depth'] : []), ...(e.keepFree.margin && valueOf(e.keepFree.margin) === null ? ['keepFree.margin'] : [])] : []
  return [...box, ...keep]
}

/** All values of an element with the name the file uses, in file order (the check view of the room as measured) */
export function roomValues(e: RoomElement): { field: string; value: RoomValue }[] {
  return [
    ...ROOM_AXES.map((a) => ({ field: `position.${a}`, value: e.position[a] })),
    ...ROOM_AXES.map((a) => ({ field: SIZE_OF[a], value: e[SIZE_OF[a]] })),
    ...(e.keepFree ? [{ field: 'keepFree.depth', value: e.keepFree.depth }, ...(e.keepFree.margin ? [{ field: 'keepFree.margin', value: e.keepFree.margin }] : [])] : [])
  ]
}

/** The room's elements, by id */
export function roomElementsById(room: Room | undefined): Map<string, RoomElement> {
  return new Map((room?.elements ?? []).map((e) => [e.id, e]))
}
