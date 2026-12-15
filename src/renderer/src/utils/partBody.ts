import type { Board } from '../types/furniture'
import { dimDirection } from './projection'
import { builtCutPlanes, type CutPlane, type EndSide } from './endCuts'

/*
 * A part's real body (decision 0379): its box less what the cuts of its ends take away. A convex solid, given by its
 * corner points and its faces — in the part's own frame for what draws it, in the room for what measures it. Every
 * reader that shows or measures a cut end asks here: the 3D view (utils/boardGeometry), the collision check
 * (utils/collision), the plan set's views (utils/planSet), the line pictures of the assembly instruction.
 * A part without cuts is its box, corner for corner.
 */

export type V3 = [number, number, number]

export interface BodyFace {
  /** unit vector away from the body */
  normal: V3
  /** its corners as indices into the body's points, in order round the face, counter-clockwise seen from outside */
  loop: number[]
  /** the face is a cut: of which end, and which cut of that end's statement */
  cut?: { end: EndSide; index: number }
}

export interface PartBody {
  points: V3[]
  faces: BodyFace[]
  /** an end of the part is cut: the body is less than its box */
  cut: boolean
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** Points nearer than this to a plane lie on it, mm */
const ON_PLANE_MM = 1e-7

interface Poly { normal: V3; pts: V3[]; cut?: { end: EndSide; index: number } }

/** The six faces of a box w × h × d about its middle, each counter-clockwise seen from outside */
function boxFaces(w: number, h: number, d: number): Poly[] {
  const x = w / 2, y = h / 2, z = d / 2
  return [
    { normal: [1, 0, 0], pts: [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]] },
    { normal: [-1, 0, 0], pts: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] },
    { normal: [0, 1, 0], pts: [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]] },
    { normal: [0, -1, 0], pts: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] },
    { normal: [0, 0, 1], pts: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
    { normal: [0, 0, -1], pts: [[-x, -y, -z], [-x, y, -z], [x, y, -z], [x, -y, -z]] }
  ]
}

/** A convex solid less what lies beyond a plane (kept: n · p ≤ d), with the new face on the plane */
function clip(polys: Poly[], plane: CutPlane): Poly[] {
  const n = plane.n, side = (p: V3): number => dot(n, p) - plane.d
  const out: Poly[] = []
  const rim: V3[] = []
  for (const poly of polys) {
    const kept: V3[] = []
    for (let i = 0; i < poly.pts.length; i++) {
      const p = poly.pts[i], q = poly.pts[(i + 1) % poly.pts.length]
      const sp = side(p), sq = side(q)
      const inP = sp <= ON_PLANE_MM, inQ = sq <= ON_PLANE_MM
      if (inP) kept.push(p)
      if (Math.abs(sp) <= ON_PLANE_MM) rim.push(p)
      if (inP !== inQ && Math.abs(sp) > ON_PLANE_MM && Math.abs(sq) > ON_PLANE_MM) {
        const s = sp / (sp - sq)
        const x: V3 = [p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1]), p[2] + s * (q[2] - p[2])]
        kept.push(x)
        rim.push(x)
      }
    }
    if (kept.length >= 3) out.push({ ...poly, pts: kept })
  }
  // the new face: the points on the plane, in order round their middle, counter-clockwise seen from outside
  const pts = distinct(rim)
  if (pts.length < 3) return out
  const mid: V3 = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length) as V3
  const u = unit(cross(Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], n)), v = cross(n, u)
  const angle = (p: V3): number => Math.atan2(dot(sub(p, mid), v), dot(sub(p, mid), u))
  out.push({ normal: n, pts: [...pts].sort((a, b) => angle(a) - angle(b)), cut: { end: plane.end, index: plane.index } })
  return out
}

