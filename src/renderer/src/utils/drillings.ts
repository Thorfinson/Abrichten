import type { Board, CustomHardwareItem, Fastener, FastenerType, Joint, JointType, Project, Vec3 } from '../types/furniture'
import { NEEDS_FASTENER, fastenerRule, fastenerSized, reachRest, type FastenerProblem, type HoleKind, type HoleSpec, type PartAt } from '../data/fasteners'
import { hardwareById, hasShelfPins } from '../data/hardware'
import { hardwareBoring, shelfPinPanels, systemBoringRows, type BoringNoteReason } from '../services/boring-calc'
import { activeAssemblies, countingJoints } from './activeParts'
import { boardFace } from './boardFace'
import { clampCutouts } from './geometry'
import { boardBox, type SnapBox } from './snap'
import { worldAligned } from './projection'
import { edgeSides, type EdgeKey, type SheetSide } from './faceDrawing'
import { faceToDrawn, roomAxisOfDim, shownFace, squareToRoom, toFace } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'
import { fastenerPath, passesThrough, type FastenerPath } from './fastenerPath'
import { bracketCorner, firstBody, jointSeat, type JointSeat } from './fastenerSeat'
import { crossingNotes } from './fastenerCrossing'

export { bracketCorner }

/**
 * Every drilling the plan needs, per part, in one list (spec 05): from the joints and their fasteners
 * (data/fasteners.ts), from the hardware on a part (services/boring-calc hardwareBoring) and from the 32 mm rows
 * for shelf pins (shelfPinPanels, systemBoringRows). The drilling list, the drilling diagram of each part, the
 * shop drawings and the DXF all read this list (collectDrillings), so they hold the same drillings
 * ([decision 0030]). Positions are on the part as drawn (utils/faceDrawing): x from its left side, y from its
 * bottom side; a joint's drillings are placed from where the two parts touch now, so they follow the parts.
 */

export type DrillingKind = 'cup' | 'row' | HoleKind

export type DrillingSource =
  | { kind: 'hardware'; hardwareId: string; name: string; nameEn: string }
  | { kind: 'row'; side: 'left' | 'right' }
  | { kind: 'joint'; jointId: string; jointType: JointType; fastenerId: string; fastenerType: FastenerType; partnerId: string }

export interface Drilling {
  boardId: string
  /** Its number on the part (1, 2 …), in the order of the list: rows, hardware, joints */
  n: number
  /** mm on the part as drawn: from its left side, from its bottom side */
  x: number
  y: number
  diameter: number
  /** mm into the part; null when the source gives none (a project hinge without its cup depth) */
  depth: number | null
  through: boolean
  /** Into a face ('min' at the start of the thickness axis, 'max' the far one; null: not known which, said), or into an edge E1–E4 */
  into: { face: 'min' | 'max' | null } | { edge: EdgeKey; side: SheetSide }
  /** Into an edge: where its middle lies across the part's thickness, in mm from the face the drawing shows (`from`),
   *  and whether that is the middle of the thickness (decision 0468). x and y say the place along the edge only. */
  across?: { mm: number; from: 'min' | 'max'; middle: boolean }
  /** On the face the drawing shows (true), the other one (false), or not known / into an edge (null) */
  shown: boolean | null
  kind: DrillingKind
  countersink?: number
  slotLength?: number
  source: DrillingSource
}

export type JointNoteReason =
  | 'jointNoFastener'   // a screw, dowel or biscuit joint without its fasteners
  | 'noDrillingData'    // a fastener kind the table does not know
  | 'noSize'            // a fastener without a diameter or length
  | 'noContact'         // the parts do not touch: no contact to drill along
  | 'throughPart'       // through a third part (utils/fastenerPath): this fastener kind cannot go through it
  | 'turned'            // a part turned at an angle (not in 90° steps)
  | 'directionMissing'  // face to face: which part the screw goes through first is not given
  | 'driveThroughEdge'  // the joint says the screw goes in through the edge part, and it is too short for that
  | 'endDistance'       // the contact is too short for the end distances: spread over its length
  | 'pitchLarge'        // fasteners further apart than the guide value
  | 'overCutout'        // a fastener over a cutout: into air, not placed
  | 'positionOutside'   // a stated position past the end of the contact: not placed
  | 'positionNearEnd'   // a stated position closer to an end of the contact than the guide end distance
  | 'acrossOutside'     // a stated place across the joint past the contact (or the bracket's leg): not placed
  | 'legPastPart'       // on a bracket's or plate's leg, but beside the part: it does not reach that far there: not placed
  | 'fastenersMeet'     // two fasteners would lie in the same place of the wood (utils/fastenerCrossing): neither goes in as entered
  | 'fastenersClose'    // two fasteners pass each other with less wood between than the guide value
  | 'jig'               // pocket holes: drilled with a jig; positions only
  | 'noDrilling'        // drilled nowhere (a nail, a bracket with its own screws); for the record
  | 'eachFaceToFace'    // fixed into each part, but the parts touch face to face: where the bracket sits is not known
  | 'eachGuidePlace'    // fixed into each part, no bracket or plate on the joint: placed at the guide distance from the seam
  | 'eachOdd'           // fixed into each part, an odd number of pieces: the one more goes into part A
  | 'eachComesThrough'  // fixed into each part: as long as the part is thick there, it would come out of its other face
  | 'eachBridged'       // fixed into each part, the parts apart: the bracket or plate bridges the gap; for the record
  | 'eachGapWide'       // fixed into each part, the parts apart by more than the bracket's leg can bridge: not drilled
  | 'bracketScrews'     // a through-screw on a joint with a bracket: if they are the bracket's screws, "into each part"
  | FastenerProblem

export interface DrillingNote {
  boardId: string
  source: 'hardware' | 'row' | 'joint'
  reason: BoringNoteReason | JointNoteReason
  /** hardware: the item's names; a hole spacing */
  name?: string
  nameEn?: string
  hardwareId?: string
  spacingMm?: number
  /** joint: the joint, the fastener, the other part, a count or distances */
  jointId?: string
  jointType?: JointType
  fastenerType?: FastenerType
  partnerId?: string
  count?: number
  mm?: number
  /** joint: the places along it; hardware: a runner's screw holes from the front edge */
  positions?: number[]
  /** joint: the other joint whose fastener is in the way, by its id and its two parts (utils/fastenerCrossing) */
  other?: { jointId: string; boardA: string; boardB: string; fastenerType: FastenerType }
}

/** Where a fastener of a joint sits, in the room: for the 3D bodies and the assembly check (utils/drillingReach). */
export interface FastenerPlace {
  jointId: string
  fastenerId: string
  type: FastenerType
  /** the part it goes through first (driven) or part A; the other */
  firstId: string
  secondId: string
  /** on the plane where the parts touch */
  point: Vec3
  /** the axis across that plane, and the side the first part lies on */
  normal: RoomAxis
  firstSide: 1 | -1
  /** how far the first part reaches along the normal */
  firstAlong: number
  /** the axis the joint runs along */
  line: RoomAxis
  /** the fastener's length (a cam connector: its housing's distance from the edge) */
  length: number
  /** placed: drilled (or fixed without drilling); false: said in a note instead */
  placed: boolean
  /** A piece fixed into one part from outside the joint (Fastener.fastenFrom 'each', a bracket's screw): it goes
   *  into `firstId` only, and the tool comes from `from` on `axis` going `dir` away from the part (utils/drillingReach);
   *  null: which face it goes into is not known (a plate across a seam), so its reach is not checked */
  tool?: { axis: RoomAxis; from: number; dir: 1 | -1 } | null
  /** Where its body lies in the wood: from its head's (or first) end to its tip along `axis`, square to the room, through
   *  `point` (utils/fastenerCrossing). Missing: not known as a straight line there — a pocket screw, a biscuit, a bracket's
   *  or plate's body, a screw whose face is not known, a piece that is not placed. */
  span?: { axis: RoomAxis; from: number; to: number; diameter: number }
}

// ── Where two parts touch ─────────────────────────────────────────────────────

const AXES: RoomAxis[] = ['x', 'y', 'z']
/** A gap up to this (mm) still counts as touching. */
const TOUCH_MM = 0.5

