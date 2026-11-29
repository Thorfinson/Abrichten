import type { Board } from '../types/furniture'
import { board3DAABB, boardHitsBox, TOUCH_MM, type AABB3D } from './collision'
import { insideCutout } from './cutoutPlace'
import { squareToRoom } from './machiningFace'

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

/** The box a part sweeps from its place outward along a way, to `far` (beyond every part) */
function swept(p: Box, way: InsertWay, far: Box): Box {
  const { axis, sign } = WAY[way]
  const r = range(p)
  r[axis] = sign > 0 ? [lo(p, axis), hi(far, axis) + 10] : [lo(far, axis) - 10, hi(p, axis)]
  return box(r)
}

/**
 * Does `other` block `part` on its way out along `way` (the way in, backwards)? Both turned in 90° steps only (the
 * caller asks); see the head of this file for what counts.
 */
function blocks(part: Board, pBox: Box, other: Board, oBox: Box, way: InsertWay, far: Box): boolean {
  const { axis, sign } = WAY[way]
  // beyond the part's place along the way: the other part's material there blocks, unless it is an opening of the other
  // part, or a notch of the moving part through its whole length lets it pass
  const beyond = range(swept(pBox, way, far))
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

/**
 * Every part of `placed` (a part and the step, 0-based, that installs it), how it can be put in at its step: per way
 * free, blocked (by which parts of which earlier steps) or not known, and the parts of its own step in the way.
 */
export function insertionOf(parts: readonly { board: Board; step: number }[]): PartInsertion[] {
  const placed = parts.map((p) => ({ board: p.board, step: p.step, box: board3DAABB(p.board), square: squareToRoom(p.board) }))
  const out: PartInsertion[] = []
  if (placed.length) {
    const far: Box = {
      minX: Math.min(...placed.map((p) => p.box.minX)), maxX: Math.max(...placed.map((p) => p.box.maxX)),
      minY: Math.min(...placed.map((p) => p.box.minY)), maxY: Math.max(...placed.map((p) => p.box.maxY)),
      minZ: Math.min(...placed.map((p) => p.box.minZ)), maxZ: Math.max(...placed.map((p) => p.box.maxZ))
    }
    for (const me of placed) {
      const ways = {} as Record<InsertWay, WayCheck>
      for (const way of INSERT_WAYS) {
        const path = swept(me.box, way, far)
        const check: WayCheck = { state: 'free', by: [], sameStep: [] }
        for (const other of placed) {
          if (other === me || other.step > me.step || !common(path, other.box)) continue
          // the exact test for a part turned at an angle: its own box, not the box around it
          if (!other.square && !boardHitsBox(other.board, path)) continue
          const certain = me.square && other.square
          if (certain && !blocks(me.board, me.box, other.board, other.box, way, far)) continue
          if (other.step === me.step) { check.sameStep.push(other.board.id); continue }
          check.by.push({ id: other.board.id, step: other.step })
          if (certain) check.state = 'blocked'
          else if (check.state === 'free') check.state = 'unknown'
        }
        ways[way] = check
      }
      const states = INSERT_WAYS.map((w) => ways[w].state)
      const state: PartInsertion['state'] = states.includes('free') ? 'free' : states.every((s) => s === 'blocked') ? 'blocked' : 'unknown'
      const result: PartInsertion = { id: me.board.id, step: me.step, ways, state }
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
 * The way a part comes in, for the instruction's words and the arrow in its pictures: one of its free ways. From above
 * where that is free (the part is lowered into its place), else from the front, the left, the right, the back; a way
 * that passes no part of its own step before one that does (there the order within the step decides, and is said).
 * Undefined when no way is free.
 */
export const WAY_IN_ORDER: InsertWay[] = ['top', 'front', 'left', 'right', 'back']
export function wayIn(p: PartInsertion): InsertWay | undefined {
  const free = WAY_IN_ORDER.filter((w) => p.ways[w].state === 'free')
  return free.find((w) => p.ways[w].sameStep.length === 0) ?? free[0]
}

/** The room direction a way comes from (the part moves against it) */
export const wayDirection = (way: InsertWay): { axis: 'x' | 'y' | 'z'; sign: 1 | -1 } => WAY[way]
