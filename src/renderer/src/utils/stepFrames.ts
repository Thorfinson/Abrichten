import type { Board, Project } from '../types/furniture'
import { fastenedJoint, turnedOffGrid } from '../services/static-sim'
import type { AssemblyPlan } from './assemblySteps'
import { worldAligned } from './projection'
import { builtAsOne } from './restingOn'

/**
 * The frames a step closes (decision 0472): the rectangles whose squareness its diagonals can prove. A frame is four
 * parts around an opening — two along it, two across —, every corner a joint that holds, the last of them made at the
 * step. The four lie in one plane: a carcass of two sides, a bottom and a top is a frame seen from the front, four rails
 * on the floor are one seen from above. Parts glued along their length, and the plates of one bought piece, are one side.
 *
 * The opening is the one at its corners, where the tape is held: of a side made of several parts only those count that are
 * there at both of its corners. A block glued under the middle of a rail changes nothing; a second batten from post to post
 * does.
 *
 * What is no frame has no diagonals to measure: a post on a rail, three parts in a U, parts that only lie on each other.
 * Not judged: a part turned at an angle, a frame whose side is made of two parts end to end, and one whose side is
 * thicker at one corner than at the other (its diagonals are not equal when it is square).
 */

/** An opening narrower than this is no frame to measure, mm: two battens side by side with a gap */
const OPENING_MIN_MM = 100
/** A side of a frame is thin across the frame's plane: at most this wide there, and so many times longer than wide */
const SIDE_MAX_MM = 150
const SIDE_SLENDER = 3
/** The four share a plane where they overlap across it by more than rounding, mm */
const SHARED_MM = 1

export interface ClosedFrame {
  /** Its parts: the two along the opening's first side, then the two across */
  ids: string[]
  /** The opening between them and its diagonal, mm; a frame lying flat has its width along the room's width */
  widthMm: number
  heightMm: number
  diagonalMm: number
}

type Axis = 'x' | 'y' | 'z'
type Box = Record<Axis, [number, number]>
/** `box`: around its `parts` */
interface Side { id: string; box: Box; parts: Box[] }

const boxOf = (b: Board): Box => {
  const w = worldAligned(b)
  return { x: [w.position.x, w.position.x + w.width], y: [w.position.y, w.position.y + w.height], z: [w.position.z, w.position.z + w.depth] }
}
const around = (p: Box, q: Box): Box => {
  const of = (k: Axis): [number, number] => [Math.min(p[k][0], q[k][0]), Math.max(p[k][1], q[k][1])]
  return { x: of('x'), y: of('y'), z: of('z') }
}
const ext = (b: Box, k: Axis): number => b[k][1] - b[k][0]

/** How closely a part must reach a corner to be there, and how closely a side's edge must be the same at both, mm */
const AT_CORNER_MM = 1

/**
 * The opening between the four sides at its corners, along `u` and `v`; null where it is no rectangle there. The edge of a
 * side is that of its parts that are there at both corners, and the corners lie where the edges meet: started from what
 * reaches farthest in, and moved out until nothing changes.
 */
function openingOf(four: { low: Side; top: Side; left: Side; right: Side }, u: Axis, v: Axis, n: Axis): { u: [number, number]; v: [number, number] } | null {
  const { low, top, left, right } = four, sides = [low, top, left, right]
  const shared: [number, number] = [Math.max(...sides.map((s) => s.box[n][0])), Math.min(...sides.map((s) => s.box[n][1]))]
  // a part that lies beside the plane the four share is not in the way of the tape
  const inPlane = new Map(sides.map((s) => [s, s.parts.filter((b) => Math.min(b[n][1], shared[1]) - Math.max(b[n][0], shared[0]) >= SHARED_MM)]))
  if ([...inPlane.values()].some((parts) => parts.length === 0)) return null
  const innermost = (s: Side, k: Axis, end: 0 | 1): number => { const all = inPlane.get(s)!.map((b) => b[k][end]); return end ? Math.max(...all) : Math.min(...all) }
  /** The edge of `s` towards the opening, across `k`, seen along `along` at the corners `at`: `end` 1 its upper, 0 its lower */
  const edge = (s: Side, along: Axis, k: Axis, at: [number, number], end: 0 | 1): number | null => {
    const [p, q] = [at[0] + AT_CORNER_MM, at[1] - AT_CORNER_MM].map((x) => {
      const there = inPlane.get(s)!.filter((b) => b[along][0] <= x && b[along][1] >= x).map((b) => b[k][end])
      return there.length ? (end ? Math.max(...there) : Math.min(...there)) : null
    })
    return p === null || q === null || Math.abs(p - q) > AT_CORNER_MM ? null : end ? Math.max(p, q) : Math.min(p, q)
  }
  let at: { u: [number, number]; v: [number, number] } = { u: [innermost(left, u, 1), innermost(right, u, 0)], v: [innermost(low, v, 1), innermost(top, v, 0)] }
  // each round settles at least one part's place, so there are no more rounds than parts
  for (let round = sides.reduce((sum, s) => sum + s.parts.length, 0); round >= 0; round--) {
    const edges = [edge(left, v, u, at.v, 1), edge(right, v, u, at.v, 0), edge(low, u, v, at.u, 1), edge(top, u, v, at.u, 0)]
    if (edges.some((e) => e === null)) return null
    const [u0, u1, v0, v1] = edges as number[]
    if (u0 === at.u[0] && u1 === at.u[1] && v0 === at.v[0] && v1 === at.v[1]) return at
    at = { u: [u0, u1], v: [v0, v1] }
  }
  return null
}