export interface Contact {
  /** the axis across the contact, and the plane's place on it */
  normal: RoomAxis
  plane: number
  /** the axis the joint runs along (the contact's longer side) and the one across it */
  line: RoomAxis
  cross: RoomAxis
  lineRange: [number, number]
  /** where the contact starts and ends across its line */
  crossRange: [number, number]
  /** the side of the plane each part lies on */
  sideA: 1 | -1
  sideB: 1 | -1
  /** each part touches with its face (its thickness across the contact) or with an edge */
  faceA: boolean
  faceB: boolean
}

const sideOf = (box: SnapBox, axis: RoomAxis, plane: number): 1 | -1 => ((box.min[axis] + box.max[axis]) / 2 >= plane ? 1 : -1)

/** Where two parts meet across one room axis, touching or apart: the plane between them (the middle of a gap), the
 *  line it runs along, which of them meets with its face, and how far apart they are (0 when they touch). */
function meeting(a: Board, b: Board): (Contact & { gap: number }) | 'noContact' | 'turned' {
  if (!squareToRoom(a) || !squareToRoom(b)) return 'turned'
  const A = boardBox(a), B = boardBox(b)
  const overlap = (k: RoomAxis): number => Math.min(A.max[k], B.max[k]) - Math.max(A.min[k], B.min[k])
  const o = { x: overlap('x'), y: overlap('y'), z: overlap('z') }
  const normal = AXES.reduce((m, k) => (o[k] < o[m] ? k : m), 'x' as RoomAxis)
  const others = AXES.filter((k) => k !== normal)
  if (others.some((k) => o[k] <= TOUCH_MM)) return 'noContact'
  const plane = (Math.max(A.min[normal], B.min[normal]) + Math.min(A.max[normal], B.max[normal])) / 2
  const [p, q] = others
  const [line, cross] = o[p] >= o[q] ? [p, q] : [q, p]
  const range = (k: RoomAxis): [number, number] => [Math.max(A.min[k], B.min[k]), Math.min(A.max[k], B.max[k])]
  const thick = (bd: Board): RoomAxis => roomAxisOfDim(bd, boardFace(bd).thicknessAxis).room
  const [c0, c1] = range(cross)
  return {
    normal, plane, line, cross, lineRange: range(line), crossRange: [c0, c1],
    sideA: sideOf(A, normal, plane), sideB: sideOf(B, normal, plane),
    faceA: thick(a) === normal, faceB: thick(b) === normal,
    gap: o[normal] < -TOUCH_MM ? -o[normal] : 0
  }
}

/** Where two parts touch: the plane between them, the line it runs along, which of them touches with its face. */
export function jointContact(a: Board, b: Board): Contact | 'noContact' | 'turned' {
  const m = meeting(a, b)
  if (typeof m === 'string') return m
  if (m.gap > 0) return 'noContact'
  const { gap: _gap, ...contact } = m
  return contact
}

/**
 * Which of a joint's two touching parts a driven fastener goes in through (decision 0130): the part that touches with its
 * face into the other's edge; where both touch face to face (or edge to edge), the part the fastener names
 * (Fastener.fastenFrom), else the one the joint names (Joint.fastenFrom). 'edge': the part named touches with an edge
 * where the other touches with its face (drilled so only where the fastener is longer than that part is wide there,
 * jointDrillings); null: not given.
 */
export function firstOf(f: Partial<Pick<Fastener, 'fastenFrom'>>, jointFrom: Joint['fastenFrom'], contact: Pick<Contact, 'faceA' | 'faceB'>): 'a' | 'b' | 'edge' | null {
  const from = f.fastenFrom === 'a' || f.fastenFrom === 'b' ? f.fastenFrom : jointFrom
  const named = from === 'a' || from === 'b' ? from : undefined
  const face = contact.faceA && !contact.faceB ? 'a' : contact.faceB && !contact.faceA ? 'b' : undefined
  if (face && named && named !== face) return 'edge'
  return face ?? named ?? null
}

/**
 * Whether a fastener of a joint between two parts that touch reaches from the part it goes in through into the other
 * (decision 0406): the drilling list's own rule, the part it goes in through (firstOf) and what is left of the fastener
 * after it (data/fasteners reachRest), read by the statics as well, so a screw the drilling list does not place ("too
 * short") holds nothing there either. Where the drilling list cannot tell the part it goes in through, it reaches when it
 * would from either. Undefined where it is not judged: a fastener that is not driven through a part (a pocket screw, a
 * dowel, a bracket's own screws: utils/fastenerPath passesThrough), one without a length, parts turned or apart.
 */
export function fastenerReaches(f: Pick<Fastener, 'type'> & Partial<Pick<Fastener, 'fastenFrom' | 'length'>>, jointFrom: Joint['fastenFrom'], a: Board, b: Board): boolean | undefined {
  if (!passesThrough(f) || typeof f.length !== 'number' || !Number.isFinite(f.length)) return undefined
  const contact = jointContact(a, b)
  if (typeof contact === 'string') return undefined
  const along = (bd: Board): number => { const x = boardBox(bd); return x.max[contact.normal] - x.min[contact.normal] }
  const first = firstOf(f, jointFrom, contact)
  const from = first === 'a' ? [a] : first === 'b' ? [b] : [a, b]
  return from.some((bd) => reachRest(f.length!, along(bd)) > 0)
}

/** Whether a fastener is fixed into each part on its own from outside the joint (Fastener.fastenFrom 'each'): a
 *  bracket's or a plate's own screws or nails. */
export function fixedIntoEach(f: Pick<Fastener, 'type'> & Partial<Pick<Fastener, 'fastenFrom'>>): boolean {
  const rule = fastenerRule(f)
  return !!rule && rule.driven && f.fastenFrom === 'each' && (!!rule.intoEach || rule.drilling === 'none')
}

/** A leg must lie on a part at least this far (mm) for a screw to sit in it: a guide value, said in the drilling list. */
export const EACH_MIN_ON_PART_MM = 15

/**
 * A bracket or plate with its own screws across a gap (decision 0200): two parts that do not touch, apart along one
 * room axis and overlapping across it, on a joint with fasteners fixed into each part. The bracket's corner stays on
 * one part — the wall of its corner (utils/fastenerSeat) —, and its other leg reaches over the gap onto the other; a
 * plate lies half on each. `leg`: the length of one leg (a plate: half its length; without a bracket or plate on the
 * joint the guide bracket, twice EACH_GUIDE_MM). `onPart`: how far the leg lies on the part it reaches over to;
 * `bridges`: at least EACH_MIN_ON_PART_MM. Null: the parts touch, are turned, do not face each other, or the joint has
 * no such fastener. One rule for the drillings (jointDrillings) and the bracket's body in 3D (utils/drillingBodies).
 */
export function bridgedGap(joint: Pick<Joint, 'fasteners'>, a: Board, b: Board): { contact: Contact; gap: number; leg: number; onPart: number; bridges: boolean } | null {
  if (!joint.fasteners.some((f) => f.quantity > 0 && fixedIntoEach(f))) return null
  const m = meeting(a, b)
  if (typeof m === 'string' || m.gap === 0) return null
  const { gap, ...contact } = m
  const leg = eachLeg(joint)
  // a plate across a seam lies half on each part; an angle keeps its corner on one part, whichever way the two meet
  const body = firstBody(joint)
  const seam = !contact.faceA && !contact.faceB && !(body && fastenerRule(body)?.body === 'bracket')
  const onPart = leg - (seam ? gap / 2 : gap)
  return { contact, gap, leg, onPart, bridges: onPart >= EACH_MIN_ON_PART_MM - 1e-6 }
}

/** The least distance between two pieces spread along a joint (mm): four times the diameter of a 5 mm screw */
export const MIN_SPREAD_MM = 20

/** Positions along a joint of length `len` for `count` fasteners: evenly spread between the end distances
 *  (one in the middle). Too short for the end distances, or the pieces closer than MIN_SPREAD_MM between them (two on a
 *  joint just as long as both end distances would lie on one spot, decision 0458): spread over the length, and said. */
export function spreadAlong(len: number, count: number, endMm: number): { at: number[]; endShort: boolean } {
  const n = Math.max(1, Math.min(100, Math.round(count)))
  if (n === 1) return { at: [len / 2], endShort: len < 2 * Math.min(endMm, len / 2) }
  const endShort = len - 2 * endMm < (n - 1) * MIN_SPREAD_MM
  const e = endShort ? len / (2 * n) : endMm
  const step = (len - 2 * e) / (n - 1)
  return { at: Array.from({ length: n }, (_, i) => e + i * step), endShort }
}

