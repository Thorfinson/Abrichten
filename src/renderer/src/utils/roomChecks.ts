import type { Assembly, Board, BoardCutout, Project, Room, Vec3 } from '../types/furniture'
import { assemblyCounts } from './activeParts'
import { board3DAABB, boardHitsBox, overlapDepth, TOUCH_MM, type AABB3D } from './collision'
import { cutoutInRoom, faceAxesInRoom, insideCutout, type EdgeName } from './cutoutPlace'
import { numberedCutouts } from './geometry'
import { boardWithFront, partFront, roomEnds } from './partFront'
import {
  elementBox, facingAxis, facingOf, grownBox, isSolid, isSurface, keepFreeBoxes, knownBox, openOf, ROOM_AXES, roomElementsById, toleranceOf,
  type RoomAxis, type RoomBox, type SideTolerance, type Span
} from './roomModel'

/**
 * The parts checked against the room (spec 07): a part that reaches into a room element, a part that enters
 * the zone that must stay free in front of one, a cutout whose purpose is blocked or whose element no longer
 * lies behind it, and for one part the gap to each wall surface it stands in front of. The one place these
 * rules live; the 3D view, the HUD, the properties card and the room list ask here.
 *
 * - The parts that count are checked (the tick, utils/activeParts assemblyCounts), whether the room is shown
 *   or not, and also a part the eye or the step view hides — as collisions are (utils/collision
 *   projectCollisions, decision 0004).
 * - Touching is no conflict, by the collision check's measure (TOUCH_MM).
 * - A part's own cutout frees what lies in it (a socket in the hole of a back panel), and an opening of the
 *   room frees the wall or floor it is in (a part standing in a window reveal).
 * - Unknown is not ok (decision 0041): a check that needs an open value answers "unknown" and names the
 *   values, unless the values that are known already decide it (a part far to the left of a socket whose
 *   depth is open is clear of it).
 * - A tolerance is a third answer: a part that hits the element only when it lies off by its tolerance is
 *   "within the tolerance", not clear.
 * The room never counts: nothing here feeds a list, a total or the statics.
 */

export type RoomState = 'conflict' | 'tolerance' | 'unknown'

/** A part against one room element */
export interface RoomFinding {
  /** intersects: the part reaches into the element; keepFree: it enters the zone that must stay free in front of it */
  kind: 'intersects' | 'keepFree'
  state: RoomState
  boardId: string
  elementId: string
  /** conflict: how far the part reaches in (mm, the smallest side of the overlap) */
  depth?: number
  /** tolerance: how far the part keeps off the stated element or zone (mm) */
  gap?: number
  /** tolerance: the element's tolerance on the side the part is on (mm, decision 0133) */
  tol?: number
  /** keepFree: which of the element's further zones (RoomElement.keepFreeZones, by index), and its name; missing: `keepFree` */
  zone?: number
  zoneName?: string
  /** Where (for the 3D view); missing while unknown */
  box?: AABB3D
  /** unknown: the open values the answer waits for ("position.z", "depth", "keepFree.depth") */
  open?: string[]
}

/**
 * The answer for one cutout that names a purpose or a room element:
 *  clear      the element lies behind it and nothing is in between
 *  blocked    a part lies between the cutout and its element (a post behind the opening)
 *  lost       the element no longer lies behind the cutout (one of the two was moved)
 *  tolerance  the element lies behind it only within its tolerance
 *  missing    the cutout names an element the room does not have
 *  unknown    a value it needs is open, or the part is turned by other than 90° steps
 *  noElement  it names a purpose but no room element: what it must reach is not known, so it is not checked;
 *             the parts nearest behind it on each side are listed
 */
export type CutoutState = 'clear' | 'blocked' | 'lost' | 'tolerance' | 'missing' | 'unknown' | 'noElement'

export interface CutoutCheck {
  boardId: string
  /** Its number in the part's list of cutouts (as the editor and the outputs count) */
  n: number
  /** What it is for, as the file holds it (the check is the same in both languages): a sentence says it from the part's
   *  cut-out in its language (utils/findings) */
  purpose?: string
  elementId?: string
  state: CutoutState
  /** The parts directly behind the cutout: between it and its element, or (no element) the nearest on each side */
  behind: { boardId: string; distance: number }[]
  open?: string[]
  /** unknown because the part is turned by other than 90° steps */
  rotated?: boolean
}

