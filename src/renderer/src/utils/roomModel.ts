import {
  ROOM_ELEMENT_KINDS, ROOM_FACINGS, ROOM_VALUE_LIVES, ROOM_VALUE_STATUSES,
  type Room, type RoomElement, type RoomElementKind, type RoomFacing, type RoomKeepFree, type RoomKeepFreeZone, type RoomValue, type RoomValueLife,
  type RoomValueRecord, type RoomValueStatus
} from '../types/furniture'
import type { Lang, TranslatedText, Translations } from '../types/furniture'
import { cleanName, MAX_MM } from './validateProject'
import { TEXT_LANGS, appWordIn, cleanTranslations, textAt, withAppText, type AppText } from './texts'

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

/** One room element from a file or a script; null when it is not an object (it is dropped). Its translations are read
 *  as a file's are, with the project's text language where it is known (utils/texts cleanTranslations), and stand last. */
export function validateRoomElement(raw: unknown, textLanguage?: Lang): RoomElement | null {
  if (!isRecord(raw)) return null
  const { id, kind, name, position, width, height, depth, facing, tolerance, toleranceSides, keepFree, keepFreeZones, note, translations, ...rest } = raw
  const pos = isRecord(position) ? position : {}
  const { x, y, z, ...posRest } = pos
  const sides = cleanToleranceSides(toleranceSides)
  const zones = Array.isArray(keepFreeZones) ? keepFreeZones.filter(isRecord).map(cleanZone) : undefined
  const element: RoomElement = {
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
    ...(isTolerance(tolerance) ? { tolerance } : {}),
    ...(sides ? { toleranceSides: sides } : {}),
    ...(isRecord(keepFree) ? { keepFree: cleanKeepFree(keepFree) } : {}),
    ...(zones?.length ? { keepFreeZones: zones } : {}),
    ...(typeof note === 'string' ? { note } : {})
  }
  const texts = translations === undefined ? undefined : cleanTranslations(translations, 'roomElement', element, textLanguage).translations
  return texts ? { ...element, translations: texts } : element
}

const isTolerance = (v: unknown): v is number => isFiniteNum(v) && v >= 0 && v <= MAX_ROOM_TOLERANCE_MM

/** A tolerance per side: the entries whose key is a side and whose value a tolerance; none: undefined (dropped, reported) */
function cleanToleranceSides(v: unknown): Partial<Record<RoomFacing, number>> | undefined {
  if (!isRecord(v)) return undefined
  const out = Object.fromEntries(Object.entries(v).filter(([k, n]) => isRoomFacing(k) && isTolerance(n))) as Partial<Record<RoomFacing, number>>
  return Object.keys(out).length ? out : undefined
}

function cleanKeepFree(k: Record<string, unknown>): RoomKeepFree {
  const { depth, margin, ...rest } = k
  return { ...rest, depth: cleanRoomValue(depth, isReach), ...(margin !== undefined && margin !== null ? { margin: cleanRoomValue(margin, isReach) } : {}) }
}

/** A further zone (types RoomKeepFreeZone): its name one line, its depth and margin as for keepFree, a side's reach
 *  past the element any distance within ±MAX_MM (below 0: inside its extent); a side that is not one is dropped. */
function cleanZone(z: Record<string, unknown>): RoomKeepFreeZone {
  const { name, sides, ...rest } = z
  const label = cleanName(name, '')
  const reach = isRecord(sides)
    ? Object.fromEntries(Object.entries(sides).filter(([k]) => isRoomFacing(k)).map(([k, s]) => [k, cleanRoomValue(s, isCoordinate)])) as Partial<Record<RoomFacing, RoomValue>>
    : undefined
  return { ...(label ? { name: label } : {}), ...cleanKeepFree(rest), ...(reach && Object.keys(reach).length ? { sides: reach } : {}) }
}

/**
 * The room of a file or a script: `{ elements: [...] }`; undefined when it is not an object (dropped and
 * reported). An element without an id gets one, an id used twice a new one (the first keeps it, so a cutout
 * that names it keeps pointing at the first). Unknown fields stay, on the room and on every element.
 */