/**
 * Where a joint's fastener pieces sit along a contact of length `len` (mm from the contact's start in the room,
 * Contact.lineRange[0]): the positions the fastener states (Fastener.positions, from the end `positionsFrom`
 * names), or else its quantity spread evenly between the end distances (spreadAlong). Stated positions past the
 * contact are `outside` (as typed) and not placed; those closer to an end than the end distance are `nearEnd`.
 * `pieces`: which piece each place is, by its number in `positions` (its place across: acrossAt).
 */
export function fastenerPlaces(f: Pick<Fastener, 'quantity' | 'positions' | 'positionsFrom'>, len: number, endMm: number): { at: number[]; pieces: number[]; endShort: boolean; stated: boolean; outside: number[]; nearEnd: number[] } {
  if (!f.positions?.length) {
    const spread = spreadAlong(len, f.quantity, endMm)
    return { ...spread, pieces: spread.at.map((_, i) => i), stated: false, outside: [], nearEnd: [] }
  }
  const at: number[] = [], pieces: number[] = [], outside: number[] = [], nearEnd: number[] = []
  for (const [i, p] of f.positions.entries()) {
    const s = f.positionsFrom === 'max' ? len - p : p
    if (s < -1e-6 || s > len + 1e-6) { outside.push(p); continue }
    if (Math.min(s, len - s) < Math.min(endMm, len / 2) - 1e-6) nearEnd.push(p)
    at.push(Math.max(0, Math.min(len, s)))
    pieces.push(i)
  }
  return { at, pieces, endShort: false, stated: true, outside, nearEnd }
}

/**
 * Where the pieces sit across a joint `width` mm wide there (Fastener.positionsAcross, decision 0468), in mm from its
 * start: the one number stated for all, or the piece's own by its place in `positions`; not stated: the middle. A place
 * past the width is none (null): the piece is not placed, and said.
 */
export function acrossAt(f: Pick<Fastener, 'positionsAcross'>, width: number, piece: number): number | null {
  const list = f.positionsAcross
  const v = list?.length === 1 ? list[0] : list?.[piece]
  if (v === undefined) return width / 2
  return v < -1e-6 || v > width + 1e-6 ? null : Math.max(0, Math.min(width, v))
}

/** Without a bracket or plate on the joint, a screw fixed into each part sits this far from the seam (mm): the middle
 *  of the leg of a 40 mm bracket. A guide value, and the drilling list says so. */
export const EACH_GUIDE_MM = 20

/** The leg a screw fixed into each part sits on: the bracket's leg, half a plate's length, or without a bracket or plate
 *  on the joint the guide bracket's (twice EACH_GUIDE_MM). The first bracket or plate of the joint is taken. */
function eachLeg(joint: Pick<Joint, 'fasteners'>): number {
  const body = firstBody(joint)
  if (!body) return 2 * EACH_GUIDE_MM
  const len = Math.max(10, body.length)
  return fastenerRule(body)!.body === 'plate' ? len / 2 : len
}

/** The largest distance between two neighbouring pieces (0 for one or none). */
const largestGap = (at: number[]): number => {
  const s = [...at].sort((x, y) => x - y)
  return s.reduce((m, v, i) => (i ? Math.max(m, v - s[i - 1]) : m), 0)
}

// ── Joint drillings ───────────────────────────────────────────────────────────

const r1 = (n: number): number => Math.round(n * 10) / 10
/** Places said once each, in their order: a whole row at one place is one number */
const eachOnce = (at: number[]): number[] => [...new Set(at)]

/** The face of a part toward the contact plane (or away from it), as 'min' / 'max' of its thickness. */
function faceAt(board: Board, side: 1 | -1, toward: boolean): 'min' | 'max' {
  const { sign } = roomAxisOfDim(board, boardFace(board).thicknessAxis)
  // the part lies on `side` of the plane: the room's end of it toward the plane is the -side end
  const towardPlus = side === -1
  const plus = toward ? towardPlus : !towardPlus
  return plus === (sign > 0) ? 'max' : 'min'
}

/** The edge E1–E4 of a part that lies on the contact plane (the part touches with that edge). */
function edgeAt(board: Board, normal: RoomAxis, side: 1 | -1): EdgeKey {
  const f = boardFace(board)
  const u = roomAxisOfDim(board, f.uAxis)
  const dimIsU = u.room === normal
  const { sign } = dimIsU ? u : roomAxisOfDim(board, f.vAxis)
  const atMax = (side === -1) === (sign > 0)
  return dimIsU ? (atMax ? 'e4' : 'e3') : (atMax ? 'e2' : 'e1')
}

/** A point in the room on the part as drawn (x from the left, y from the bottom), clamped to the face. */
function drawnAt(board: Board, p: Vec3): { x: number; y: number } {
  const f = boardFace(board)
  const q = toFace(board, p)
  const u = Math.min(f.u, Math.max(0, q.u)), v = Math.min(f.v, Math.max(0, q.v))
  const d = faceToDrawn(board, u, u, v, v)
  return { x: r1(d.x), y: r1(d.y) }
}

/** Where a point of the room lies across a part's thickness, for a hole into its edge: from the face its drawing shows
 *  (decision 0468). x and y of a drilling say the place on the drawn face, so for an edge only the place along it. */
function acrossThickness(board: Board, p: Vec3): NonNullable<Drilling['across']> {
  const { room, sign } = roomAxisOfDim(board, boardFace(board).thicknessAxis)
  const box = boardBox(board)
  const thick = box.max[room] - box.min[room]
  const fromMin = sign > 0 ? p[room] - box.min[room] : box.max[room] - p[room]
  const from = shownFace(board)
  const mm = r1(Math.max(0, Math.min(thick, from === 'min' ? fromMin : thick - fromMin)))
  return { mm, from, middle: Math.abs(fromMin - thick / 2) < 0.05 }
}

/** True when the point of the room lies over a cutout of the part (a fastener there goes into air). */
function overCutout(board: Board, p: Vec3, radius: number): boolean {
  const q = toFace(board, p)
  return clampCutouts(board).some((c) => {
    if (c.shape === 'circle') {
      const r = c.width / 2
      return Math.hypot(q.u - (c.x + r), q.v - (c.z + r)) < r + radius
    }
    return q.u > c.x - radius && q.u < c.x + c.width + radius && q.v > c.z - radius && q.v < c.z + c.depth + radius
  })
}

/**
 * The part right behind one a screw fixed from outside goes into (`tool`: where it is put on and the way out), `thick`
 * mm further: it touches there, its surface covers the screw, and the screw ends inside it. Null: none, or the parts
 * that may lie there are not known.
 */
function partBehind(p: Vec3, tool: { axis: RoomAxis; from: number; dir: 1 | -1 }, thick: number, length: number, others: Board[] | undefined, not: readonly string[]): Board | null {
  const far = tool.from - tool.dir * thick, tip = tool.from - tool.dir * length
  return others?.find((o) => {
    if (not.includes(o.id) || !squareToRoom(o)) return false
    const x = boardBox(o)
    const near = tool.dir > 0 ? x.max[tool.axis] : x.min[tool.axis]
    return Math.abs(near - far) <= TOUCH_MM && tip > x.min[tool.axis] + TOUCH_MM && tip < x.max[tool.axis] - TOUCH_MM &&
      AXES.every((k) => k === tool.axis || (p[k] > x.min[k] && p[k] < x.max[k]))
  }) ?? null
}

/** What a joint's fasteners need: the drillings, what is not drilled and why, where each piece sits, and where each
 *  bracket or plate of the joint sits, by its fastener's id (utils/fastenerSeat; none where the parts do not meet) */
export interface JointDrillings {
  drillings: Omit<Drilling, 'n'>[]
  notes: DrillingNote[]
  places: FastenerPlace[]
  seats: Map<string, JointSeat>
}

