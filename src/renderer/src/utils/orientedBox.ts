import type { Board } from '../types/furniture'
import { dimDirection } from './projection'

/*
 * A part as the box it really is: its centre, its three axes as turned (utils/projection dimDirection) and its half sizes.
 * Every check that reads boxes along the room's axes takes a part turned at an angle as its bounding box, which is
 * larger than the part; where the statics asks whether two parts touch, it asks the real boxes (decision 0309).
 */

interface Vec { x: number; y: number; z: number }
export interface OrientedBox { c: Vec; axes: [Vec, Vec, Vec]; half: [number, number, number] }

/** The part's real box: turned about its centre, as the 3D view draws it */
export function orientedBox(b: Board): OrientedBox {
  return {
    c: { x: b.position.x + b.width / 2, y: b.position.y + b.height / 2, z: b.position.z + b.depth / 2 },
    axes: [dimDirection(b, 'width'), dimDirection(b, 'height'), dimDirection(b, 'depth')],
    half: [b.width / 2, b.height / 2, b.depth / 2]
  }
}

/** Turned by other than multiples of 90°: an axis of it lies along none of the room's (services/static-sim turnedOffGrid) */
export function turnedAtAngle(b: Pick<Board, 'rotation' | 'width' | 'height' | 'depth'>): boolean {
  const { x, y, z } = b.rotation
  if (!x && !y && !z) return false
  return !(['width', 'height', 'depth'] as const).every((d) => {
    const v = dimDirection(b as Board, d)
    return [v.x, v.y, v.z].every((k) => k === 0 || Math.abs(k) === 1)
  })
}

const dot = (p: Vec, q: Vec): number => p.x * q.x + p.y * q.y + p.z * q.z
const cross = (p: Vec, q: Vec): Vec => ({ x: p.y * q.z - p.z * q.y, y: p.z * q.x - p.x * q.z, z: p.x * q.y - p.y * q.x })

/**
 * How far apart two boxes are, by the separating axes (their faces' normals and the crosses of their edges): the largest
 * gap along any of them, mm. 0 where they touch, negative where they reach into each other. It is never more than the
 * distance between them, so two parts it finds apart are apart.
 */
export function boxGap(a: OrientedBox, b: OrientedBox): number {
  const t = { x: b.c.x - a.c.x, y: b.c.y - a.c.y, z: b.c.z - a.c.z }
  const axes: Vec[] = [...a.axes, ...b.axes]
  for (const p of a.axes) for (const q of b.axes) {
    const n = cross(p, q), l = Math.hypot(n.x, n.y, n.z)
    if (l > 1e-9) axes.push({ x: n.x / l, y: n.y / l, z: n.z / l })
  }
  let gap = -Infinity
  for (const L of axes) {
    const ra = a.half.reduce((s, h, k) => s + h * Math.abs(dot(a.axes[k], L)), 0)
    const rb = b.half.reduce((s, h, k) => s + h * Math.abs(dot(b.axes[k], L)), 0)
    gap = Math.max(gap, Math.abs(dot(t, L)) - ra - rb)
  }
  return gap
}

/**
 * How far apart two parts really are where one of them is turned at an angle (boxGap of their real boxes, at least 0); 0
 * where neither is, so that the check's own reading of their bounding boxes stands.
 */
export function turnedGap(a: Board, b: Board): number {
  if (!turnedAtAngle(a) && !turnedAtAngle(b)) return 0
  return Math.max(0, boxGap(orientedBox(a), orientedBox(b)))
}

/** An axis-aligned box in world coordinates, mm */
export interface WorldBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/** The eight corners of a real box, and its six faces as their corners' indices (each a quad) */
function corners(o: OrientedBox): Vec[] {
  const out: Vec[] = []
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const [u, v, w] = o.axes, [a, b, c] = o.half
    out.push({ x: o.c.x + sx * a * u.x + sy * b * v.x + sz * c * w.x, y: o.c.y + sx * a * u.y + sy * b * v.y + sz * c * w.y, z: o.c.z + sx * a * u.z + sy * b * v.z + sz * c * w.z })
  }
  return out
}
// corner k = (sx, sy, sz) as bits 4, 2, 1 of k (−1 for 0, +1 for 1)
const FACES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]

/**
 * The box around where a real box lies within `box` grown by `tol` on every side: of its faces what lies inside, and the
 * corners of the grown box that lie inside it. Null where they do not meet. Where a part turned at an angle touches
 * another, this is the region they touch in (decision 0309), where their bounding boxes would overlap far more.
 */
export function clipToBox(o: OrientedBox, box: WorldBox, tol: number): WorldBox | null {
  const lo = { x: box.x0 - tol, y: box.y0 - tol, z: box.z0 - tol }, hi = { x: box.x1 + tol, y: box.y1 + tol, z: box.z1 + tol }
  const pts: Vec[] = []
  const cs = corners(o)
  // each face polygon clipped by the six planes of the grown box (Sutherland–Hodgman)
  for (const f of FACES) {
    let poly = f.map((k) => cs[k])
    for (const k of ['x', 'y', 'z'] as const) {
      for (const [limit, keep] of [[lo[k], (p: Vec) => p[k] >= lo[k]], [hi[k], (p: Vec) => p[k] <= hi[k]]] as const) {
        const next: Vec[] = []
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i], q = poly[(i + 1) % poly.length]
          if (keep(p)) next.push(p)
          if (keep(p) !== keep(q)) {
            const s = (limit - p[k]) / (q[k] - p[k])
            next.push({ x: p.x + s * (q.x - p.x), y: p.y + s * (q.y - p.y), z: p.z + s * (q.z - p.z) })
          }
        }
        poly = next
        if (!poly.length) break
      }
      if (!poly.length) break
    }
    pts.push(...poly)
  }
  // the corners of the grown box inside the real box
  for (const x of [lo.x, hi.x]) for (const y of [lo.y, hi.y]) for (const z of [lo.z, hi.z]) {
    const d = { x: x - o.c.x, y: y - o.c.y, z: z - o.c.z }
    if (o.axes.every((a, k) => Math.abs(dot(d, a)) <= o.half[k] + 1e-9)) pts.push({ x, y, z })
  }
  if (!pts.length) return null
  return {
    x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)),
    y1: Math.max(...pts.map((p) => p.y)), z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z))
  }
}