export function validateRoom(raw: unknown, textLanguage?: Lang): Room | undefined {
  if (!isRecord(raw)) return undefined
  const { elements, ...rest } = raw
  const seen = new Set<string>()
  const list = (Array.isArray(elements) ? elements : []).flatMap((e): RoomElement[] => {
    const el = validateRoomElement(e, textLanguage)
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
 *
 * Where it comes from and why go with a replaced value in both languages (spec 13): the translations of its source and
 * reason go with it into its history ("width.history[2].source"); at the value's own place stays the one of its source
 * where the new value comes from the same, and none that was the old value's own otherwise.
 */
export function withHistory(before: RoomElement | undefined, next: RoomElement): RoomElement {
  if (!before) return next
  // the values replaced: their place in the element, and the place of the record each left in its history
  const moved: { place: string; k: number }[] = []
  const keep = (place: string, old: RoomValue | undefined, now: RoomValue): RoomValue => {
    if (!old || now.history) return now
    const same = old.value === now.value && old.status === now.status && (old.at ?? 'min') === (now.at ?? 'min')
    if (same) return old.history ? { ...now, history: old.history } : now
    // an open value that said nothing else was no reading: nothing to keep
    // text-ok: only whether it said anything, in either language its field is in
    if (old.status === 'open' && !old.source && !old.reason && !old.history) return now
    const { history: earlier = [], ...record } = old
    moved.push({ place, k: earlier.length })
    return { ...now, history: [...earlier, record] }
  }
  const pos = { ...next.position, x: keep('position.x', before.position.x, next.position.x), y: keep('position.y', before.position.y, next.position.y), z: keep('position.z', before.position.z, next.position.z) }
  const out: RoomElement = {
    ...next,
    position: pos,
    width: keep('width', before.width, next.width),
    height: keep('height', before.height, next.height),
    depth: keep('depth', before.depth, next.depth),
    ...(next.keepFree ? { keepFree: {
      ...next.keepFree,
      depth: keep('keepFree.depth', before.keepFree?.depth, next.keepFree.depth),
      ...(next.keepFree.margin ? { margin: keep('keepFree.margin', before.keepFree?.margin, next.keepFree.margin) } : {})
    } } : {}),
    // the further zones, by their place in the list
    ...(next.keepFreeZones ? { keepFreeZones: next.keepFreeZones.map((z, i) => {
      const old = before.keepFreeZones?.[i]
      return { ...z, depth: keep(`keepFreeZones[${i}].depth`, old?.depth, z.depth), ...(z.margin ? { margin: keep(`keepFreeZones[${i}].margin`, old?.margin, z.margin) } : {}) }
    }) } : {})
  }
  return moved.length && before.translations ? withMovedTexts(before, out, moved) : out
}

/** The translations of the source and reason of each replaced value moved with it into its history (withHistory) */
function withMovedTexts(before: RoomElement, next: RoomElement, moved: readonly { place: string; k: number }[]): RoomElement {
  const t: Translations = { ...(next.translations ?? {}) }
  const same = (a: TranslatedText | undefined, b: TranslatedText): boolean => JSON.stringify(a) === JSON.stringify(b)
  let changed = false
  for (const lang of TEXT_LANGS) {
    const block: Record<string, TranslatedText> = { ...(t[lang] ?? {}) }
    for (const { place, k } of moved) {
      for (const field of ['source', 'reason'] as const) {
        const path = `${place}.${field}`
        const r = before.translations?.[lang]?.[path]
        if (!r) continue
        const kept = `${place}.history[${k}].${field}`
        if (!(kept in block)) { block[kept] = r; changed = true }
        // the record at the value's own place was the old value's: it leaves with it, unless the new value says the same
        if (same(block[path], r) && textAt(next, path).text !== textAt(before, path).text) { delete block[path]; changed = true }
      }
    }
    if (Object.keys(block).length) t[lang] = block
    else delete t[lang]
  }
  if (!changed) return next
  const { translations: _old, ...rest } = next
  return Object.keys(t).length ? { ...rest, translations: t } : rest
}

/** Every open value of the box, named once */
export const openOf = (box: RoomBox): string[] => [...new Set(ROOM_AXES.flatMap((a) => box[a].open))]

/** The box as plain numbers, or null while any side of it is open */
export function knownBox(box: RoomBox): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null {
  const { x, y, z } = box
  if (x.lo === null || x.hi === null || y.lo === null || y.hi === null || z.lo === null || z.hi === null) return null
  return { minX: x.lo, maxX: x.hi, minY: y.lo, maxY: y.hi, minZ: z.lo, maxZ: z.hi }
}

/** A tolerance per side of a box: how far each side may lie further out, mm */
export type SideTolerance = Record<RoomFacing, number>

/** The element's tolerance on each side of its box (decision 0133): the side's own (toleranceSides), else the one
 *  tolerance, else 0 */
export function toleranceOf(e: Pick<RoomElement, 'tolerance' | 'toleranceSides'>): SideTolerance {
  const all = e.tolerance ?? 0
  return Object.fromEntries(ROOM_FACINGS.map((f) => [f, e.toleranceSides?.[f] ?? all])) as SideTolerance
}

/** The largest tolerance of any side (what a list shows as "± …" when it names one) */
export const largestTolerance = (e: Pick<RoomElement, 'tolerance' | 'toleranceSides'>): number => Math.max(0, ...Object.values(toleranceOf(e)))

/** The box grown on every known side: by `by` mm, or each side by its own tolerance */
export function grownBox(box: RoomBox, by: number | SideTolerance): RoomBox {
  const t = (f: RoomFacing): number => (typeof by === 'number' ? by : by[f])
  if (ROOM_FACINGS.every((f) => !t(f))) return box
  const g = (s: Span, a: RoomAxis): Span => ({ lo: s.lo === null ? null : s.lo - t(`-${a}`), hi: s.hi === null ? null : s.hi + t(`+${a}`), open: s.open })
  return { x: g(box.x, 'x'), y: g(box.y, 'y'), z: g(box.z, 'z') }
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
  return e.keepFree ? zoneBox(e, e.keepFree, 'keepFree') : null
}

/** A zone's box in front of the element: `path` names its values in the file ("keepFree", "keepFreeZones[1]") */
function zoneBox(e: RoomElement, zone: RoomKeepFree & Pick<RoomKeepFreeZone, 'sides'>, path: string): RoomBox {
  const f = facingOf(e)
  const box = elementBox(e)
  if (!f) return { x: { lo: null, hi: null, open: ['facing'] }, y: { lo: null, hi: null, open: ['facing'] }, z: { lo: null, hi: null, open: ['facing'] } }
  const { axis, sign } = facingAxis(f)
  const d = valueOf(zone.depth)
  const m = zone.margin ? valueOf(zone.margin) : 0
  const dOpen = d === null ? [`${path}.depth`] : []
  // how far the zone reaches past the element on one side: its own reach, else the margin
  const reach = (side: RoomFacing): { by: number | null; open: string[] } => {
    const own = zone.sides?.[side]
    if (own) { const v = valueOf(own); return { by: v, open: v === null ? [`${path}.sides.${side}`] : [] } }
    return { by: m, open: m === null ? [`${path}.margin`] : [] }
  }
  const out = {} as RoomBox
  for (const a of ROOM_AXES) {
    const s = box[a]
    if (a === axis) {
      out[a] = sign > 0
        ? { lo: s.hi, hi: s.hi !== null && d !== null ? s.hi + d : null, open: [...s.open, ...dOpen] }
        : { lo: s.lo !== null && d !== null ? s.lo - d : null, hi: s.lo, open: [...s.open, ...dOpen] }
    } else {
      const low = reach(`-${a}`), high = reach(`+${a}`)
      out[a] = {
        lo: s.lo !== null && low.by !== null ? s.lo - low.by : null, hi: s.hi !== null && high.by !== null ? s.hi + high.by : null,
        open: [...s.open, ...new Set([...low.open, ...high.open])]
      }
    }
  }
  return out
}

/** Every zone to keep free at the element (decision 0133): `keepFree` (zone undefined) and each of `keepFreeZones`
 *  (zone: its index), with its name */
export function keepFreeBoxes(e: RoomElement): { zone?: number; name?: string; box: RoomBox }[] {
  return [
    ...(e.keepFree ? [{ box: zoneBox(e, e.keepFree, 'keepFree') }] : []),
    // text-ok: the zone's name as the file holds it, for the record; a view says it in a language by `zone` (utils/roomText)
    ...(e.keepFreeZones ?? []).map((z, i) => ({ zone: i, ...(z.name ? { name: z.name } : {}), box: zoneBox(e, z, `keepFreeZones[${i}]`) }))
  ]
}

/** Every open value of an element, by the name the file uses ("position.x", "depth", "keepFree.margin") */
export function openValues(e: RoomElement): string[] {
  const box = openOf(elementBox(e))
  const keep = e.keepFree ? [...(valueOf(e.keepFree.depth) === null ? ['keepFree.depth'] : []), ...(e.keepFree.margin && valueOf(e.keepFree.margin) === null ? ['keepFree.margin'] : [])] : []
  const zones = roomValues(e).filter(({ field, value }) => field.startsWith('keepFreeZones') && valueOf(value) === null).map(({ field }) => field)
  return [...box, ...keep, ...zones]
}

/** All values of an element with the name the file uses, in file order (the check view of the room as measured) */
export function roomValues(e: RoomElement): { field: string; value: RoomValue }[] {
  const zone = (z: RoomKeepFree & Pick<RoomKeepFreeZone, 'sides'>, path: string): { field: string; value: RoomValue }[] => [
    { field: `${path}.depth`, value: z.depth }, ...(z.margin ? [{ field: `${path}.margin`, value: z.margin }] : []),
    ...Object.entries(z.sides ?? {}).map(([side, value]) => ({ field: `${path}.sides.${side}`, value: value as RoomValue }))
  ]
  return [
    ...ROOM_AXES.map((a) => ({ field: `position.${a}`, value: e.position[a] })),
    ...ROOM_AXES.map((a) => ({ field: SIZE_OF[a], value: e[SIZE_OF[a]] })),
    ...(e.keepFree ? zone(e.keepFree, 'keepFree') : []),
    ...(e.keepFreeZones ?? []).flatMap((z, i) => zone(z, `keepFreeZones[${i}]`))
  ]
}

/** The room's elements, by id */
export function roomElementsById(room: Room | undefined): Map<string, RoomElement> {
  return new Map((room?.elements ?? []).map((e) => [e.id, e]))
}

/**
 * A new room started from its corner (decision 0257): the back wall, the left wall and the floor, their finished
 * surfaces on the planes z = 0, x = 0 and y = 0 that meet at the origin (decision 0040). Those coordinates are the
 * corner by how the axes are laid, not a measurement: they are "assumed", with `source` saying so; every size
 * (length, height, thickness) is open until it is measured. Drawn past the model (utils/roomDrawing). `taken`: ids
 * the room has already; a name a new element would take gets a fresh id. The names and the source are the app's words:
 * given in both languages (`AppText`) with `language`, each is written in both at once (utils/texts withAppText,
 * decision 0427) — in the project's text language, the other beside it; in `writing` only where the project states none.
 */
export function cornerRoomElements(
  names: Record<'back' | 'left' | 'floor', string | AppText>, source: string | AppText, taken: ReadonlySet<string> = new Set(),
  language?: { textLanguage: Lang | undefined; writing: Lang }
): RoomElement[] {
  const writing = language?.writing ?? 'de'
  const plain = (w: string | AppText): string => (typeof w === 'string' ? w : appWordIn(w, writing))
  const at0 = (at?: 'max'): RoomValue => ({ value: 0, status: 'assumed', source: plain(source), ...(at ? { at } : {}) })
  const open = (): RoomValue => ({ status: 'open' })
  const id = (want: string): string => (taken.has(want) ? crypto.randomUUID() : want)
  // the name and the source of each corner coordinate in both languages, where they are given so
  const said = (e: RoomElement, name: string | AppText): RoomElement => {
    if (!language) return e
    let out = typeof name === 'string' ? e : withAppText('roomElement', e, 'name', name, language.textLanguage, writing)
    if (typeof source !== 'string') for (const axis of ['x', 'y', 'z'] as const) out = withAppText('roomElement', out, `position.${axis}.source`, source, language.textLanguage, writing)
    return out
  }
  return [
    said({ id: id('wall-back'), kind: 'wall', name: plain(names.back), facing: '+z',
      position: { x: at0(), y: at0(), z: at0('max') }, width: open(), height: open(), depth: open() }, names.back),
    said({ id: id('wall-left'), kind: 'wall', name: plain(names.left), facing: '+x',
      position: { x: at0('max'), y: at0(), z: at0() }, width: open(), height: open(), depth: open() }, names.left),
    said({ id: id('floor'), kind: 'floor', name: plain(names.floor), facing: '+y',
      position: { x: at0(), y: at0('max'), z: at0() }, width: open(), height: open(), depth: open() }, names.floor)
  ]
}