/**
 * The drillings a joint's fasteners need in its two parts, and what cannot be drilled (notes). Each fastener's
 * pieces are spread along the line where the parts touch (spreadAlong, end distance and the most between two from
 * data/fasteners); a screw goes through the part that touches with its face into the edge of the other (or the
 * part the fastener or the joint names, Fastener.fastenFrom before Joint.fastenFrom, where both touch face to face).
 * A screw fixed into each part (Fastener.fastenFrom 'each': an angle bracket's or a plate's own screws) goes into one
 * part only, on the bracket's leg, half of the pieces into each part: a pilot hole as long as the
 * screw, which must not come out of the part's other face — unless a part right behind holds the rest of it; it is never
 * a through-screw, so never "too short".
 * Where the bracket or plate sits — in which inner corner, on which face — is the one rule of utils/fastenerSeat
 * (decision 0376): the side the joint states (Fastener.seat), else the corner the app chooses among those that
 * `others` leave free and the angle fits; `seats` hands it on, per fastener with a body.
 * How many of the pieces go into part A may be stated (Fastener.intoA; the rest into part B), and such screws are
 * also drilled where the parts are apart and the bracket's leg reaches over the gap (bridgedGap, decision 0200).
 * Two parts that do not touch, with one part between them (`others`, utils/fastenerPath): through that part
 * (throughDrillings, decision 0123).
 */
