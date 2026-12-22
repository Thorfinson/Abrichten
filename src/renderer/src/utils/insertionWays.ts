import type { Board } from '../types/furniture'
import { board3DAABB, TOUCH_MM, type AABB3D } from './collision'
import { insideCutout } from './cutoutPlace'
import { squareToRoom } from './machiningFace'
import { bodiesOverlap, partBody, sweptBody, type PartBody, type V3 } from './partBody'

/**
 * The ways a part can come in past the parts installed before it: the geometry of the insertion check, without the
 * project's steps (utils/insertionPaths asks it for the planned steps; utils/assemblySteps suggestSteps reads it for
 * the order it suggests, decision 0214). What counts as free, blocked and not known is said at the head of
 * utils/insertionPaths.
 */

/** The five ways a part may come in, and the room axis and side it comes from */
export const INSERT_WAYS = ['front', 'top', 'left', 'right', 'back'] as const
export type InsertWay = (typeof INSERT_WAYS)[number]
const WAY: Record<InsertWay, { axis: 'x' | 'y' | 'z'; sign: 1 | -1 }> = {
  front: { axis: 'z', sign: 1 }, top: { axis: 'y', sign: 1 }, left: { axis: 'x', sign: -1 }, right: { axis: 'x', sign: 1 }, back: { axis: 'z', sign: -1 }
}

/** A part in the way, and the step (0-based) it is installed in */
export interface InsertBlocker { id: string; step: number }

export interface WayCheck {
  /** free: nothing installed before is in the way; blocked: a part is; unknown: a part turned at an angle may be */
  state: 'free' | 'blocked' | 'unknown'
  /** the parts of earlier steps in the way (blocked), or that may be (unknown) */
  by: InsertBlocker[]
  /** parts of the same step in the way: whether they are, depends on the order within the step */
  sameStep: string[]
}

export interface PartInsertion {
  id: string
  /** the step (0-based) that installs it */
  step: number
  ways: Record<InsertWay, WayCheck>
  /** free: at least one way is free; blocked: every way is blocked; unknown: no way is free, and a part turned at an
   *  angle may be in one */
  state: 'free' | 'blocked' | 'unknown'
  /** blocked: the earliest step after whose parts no way is free any more — it must go in before that step (or with it) */
  closedAt?: number
  /** the parts of that step that close its last way */
  closedBy?: string[]
  /** free of the parts of earlier steps, but every such way passes a part of its own step: the order within the step decides */
  orderInStep?: boolean
  /** the parts it goes in with, as one piece, itself among them (utils/stepPieces): its ways are the piece's */
  piece?: string[]
  /** the piece is put together on the bench at this step (AssemblyStep.bench); missing with `piece`: glued before */
  bench?: boolean
  /** glued before: the step (0-based) of the plan that glues it; missing: no step says when */
  gluedIn?: number
  /** a plate of one part to order (utils/supplyUnits onePartOf) whose main plate (this id) goes in at the same step: a
   *  line names the main plate alone */
  plateOf?: string
  /** a standing sheet fastened to what stands on one side of it: the way from its free side, which it comes in by where
   *  that is free (utils/insertionPaths freeSides) */
  against?: InsertWay
}

type Box = AABB3D
const AXES = ['x', 'y', 'z'] as const
const lo = (b: Box, k: 'x' | 'y' | 'z'): number => (k === 'x' ? b.minX : k === 'y' ? b.minY : b.minZ)
const hi = (b: Box, k: 'x' | 'y' | 'z'): number => (k === 'x' ? b.maxX : k === 'y' ? b.maxY : b.maxZ)
const box = (r: Record<'x' | 'y' | 'z', [number, number]>): Box => ({ minX: r.x[0], maxX: r.x[1], minY: r.y[0], maxY: r.y[1], minZ: r.z[0], maxZ: r.z[1] })
const range = (b: Box): Record<'x' | 'y' | 'z', [number, number]> => ({ x: [b.minX, b.maxX], y: [b.minY, b.maxY], z: [b.minZ, b.maxZ] })
/** The common box of two boxes; null when they only touch or are apart */
function common(a: Box, b: Box): Box | null {
  const r = {} as Record<'x' | 'y' | 'z', [number, number]>
  for (const k of AXES) {
    const l = Math.max(lo(a, k), lo(b, k)), h = Math.min(hi(a, k), hi(b, k))
    if (h - l <= TOUCH_MM) return null
    r[k] = [l, h]
  }
  return box(r)
}

