import type { Board, Joint } from '../types/furniture'
import { fastenerRule } from '../data/fasteners'
import { boardBox } from './snap'
import type { RoomAxis } from './cutoutPlace'
import type { DrillingNote, FastenerPlace } from './drillings'

/**
 * Do two fasteners meet in the wood (decision 0468)? Every joint places its fasteners on its own, so the screws of two
 * joints that share a part can lie in each other's way: at a corner where three parts meet, or in a post with parts on
 * two of its faces. Asked of every pair of placed fasteners whose body the drilling list knows as a straight line
 * (FastenerPlace.span): screws, dowels, bolts of cam connectors. A nail is not asked: it is not marked and not
 * pre-drilled, and goes in beside whatever is there.
 */

/** Guide value: the wood to leave between two fasteners that pass each other (mm). A hole of 80 to 120 mm drilled by
 *  hand wanders by about that much. */
export const WOOD_BETWEEN_MM = 3

const AXES: RoomAxis[] = ['x', 'y', 'z']

type Span = NonNullable<FastenerPlace['span']>
type Placed = FastenerPlace & { span: Span }

/** Two fasteners in each other's way: the wood between their bodies (mm; 0 or less: they meet), and where */
export interface FastenerCrossing {
  a: FastenerPlace
  b: FastenerPlace
  wood: number
  at: Record<RoomAxis, number>
}

/** What a body reaches over on an axis of the room: its length on its own axis, its thickness on the others */
const reach = (p: Placed, k: RoomAxis): [number, number] =>
  k === p.span.axis ? [Math.min(p.span.from, p.span.to), Math.max(p.span.from, p.span.to)]
    : [p.point[k] - p.span.diameter / 2, p.point[k] + p.span.diameter / 2]

/** True when `b` lies wholly behind the end `a` is driven in from: `a` goes away from it, whatever stands between. A
 *  dowel and a cam connector's bolt are not driven in from a free face: both their ends lie in the wood. */
const behindHead = (a: Placed, b: Placed): boolean => {
  if (!a.tool && !fastenerRule(a)?.driven) return false
  const [lo, hi] = reach(b, a.span.axis)
  return a.span.to > a.span.from ? hi <= a.span.from + 1e-6 : lo >= a.span.from - 1e-6
}

/** The wood between two bodies in mm, 0 or less where they meet; null: not in each other's way. Bodies lie square to
 *  the room. Two on parallel lines are in the way only where they lie beside each other, not end to end. */
function woodBetween(a: Placed, b: Placed): number | null {
  if (behindHead(a, b) || behindHead(b, a)) return null
  const gap = (k: RoomAxis): number => { const p = reach(a, k), q = reach(b, k); return Math.max(p[0], q[0]) - Math.min(p[1], q[1]) }
  if (a.span.axis === b.span.axis) {
    if (gap(a.span.axis) >= -1e-6) return null
    const [p, q] = AXES.filter((k) => k !== a.span.axis)
    return Math.hypot(a.point[p] - b.point[p], a.point[q] - b.point[q]) - (a.span.diameter + b.span.diameter) / 2
  }
  const gaps = AXES.map(gap)
  return gaps.every((g) => g <= 0) ? Math.max(...gaps) : Math.hypot(...gaps.map((g) => Math.max(0, g)))
}

/** The pairs of placed fasteners in each other's way with less than `least` mm of wood between them */
export function fastenerCrossings(places: readonly FastenerPlace[], least = WOOD_BETWEEN_MM): FastenerCrossing[] {
  const bodies = places.filter((p): p is Placed => p.placed && !!p.span && fastenerRule(p)?.drilling !== 'none')
    .map((p) => ({ p, x: reach(p, 'x') })).sort((l, r) => l.x[0] - r.x[0])
  const out: FastenerCrossing[] = []
  for (const [i, { p: a, x }] of bodies.entries()) {
    for (let j = i + 1; j < bodies.length && bodies[j].x[0] - x[1] < least; j++) {
      const b = bodies[j].p
      const wood = woodBetween(a, b)
      if (wood === null || wood >= least - 1e-6) continue
      const mid = (k: RoomAxis): number => { const p = reach(a, k), q = reach(b, k); return (Math.max(p[0], q[0]) + Math.min(p[1], q[1])) / 2 }
      out.push({ a, b, wood, at: { x: mid('x'), y: mid('y'), z: mid('z') } })
    }
  }
  return out
}

/**
 * The crossings as notes of the drilling list: one per pair of joints and part they come together in, with how many
 * times and the least wood between. Under the part both joints share where they do, else the one the place lies in.
 */
export function crossingNotes(places: readonly FastenerPlace[], joints: readonly Joint[], boards: ReadonlyMap<string, Board>): DrillingNote[] {
  const type = new Map(joints.map((j) => [j.id, j.type]))
  const inside = (id: string, at: Record<RoomAxis, number>): boolean => {
    const b = boards.get(id)
    if (!b) return false
    const box = boardBox(b)
    return AXES.every((k) => at[k] >= box.min[k] - 0.5 && at[k] <= box.max[k] + 0.5)
  }
  const notes = new Map<string, DrillingNote>()
  for (const c of fastenerCrossings(places)) {
    // the pair in one order, whatever the places' order in the room
    const order = (p: FastenerPlace): string => `${p.jointId}|${p.fastenerId}`
    const [a, b] = order(c.a) <= order(c.b) ? [c.a, c.b] : [c.b, c.a]
    const ofA = [a.firstId, a.secondId], ofB = [b.firstId, b.secondId]
    const here = [...ofA, ...ofB].filter((id) => inside(id, c.at))
    // two that go through a third part can meet inside it: neither joint names it
    const boardId = here.find((id) => ofA.includes(id) && ofB.includes(id)) ?? here[0] ?? [...boards.keys()].find((id) => inside(id, c.at)) ?? a.firstId
    const [own, other] = ofA.includes(boardId) || !ofB.includes(boardId) ? [a, b] : [b, a]
    const reason = c.wood <= 0.05 ? 'fastenersMeet' : 'fastenersClose'
    const key = [boardId, own.jointId, own.type, other.jointId, other.type, reason].join('|')
    const mm = Math.round(Math.max(0, c.wood) * 10) / 10
    const prev = notes.get(key)
    if (prev) { prev.count!++; prev.mm = Math.min(prev.mm!, mm); continue }
    notes.set(key, {
      boardId, source: 'joint', reason, jointId: own.jointId, jointType: type.get(own.jointId), fastenerType: own.type,
      partnerId: own.firstId === boardId ? own.secondId : own.firstId, count: 1, mm,
      other: { jointId: other.jointId, boardA: other.firstId, boardB: other.secondId, fastenerType: other.type }
    })
  }
  return [...notes.values()]
}