export function jointDrillings(joint: Joint, a: Board, b: Board, others?: Board[]): JointDrillings {
  const drillings: Omit<Drilling, 'n'>[] = []
  const notes: DrillingNote[] = []
  const places: FastenerPlace[] = []
  const seats = new Map<string, JointSeat>()
  const note = (reason: JointNoteReason, extra: Partial<DrillingNote> = {}): void => {
    notes.push({ boardId: a.id, partnerId: b.id, source: 'joint', reason, jointId: joint.id, jointType: joint.type, ...extra })
  }
  const fasteners = joint.fasteners.filter((f) => f.quantity > 0)
  if (fasteners.length === 0) {
    if (NEEDS_FASTENER.has(joint.type)) note('jointNoFastener')
    return { drillings, notes, places, seats }
  }
  const touching = jointContact(a, b)
  // apart, with screws fixed into each part: their bracket or plate may reach over the gap
  const bridged = touching === 'noContact' ? bridgedGap(joint, a, b) : null
  const found = touching === 'noContact' && others ? fastenerPath(a, b, others) : null
  const path = found && squareToRoom(found.via) ? found : null
  // a part between the two and no leg that reaches over it: the way through that part, as before (decision 0123)
  if (path && !bridged?.bridges) return { ...throughDrillings(joint, a, b, path), seats }
  if (!bridged && (touching === 'noContact' || touching === 'turned')) {
    note(touching)
    return { drillings, notes, places, seats }
  }
  const contact = bridged ? bridged.contact : (touching as Contact)
  const apartMm = bridged?.gap ?? 0
  if (path) {
    // the screws through the part between; the bracket and its own screws are placed here, over the gap
    const through = throughDrillings(joint, a, b, path, (f) => fixedIntoEach(f) || !!fastenerRule(f)?.body)
    drillings.push(...through.drillings); notes.push(...through.notes); places.push(...through.places)
  }
  if (bridged) {
    const fx = { mm: r1(apartMm), count: r1(bridged.leg) }
    if (bridged.bridges) note('eachBridged', fx)
    else {
      note('eachGapWide', fx)
      if (fasteners.some((f) => !fixedIntoEach(f) && !fastenerRule(f)?.body)) note('noContact')
      return { drillings, notes, places, seats }
    }
  }
  const boxes = { [a.id]: boardBox(a), [b.id]: boardBox(b) }
  const along = (bd: Board): number => boxes[bd.id].max[contact.normal] - boxes[bd.id].min[contact.normal]
  const sideOfPart = (bd: Board): 1 | -1 => (bd.id === a.id ? contact.sideA : contact.sideB)
  const isFace = (bd: Board): boolean => (bd.id === a.id ? contact.faceA : contact.faceB)
  const partAt = (bd: Board): PartAt => ({ edge: !isFace(bd), along: along(bd), sheet: boardFace(bd).thickness })
  const [l0, l1] = contact.lineRange
  const [c0, c1] = contact.crossRange
  const point = (s: number, offsetAlongNormal = 0, c = (c1 - c0) / 2): Vec3 => {
    const p = { x: 0, y: 0, z: 0 }
    p[contact.line] = l0 + s
    p[contact.cross] = c0 + c
    p[contact.normal] = contact.plane + offsetAlongNormal
    return p
  }

  // where each bracket or plate of the joint sits (utils/fastenerSeat): the corner or face the joint states, else the
  // one the app chooses
  for (const f of fasteners) {
    const rule = fastenerRule(f)
    if (!rule?.body) continue
    const seat = jointSeat(f, a, b, contact, apartMm, (len) => fastenerPlaces(f, len, rule.endMm).at, others)
    if (seat) seats.set(f.id, seat)
  }

  // a bracket or plate on the joint: the screws fixed into each part sit on its legs, in the middle of the piece of
  // leg that lies on the part. Over a gap the leg starts at the face part, so on the edge part that middle is still
  // half a leg from the middle of the gap; a plate across a seam lies half on each part
  const body = firstBody(joint)
  const eachLegMm = eachLeg(joint)
  // the place of the first bracket or plate, where it is known: an angle's corner, or the face the joint states for a
  // plate. Null: as before — from which part meets with its face, or across a seam with the face not known
  const taken = body ? seats.get(body.id)?.taken?.seat : undefined
  const eachSeat = taken && (taken.kind === 'corner' || taken.known) ? taken : null
  /** The face or edge of a part that lies across room axis `k`, the part on `side` of it: what a hole there goes into */
  const surfaceOf = (bd: Board, k: RoomAxis, side: 1 | -1): Drilling['into'] => {
    if (roomAxisOfDim(bd, boardFace(bd).thicknessAxis).room === k) return { face: faceAt(bd, side, true) }
    const edge = edgeAt(bd, k, side)
    return { edge, side: edgeSides(bd)[edge] }
  }

  /** A fastener fixed into each part on its own from outside the joint (Fastener.fastenFrom 'each'). */
  const intoEach = (f: Fastener, rule: NonNullable<ReturnType<typeof fastenerRule>>): void => {
    const fx = { fastenerType: f.type }
    const faceIsA = contact.faceA && !contact.faceB, faceIsB = contact.faceB && !contact.faceA
    const seam = !contact.faceA && !contact.faceB
    if (!eachSeat && !faceIsA && !faceIsB && !seam) { note('eachFaceToFace', fx); return }
    if (!body) note('eachGuidePlace', { ...fx, mm: EACH_GUIDE_MM })
    // along the seam of the corner the angle sits in (its side of the contact), else along the contact's line
    const [m0, m1] = eachSeat ? eachSeat.alongRange : [l0, l1]
    const len = m1 - m0
    const pointAt = (s: number): Vec3 => {
      if (!eachSeat || eachSeat.along === contact.line) return point(s)
      const p = point((l1 - l0) / 2)
      p[eachSeat.along] = m0 + s
      return p
    }
    // the pieces: as many into part A as stated (Fastener.intoA), the rest into part B: of stated positions the first
    // ones, else each part's pieces spread along the contact. Not stated: stated positions alternately into A and B,
    // else half (the one more of an odd count into A)
    const pieces = f.positions?.length ? f.positions.length : Math.max(1, Math.min(100, Math.round(f.quantity)))
    const statedA = typeof f.intoA === 'number' && Number.isFinite(f.intoA) ? Math.max(0, Math.min(pieces, Math.round(f.intoA))) : null
    const into: { bd: Board; s: number; piece: number }[] = []
    if (f.positions?.length) {
      const outside: number[] = [], nearEnd: number[] = []
      f.positions.forEach((pos, i) => {
        const s = f.positionsFrom === 'max' ? len - pos : pos
        if (s < -1e-6 || s > len + 1e-6) { outside.push(pos); return }
        if (Math.min(s, len - s) < Math.min(rule.endMm, len / 2) - 1e-6) nearEnd.push(pos)
        into.push({ bd: (statedA === null ? i % 2 === 0 : i < statedA) ? a : b, s: Math.max(0, Math.min(len, s)), piece: i })
      })
      if (outside.length) note('positionOutside', { ...fx, mm: r1(len), positions: outside.map(r1) })
      if (nearEnd.length) note('positionNearEnd', { ...fx, mm: rule.endMm, positions: nearEnd.map(r1) })
    } else {
      const n = pieces
      if (statedA === null && n % 2) note('eachOdd', { ...fx, count: n })
      const nA = statedA ?? Math.ceil(n / 2), nB = n - nA
      const none = { at: [] as number[], endShort: false }
      const sA = nA ? spreadAlong(len, nA, rule.endMm) : none, sB = nB ? spreadAlong(len, nB, rule.endMm) : none
      if (sA.endShort || sB.endShort) note('endDistance', { ...fx, mm: rule.endMm })
      into.push(...sA.at.map((s, i) => ({ bd: a, s, piece: i })), ...sB.at.map((s, i) => ({ bd: b, s, piece: nA + i })))
    }
    for (const bd of [a, b]) {
      const gap = largestGap(into.filter((x) => x.bd === bd).map((x) => x.s))
      if (gap > rule.maxPitchMm + 1e-6) note('pitchLarge', { ...fx, mm: r1(gap), count: rule.maxPitchMm })
    }
    const sized = fastenerSized(f)
    if (rule.drilling === 'none') note('noDrilling', { ...fx, count: into.length })
    else if (!sized) note('noSize', fx)
    const told = new Set<string>()
    const source: DrillingSource = { kind: 'joint', jointId: joint.id, jointType: joint.type, fastenerId: f.id, fastenerType: f.type, partnerId: b.id }
    // pieces on the leg that would stand beside the part instead of in it: past its end, in a gap, or half over an edge
    const beside = new Map<string, { reach: number; at: number[] }>()
    const pastLeg = into.filter((x) => acrossAt(f, eachLegMm, x.piece) === null)
    if (pastLeg.length) note('acrossOutside', { ...fx, mm: r1(eachLegMm), positions: eachOnce(pastLeg.map((x) => r1(f.positionsAcross![f.positionsAcross!.length === 1 ? 0 : x.piece]))) })
    for (const { bd, s, piece } of into) {
      // how far from the corner or the seam along the leg: stated, else its middle
      const eachOffset = acrossAt(f, eachLegMm, piece)
      if (eachOffset === null) continue
      const stated = f.positionsAcross?.length === 1 || f.positionsAcross?.[piece] !== undefined
      // over a gap a leg starts at the face part, a plate in the middle of the seam: a stated place counts from there;
      // the middle, where none is stated, from the middle of the gap
      const legFrom = contact.plane - sideOfPart(bd) * (stated ? apartMm / 2 : 0)
      const plateAt = contact.plane + sideOfPart(bd) * (eachOffset + (stated ? 0 : apartMm / 4))
      // the leg it sits on: the axis it runs along, and where it starts
      let leg: { axis: RoomAxis; from: number }
      const other = bd.id === a.id ? b : a
      const p = pointAt(s)
      let faceName: 'min' | 'max' | null = null
      // into an edge of the part (a leg on the narrow side of a batten or on a board's edge), not into a face of its own
      let intoEdge: { edge: EdgeKey; side: SheetSide } | null = null
      let tool: FastenerPlace['tool'] = null
      const intoSurface = (k: RoomAxis, side: 1 | -1): void => {
        const at = surfaceOf(bd, k, side)
        if ('edge' in at) intoEdge = at
        else faceName = at.face
      }
      if (eachSeat?.kind === 'corner') {
        if (bd.id === eachSeat.wallId) {
          // the wall: into its face at the joint, on the leg that lies flat on it beside the stem
          p[eachSeat.axis] = eachSeat.face + eachSeat.dir * eachOffset
          leg = { axis: eachSeat.axis, from: eachSeat.face }
          intoSurface(contact.normal, sideOfPart(bd))
          tool = { axis: contact.normal, from: eachSeat.plane, dir: eachSeat.stemSide }
        } else {
          // the stem: into its face looking toward the corner's side, on the other leg
          p[contact.normal] = legFrom + sideOfPart(bd) * eachOffset
          leg = { axis: contact.normal, from: legFrom }
          p[eachSeat.axis] = eachSeat.face
          intoSurface(eachSeat.axis, -eachSeat.dir as 1 | -1)
          tool = { axis: eachSeat.axis, from: eachSeat.face, dir: eachSeat.dir }
        }
      } else if (eachSeat) {
        // a plate on the side the joint states: into each part's face looking that way, beside the seam
        const own = eachSeat.on.find((x) => x.partId === bd.id)?.face ?? eachSeat.face
        p[contact.normal] = plateAt
        leg = { axis: contact.normal, from: contact.plane }
        p[eachSeat.axis] = own
        intoSurface(eachSeat.axis, -eachSeat.dir as 1 | -1)
        tool = { axis: eachSeat.axis, from: own, dir: eachSeat.dir }
      } else if (seam) {
        // both touch with an edge (a plate across the seam): into each part's face beside the seam; which face the
        // plate is on is not known
        p[contact.normal] = plateAt
        leg = { axis: contact.normal, from: contact.plane }
        faceName = null
      } else if (isFace(bd)) {
        // the face part: into its face at the seam, on the bracket's leg beside the edge part
        const c = bracketCorner(other, bd)
        p[c.tE] = c.faceE + c.up * eachOffset
        leg = { axis: c.tE, from: c.faceE }
        faceName = faceAt(bd, sideOfPart(bd), true)
        tool = { axis: contact.normal, from: contact.plane + sideOfPart(bd) * apartMm / 2, dir: sideOfPart(other) }
      } else {
        // the edge part: into its face toward the face part, on the bracket's other leg
        const c = bracketCorner(bd, other)
        p[contact.normal] = legFrom + sideOfPart(bd) * eachOffset
        leg = { axis: contact.normal, from: legFrom }
        p[c.tE] = c.faceE
        const t = roomAxisOfDim(bd, boardFace(bd).thicknessAxis)
        faceName = (c.up > 0) === (t.sign > 0) ? 'max' : 'min'
        tool = { axis: c.tE, from: c.faceE, dir: c.up }
      }
      const sheet = boardFace(bd).thickness
      // how far the part reaches along the hole: its thickness, or into an edge its size that way
      const thick = intoEdge && tool ? boxes[bd.id].max[tool.axis] - boxes[bd.id].min[tool.axis] : sheet
      const place = (placed: boolean): FastenerPlace => ({
        jointId: joint.id, fastenerId: f.id, type: f.type, firstId: bd.id, secondId: other.id, point: p,
        normal: tool?.axis ?? contact.normal, firstSide: (tool ? -tool.dir : sideOfPart(bd)) as 1 | -1, firstAlong: thick,
        line: contact.line, length: f.length, placed, tool,
        ...(placed && tool && fastenerSized(f) ? { span: { axis: tool.axis, from: tool.from, to: tool.from - tool.dir * f.length, diameter: f.diameter } } : {})
      })
      // on the part, with the whole of its thickness: a leg can be longer than the part reaches there
      const { min, max } = boxes[bd.id], r = sized ? f.diameter / 2 : 0
      if (p[leg.axis] < min[leg.axis] + r - 1e-6 || p[leg.axis] > max[leg.axis] - r + 1e-6) {
        const far = p[leg.axis] > leg.from ? max[leg.axis] - leg.from : leg.from - min[leg.axis]
        const said = beside.get(bd.id) ?? { reach: Math.max(0, far), at: [] }
        said.at.push(r1(eachOffset))
        beside.set(bd.id, said)
        places.push(place(false))
        continue
      }
      if (rule.drilling === 'none') { places.push(place(true)); continue }
      if (!sized || !rule.intoEach) { places.push(place(false)); continue }
      const hole = rule.intoEach(f, { edge: !!intoEdge, along: thick, sheet })
      // longer than the part is thick, with a part right behind it that holds the rest: through it into that one
      // (an angle screwed through a thin wall into the post behind it, decision 0458)
      const behind = hole.problem === 'comesThrough' && tool ? partBehind(p, tool, thick, f.length, others, [a.id, b.id]) : null
      if (hole.problem && !behind) {
        // once per part, not per piece
        const reason: JointNoteReason = hole.problem === 'comesThrough' ? 'eachComesThrough' : hole.problem
        if (!told.has(bd.id)) { told.add(bd.id); notes.push({ boardId: bd.id, partnerId: other.id, source: 'joint', reason, jointId: joint.id, jointType: joint.type, ...fx, mm: thick }) }
        places.push(place(false))
        continue
      }
      if (overCutout(bd, p, f.diameter / 2)) {
        note('overCutout', { ...fx, mm: r1(s) })
        places.push(place(false))
        continue
      }
      places.push(place(true))
      for (const h of hole.holes) {
        drillings.push({
          boardId: bd.id, diameter: h.diameter, depth: r1(h.depth === 'through' || behind ? thick : h.depth), through: !!behind, kind: h.kind as DrillingKind,
          source: { ...source, partnerId: behind?.id ?? other.id }, ...drawnAt(bd, p), into: intoEdge ?? { face: faceName }, ...(intoEdge ? { across: acrossThickness(bd, p) } : {}), shown: intoEdge || faceName === null ? null : faceName === shownFace(bd)
        })
        if (!behind) continue
        const into = surfaceOf(behind, tool!.axis, -tool!.dir as 1 | -1)
        drillings.push({
          boardId: behind.id, diameter: h.diameter, depth: r1(f.length - thick), through: false, kind: h.kind as DrillingKind,
          source: { ...source, partnerId: bd.id }, ...drawnAt(behind, p), into, ...('edge' in into ? { across: acrossThickness(behind, p) } : {}), shown: 'face' in into && into.face ? into.face === shownFace(behind) : null
        })
      }
    }
    for (const [id, said] of beside) {
      notes.push({ boardId: id, partnerId: id === a.id ? b.id : a.id, source: 'joint', reason: 'legPastPart', jointId: joint.id, jointType: joint.type, ...fx, mm: r1(said.reach), positions: said.at })
    }
  }

  for (const f of fasteners) {
    const rule = fastenerRule(f)
    const fx = { fastenerType: f.type }
    if (!rule) { note('noDrillingData', fx); continue }
    // fixed into each part from outside the joint (a bracket's screws, a nail through a plate): never through one
    // part into the other
    if (fixedIntoEach(f)) { intoEach(f, rule); continue }
    // the parts are apart, the bracket reaches over the gap: the bracket itself is placed for the record; a fastener
    // of another kind has no contact to be drilled along (through a part between: throughDrillings, above)
    if (apartMm > 0 && !rule.body) {
      if (!path) note('noContact', fx)
      continue
    }
    // which part it goes through first: the face part, into the other's edge; face to face as the fastener or the
    // joint says
    let first = a, second = b
    if (rule.driven) {
      const pick = firstOf(f, joint.fastenFrom, contact)
      // through the part that touches with its edge, where it is named and the screw is longer than the part is wide
      // there: a batten screwed on through its narrow side (decision 0458)
      const edgePart = contact.faceA ? b : a
      if (pick === 'edge' && !(fastenerSized(f) && reachRest(f.length, along(edgePart)) > 0)) { note('driveThroughEdge', fx); continue }
      if (!pick) { note('directionMissing', fx); continue }
      first = pick === 'edge' ? edgePart : pick === 'a' ? a : b; second = first === a ? b : a
    }
    // stated positions (from a named end of the contact), or the count spread evenly. A bracket or plate is placed
    // along the seam of its own seat: an angle on the short side of the contact runs across the contact's line
    const own = rule.body ? seats.get(f.id)?.taken?.seat : undefined
    const across = own && own.along !== contact.line ? own : null
    const [s0, s1] = across ? across.alongRange : [l0, l1]
    const spread = fastenerPlaces(f, s1 - s0, rule.endMm)
    if (spread.endShort) note('endDistance', { ...fx, mm: rule.endMm })
    if (spread.outside.length) note('positionOutside', { ...fx, mm: r1(s1 - s0), positions: spread.outside.map(r1) })
    if (spread.nearEnd.length) note('positionNearEnd', { ...fx, mm: rule.endMm, positions: spread.nearEnd.map(r1) })
    const gap = largestGap(spread.at)
    if (spread.at.length > 1 && gap > rule.maxPitchMm + 1e-6) note('pitchLarge', { ...fx, mm: r1(gap), count: rule.maxPitchMm })
    // where each piece sits across the contact: stated, else the middle; one past it is not placed. A body (a bracket, a
    // plate) is laid across the joint by its seat
    const crossOf = (piece: number): number | null => (rule.body ? (c1 - c0) / 2 : acrossAt(f, c1 - c0, piece))
    const pastEdge = spread.pieces.filter((i) => crossOf(i) === null)
    if (pastEdge.length) note('acrossOutside', { ...fx, mm: r1(c1 - c0), positions: eachOnce(pastEdge.map((i) => r1(f.positionsAcross![f.positionsAcross!.length === 1 ? 0 : i]))) })
    const at = spread.at.flatMap((s, i) => { const c = crossOf(spread.pieces[i]); return c === null ? [] : [{ s, c }] })
    const placeAt = ({ s, c }: { s: number; c: number }): Vec3 => {
      if (!across) return point(s, 0, c)
      const p = point((l1 - l0) / 2)
      p[across.along] = s0 + s
      return p
    }
    const place = (q: { s: number; c: number }, placed: boolean, span?: FastenerPlace['span']): FastenerPlace => ({
      jointId: joint.id, fastenerId: f.id, type: f.type, firstId: first.id, secondId: second.id, point: placeAt(q),
      normal: contact.normal, firstSide: sideOfPart(first), firstAlong: along(first), line: contact.line, length: f.length, placed, ...(placed && span ? { span } : {})
    })
    // its body along the contact's normal: `inFirst` mm in the part it goes in through, `inSecond` in the other
    const spanOf = (inFirst: number, inSecond: number, diameter = f.diameter): FastenerPlace['span'] => ({
      axis: contact.normal, from: contact.plane + sideOfPart(first) * inFirst, to: contact.plane - sideOfPart(first) * inSecond, diameter
    })
    const driven = passesThrough(f) && fastenerSized(f) ? spanOf(along(first), f.length - along(first)) : undefined
    // a nail too short to reach into the second part holds nothing: the rule of a screw, which the statics reads too
    // (fastenerReaches, decision 0406)
    if (rule.drilling === 'none' && passesThrough(f) && fastenerSized(f) && reachRest(f.length, along(first)) <= 0) {
      note('tooShort', fx)
      for (const q of at) places.push(place(q, false))
      continue
    }
    if (rule.drilling === 'none') {
      if (at.length) note('noDrilling', { ...fx, count: at.length })
      for (const q of at) places.push(place(q, true, driven))
      continue
    }
    if (rule.drilling === 'jig') {
      if (at.length) note('jig', { ...fx, count: at.length, positions: at.map((q) => r1(q.s)) })
      for (const q of at) places.push(place(q, true))
      continue
    }
    if (!fastenerSized(f)) { note('noSize', fx); continue }
    const holes = rule.holes!(f, partAt(first), partAt(second))
    if (holes.problem) {
      note(holes.problem, fx)
      // a short screw on a joint with a bracket or plate is likely the bracket's own: say how to enter it
      if (holes.problem === 'tooShort' && body && rule.intoEach && !f.fastenFrom) note('bracketScrews', fx)
      for (const q of at) places.push(place(q, false))
      continue
    }
    // a dowel lies as deep in each part as its hole; a cam connector's bolt runs from the face part to its housing
    const deep = (h: HoleSpec | undefined): number => (typeof h?.depth === 'number' ? h.depth : 0)
    const span = driven ?? (f.type === 'dowel_pin' ? spanOf(deep(holes.first[0]), deep(holes.second[0])) : f.type === 'cam_lock' ? spanOf(deep(holes.first[0]), deep(holes.second[0]), holes.second[0].diameter) : undefined)
    const source: DrillingSource = { kind: 'joint', jointId: joint.id, jointType: joint.type, fastenerId: f.id, fastenerType: f.type, partnerId: b.id }
    const radius = f.diameter / 2
    for (const q of at) {
      const { s } = q
      const p = placeAt(q)
      if (overCutout(a, p, radius) || overCutout(b, p, radius)) {
        note('overCutout', { ...fx, mm: r1(s) })
        places.push(place(q, false))
        continue
      }
      places.push(place(q, true, span))
      const put = (bd: Board, h: HoleSpec, isFirst: boolean): void => {
        const side = sideOfPart(bd)
        const face = isFace(bd)
        const depth = h.depth === 'through' ? along(bd) : h.depth
        const base = {
          boardId: bd.id, diameter: h.diameter, depth: r1(depth), through: h.depth === 'through', kind: h.kind as DrillingKind,
          ...(h.countersink ? { countersink: h.countersink } : {}), ...(h.slotLength ? { slotLength: h.slotLength } : {}),
          source: { ...source, partnerId: bd.id === a.id ? b.id : a.id }
        }
        if (h.kind === 'camHousing') {
          // in the edge part's face, `length` from its edge into the part, on the face toward the face part
          const other = bd.id === a.id ? b : a
          const tAxis = roomAxisOfDim(bd, boardFace(bd).thicknessAxis)
          const otherMid = (boxes[other.id].min[tAxis.room] + boxes[other.id].max[tAxis.room]) / 2
          const ownMid = (boxes[bd.id].min[tAxis.room] + boxes[bd.id].max[tAxis.room]) / 2
          const plus = otherMid >= ownMid
          const faceName: 'min' | 'max' = plus === (tAxis.sign > 0) ? 'max' : 'min'
          drillings.push({ ...base, ...drawnAt(bd, point(s, side * f.length, q.c)), into: { face: faceName }, shown: faceName === shownFace(bd) })
          return
        }
        if (face) {
          // a clearance hole is drilled from the outer face through; everything else from the contact face
          const faceName = faceAt(bd, side, !(isFirst && h.kind === 'clearance'))
          drillings.push({ ...base, ...drawnAt(bd, p), into: { face: faceName }, shown: faceName === shownFace(bd) })
        } else {
          // the same on an edge: a clearance hole from the far edge through, everything else from the edge at the contact
          const edge = edgeAt(bd, contact.normal, isFirst && h.kind === 'clearance' ? -side as 1 | -1 : side)
          // on the edge it is drilled from, not where it comes out: the drawing's stroke then runs into the wood
          const from = isFirst && h.kind === 'clearance' ? point(s, side * along(bd), q.c) : p
          drillings.push({ ...base, ...drawnAt(bd, from), into: { edge, side: edgeSides(bd)[edge] }, across: acrossThickness(bd, p), shown: null })
        }
      }
      for (const h of holes.first) put(first, h, true)
      for (const h of holes.second) put(second, h, false)
    }
  }
  return { drillings, notes, places, seats }
}