const key = (p: V3): string => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`
function distinct(pts: V3[]): V3[] {
  return [...new Map(pts.map((p) => [key(p), p])).values()]
}

/** A face with fewer than three distinct corners, or whose corners lie on a line, is none */
function area(pts: V3[]): number {
  let a: V3 = [0, 0, 0]
  for (let i = 1; i + 1 < pts.length; i++) {
    const c = cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0]))
    a = [a[0] + c[0], a[1] + c[1], a[2] + c[2]]
  }
  return Math.hypot(a[0], a[1], a[2]) / 2
}

function indexed(polys: Poly[], cut: boolean): PartBody {
  const points: V3[] = []
  const at = new Map<string, number>()
  const faces: BodyFace[] = []
  for (const poly of polys) {
    const pts = distinct(poly.pts)
    if (pts.length < 3 || area(pts) < 1e-9) continue
    const loop = pts.map((p) => {
      const k = key(p)
      let i = at.get(k)
      if (i === undefined) { i = points.length; points.push(p); at.set(k, i) }
      return i
    })
    faces.push({ normal: poly.normal, loop, ...(poly.cut ? { cut: poly.cut } : {}) })
  }
  return { points, faces, cut }
}

const local = new WeakMap<object, PartBody>()

/**
 * The body in the part's own frame, as the 3D view draws the part: x along Board.width, y along height, z along depth,
 * the middle of its box at 0. Kept per part as the store holds it.
 */
export function localBody(board: Board): PartBody {
  const known = local.get(board)
  if (known) return known
  const planes = builtCutPlanes(board)
  let polys = boxFaces(board.width, board.height, board.depth)
  for (const plane of planes) polys = clip(polys, plane)
  const body = indexed(polys, planes.length > 0)
  local.set(board, body)
  return body
}

const inRoom = new WeakMap<object, PartBody>()

/** The body in the room: the part turned about the middle of its box and placed, as the 3D view shows it */
export function partBody(board: Board): PartBody {
  const known = inRoom.get(board)
  if (known) return known
  const body = localBody(board)
  const ax = dimDirection(board, 'width'), ay = dimDirection(board, 'height'), az = dimDirection(board, 'depth')
  const turn = (p: V3): V3 => [p[0] * ax.x + p[1] * ay.x + p[2] * az.x, p[0] * ax.y + p[1] * ay.y + p[2] * az.y, p[0] * ax.z + p[1] * ay.z + p[2] * az.z]
  const c: V3 = [board.position.x + board.width / 2, board.position.y + board.height / 2, board.position.z + board.depth / 2]
  const out: PartBody = {
    points: body.points.map((p) => { const r = turn(p); return [c[0] + r[0], c[1] + r[1], c[2] + r[2]] }),
    faces: body.faces.map((f) => ({ ...f, normal: turn(f.normal) })),
    cut: body.cut
  }
  inRoom.set(board, out)
  return out
}

/** The edges of a body, each once, as pairs of point indices */
export function bodyEdges(body: PartBody): [number, number][] {
  const seen = new Set<string>()
  const out: [number, number][] = []
  for (const f of body.faces) {
    for (let i = 0; i < f.loop.length; i++) {
      const a = f.loop[i], b = f.loop[(i + 1) % f.loop.length]
      const k = a < b ? `${a}|${b}` : `${b}|${a}`
      if (!seen.has(k)) { seen.add(k); out.push([a, b]) }
    }
  }
  return out
}

/** The box of the room's axes around a body */
export function bodyBounds(body: PartBody): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of body.points) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]) }
  return { min, max }
}

/** The directions that can part two convex bodies: the normals of their faces and the crosses of their edges, each once */
function axesOf(a: PartBody, b: PartBody): V3[] {
  const out: V3[] = []
  const add = (v: V3): void => {
    const l = Math.hypot(v[0], v[1], v[2])
    if (l < 1e-9) return
    const n: V3 = [v[0] / l, v[1] / l, v[2] / l]
    if (!out.some((o) => Math.abs(Math.abs(dot(o, n)) - 1) < 1e-9)) out.push(n)
  }
  const dirs = (body: PartBody): V3[] => {
    const list: V3[] = []
    for (const [i, j] of bodyEdges(body)) {
      const d = unit(sub(body.points[j], body.points[i]))
      if (!list.some((o) => Math.abs(Math.abs(dot(o, d)) - 1) < 1e-9)) list.push(d)
    }
    return list
  }
  for (const f of a.faces) add(f.normal)
  for (const f of b.faces) add(f.normal)
  const da = dirs(a), db = dirs(b)
  for (const p of da) for (const q of db) add(cross(p, q))
  return out
}

/**
 * Whether two convex bodies reach into each other by `touch` mm or more, by the separating axes: along some direction
 * they lie apart, or overlap by less than `touch`, and they do not. The same measure as the collision check takes
 * between two boxes (utils/collision TOUCH_MM), for bodies that are less than their box.
 */
export function bodiesOverlap(a: PartBody, b: PartBody, touch: number): boolean {
  for (const axis of axesOf(a, b)) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity
    for (const p of a.points) { const s = dot(p, axis); if (s < minA) minA = s; if (s > maxA) maxA = s }
    for (const p of b.points) { const s = dot(p, axis); if (s < minB) minB = s; if (s > maxB) maxB = s }
    if (Math.min(maxA, maxB) - Math.max(minA, minB) < touch) return false
  }
  return true
}

/** A body moved along `by`, and all it passes on the way: again a convex body (the insertion check, utils/insertionWays) */
export function sweptBody(body: PartBody, by: V3): PartBody {
  const n = body.points.length
  const points = [...body.points, ...body.points.map((p): V3 => [p[0] + by[0], p[1] + by[1], p[2] + by[2]])]
  // its faces are among the body's own and the bands its edges pass along: enough for the directions that part two bodies
  const bands = bodyEdges(body).map(([a, b]): BodyFace => ({ normal: unit(cross(sub(body.points[b], body.points[a]), by)), loop: [a, b, b + n, a + n] }))
  return { points, faces: [...body.faces, ...bands], cut: body.cut }
}

/** A box of the room's axes as a body, for a check of a part's body against one (a room element, utils/roomChecks) */
export function boxBody(min: V3, max: V3): PartBody {
  const c: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const polys = boxFaces(max[0] - min[0], max[1] - min[1], max[2] - min[2]).map((f) => ({ ...f, pts: f.pts.map((p): V3 => [p[0] + c[0], p[1] + c[1], p[2] + c[2]]) }))
  return indexed(polys, false)
}
