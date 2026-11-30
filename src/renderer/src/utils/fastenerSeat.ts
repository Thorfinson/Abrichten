import { PART_FACES, type Board, type Fastener, type Joint, type PartFace } from '../types/furniture'
import { fastenerRule } from '../data/fasteners'
import { boardFace } from './boardFace'
import { boardBox, type SnapBox } from './snap'
import { roomAxisOfDim, squareToRoom } from './machiningFace'
import { partFront, roomEnds } from './partFront'
import type { RoomAxis } from './cutoutPlace'
import type { Contact } from './drillings'

/**
 * Where the body of a joint's fastener sits (decision 0376): an angle bracket or joist hanger in an inner corner of
 * the two parts, a flat connector on a face across their seam. The one rule the drilling list (the bracket's own
 * screws, utils/drillings jointDrillings), the 3D bodies (utils/drillingBodies), the reach of the tool
 * (utils/toolPath) and the check of the body (utils/fastenerBodyCheck) read.
 *
 * An inner corner is read from the two parts' boxes, not from which of them is a board's face: across the joint, on
 * each side where one part reaches past the other, the part that reaches further is the wall — the angle's first leg
 * lies flat on its face at the joint — and the other the stem, on whose face looking that way the second leg lies. So
 * two battens have their corners like a shelf and a side panel have theirs. Where both end flush there is no corner.
 *
 * The joint may state the side (Fastener.seat, a direction of the room). Without a statement the app takes the corner
 * it took before (toward the middle of the part that meets with its face) where there was one, else the one whose
 * wall reaches furthest; and of the corners there are, the first that no other part is in and where the angle fits
 * its faces — free before fitting. It says when it left the first one (JointSeat.how 'moved').
 */

const AXES: RoomAxis[] = ['x', 'y', 'z']

/** Sheet metal of a bracket or plate (mm) */
export const METAL_MM = 2
/** Up to this (mm) two faces are flush, a body lies on its face and only touches a part beside it */
export const SEAT_TOUCH_MM = 0.5

export interface BodyBox { centre: [number, number, number]; size: [number, number, number] }

type Ranges = Record<RoomAxis, [number, number]>
const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)]
const outer = (box: SnapBox, k: RoomAxis, dir: 1 | -1): number => (dir > 0 ? box.max[k] : box.min[k])

/** A box from ranges per room axis. */
function boxOf(r: Ranges): BodyBox {
  const c = AXES.map((k) => (r[k][0] + r[k][1]) / 2) as [number, number, number]
  const s = AXES.map((k) => Math.max(0.5, Math.abs(r[k][1] - r[k][0]))) as [number, number, number]
  return { centre: c, size: s }
}

export const isSeatSide = (v: unknown): v is PartFace => PART_FACES.includes(v as PartFace)
export const seatSide = (axis: RoomAxis, dir: 1 | -1): PartFace => `${dir > 0 ? '+' : '-'}${axis}` as PartFace
export const seatAxis = (side: PartFace): RoomAxis => side[1] as RoomAxis
export const seatDir = (side: PartFace): 1 | -1 => (side[0] === '+' ? 1 : -1)

/** The name of a side as a part's own sides are named, from where its front faces (utils/partFront, decision 0131):
 *  'bottom', 'top', 'left', 'right', 'back', 'front'. Without a part: as for a front toward +z */
export function seatEnd(side: PartFace, board?: Pick<Board, 'front'>): 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front' {
  return roomEnds(board ? partFront(board) : '+z')[seatAxis(side)][seatDir(side) > 0 ? 1 : 0]
}

/** The fastener of a joint whose body the joint's own screws are placed by: the first bracket or plate with pieces */
export function firstBody<F extends Pick<Fastener, 'type' | 'quantity'>>(joint: { fasteners: readonly F[] }): F | undefined {
  return joint.fasteners.find((f) => f.quantity > 0 && fastenerRule(f)?.body)
}

/**
 * The inner corner the app took before there was a rule for every corner: for a part that meets with an edge
 * (`edgePart`) and one that meets with its face (`facePart`), the edge part's thickness axis in the room, the direction
 * from the edge part toward the face part's middle along it, and the edge part's face on that side. The first corner
 * the app tries, and the place of a screw fixed into each part on a joint without an angle.
 */