/**
 * A joint whose fasteners go from one of its parts through a third into the other (utils/fastenerPath, decision 0123):
 * a clearance hole through the part they enter and through the part between, and in the far part what the fastener
 * needs for the rest of its length (the rule of data/fasteners with the two parts it passes as one), along the line the
 * three have in common. Which outer part it goes in through: the one the fastener names (Fastener.fastenFrom), else the
 * one the joint names (Joint.fastenFrom), as on a joint whose parts touch; else the one that touches the part between
 * with its face while the other touches it with an edge; else it is not drilled and said. A fastener that cannot go
 * through a part (a dowel, a biscuit, a bracket, a screw fixed into each part on its own) is said, not drilled.
 */
function throughDrillings(joint: Joint, a: Board, b: Board, path: FastenerPath, placedElsewhere?: (f: Fastener) => boolean): { drillings: Omit<Drilling, 'n'>[]; notes: DrillingNote[]; places: FastenerPlace[] } {
  const drillings: Omit<Drilling, 'n'>[] = []
  const notes: DrillingNote[] = []
  const places: FastenerPlace[] = []
  const mid = path.via
  const note = (reason: JointNoteReason, extra: Partial<DrillingNote> = {}): void => {
    notes.push({ boardId: a.id, partnerId: b.id, source: 'joint', reason, jointId: joint.id, jointType: joint.type, ...extra })
  }
  const toMidA = jointContact(a, mid), toMidB = jointContact(mid, b)
  if (typeof toMidA === 'string' || typeof toMidB === 'string') { note('noContact'); return { drillings, notes, places } }
  const n = path.normal
  const boxes = { [a.id]: boardBox(a), [b.id]: boardBox(b), [mid.id]: boardBox(mid) }
  const along = (bd: Board): number => boxes[bd.id].max[n] - boxes[bd.id].min[n]
  const thick = (bd: Board): RoomAxis => roomAxisOfDim(bd, boardFace(bd).thicknessAxis).room
  const face = (bd: Board): boolean => thick(bd) === n
  // the line the three have in common, and its middle across
  const line = toMidB.line, cross = toMidB.cross
  const common = (k: RoomAxis): [number, number] => [Math.max(...[a, b, mid].map((x) => boxes[x.id].min[k])), Math.min(...[a, b, mid].map((x) => boxes[x.id].max[k]))]
  const [l0, l1] = common(line), [c0, c1] = common(cross)
  for (const f of joint.fasteners.filter((x) => x.quantity > 0)) {
    const rule = fastenerRule(f)
    const fx = { fastenerType: f.type }
    if (!rule) { note('noDrillingData', fx); continue }
    // a bracket over the gap and its own screws (bridgedGap): placed by jointDrillings
    if (placedElsewhere?.(f)) continue
    if (!passesThrough(f)) { note('throughPart', { ...fx, partnerId: b.id }); continue }
    // the fastener's own direction before the joint's (decision 0130), as where the parts touch
    const from = f.fastenFrom === 'a' || f.fastenFrom === 'b' ? f.fastenFrom : joint.fastenFrom
    const named = from === 'a' ? a : from === 'b' ? b : undefined
    const facePart = face(a) && !face(b) ? a : face(b) && !face(a) ? b : undefined
    const first = named ?? facePart
    if (!first) { note('directionMissing', fx); continue }
    const second = first === a ? b : a
    // the planes the fastener crosses: from the first part into the one between, from it into the far part
    const entry = first === a ? toMidA : toMidB, exit = first === a ? toMidB : toMidA
    const sideOf = (bd: Board, plane: number): 1 | -1 => ((boxes[bd.id].min[n] + boxes[bd.id].max[n]) / 2 >= plane ? 1 : -1)
    const point = ({ s, c }: { s: number; c: number }, plane: number): Vec3 => {
      const q = { x: 0, y: 0, z: 0 }
      q[line] = l0 + s; q[cross] = c0 + c; q[n] = plane
      return q
    }
    const spread = fastenerPlaces(f, l1 - l0, rule.endMm)
    if (spread.endShort) note('endDistance', { ...fx, mm: rule.endMm })
    if (spread.outside.length) note('positionOutside', { ...fx, mm: r1(l1 - l0), positions: spread.outside.map(r1) })
    if (spread.nearEnd.length) note('positionNearEnd', { ...fx, mm: rule.endMm, positions: spread.nearEnd.map(r1) })
    const stack = along(first) + along(mid)
    // across the three, as on a joint whose parts touch
    const pastEdge = spread.pieces.filter((i) => acrossAt(f, c1 - c0, i) === null)
    if (pastEdge.length) note('acrossOutside', { ...fx, mm: r1(c1 - c0), positions: eachOnce(pastEdge.map((i) => r1(f.positionsAcross![f.positionsAcross!.length === 1 ? 0 : i]))) })
    const at = spread.at.flatMap((s, i) => { const c = acrossAt(f, c1 - c0, spread.pieces[i]); return c === null ? [] : [{ s, c }] })
    const place = (q: { s: number; c: number }, placed: boolean): FastenerPlace => {
      const firstSide = sideOf(first, exit.plane)
      return {
        jointId: joint.id, fastenerId: f.id, type: f.type, firstId: first.id, secondId: second.id, point: point(q, exit.plane),
        normal: n, firstSide, firstAlong: stack, line, length: f.length, placed,
        ...(placed && fastenerSized(f) ? { span: { axis: n, from: exit.plane + firstSide * stack, to: exit.plane + firstSide * (stack - f.length), diameter: f.diameter } } : {})
      }
    }
    // a nail too short to reach through the part between into the far part (decision 0406)
    if (rule.drilling === 'none' && fastenerSized(f) && reachRest(f.length, stack) <= 0) {
      note('tooShort', fx)
      for (const q of at) places.push(place(q, false))
      continue
    }
    if (rule.drilling === 'none') {
      if (at.length) note('noDrilling', { ...fx, count: at.length })
      for (const q of at) places.push(place(q, true))
      continue
    }
    if (!fastenerSized(f)) { note('noSize', fx); continue }
    // the first part and the one between are passed through as one; the far part takes the rest
    const holes = rule.holes!(f, { edge: !face(first), along: stack, sheet: boardFace(first).thickness }, { edge: !face(second), along: along(second), sheet: boardFace(second).thickness })
    if (holes.problem) {
      note(holes.problem, fx)
      for (const q of at) places.push(place(q, false))
      continue
    }
    const radius = f.diameter / 2
    for (const q of at) {
      if ([a, b, mid].some((bd) => overCutout(bd, point(q, entry.plane), radius))) {
        note('overCutout', { ...fx, mm: r1(q.s) })
        places.push(place(q, false))
        continue
      }
      places.push(place(q, true))
      // into a part at `plane`, from its side there (toward: the face on the plane; else the far one)
      const put = (bd: Board, h: HoleSpec, plane: number, toward: boolean, partner: Board): void => {
        const side = sideOf(bd, plane)
        const p = point(q, plane)
        const base = {
          boardId: bd.id, diameter: h.diameter, depth: r1(h.depth === 'through' ? along(bd) : h.depth), through: h.depth === 'through', kind: h.kind as DrillingKind,
          ...(h.countersink && bd.id === first.id ? { countersink: h.countersink } : {}),
          source: { kind: 'joint' as const, jointId: joint.id, jointType: joint.type, fastenerId: f.id, fastenerType: f.type, partnerId: partner.id }
        }
        if (face(bd)) {
          const faceName = faceAt(bd, side, toward)
          drillings.push({ ...base, ...drawnAt(bd, p), into: { face: faceName }, shown: faceName === shownFace(bd) })
        } else {
          const edge = edgeAt(bd, n, toward ? side : (-side as 1 | -1))
          // on the edge it is drilled from (as in jointDrillings)
          const from = toward ? p : point(q, plane + side * along(bd))
          drillings.push({ ...base, ...drawnAt(bd, from), into: { edge, side: edgeSides(bd)[edge] }, across: acrossThickness(bd, p), shown: null })
        }
      }
      for (const h of holes.first) {
        // the clearance hole through the first part from its outer face, and on through the part between
        put(first, h, entry.plane, false, mid)
        put(mid, { ...h, depth: 'through' }, entry.plane, true, first)
      }
      for (const h of holes.second) put(second, h, exit.plane, true, mid)
    }
  }
  return { drillings, notes, places }
}