/** How far beyond its own length a part is followed along its way (decision 0460): where a person has this much room
 *  with the part out of its place, it is turned and carried on; what stands farther off (the other run of a kitchen
 *  around a corner) is not in its way. A guide value */
export const WAY_ROOM_MM = 1000

/** The box a part sweeps from its place outward along a way: its own length along the way, and WAY_ROOM_MM more */
function swept(p: Box, way: InsertWay): Box {
  const { axis, sign } = WAY[way]
  const r = range(p)
  const [l, h] = r[axis], out = h - l + WAY_ROOM_MM
  r[axis] = sign > 0 ? [l, h + out] : [l - out, h]
  return box(r)
}

/**
 * Does `other` block `part` on its way out along `way` (the way in, backwards)? Both turned in 90° steps only (the
 * caller asks); see the head of this file for what counts.
 */
function blocks(part: Board, pBox: Box, other: Board, oBox: Box, way: InsertWay): boolean {
  const { axis, sign } = WAY[way]
  // beyond the part's place along the way: the other part's material there blocks, unless it is an opening of the other
  // part, or a notch of the moving part through its whole length lets it pass
  const beyond = range(swept(pBox, way))
  beyond[axis] = sign > 0 ? [hi(pBox, axis), beyond[axis][1]] : [beyond[axis][0], lo(pBox, axis)]
  const b = common(box(beyond), oBox)
  if (b) {
    const through = range(b)
    through[axis] = [lo(pBox, axis), hi(pBox, axis)]
    if (!insideCutout(other, b) && !insideCutout(part, box(through))) return true
  }
  // in its place: what lies in a notch of the moving part is passed by its material behind the notch, unless the notch
  // is open towards the way
  const g = common(pBox, oBox)
  if (g && insideCutout(part, g) && !insideCutout(other, g)) {
    const behind = range(g)
    behind[axis] = sign > 0 ? [lo(pBox, axis), hi(g, axis)] : [lo(g, axis), hi(pBox, axis)]
    if (!insideCutout(part, box(behind))) return true
  }
  return false
}

/** How far a part turned at an angle may reach into another and still only touch it, mm: whole degrees and sizes on a
 *  5 mm raster never close exactly (decision 0463) */
const TURNED_TOUCH_MM = 0.5

/** The part's real body (utils/partBody: turned, its ends cut) and all it passes on its way out along `way` */
function sweptPart(part: Board, p: Box, way: InsertWay): PartBody {
  const { axis, sign } = WAY[way]
  const by: V3 = [0, 0, 0]
  by['xyz'.indexOf(axis)] = sign * (hi(p, axis) - lo(p, axis) + WAY_ROOM_MM)
  return sweptBody(partBody(part), by)
}

/** The way of a piece: free where it is free for each of its parts (`checks`, one per part), and its own parts are not
 *  in its way */
function wayOfPiece(checks: readonly WayCheck[], own: ReadonlySet<string>): WayCheck {
  const by = new Map(checks.flatMap((c) => c.by).map((b) => [b.id, b]))
  return {
    state: checks.some((c) => c.state === 'blocked') ? 'blocked' : checks.some((c) => c.state === 'unknown') ? 'unknown' : 'free',
    by: [...by.values()],
    sameStep: [...new Set(checks.flatMap((c) => c.sameStep))].filter((id) => !own.has(id))
  }
}

/**
 * Every part of `placed` (a part and the step, 0-based, that installs it), how it can be put in at its step: per way
 * free, blocked (by which parts of which earlier steps) or not known, and the parts of its own step in the way. Parts
 * that go in together (`pieces`, utils/stepPieces) are asked as one: a way is free where it is free for all of them.
 * `one`: the plates that are one part, each with its main plate (utils/supplyUnits onePartOf).
 */
