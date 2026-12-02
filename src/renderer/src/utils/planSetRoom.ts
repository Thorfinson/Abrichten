import type { Room, RoomElement, RoomElementKind, RoomValue, RoomValueStatus } from '../types/furniture'
import { ROOM_AXES, SIZE_OF, elementBox, facingAxis, facingOf, isSurface, knownBox, openOf, type RoomAxis } from './roomModel'

/**
 * The room on a plan sheet (decision 0201): what of the room a sheet shows, and the dimensions measured from a room
 * corner. The room is reference geometry (spec 07): it is drawn and dimensioned, never counted, and a value that is
 * open is said, never drawn at a guessed place.
 *  - A wall or the floor whose finished face lies across the sheet (a wall beside the piece, the floor under it) is a
 *    face: a line with its body behind it. A wall the sheet looks at is the paper and is not drawn.
 *  - Every other element whose box is known is a shape: its outline, over the parts, so what lies behind a part shows.
 *  - Along each sheet axis the nearest face outside the parts is the reference (the low side first: the left wall, the
 *    floor, the back wall); the two references are the room corner. From it run the dimensions to the parts' ends
 *    and to each shape (a socket, a switch, a valve, a pipe by its middle, not along the way it stands out of its
 *    wall; a box, an opening, a skirting by its edges).
 *  - Every such dimension says how its value is known: the weakest status of the room values it rests on.
 * Sheet coordinates as in utils/planSet: mm, h to the right, v up.
 */

/** How a sheet sees the room (utils/planSet VIEW_FRAME) */
export interface SheetFrame { h: RoomAxis; hs: 1 | -1; v: RoomAxis; vs: 1 | -1; d: RoomAxis }

/** How a dimension's value is known: a room value's status, weakest first in WEAKNESS; 'model' rests on no room value */
export type Known = Exclude<RoomValueStatus, 'open'> | 'model'
/** From the firmest to the weakest: a dimension is as well known as the weakest value it rests on */
export const WEAKNESS: readonly Known[] = ['model', 'measured', 'computed', 'photo', 'estimated', 'assumed']
export interface Basis { known: Known; toCheck: boolean }

const weaker = (a: Basis, b: Basis): Basis => ({
  known: WEAKNESS.indexOf(a.known) >= WEAKNESS.indexOf(b.known) ? a.known : b.known,
  toCheck: a.toCheck || b.toCheck
})
const MODEL: Basis = { known: 'model', toCheck: false }
const basisOf = (v: RoomValue): Basis => ({ known: v.status === 'open' ? 'assumed' : v.status, toCheck: v.life === 'toCheck' })

/** What an element's place along a room axis rests on: its position and its size there */
const basisAlong = (e: RoomElement, a: RoomAxis): Basis => weaker(basisOf(e.position[a]), basisOf(e[SIZE_OF[a]]))

/** A wall's or the floor's finished face across the sheet */
export interface RoomFace {
  id: string
  name: string
  kind: RoomElementKind
  /** the sheet axis it stands across: 0 a wall beside (a vertical line), 1 the floor or a ceiling (a horizontal one) */
  axis: 0 | 1
  /** where the face lies on that axis, sheet mm */
  at: number
  /** the side its body lies on, away from the room: -1 toward smaller sheet values */
  body: 1 | -1
  basis: Basis
}

/** An element drawn as its outline */
export interface RoomShape {
  id: string
  name: string
  kind: RoomElementKind
  /** its box on the sheet: [h0, v0, h1, v1], h0 < h1, v0 < v1 */
  box: [number, number, number, number]
  /** what its place along h and along v rests on */
  basis: [Basis, Basis]
  /** the sheet axis it stands out along (its facing), when that lies on the sheet */
  out?: 0 | 1
}

export interface RoomOnSheet {
  faces: RoomFace[]
  shapes: RoomShape[]
  /** elements not drawn because a value is open: their name and the open values, as the file names them */
  open: { id: string; name: string; values: string[] }[]
}

const POINT_KINDS: ReadonlySet<RoomElementKind> = new Set(['socket', 'switch', 'valve', 'pipe'])
const EPS = 1e-6

/**
 * The room as a sheet shows it. A section leaves out what lies wholly between the viewer and its plane, as for the
 * parts. A surface that faces the viewer or away is not drawn; one without a facing is drawn as a shape.
 * Each keeps its element's name as the file holds it: a key of the ticks; the sheet names the element by its id in the
 * print's language when it draws it (utils/planSet, spec 13).
 */