// ── The settings of the 32 mm rows ───────────────────────────────────────────

/** Where the 32 mm rows go: beside shelves on pins, in every side panel from a height, or nowhere */
export type RowsMode = 'pins' | 'all' | 'off'

export interface RowSettings {
  mode: RowsMode
  spacing: number | null
  startOffset: number | null
  sideInset: number | null
  diameter: number | null
  depth: number | null
  minHeight: number | null
  /** the bores of attached hardware; null: on as soon as a part carries hardware */
  fromHardware: boolean | null
}

export const DEFAULT_ROWS: RowSettings = { mode: 'pins', spacing: 32, startOffset: 37, sideInset: 37, diameter: 5, depth: 12, minHeight: 400, fromHardware: null }

// ── All drillings of the project ─────────────────────────────────────────────

/**
 * The face of a part its fittings sit on: toward the parts behind it (a door's cups toward the carcass, a side's
 * runner holes toward the drawer) — the face whose side has parts over the part's face within 600 mm, when only
 * one side has. Null when neither side has, or both do (a middle panel): the drilling list then says the face is
 * not known.
 */
export function insideFace(board: Board, others: Board[]): 'min' | 'max' | null {
  if (!squareToRoom(board)) return null
  const own = boardBox(board)
  const t = roomAxisOfDim(board, boardFace(board).thicknessAxis)
  const [p, q] = AXES.filter((k) => k !== t.room)
  let below = false, above = false
  for (const o of others) {
    if (o.id === board.id) continue
    const box = boardBox(o)
    const over = (k: RoomAxis): boolean => Math.min(own.max[k], box.max[k]) - Math.max(own.min[k], box.min[k]) > 1
    if (!over(p) || !over(q)) continue
    if (box.max[t.room] <= own.min[t.room] + TOUCH_MM && own.min[t.room] - box.max[t.room] <= 600) below = true
    if (box.min[t.room] >= own.max[t.room] - TOUCH_MM && box.min[t.room] - own.max[t.room] <= 600) above = true
  }
  if (below === above) return null
  return (above === (t.sign > 0)) ? 'max' : 'min'
}