/** The planes a frame may lie in: across its opening, up it (or back, lying flat), and through it */
const PLANES: [Axis, Axis, Axis][] = [['x', 'y', 'z'], ['z', 'y', 'x'], ['x', 'z', 'y']]

/** The frames closed at step `index` of the plan, the largest first; one that shares two sides with a larger one named
 *  is left out: what is square around it is square in it */
export function framesClosedAt(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): ClosedFrame[] {
  const made = plan.steps[index]?.joints.filter(fastenedJoint) ?? []
  if (!made.length) return []
  const boards = new Map(plan.steps.slice(0, index + 1).flatMap((s) => s.boards.map((p): [string, Board] => [p.board.id, p.board])))
  // each side by the part it is named by: a glued piece by its largest, a bought one by its main plate
  const size = (id: string): number => { const b = boards.get(id)!; return b.width * b.height * b.depth }
  const first = new Map(builtAsOne(project).flatMap((ids) => {
    const there = ids.filter((id) => boards.has(id)).sort((a, b) => size(b) - size(a))
    return there.map((id): [string, string] => [id, there[0]])
  }))
  const sideOf = (id: string): string => { const main = boards.get(id)?.pieceOf ?? id; return first.get(main) ?? main }
  const sides = new Map<string, Side>()
  const turned = new Set<string>()
  for (const b of boards.values()) {
    const id = sideOf(b.id)
    if (turnedOffGrid(b)) turned.add(id)
    const box = boxOf(b), side = sides.get(id)
    sides.set(id, side ? { id, box: around(side.box, box), parts: [...side.parts, box] } : { id, box, parts: [box] })
  }
  for (const id of turned) sides.delete(id)
  // which sides a joint holds together, and which of those joints are made here
  const pair = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const holds = new Map<string, Set<string>>()
  const here = new Set<string>()
  for (const s of plan.steps.slice(0, index + 1)) {
    for (const j of s.joints) {
      const a = sideOf(j.boardA), b = sideOf(j.boardB)
      if (a === b || !sides.has(a) || !sides.has(b) || !fastenedJoint(j)) continue
      holds.set(a, (holds.get(a) ?? new Set()).add(b))
      holds.set(b, (holds.get(b) ?? new Set()).add(a))
      if (s.index === index) here.add(pair(a, b))
    }
  }
  const found: ClosedFrame[] = []
  for (const [u, v, n] of PLANES) {
    const lies = (s: Side, along: Axis, across: Axis): boolean => ext(s.box, across) <= SIDE_MAX_MM && ext(s.box, along) >= SIDE_SLENDER * ext(s.box, across)
    const joined = (s: Side, along: Axis, across: Axis): Side[] => [...(holds.get(s.id) ?? [])].map((id) => sides.get(id)!).filter((x) => lies(x, along, across))
    for (const low of sides.values()) {
      if (!lies(low, u, v)) continue
      const uprights = joined(low, v, u)
      for (const left of uprights) {
        for (const top of joined(left, u, v)) {
          if (top.box[v][1] <= low.box[v][1]) continue
          for (const right of uprights) {
            if (right.box[u][1] <= left.box[u][1] || !holds.get(right.id)?.has(top.id)) continue
            const four = [low, top, left, right]
            if (Math.min(...four.map((s) => s.box[n][1])) - Math.max(...four.map((s) => s.box[n][0])) < SHARED_MM) continue
            if (![[low, left], [low, right], [top, left], [top, right]].some(([a, b]) => here.has(pair(a.id, b.id)))) continue
            const opening = openingOf({ low, top, left, right }, u, v, n)
            if (!opening) continue
            const width = opening.u[1] - opening.u[0], height = opening.v[1] - opening.v[0]
            if (Math.min(width, height) < OPENING_MIN_MM) continue
            found.push({ ids: four.map((s) => s.id), widthMm: Math.round(width), heightMm: Math.round(height), diagonalMm: Math.round(Math.hypot(width, height)) })
          }
        }
      }
    }
  }
  const out: ClosedFrame[] = []
  for (const f of found.sort((p, q) => q.diagonalMm - p.diagonalMm)) {
    if (!out.some((g) => g.ids.filter((id) => f.ids.includes(id)).length >= 2)) out.push(f)
  }
  return out
}