export function roomOnSheet(room: Room | undefined, frame: SheetFrame, section?: number): RoomOnSheet {
  const out: RoomOnSheet = { faces: [], shapes: [], open: [] }
  for (const e of room?.elements ?? []) {
    const box = elementBox(e)
    const known = knownBox(box)
    // text-ok: the name as the file holds it, a key; the sheet names the element by its id through the resolver
    if (!known) { out.open.push({ id: e.id, name: e.name, values: openOf(box) }); continue }
    const lo = { x: known.minX, y: known.minY, z: known.minZ }, hi = { x: known.maxX, y: known.maxY, z: known.maxZ }
    if (section !== undefined && lo[frame.d] >= section - EPS) continue
    const facing = facingOf(e)
    if (isSurface(e.kind) && facing) {
      const { axis, sign } = facingAxis(facing)
      if (axis === frame.d) continue   // the wall the sheet looks at (or from behind): the paper
      const sheetAxis: 0 | 1 = axis === frame.h ? 0 : 1
      const s = sheetAxis === 0 ? frame.hs : frame.vs
      const face = sign > 0 ? hi[axis] : lo[axis]
      // text-ok: as above, a key; the sheet names the face by its id through the resolver
      out.faces.push({ id: e.id, name: e.name, kind: e.kind, axis: sheetAxis, at: s * face + 0, body: (-sign * s) as 1 | -1, basis: basisAlong(e, axis) })
      continue
    }
    const span = (a: RoomAxis, s: 1 | -1): [number, number] => {
      const p = s * lo[a] + 0, q = s * hi[a] + 0
      return [Math.min(p, q), Math.max(p, q)]
    }
    const [h0, h1] = span(frame.h, frame.hs), [v0, v1] = span(frame.v, frame.vs)
    const outAxis = facing ? facingAxis(facing).axis : undefined
    // text-ok: as above, a key; the sheet names the shape by its id through the resolver
    out.shapes.push({ id: e.id, name: e.name, kind: e.kind, box: [h0, v0, h1, v1], basis: [basisAlong(e, frame.h), basisAlong(e, frame.v)],
      ...(outAxis === frame.h ? { out: 0 as const } : outAxis === frame.v ? { out: 1 as const } : {}) })
  }
  return out
}

/** A tick of a running dimension from a reference face: where it lies on the sheet axis, how far from the reference,
 *  what it is (a part end of the piece, a room element, the face opposite), and how the distance is known */
export interface RoomTick {
  at: number
  distance: number
  what: 'parts' | 'element' | 'face'
  name?: string
  basis: Basis
  /** an element: its near edge across the chain (its bottom for a chain below, its left side for one on the left),
   *  where the tick's leader ends */
  reach?: number
}

/** The running dimensions along one sheet axis: the face they are measured from, and their ticks in order */
export interface RoomChain {
  axis: 0 | 1
  from: RoomFace
  ticks: RoomTick[]
}

/** A reference face further from the parts than this many spans of the piece (and more than REFERENCE_NEAR_MM) is not
 *  on the sheet: the dimensions still run from it, the sheet says so with an arrow instead of its line. */
export const REFERENCE_SPANS = 1
export const REFERENCE_NEAR_MM = 1000

/**
 * The dimensions from the room corner along one sheet axis. `lo`/`hi`: the ends of the parts on that axis. The
 * reference is the nearest face whose body lies outside the parts, the low side first; null when the room has no
 * such face there (then nothing is measured from the room along this axis, and nothing is made up).
 */
export function roomChain(on: RoomOnSheet, axis: 0 | 1, lo: number, hi: number, window?: [number, number, number, number]): RoomChain | null {
  const faces = on.faces.filter((f) => f.axis === axis)
  const low = faces.filter((f) => f.body < 0 && f.at <= lo + 0.5).sort((a, b) => b.at - a.at)[0]
  const high = faces.filter((f) => f.body > 0 && f.at >= hi - 0.5).sort((a, b) => a.at - b.at)[0]
  const from = low ?? high
  if (!from) return null
  const ticks: RoomTick[] = []
  const add = (at: number, what: RoomTick['what'], basis: Basis, name?: string, reach?: number): void => {
    if (ticks.some((t) => Math.abs(t.at - at) <= 0.5 && t.what === what && t.name === name)) return
    ticks.push({ at, distance: Math.abs(at - from.at), what, basis: weaker(from.basis, basis), ...(name ? { name } : {}), ...(reach !== undefined ? { reach } : {}) })
  }
  add(lo, 'parts', MODEL)
  add(hi, 'parts', MODEL)
  for (const s of on.shapes) {
    // only what the sheet shows: a shape outside the sheet's window gets no tick (it is named as outside)
    if (window && (s.box[2] < window[0] || s.box[0] > window[2] || s.box[3] < window[1] || s.box[1] > window[3])) continue
    const [a, b] = axis === 0 ? [s.box[0], s.box[2]] : [s.box[1], s.box[3]]
    const near = axis === 0 ? s.box[1] : s.box[0]
    // a socket or a valve is marked out by its middle; how far it stands out of its wall is no place to mark
    if (POINT_KINDS.has(s.kind)) { if (s.out !== axis) add((a + b) / 2, 'element', s.basis[axis], s.name, near) }
    else { add(a, 'element', s.basis[axis], s.name, near); add(b, 'element', s.basis[axis], s.name, near) }
  }
  const other = from === low ? high : undefined
  if (other) add(other.at, 'face', other.basis, other.name)
  ticks.sort((a, b) => a.at - b.at)
  return { axis, from, ticks: ticks.filter((t) => t.distance > 0.5) }
}

/** Whether a reference face is near enough to the parts to be on the sheet (else the piece would shrink to a dot) */
export function faceOnSheet(face: RoomFace, lo: number, hi: number): boolean {
  const away = face.at < lo ? lo - face.at : face.at > hi ? face.at - hi : 0
  return away <= Math.max(REFERENCE_NEAR_MM, REFERENCE_SPANS * (hi - lo))
}

/** A short hash input of what the sheets show of the room: every element with its values, for the plan set's change list */
export function roomPrint(room: Room | undefined): string {
  if (!room?.elements.length) return ''
  const val = (v: RoomValue): unknown => [v.status === 'open' || v.life === 'superseded' ? null : v.value ?? null, v.status, v.at ?? '', v.life ?? '']
  // text-ok: a fingerprint's input: the name as the file holds it, the same in both languages (decision 0419)
  return JSON.stringify(room.elements.map((e) => [e.id, e.kind, e.name, e.facing ?? '', ...ROOM_AXES.map((a) => [val(e.position[a]), val(e[SIZE_OF[a]])])]))
}