export interface RoomReport {
  findings: RoomFinding[]
  /** The answer for every cutout that names a purpose or a room element */
  purposes: CutoutCheck[]
}

/** The gap of a part to one wall surface it stands in front of (also the floor, a ceiling) */
export interface WallGap {
  elementId: string
  /** The part's side that faces the surface; missing when the wall does not say which side faces the room */
  side?: EdgeName
  /** mm; null while unknown. Below 0: the part reaches into the wall */
  gap: number | null
  /** The wall's tolerance, ± mm (0: none given) */
  tolerance: number
  /** clear; tolerance: the gap is smaller than the tolerance; conflict: the part reaches into the wall */
  state: 'clear' | 'tolerance' | 'conflict' | 'unknown'
  open?: string[]
  /** The line from the part's face to the surface (for the 3D view), when known */
  from?: Vec3
  to?: Vec3
}

type Box = AABB3D
const lo = (b: Box, a: RoomAxis): number => (a === 'x' ? b.minX : a === 'y' ? b.minY : b.minZ)
const hi = (b: Box, a: RoomAxis): number => (a === 'x' ? b.maxX : a === 'y' ? b.maxY : b.maxZ)
const boxOf = (r: Record<RoomAxis, [number, number]>): Box => ({ minX: r.x[0], maxX: r.x[1], minY: r.y[0], maxY: r.y[1], minZ: r.z[0], maxZ: r.z[1] })
const intersect = (a: Box, b: Box): Box => ({
  minX: Math.max(a.minX, b.minX), maxX: Math.min(a.maxX, b.maxX),
  minY: Math.max(a.minY, b.minY), maxY: Math.min(a.maxY, b.maxY),
  minZ: Math.max(a.minZ, b.minZ), maxZ: Math.min(a.maxZ, b.maxZ)
})
const inside = (inner: Box, outer: Box): boolean =>
  ROOM_AXES.every((a) => lo(inner, a) >= lo(outer, a) - TOUCH_MM && hi(inner, a) <= hi(outer, a) + TOUCH_MM)

/** The known sides of the span keep [p0, p1] off it (by more than touching) */
const apart = (s: Span, p0: number, p1: number): boolean =>
  (s.lo !== null && p1 <= s.lo + TOUCH_MM) || (s.hi !== null && p0 >= s.hi - TOUCH_MM)
/** The values that are known keep the part off the box on some axis */
const separated = (part: Box, box: RoomBox): boolean => ROOM_AXES.some((a) => apart(box[a], lo(part, a), hi(part, a)))
/** How far apart two boxes are (0 when they overlap on every axis) */
const distance = (a: Box, b: Box): number => Math.max(0, ...ROOM_AXES.map((k) => Math.max(lo(b, k) - hi(a, k), lo(a, k) - hi(b, k))))

/** The part against one box of the room (an element or the zone in front of it), as far as it is known; the
 *  tolerance per side of the box (decision 0133): a part is judged on the side it is on */
function against(board: Board, part: Box, box: RoomBox, tolerance: SideTolerance, freed: Box[]): Omit<RoomFinding, 'kind' | 'boardId' | 'elementId'> | null {
  if (separated(part, grownBox(box, tolerance))) return null
  const exact = knownBox(box)
  if (!exact) return { state: 'unknown', open: openOf(box) }
  const hit = (b: Box): Box | null => {
    if (!boardHitsBox(board, b)) return null
    const o = intersect(part, b)
    // meant to be there: the part's own cutout frees it, or an opening frees the wall
    return insideCutout(board, o) || freed.some((f) => inside(o, f)) ? null : o
  }
  const o = hit(exact)
  if (o) return { state: 'conflict', depth: overlapDepth(o), box: o }
  if (Object.values(tolerance).some((t) => t > 0)) {
    const g = hit(growSides(exact, tolerance))
    // the tolerance of the sides the part lies beyond
    const beyond = ROOM_AXES.flatMap((a) => [...(lo(part, a) >= hi(exact, a) - TOUCH_MM ? [tolerance[`+${a}`]] : []), ...(hi(part, a) <= lo(exact, a) + TOUCH_MM ? [tolerance[`-${a}`]] : [])])
    if (g) return { state: 'tolerance', gap: distance(part, exact), tol: Math.max(0, ...beyond), box: g }
  }
  return null
}