export function insertionOf(parts: readonly { board: Board; step: number }[], pieces?: ReadonlyMap<string, { ids: string[]; bench: boolean; gluedIn?: number }>, one?: ReadonlyMap<string, string>): PartInsertion[] {
  const stepOf = new Map(parts.map((p) => [p.board.id, p.step]))
  const placed = parts.map((p) => ({ board: p.board, step: p.step, box: board3DAABB(p.board), square: squareToRoom(p.board) }))
  const out: PartInsertion[] = []
  if (placed.length) {
    const alone = new Map<string, Record<InsertWay, WayCheck>>()
    for (const me of placed) {
      const ways = {} as Record<InsertWay, WayCheck>
      for (const way of INSERT_WAYS) {
        const path = swept(me.box, way)
        let body: PartBody | null = null
        const check: WayCheck = { state: 'free', by: [], sameStep: [] }
        for (const other of placed) {
          if (other === me || other.step > me.step || !common(path, other.box)) continue
          const certain = me.square && other.square
          if (certain && !blocks(me.board, me.box, other.board, other.box, way)) continue
          // with a part turned at an angle: their real bodies, not the boxes around them (decision 0463). Where they
          // meet the way is not known: a slope may be tilted past, and openings are not read here
          if (!certain && !bodiesOverlap(body ??= sweptPart(me.board, me.box, way), partBody(other.board), TURNED_TOUCH_MM)) continue
          if (other.step === me.step) { check.sameStep.push(other.board.id); continue }
          check.by.push({ id: other.board.id, step: other.step })
          if (certain) check.state = 'blocked'
          else if (check.state === 'free') check.state = 'unknown'
        }
        ways[way] = check
      }
      alone.set(me.board.id, ways)
    }
    for (const me of placed) {
      const piece = pieces?.get(me.board.id)
      const main = one?.get(me.board.id)
      const own = piece && new Set(piece.ids)
      const ways = own
        ? Object.fromEntries(INSERT_WAYS.map((w) => [w, wayOfPiece(piece.ids.map((id) => alone.get(id)![w]), own)])) as Record<InsertWay, WayCheck>
        : alone.get(me.board.id)!
      const states = INSERT_WAYS.map((w) => ways[w].state)
      const state: PartInsertion['state'] = states.includes('free') ? 'free' : states.every((s) => s === 'blocked') ? 'blocked' : 'unknown'
      const result: PartInsertion = { id: me.board.id, step: me.step, ways, state, ...(piece ? { piece: piece.ids, ...(piece.bench ? { bench: true } : {}), ...(piece.gluedIn !== undefined ? { gluedIn: piece.gluedIn } : {}) } : {}),
        ...(main !== undefined && main !== me.board.id && stepOf.get(main) === me.step ? { plateOf: main } : {}) }
      if (state === 'blocked') {
        // each way closes with the first part in it; the part must go in before the last way closes
        const closes = INSERT_WAYS.map((w) => Math.min(...ways[w].by.map((b) => b.step)))
        result.closedAt = Math.max(...closes)
        result.closedBy = [...new Set(INSERT_WAYS.flatMap((w, i) => (closes[i] === result.closedAt ? ways[w].by.filter((b) => b.step === result.closedAt).map((b) => b.id) : [])))].sort()
      } else if (state === 'free' && INSERT_WAYS.every((w) => ways[w].state !== 'free' || ways[w].sameStep.length > 0)) {
        result.orderInStep = true
      }
      out.push(result)
    }
  }
  return out
}

/** The free ways of a part, in the order of INSERT_WAYS */
export const freeWays = (p: PartInsertion): InsertWay[] => INSERT_WAYS.filter((w) => p.ways[w].state === 'free')

/**
 * The way a part comes in, for the instruction's words and the arrow in its pictures: one of its free ways. A standing
 * sheet fastened to one side comes against it from its free side (PartInsertion.against: a rear panel from behind).
 * Else from above where that is free (the part is lowered into its place), then from the front, the left, the right,
 * the back; a way that passes no part of its own step before one that does (there the order within the step decides, and
 * is said). Undefined when no way is free.
 */
export const WAY_IN_ORDER: InsertWay[] = ['top', 'front', 'left', 'right', 'back']
export function wayIn(p: PartInsertion): InsertWay | undefined {
  const free = WAY_IN_ORDER.filter((w) => p.ways[w].state === 'free').sort((a, b) => Number(b === p.against) - Number(a === p.against))
  return free.find((w) => p.ways[w].sameStep.length === 0) ?? free[0]
}

/** The room direction a way comes from (the part moves against it) */
export const wayDirection = (way: InsertWay): { axis: 'x' | 'y' | 'z'; sign: 1 | -1 } => WAY[way]