export interface DrillingPlan {
  /** the drillings of each counting part, numbered */
  byBoard: Map<string, Drilling[]>
  notes: DrillingNote[]
  places: FastenerPlace[]
  /** a row field is empty: no rows (said) */
  rowFieldEmpty: boolean
  pinsPlanned: boolean
  fromHardware: boolean
}

/**
 * Every drilling of the parts that count, from all three sources, numbered per part, with every note on what
 * cannot be drilled. The one list the drilling panel, the shop drawings and the DXF read.
 */
export function collectDrillings(project: Pick<Project, 'assemblies' | 'customHardware'>, settings: RowSettings = DEFAULT_ROWS): DrillingPlan {
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const byId = new Map(boards.map((b) => [b.id, b]))
  const custom: CustomHardwareItem[] | undefined = project.customHardware
  const raw = new Map<string, Omit<Drilling, 'n'>[]>()
  const push = (d: Omit<Drilling, 'n'>): void => { raw.set(d.boardId, [...(raw.get(d.boardId) ?? []), d]) }
  const notes: DrillingNote[] = []

  // 1. the 32 mm rows
  const { mode } = settings
  const rowFields = [settings.spacing, settings.startOffset, settings.sideInset, settings.diameter, settings.depth, ...(mode === 'all' ? [settings.minHeight] : [])]
  const rowFieldEmpty = mode !== 'off' && rowFields.some((v) => v === null)
  const pinRows = shelfPinPanels(boards, custom)
  const isSidePanel = (b: Board): boolean => {
    const w = worldAligned(b)
    return settings.minHeight !== null && w.height >= settings.minHeight && boardFace(w).thicknessAxis === 'width'
  }
  const getsRows = (b: Board): boolean => !rowFieldEmpty && (mode === 'all' ? isSidePanel(b) : mode === 'pins' && pinRows.panels.has(b.id))
  if (mode === 'pins') for (const id of pinRows.lonely) notes.push({ boardId: id, source: 'row', reason: 'pinsWithoutPanel' })
  for (const b of boards) {
    if (!getsRows(b)) continue
    const face = insideFace(b, boards)
    const shown = face === null ? null : face === shownFace(b)
    for (const h of systemBoringRows(b, { spacing: settings.spacing!, startOffset: settings.startOffset!, sideInset: settings.sideInset!, diameter: settings.diameter!, depth: settings.depth! })) {
      push({ boardId: b.id, x: r1(h.x), y: r1(h.y), diameter: h.diameter, depth: h.depth, through: false, into: { face }, shown, kind: 'row', source: { kind: 'row', side: h.side } })
    }
  }

  // 2. the hardware on the parts
  const fromHardware = settings.fromHardware ?? boards.some((b) => b.hardware?.length)
  if (fromHardware) {
    for (const b of boards) {
      const r = hardwareBoring(b, custom)
      for (const n of r.notes) notes.push({ boardId: b.id, source: 'hardware', reason: n.reason, name: n.name, nameEn: n.nameEn, hardwareId: n.hardwareId, ...(n.spacingMm ? { spacingMm: n.spacingMm } : {}), ...(n.fromFrontMm ? { positions: n.fromFrontMm.map(r1) } : {}), ...(n.count ? { count: n.count } : {}) })
      if (!r.bores.length) continue
      const face = insideFace(b, boards)
      const shown = face === null ? null : face === shownFace(b)
      for (const h of r.bores) {
        const item = hardwareById(h.hardwareId, custom)
        push({
          boardId: b.id, x: r1(h.x), y: r1(h.y), diameter: h.diameter, depth: h.depth, through: false, into: { face }, shown,
          kind: 'cup',
          source: { kind: 'hardware', hardwareId: h.hardwareId, name: item?.name ?? h.source, nameEn: item?.nameEn ?? h.source }
        })
      }
    }
  }

  // 3. the joints and their fasteners
  const places: FastenerPlace[] = []
  const joints = countingJoints(project.assemblies)
  for (const j of joints) {
    const a = byId.get(j.boardA), b = byId.get(j.boardB)
    if (!a || !b || a.id === b.id) continue
    const r = jointDrillings(j, a, b, boards)
    for (const d of r.drillings) push(d)
    notes.push(...r.notes)
    places.push(...r.places)
  }
  // every joint placed its fasteners on its own: do those of two joints meet in the wood?
  notes.push(...crossingNotes(places, joints, byId))

  const byBoard = new Map<string, Drilling[]>()
  for (const [id, list] of raw) byBoard.set(id, list.map((d, i) => ({ ...d, n: i + 1 })))
  return { byBoard, notes, places, rowFieldEmpty, pinsPlanned: boards.some((b) => hasShelfPins(b, custom)), fromHardware }
}