/** A known box grown on each side by its tolerance */
const growSides = (b: Box, t: SideTolerance): Box => ({
  minX: b.minX - t['-x'], maxX: b.maxX + t['+x'], minY: b.minY - t['-y'], maxY: b.maxY + t['+y'], minZ: b.minZ - t['-z'], maxZ: b.maxZ + t['+z']
})

/** The parts that count, as the collision check takes them (the tick; the eye only hides) */
const countingBoards = (assemblies: Assembly[]): Board[] => assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
const rotatedOff90 = (b: Board): boolean => [b.rotation.x, b.rotation.y, b.rotation.z].some((a) => Math.abs(a % 90) > 1e-6)

const NO_ROOM: Room = { elements: [] }
const EMPTY: RoomReport = { findings: [], purposes: [] }
const reports = new WeakMap<Assembly[], WeakMap<Room, RoomReport>>()

/**
 * Every finding of the project against its room, and the answer for every cutout that names a purpose or a
 * room element. Computed once per change of the parts or the room (the same report is handed back while
 * `project.assemblies` and `project.room` are the same).
 */
export function roomReport(project: Pick<Project, 'assemblies' | 'room'>): RoomReport {
  const room = project.room ?? NO_ROOM
  let byRoom = reports.get(project.assemblies)
  const known = byRoom?.get(room)
  if (known) return known
  const report = computeReport(countingBoards(project.assemblies), room)
  if (!byRoom) { byRoom = new WeakMap(); reports.set(project.assemblies, byRoom) }
  byRoom.set(room, report)
  return report
}

function computeReport(boards: Board[], room: Room): RoomReport {
  const boxes = new Map(boards.map((b) => [b.id, board3DAABB(b)]))
  // an opening frees the wall or floor it is in, where its box is known
  const openings = room.elements.filter((e) => e.kind === 'opening').flatMap((e) => { const k = knownBox(elementBox(e)); return k ? [k] : [] })
  const findings: RoomFinding[] = []
  for (const e of room.elements) {
    const tol = toleranceOf(e)
    const body = elementBox(e)
    // every zone to keep free: keepFree and the further ones, which move with the element by its tolerance
    const zones = keepFreeBoxes(e)
    const freed = e.kind === 'wall' || e.kind === 'floor' ? openings : []
    for (const b of boards) {
      const part = boxes.get(b.id)!
      if (isSolid(e.kind)) {
        const f = against(b, part, body, tol, freed)
        if (f) findings.push({ kind: 'intersects', boardId: b.id, elementId: e.id, ...f })
      }
      for (const z of zones) {
        const f = against(b, part, z.box, tol, [])
        if (f) findings.push({ kind: 'keepFree', boardId: b.id, elementId: e.id, ...(z.zone !== undefined ? { zone: z.zone } : {}), ...(z.name ? { zoneName: z.name } : {}), ...f })
      }
    }
  }
  const purposes = cutoutChecks(boards, boxes, room)
  return findings.length || purposes.length ? { findings, purposes } : EMPTY
}

function cutoutChecks(boards: Board[], boxes: Map<string, Box>, room: Room): CutoutCheck[] {
  const elements = roomElementsById(room)
  const out: CutoutCheck[] = []
  for (const board of boards) {
    for (const { n, cut } of numberedCutouts(board)) {
      // text-ok: whether a purpose is stated, the same in both languages
      if (!cut.purpose && !cut.roomElementId) continue
      out.push(cutoutCheck(board, n, cut, boards, boxes, elements))
    }
  }
  return out
}