export function bracketCorner(edgePart: Board, facePart: Board): { tE: RoomAxis; up: 1 | -1; faceE: number } {
  const tE = roomAxisOfDim(edgePart, boardFace(edgePart).thicknessAxis).room
  const E = boardBox(edgePart), F = boardBox(facePart)
  const up = (F.min[tE] + F.max[tE]) / 2 >= (E.min[tE] + E.max[tE]) / 2 ? 1 : -1
  return { tE, up, faceE: up > 0 ? E.max[tE] : E.min[tE] }
}

interface SeatBase {
  /** the side of the joint it sits on, as a direction of the room, and that direction's axis and sign */
  side: PartFace
  axis: RoomAxis
  dir: 1 | -1
  /** the axis across the joint */
  normal: RoomAxis
  /** the axis its pieces are placed along (the seam of the corner), and the contact's range on it */
  along: RoomAxis
  alongRange: [number, number]
}

/** An angle in an inner corner */
export interface CornerSeat extends SeatBase {
  kind: 'corner'
  /** the part on whose face at the joint the first leg lies flat: it reaches past the other on this side */
  wallId: string
  /** the part on whose face looking toward `side` the second leg lies */
  stemId: string
  /** that face's place on `axis` */
  face: number
  /** how far the wall's face reaches past it (mm) */
  reach: number
  /** the wall's face at the joint, on the normal (apart: its side of the gap), and the side of it the stem lies on */
  plane: number
  stemSide: 1 | -1
  /** how far apart the two parts are (0: they touch) */
  gap: number
}

/** A plate across the seam, on a face */
export interface PlateSeat extends SeatBase {
  kind: 'plate'
  /** the place on `axis` of the face it lies on: of the two parts' faces looking that way, the one further out */
  face: number
  /** the middle of the seam on the normal */
  plane: number
  /** the parts it lies on, each with the side of the seam it lies on and its own face looking toward `side` */
  on: { partId: string; side: 1 | -1; face: number }[]
  /** only on its one part, from the seam (a plate where one part meets with its face, as before) */
  half: boolean
  /** the joint states the side: the face is known. False: the app's fixed place, as before, and the drilling list
   *  says of the plate's own screws that their face is not known */
  known: boolean
  gap: number
}

export type Seat = CornerSeat | PlateSeat

/** Why a body does not fit the faces it sits on */
export interface SeatMisfit {
  /** wider: wider than the face; overEdge: not wider, but at its place over the face's edge; legLong: a leg (a plate:
   *  its half) longer than the face reaches; notFlush: a plate across two faces with a step between them */
  kind: 'wider' | 'overEdge' | 'legLong' | 'notFlush'
  /** the part whose face it is (notFlush: the part that stands back) */
  partId: string
  /** the face's size that way, the body's, and by how much the body is larger (notFlush: the step), mm */
  faceMm: number
  bodyMm: number
  overMm: number
}

/** A place a body can take, with what is wrong with it there */
export interface SeatCandidate {
  seat: Seat
  /** the other parts the body would pass through or into there */
  blockedBy: string[]
  /** other parts turned at an angle whose box in the room the body meets: whether it passes through them is not known */
  maybeBlockedBy: string[]
  misfits: SeatMisfit[]
}

/** Where the body of one fastener of a joint sits, and how that came about */
export interface JointSeat {
  fastenerId: string
  body: 'bracket' | 'plate'
  /** where it sits, with what is wrong there; null: not known (`unknown` says why) */
  taken: SeatCandidate | null
  /** no inner corner (the parts end flush all round), or a plate between parts that meet face to face */
  unknown?: 'noCorner' | 'faceToFace'
  /** stated: as the joint says; usual: the place the app takes first; moved: another one, because the first is taken
   *  by a part or the body does not fit there (`candidates[0]` is the one left) */
  how?: 'stated' | 'usual' | 'moved'
  /** the side the joint states, and why it is not followed: it runs across the joint, or names no inner corner */
  stated?: PartFace
  statedProblem?: 'acrossJoint' | 'noCorner'
  /** the places a person can state, the one the app takes first in front */
  candidates: SeatCandidate[]
}

