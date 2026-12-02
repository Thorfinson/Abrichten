import type { Board, Fastener } from '../types/furniture'
import { fastenerRule, reachRest } from '../data/fasteners'
import { worldAligned } from './projection'

/**
 * A fastener through a third part (decision 0123): a joint names part A and part C, which do not touch, and its screws
 * or nails go from A through part B into C (a cladding screwed through a batten into a post, an end panel through a
 * filler into a carcass side). B touches both, fills the gap between them along one room axis, and all three overlap
 * across it, so a screw has a straight way through. The one rule for the statics (services/static-sim: the joint holds
 * A to B and B to C) and the drilling list (utils/drillings: through A and B, into C), so they agree.
 */

/** A gap up to this (mm) still counts as touching, as in the drilling list and the statics */
const TOUCH_MM = 0.5
/** The three parts must overlap at least this much across the fastener (mm) for a straight way through */
const MIN_COMMON_MM = 1

export type PathAxis = 'x' | 'y' | 'z'

export interface FastenerPath {
  /** The part between the two the joint names */
  via: Board
  /** The room axis the fastener runs along */
  normal: PathAxis
  /** How far each of the three reaches along it (mm): A, the part between, C */
  along: [number, number, number]
}

interface Box { min: Record<PathAxis, number>; max: Record<PathAxis, number> }
const AXES: PathAxis[] = ['x', 'y', 'z']
function box(b: Board): Box {
  const w = worldAligned(b)
  return { min: { ...w.position }, max: { x: w.position.x + w.width, y: w.position.y + w.height, z: w.position.z + w.depth } }
}
const overlap = (p: Box, q: Box, k: PathAxis): number => Math.min(p.max[k], q.max[k]) - Math.max(p.min[k], q.min[k])

/** A fastener that can go through a part into the next: driven and drilled straight (a screw, a Confirmat) or a nail.
 *  Not one fixed into each part on its own (Fastener.fastenFrom 'each', a bracket's screws, decision 0130): it goes into
 *  one part only, never through one into the next. */
export function passesThrough(f: Pick<Fastener, 'type'> & Partial<Pick<Fastener, 'fastenFrom'>>): boolean {
  const rule = fastenerRule(f)
  return !!rule && rule.driven && rule.drilling !== 'jig' && f.type !== 'cam_lock' && f.fastenFrom !== 'each'
}

/**
 * The part a joint's fasteners go through between `a` and `c`, or null: a and c apart by more than touching along one
 * axis and overlapping across it; exactly one other part touching both, filling the gap, overlapping their common area.
 */
export function fastenerPath(a: Board, c: Board, others: Board[]): FastenerPath | null {
  const A = box(a), C = box(c)
  const apart = AXES.map((k) => -overlap(A, C, k))
  const normal = AXES.reduce((m, k) => (apart[AXES.indexOf(k)] > apart[AXES.indexOf(m)] ? k : m), 'x' as PathAxis)
  if (apart[AXES.indexOf(normal)] <= TOUCH_MM) return null
  const across = AXES.filter((k) => k !== normal)
  if (across.some((k) => overlap(A, C, k) <= MIN_COMMON_MM)) return null
  const [low, high] = A.max[normal] <= C.min[normal] ? [A, C] : [C, A]
  const found = others.filter((b) => {
    if (b.id === a.id || b.id === c.id) return false
    const B = box(b)
    // it fills the gap: from the low part's face to the high part's, each within touching
    if (Math.abs(B.min[normal] - low.max[normal]) > TOUCH_MM || Math.abs(B.max[normal] - high.min[normal]) > TOUCH_MM) return false
    // and lies over the area the two have in common
    return across.every((k) => Math.min(A.max[k], C.max[k], B.max[k]) - Math.max(A.min[k], C.min[k], B.min[k]) > MIN_COMMON_MM)
  })
  if (found.length !== 1) return null
  const B = box(found[0])
  const len = (p: Box): number => p.max[normal] - p.min[normal]
  return { via: found[0], normal, along: [len(A), len(B), len(C)] }
}

/**
 * Whether a joint's fasteners reach from one outer part through the middle one into the other: one that passes through
 * has something left for the far part after an outer part and the middle together (data/fasteners reachRest, the
 * drilling list's rule; decision 0406), from the outer part it names (Fastener.fastenFrom, else `jointFrom`: 'a' the
 * joint's first part, 'b' its second), else from whichever side it reaches. A fastener without a length does not tell,
 * and does not reach.
 */
export function pathReached(fasteners: (Pick<Fastener, 'type'> & Partial<Pick<Fastener, 'fastenFrom'>> & { length?: number })[], path: FastenerPath, jointFrom?: 'a' | 'b'): boolean {
  return fasteners.filter(passesThrough).some((f) => {
    if (typeof f.length !== 'number' || !Number.isFinite(f.length)) return false
    const from = f.fastenFrom === 'a' || f.fastenFrom === 'b' ? f.fastenFrom : jointFrom
    const outer = from === 'a' ? path.along[0] : from === 'b' ? path.along[2] : Math.min(path.along[0], path.along[2])
    return reachRest(f.length, outer + path.along[1]) > 0
  })
}