function cutoutCheck(board: Board, n: number, cut: BoardCutout, boards: Board[], boxes: Map<string, Box>, elements: ReturnType<typeof roomElementsById>): CutoutCheck {
  // the check is kept for the model, the same in both languages; a sentence says the purpose from the part's cut-out
  // text-ok: the purpose as the file holds it, the check's own copy (utils/findings says it in its language)
  const base = { boardId: board.id, n, ...(cut.purpose ? { purpose: cut.purpose } : {}), ...(cut.roomElementId ? { elementId: cut.roomElementId } : {}) }
  // where the opening is in the room is known only for parts turned in 90° steps (as insideCutout)
  if (rotatedOff90(board)) return { ...base, state: 'unknown', behind: [], rotated: true }
  const range = cutoutInRoom(board, cut)
  const { u, v } = faceAxesInRoom(board)
  const across: RoomAxis[] = [u.room, v.room]
  const t = ROOM_AXES.find((a) => !across.includes(a))!
  const [b0, b1] = range[t]
  const others = boards.filter((o) => o.id !== board.id)
  const overlapsAcross = (o: Box, r: Record<RoomAxis, [number, number]>): boolean =>
    across.every((a) => Math.min(hi(o, a), r[a][1]) - Math.max(lo(o, a), r[a][0]) > TOUCH_MM)
  const along = (o: Box): number => (lo(o, t) >= b1 - TOUCH_MM ? lo(o, t) - b1 : hi(o, t) <= b0 + TOUCH_MM ? b0 - hi(o, t) : 0)

  if (!cut.roomElementId) {
    // no element: list the nearest part behind the opening on each side (a part through it at 0)
    const near = others.flatMap((o) => {
      const ob = boxes.get(o.id)!
      if (!overlapsAcross(ob, range)) return []
      const side = lo(ob, t) >= b1 - TOUCH_MM ? 1 : hi(ob, t) <= b0 + TOUCH_MM ? -1 : 0
      return [{ boardId: o.id, distance: along(ob), side }]
    })
    const nearest = [1, -1, 0].flatMap((side) => {
      const list = near.filter((x) => x.side === side).sort((a, c) => a.distance - c.distance)
      return side === 0 ? list : list.slice(0, 1)
    })
    return { ...base, state: 'noElement', behind: nearest.sort((a, c) => a.distance - c.distance).map(({ boardId, distance }) => ({ boardId, distance })) }
  }

  const e = elements.get(cut.roomElementId)
  if (!e) return { ...base, state: 'missing', behind: [] }
  const box = elementBox(e)
  const tol = toleranceOf(e)
  // does the element still lie behind the cutout, across the part's face?
  const off = (by: number | SideTolerance): boolean => across.some((a) => apart(grownBox(box, by)[a], range[a][0], range[a][1]))
  if (off(tol)) return { ...base, state: 'lost', behind: [] }
  if (off(0)) return { ...base, state: 'tolerance', behind: [] }
  const openAcross = across.flatMap((a) => (box[a].lo === null || box[a].hi === null ? box[a].open : []))
  // the way from the cutout to the element, along the part's thickness
  const s = box[t]
  const way: [number, number] | null = s.lo !== null && s.lo >= b1 - TOUCH_MM ? [b1, s.lo]
    : s.hi !== null && s.hi <= b0 + TOUCH_MM ? [s.hi, b0]
    : s.lo !== null && s.hi !== null ? [s.lo, s.hi]
    : null
  if (openAcross.length || !way) return { ...base, state: 'unknown', behind: [], open: [...new Set([...openAcross, ...(way ? [] : s.open)])] }
  const r = { x: [0, 0], y: [0, 0], z: [0, 0] } as Record<RoomAxis, [number, number]>
  for (const a of across) r[a] = [Math.max(range[a][0], box[a].lo!), Math.min(range[a][1], box[a].hi!)]
  r[t] = way
  const channel = boxOf(r)
  // the element touches the part: nothing can be in between
  if (ROOM_AXES.some((a) => hi(channel, a) - lo(channel, a) <= TOUCH_MM)) return { ...base, state: 'clear', behind: [] }
  const blockers = others.filter((o) => {
    if (!boardHitsBox(o, channel)) return false
    // a part with its own opening there (a second back panel, notched too) lets it through
    return !insideCutout(o, intersect(boxes.get(o.id)!, channel))
  })
  const behind = blockers.map((o) => ({ boardId: o.id, distance: along(boxes.get(o.id)!) })).sort((a, c) => a.distance - c.distance)
  return { ...base, state: behind.length ? 'blocked' : 'clear', behind }
}