/** The boxes of one piece at `at` on the seat's seam: an angle's two legs (on the wall, on the stem), or a plate */
export function seatBoxes(seat: Seat, at: number, width: number, length: number): BodyBox[] {
  const along: [number, number] = [at - width / 2, at + width / 2]
  const zero = (): Ranges => ({ x: [0, 0], y: [0, 0], z: [0, 0] })
  if (seat.kind === 'corner') {
    const r1 = zero(), r2 = zero()
    // leg on the wall: flat on its face at the joint, running away from the stem's face
    r1[seat.normal] = span(seat.plane, seat.plane + seat.stemSide * METAL_MM); r1[seat.axis] = span(seat.face, seat.face + seat.dir * length); r1[seat.along] = along
    // leg on the stem's face, running into it from the wall
    r2[seat.normal] = span(seat.plane, seat.plane + seat.stemSide * length); r2[seat.axis] = span(seat.face, seat.face + seat.dir * METAL_MM); r2[seat.along] = along
    return [boxOf(r1), boxOf(r2)]
  }
  const r = zero()
  r[seat.axis] = span(seat.face, seat.face + seat.dir * METAL_MM)
  r[seat.normal] = seat.half ? span(seat.plane, seat.plane + seat.on[0].side * length / 2) : span(seat.plane - length / 2, seat.plane + length / 2)
  r[seat.along] = along
  return [boxOf(r)]
}

/** The room box of a body box */
const rangesOf = (b: BodyBox): SnapBox => ({
  min: { x: b.centre[0] - b.size[0] / 2, y: b.centre[1] - b.size[1] / 2, z: b.centre[2] - b.size[2] / 2 },
  max: { x: b.centre[0] + b.size[0] / 2, y: b.centre[1] + b.size[1] / 2, z: b.centre[2] + b.size[2] / 2 }
})
const overlaps = (p: SnapBox, q: SnapBox): boolean => AXES.every((k) => Math.min(p.max[k], q.max[k]) - Math.max(p.min[k], q.min[k]) > SEAT_TOUCH_MM)

/** Whether two body boxes take the same space (more than touching) */
export const bodiesOverlap = (p: BodyBox, q: BodyBox): boolean => overlaps(rangesOf(p), rangesOf(q))

/**
 * The part of a body's boxes that lies on the faces of its two parts: within the seam the two share along the seat,
 * and no further than the two parts reach (the sheet metal standing off their faces). What hangs over a face is said
 * as that — wider, a leg too long (SeatMisfit) —, and is not asked a second time whether it meets another part or
 * another bracket: an angle 4 mm too wide would else also "pass through" whatever lies flush beside its face.
 */
export function groundedBoxes(boxes: readonly BodyBox[], seat: Seat, a: Board, b: Board): BodyBox[] {
  const A = boardBox(a), B = boardBox(b)
  const out: BodyBox[] = []
  for (const body of boxes) {
    const r = rangesOf(body)
    const min = { ...r.min }, max = { ...r.max }
    for (const k of AXES) {
      min[k] = Math.max(min[k], Math.min(A.min[k], B.min[k]) - METAL_MM)
      max[k] = Math.min(max[k], Math.max(A.max[k], B.max[k]) + METAL_MM)
    }
    min[seat.along] = Math.max(min[seat.along], seat.alongRange[0])
    max[seat.along] = Math.min(max[seat.along], seat.alongRange[1])
    if (AXES.some((k) => max[k] - min[k] <= 0)) continue
    out.push({ centre: AXES.map((k) => (min[k] + max[k]) / 2) as [number, number, number], size: AXES.map((k) => max[k] - min[k]) as [number, number, number] })
  }
  return out
}

/** A part's box in the room and whether it is its real box (the part square to the room): per part object, which
 *  stays the same while the part does */
const known = new WeakMap<Board, { box: SnapBox; square: boolean }>()
function roomBox(b: Board): { box: SnapBox; square: boolean } {
  let hit = known.get(b)
  if (!hit) { hit = { box: boardBox(b), square: squareToRoom(b) }; known.set(b, hit) }
  return hit
}