// ── For one part ──────────────────────────────────────────────────────────────

/**
 * The gap of the part to every wall surface it stands in front of (a wall, a ceiling, the floor), nearest
 * first; a gap that is not known comes last. Measured from the wall's finished surface, the side of its box
 * that faces the room (decision 0040), to the part's side facing it (named from where the part's front faces,
 * utils/partFront); with the wall's tolerance on the side facing the room. A wall the part does not stand in front
 * of (it lies beside it, as far as the known values tell) is left out.
 */
export function wallGaps(project: Pick<Project, 'room'> & Partial<Pick<Project, 'assemblies'>>, board: Board): WallGap[] {
  const room = project.room
  if (!room) return []
  const part = board3DAABB(board)
  // the part's side that faces a surface facing `sign` along `axis`, by the part's own names
  const sideNames = roomEnds(partFront(project.assemblies ? boardWithFront(project.assemblies, board) : board))
  const out: WallGap[] = []
  for (const e of room.elements) {
    if (!isSurface(e.kind)) continue
    const f = facingOf(e)
    // the tolerance of the wall's surface toward the room (decision 0133)
    const tol = f ? toleranceOf(e)[f] : e.tolerance ?? 0
    if (!f) { out.push({ elementId: e.id, gap: null, tolerance: tol, state: 'unknown', open: ['facing'] }); continue }
    const { axis, sign } = facingAxis(f)
    const box = elementBox(e)
    const crosswise = ROOM_AXES.filter((a) => a !== axis)
    // beside the wall, not in front of it
    if (crosswise.some((a) => apart(box[a], lo(part, a), hi(part, a)))) continue
    // wholly behind it
    const s = box[axis]
    if (sign > 0 ? s.lo !== null && hi(part, axis) <= s.lo + TOUCH_MM : s.hi !== null && lo(part, axis) >= s.hi - TOUCH_MM) continue
    const side: EdgeName = sideNames[axis][sign > 0 ? 0 : 1]
    const plane = sign > 0 ? s.hi : s.lo
    if (plane === null) { out.push({ elementId: e.id, side, gap: null, tolerance: tol, state: 'unknown', open: s.open }); continue }
    const face = sign > 0 ? lo(part, axis) : hi(part, axis)
    const gap = sign > 0 ? face - plane : plane - face
    const state = gap < -TOUCH_MM ? 'conflict' : gap < tol ? 'tolerance' : 'clear'
    // the line: from the middle of the part's face, where it lies in front of the wall, to the surface
    const at = {} as Vec3
    for (const a of crosswise) {
      const p0 = Math.max(lo(part, a), box[a].lo ?? -Infinity), p1 = Math.min(hi(part, a), box[a].hi ?? Infinity)
      at[a] = (p0 + p1) / 2
    }
    out.push({ elementId: e.id, side, gap, tolerance: tol, state, from: { ...at, [axis]: face }, to: { ...at, [axis]: plane } })
  }
  return out.sort((a, b) => (a.gap === null ? 1 : 0) - (b.gap === null ? 1 : 0) || (a.gap ?? 0) - (b.gap ?? 0))
}

/** The findings and cutout answers of one part */
export function roomReportOf(report: RoomReport, boardId: string): RoomReport {
  return { findings: report.findings.filter((f) => f.boardId === boardId), purposes: report.purposes.filter((c) => c.boardId === boardId) }
}

/** A cutout answer that asks for a look: blocked, lost, within the tolerance, or naming an element the room lacks */
export const isCutoutProblem = (c: CutoutCheck): boolean => c.state === 'blocked' || c.state === 'lost' || c.state === 'tolerance' || c.state === 'missing'
/** A cutout answer the check could not give */
export const isCutoutUnknown = (c: CutoutCheck): boolean => c.state === 'unknown' || c.state === 'noElement'

/** How many things ask for a look (conflicts, within the tolerance, cutouts) and how many are unknown */
export function roomCounts(report: RoomReport): { problems: number; unknown: number } {
  return {
    problems: report.findings.filter((f) => f.state !== 'unknown').length + report.purposes.filter(isCutoutProblem).length,
    unknown: report.findings.filter((f) => f.state === 'unknown').length + report.purposes.filter(isCutoutUnknown).length
  }
}