const r1 = (n: number): number => Math.round(n * 10) / 10

/**
 * Where the body of fastener `f` of a joint between `a` and `b` sits. `contact`: where the two meet (apart: the plane
 * in the middle of the gap, `gap` wide). `at`: where the fastener's pieces sit along a seam of the given length, from
 * its start (utils/drillings fastenerPlaces). `others`: the parts that count — those of them that are neither `a` nor
 * `b` can be in the way; missing: none is asked.
 */
export function jointSeat(f: Fastener, a: Board, b: Board, contact: Contact, gap: number, at: (len: number) => number[], others?: readonly Board[]): JointSeat | null {
  const body = fastenerRule(f)?.body
  if (!body) return null
  const A = boardBox(a), B = boardBox(b)
  const n = contact.normal
  const width = Math.max(10, f.diameter), length = Math.max(10, f.length)
  const range = (k: RoomAxis): [number, number] => [Math.max(A.min[k], B.min[k]), Math.min(A.max[k], B.max[k])]
  const sideOf = (bd: Board): 1 | -1 => (bd.id === a.id ? contact.sideA : contact.sideB)
  const boxOfPart = (bd: Board): SnapBox => (bd.id === a.id ? A : B)
  const across: RoomAxis[] = [contact.cross, contact.line]
  const otherAcross = (k: RoomAxis): RoomAxis => (k === contact.cross ? contact.line : contact.cross)
  const stated = isSeatSide(f.seat) ? f.seat : undefined
  const faceIsA = contact.faceA && !contact.faceB, faceIsB = contact.faceB && !contact.faceA

  // how a body does not fit the faces it lies on at a seat
  const misfitsOf = (seat: Seat): SeatMisfit[] => {
    const out: SeatMisfit[] = []
    const m = seat.along
    const places = at(seat.alongRange[1] - seat.alongRange[0]).map((s) => seat.alongRange[0] + s)
    const widthOn = (bd: Board): void => {
      const P = boxOfPart(bd), face = P.max[m] - P.min[m]
      if (width > face + SEAT_TOUCH_MM) { out.push({ kind: 'wider', partId: bd.id, faceMm: r1(face), bodyMm: r1(width), overMm: r1(width - face) }); return }
      const over = Math.max(0, ...places.map((p) => Math.max(P.min[m] - (p - width / 2), p + width / 2 - P.max[m])))
      if (over > SEAT_TOUCH_MM) out.push({ kind: 'overEdge', partId: bd.id, faceMm: r1(face), bodyMm: r1(width), overMm: r1(over) })
    }
    // how far a part's face runs from the seam's plane along the normal, on the part's side
    const runOf = (bd: Board, plane: number): number => { const P = boxOfPart(bd), s = sideOf(bd); return s * ((s > 0 ? P.max[n] : P.min[n]) - plane) }
    if (seat.kind === 'corner') {
      const wall = seat.wallId === a.id ? a : b, stem = wall === a ? b : a
      widthOn(wall); widthOn(stem)
      const reach = Math.max(0, seat.reach)
      if (length > reach + SEAT_TOUCH_MM) out.push({ kind: 'legLong', partId: wall.id, faceMm: r1(reach), bodyMm: r1(length), overMm: r1(length - reach) })
      const run = runOf(stem, seat.plane)
      if (length > run + SEAT_TOUCH_MM) out.push({ kind: 'legLong', partId: stem.id, faceMm: r1(Math.max(0, run)), bodyMm: r1(length), overMm: r1(length - Math.max(0, run)) })
      return out
    }
    for (const on of seat.on) {
      const bd = on.partId === a.id ? a : b
      widthOn(bd)
      const run = runOf(bd, seat.plane)
      if (length / 2 > run + SEAT_TOUCH_MM) out.push({ kind: 'legLong', partId: bd.id, faceMm: r1(Math.max(0, run)), bodyMm: r1(length / 2), overMm: r1(length / 2 - Math.max(0, run)) })
    }
    if (seat.on.length === 2) {
      const step = Math.abs(seat.on[0].face - seat.on[1].face)
      // the part whose face lies further in stands back
      const back = seat.dir * (seat.on[0].face - seat.on[1].face) < 0 ? seat.on[0] : seat.on[1]
      if (step > SEAT_TOUCH_MM) out.push({ kind: 'notFlush', partId: back.partId, faceMm: 0, bodyMm: 0, overMm: r1(step) })
    }
    return out
  }
  // the other parts that can be in a body's way at all: those that reach into the space of the two parts (what of a
  // body lies on their faces stays within it, groundedBoxes). Looked up once, for every place the body could take
  let near: { id: string; box: SnapBox; square: boolean }[] | null = null
  const nearParts = (): { id: string; box: SnapBox; square: boolean }[] => {
    if (near) return near
    const both: SnapBox = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
    for (const k of AXES) { both.min[k] = Math.min(A.min[k], B.min[k]) - METAL_MM; both.max[k] = Math.max(A.max[k], B.max[k]) + METAL_MM }
    near = []
    for (const o of others ?? []) {
      if (o.id === a.id || o.id === b.id) continue
      const { box, square } = roomBox(o)
      if (overlaps(both, box)) near.push({ id: o.id, box, square })
    }
    return near
  }
  const candidate = (seat: Seat): SeatCandidate => {
    const blockedBy = new Set<string>(), maybeBlockedBy = new Set<string>()
    if (others?.length) {
      // asked of what lies on the two parts' faces: an overhang is a misfit, said as that
      const boxes = groundedBoxes(at(seat.alongRange[1] - seat.alongRange[0]).flatMap((s) => seatBoxes(seat, seat.alongRange[0] + s, width, length)), seat, a, b).map(rangesOf)
      for (const o of boxes.length ? nearParts() : []) {
        if (boxes.some((q) => overlaps(q, o.box))) (o.square ? blockedBy : maybeBlockedBy).add(o.id)
      }
    }
    return { seat, blockedBy: [...blockedBy], maybeBlockedBy: [...maybeBlockedBy], misfits: misfitsOf(seat) }
  }
  const base = (axis: RoomAxis, dir: 1 | -1): SeatBase => {
    const along = otherAcross(axis)
    return { side: seatSide(axis, dir), axis, dir, normal: n, along, alongRange: range(along) }
  }

  if (body === 'bracket') {
    // the inner corners there are: on each side across the joint where one part reaches past the other
    const corners: CornerSeat[] = []
    for (const axis of across) for (const dir of [1, -1] as const) {
      const reach = dir * (outer(A, axis, dir) - outer(B, axis, dir))
      if (Math.abs(reach) <= SEAT_TOUCH_MM) continue
      const wall = reach > 0 ? a : b, stem = wall === a ? b : a
      const stemSide = sideOf(stem)
      corners.push({ ...base(axis, dir), kind: 'corner', wallId: wall.id, stemId: stem.id, face: outer(boxOfPart(stem), axis, dir), reach: Math.abs(reach), plane: contact.plane - stemSide * gap / 2, stemSide, gap })
    }
    // the corner the app took before, where one part meets with its face and the other with an edge
    const E = faceIsA ? b : faceIsB ? a : null, F = faceIsA ? a : faceIsB ? b : null
    const before = E && F ? bracketCorner(E, F) : null
    const isBefore = (c: CornerSeat): boolean => !!before && c.axis === before.tE && c.dir === before.up
    // it first; then the corner whose wall reaches furthest (the stable sort keeps the short side of the contact
    // before its long side, and + before −)
    corners.sort((p, q) => Number(isBefore(q)) - Number(isBefore(p)) || q.reach - p.reach)
    if (corners.length === 0 && before && E && F) {
      // no part reaches past the other anywhere: the place of before, with the face part as its wall — the check of
      // the body says that the leg has no face to lie on
      const stemSide = sideOf(E)
      corners.push({
        side: seatSide(before.tE, before.up), axis: before.tE, dir: before.up, normal: n, along: contact.line, alongRange: contact.lineRange,
        kind: 'corner', wallId: F.id, stemId: E.id, face: before.faceE, reach: before.up * (outer(boxOfPart(F), before.tE, before.up) - before.faceE), plane: contact.plane - stemSide * gap / 2, stemSide, gap
      })
    }
    const candidates = corners.map(candidate)
    const out: JointSeat = { fastenerId: f.id, body, taken: null, candidates, ...(stated ? { stated } : {}) }
    if (candidates.length === 0) return { ...out, unknown: 'noCorner', ...(stated ? { statedProblem: seatAxis(stated) === n ? 'acrossJoint' as const : 'noCorner' as const } : {}) }
    if (stated) {
      const named = candidates.find((c) => c.seat.side === stated)
      if (named) return { ...out, taken: named, how: 'stated' }
      out.statedProblem = seatAxis(stated) === n ? 'acrossJoint' : 'noCorner'
    }
    // free before fitting: a corner no part is in, then one where only a turned part's box is met, then the rest;
    // among equals one where the angle fits its faces, and the earlier one
    const rank = (c: SeatCandidate): number => (c.blockedBy.length ? 4 : 0) + (c.maybeBlockedBy.length ? 2 : 0) + (c.misfits.length ? 1 : 0)
    const taken = candidates.reduce((best, c) => (rank(c) < rank(best) ? c : best), candidates[0])
    return { ...out, taken, how: taken === candidates[0] ? 'usual' : 'moved' }
  }

  // a plate: on the two parts' faces looking toward a side across the joint
  const plates: PlateSeat[] = []
  for (const axis of across) for (const dir of [1, -1] as const) {
    const fa = outer(A, axis, dir), fb = outer(B, axis, dir)
    plates.push({
      ...base(axis, dir), kind: 'plate', face: dir > 0 ? Math.max(fa, fb) : Math.min(fa, fb), plane: contact.plane,
      on: [{ partId: a.id, side: contact.sideA, face: fa }, { partId: b.id, side: contact.sideB, face: fb }], half: false, known: true, gap
    })
  }
  const candidates = plates.map(candidate)
  const out: JointSeat = { fastenerId: f.id, body, taken: null, candidates, ...(stated ? { stated } : {}) }
  if (stated) {
    const named = candidates.find((c) => c.seat.side === stated)
    if (named) return { ...out, taken: named, how: 'stated' }
    out.statedProblem = 'acrossJoint'
  }
  // as before: on the face both parts share (their thickness along the same axis), else on the face of the part that
  // meets with an edge, from the seam; always the far end of that axis
  const thick = (bd: Board): RoomAxis => roomAxisOfDim(bd, boardFace(bd).thicknessAxis).room
  const tA = thick(a), tB = thick(b)
  const host = tA === tB ? null : faceIsA ? b : faceIsB ? a : null
  const t = host ? thick(host) : tA
  if (t === n) return { ...out, unknown: 'faceToFace' }
  const top = host ? boxOfPart(host).max[t] : Math.max(A.max[t], B.max[t])
  const seat: PlateSeat = {
    side: seatSide(t, 1), axis: t, dir: 1, normal: n, along: contact.line, alongRange: contact.lineRange, kind: 'plate', face: top, plane: contact.plane,
    on: host ? [{ partId: host.id, side: sideOf(host), face: boxOfPart(host).max[t] }] : [{ partId: a.id, side: contact.sideA, face: A.max[t] }, { partId: b.id, side: contact.sideB, face: B.max[t] }],
    half: !!host, known: false, gap
  }
  return { ...out, taken: candidate(seat), how: 'usual' }
}

/** The corners of a joint that are free of other parts, the one the angle also fits first: what the check of a body
 *  names when the place taken is not free */
export function freeSeats(js: Pick<JointSeat, 'candidates'>): SeatCandidate[] {
  const free = js.candidates.filter((c) => c.blockedBy.length === 0 && c.maybeBlockedBy.length === 0)
  return [...free.filter((c) => c.misfits.length === 0), ...free.filter((c) => c.misfits.length > 0)]
}

/** Every fastener of a joint that has a body and pieces, in the joint's order */
export function bodyFasteners(joint: Pick<Joint, 'fasteners'>): Fastener[] {
  return joint.fasteners.filter((f) => f.quantity > 0 && fastenerRule(f)?.body)
}
