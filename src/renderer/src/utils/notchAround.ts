import type { Board, BoardCutout } from '../types/furniture'
import { boardBox } from './snap'
import { boxToFace, roomAxisOfDim, squareToRoom } from './machiningFace'
import { boardFace } from './boardFace'
import { cutoutProblems } from './geometry'
import { storedFromFace } from './cutoutPlace'
import type { EdgeKey } from './faceDrawing'

/**
 * Notch around a part (decision 0151): a notch in one part (the host) around another that passes through it (a post
 * through a shelf), with a stated clearance on every side across the host's face, open towards a chosen edge so the
 * host can be put in past the other part — or a closed hole when asked. Through the host's whole thickness, measured
 * from the edge it is open to (so it keeps its place from there when the host changes size). One rule for the window
 * and a script; what cannot be cut is said, never cut silently.
 */

export interface NotchOptions {
  /** Air between the other part and the notch on every side across the host's face, mm (0 or more) */
  clearance: number
  /** The edge (E1–E4) the notch is open to; 'nearest': the edge nearest to the other part; 'closed': a hole inside */
  openTo?: EdgeKey | 'nearest' | 'closed'
  /** What the notch is for, one line (BoardCutout.purpose) */
  purpose?: string
}

export type NotchProblem =
  | 'turned'     // a part is turned at an angle
  | 'noOverlap'  // the other part does not pass through the host (no overlap across its thickness or on its face)
  | 'same'       // the two are one part
  | 'splits'     // the notch would cut the host in two (it reaches across the whole face)
  | 'overlaps'   // it overlaps or touches one of the host's cutouts the wrong way
  | 'closedAtEdge' // a closed hole asked, but the other part reaches the host's edge

export interface NotchPlan {
  /** the cutout as stored, without its id */
  cutout: Omit<BoardCutout, 'id'>
  /** the edge it is open to; undefined: a hole */
  edge?: EdgeKey
  /** where it lies on the face from the min corner, mm */
  face: { x: number; z: number; width: number; depth: number }
}

const round = (v: number): number => Math.round(v * 100) / 100

/** The notch (or hole) in `host` around `other`, or why it cannot be cut */
export function notchAroundPlan(host: Board, other: Board, o: NotchOptions): NotchPlan | { problem: NotchProblem } {
  if (host.id === other.id) return { problem: 'same' }
  if (!squareToRoom(host) || !squareToRoom(other)) return { problem: 'turned' }
  const f = boardFace(host)
  const tRoom = roomAxisOfDim(host, f.thicknessAxis).room
  const H = boardBox(host), B = boardBox(other)
  // the other part must reach into the host's thickness
  if (Math.min(H.max[tRoom], B.max[tRoom]) - Math.max(H.min[tRoom], B.min[tRoom]) <= 0.01) return { problem: 'noOverlap' }
  const c = Math.max(0, o.clearance)
  const grown = { min: { ...B.min }, max: { ...B.max } }
  for (const k of ['x', 'y', 'z'] as const) if (k !== tRoom) { grown.min[k] -= c; grown.max[k] += c }
  const onFace = boxToFace(host, grown.min, grown.max)
  let u0 = Math.max(0, onFace.u[0]), u1 = Math.min(f.u, onFace.u[1]), v0 = Math.max(0, onFace.v[0]), v1 = Math.min(f.v, onFace.v[1])
  if (u1 - u0 < 1 || v1 - v0 < 1) return { problem: 'noOverlap' }
  const atEdge = u0 <= 0 || v0 <= 0 || u1 >= f.u || v1 >= f.v
  const want = o.openTo ?? 'nearest'
  if (want === 'closed' && atEdge) return { problem: 'closedAtEdge' }
  let edge: EdgeKey | undefined
  if (want !== 'closed') {
    // the edge nearest to the region, else the one asked for
    const gaps: [EdgeKey, number][] = [['e1', v0], ['e2', f.v - v1], ['e3', u0], ['e4', f.u - u1]]
    edge = want === 'nearest' ? gaps.reduce((m, g) => (g[1] < m[1] ? g : m))[0] : want
    if (edge === 'e1') v0 = 0
    else if (edge === 'e2') v1 = f.v
    else if (edge === 'e3') u0 = 0
    else u1 = f.u
  }
  const face = { x: round(u0), z: round(v0), width: round(u1 - u0), depth: round(v1 - v0) }
  // measured from the edge it is open to, across it from the nearer edge
  const uFrom: 'min' | 'max' = edge === 'e4' ? 'max' : edge === 'e3' ? 'min' : (u0 <= f.u - u1 ? 'min' : 'max')
  const vFrom: 'min' | 'max' = edge === 'e2' ? 'max' : edge === 'e1' ? 'min' : (v0 <= f.v - v1 ? 'min' : 'max')
  const purpose = o.purpose?.trim()
  const stored = storedFromFace(host, { id: '', ...face, uFrom, vFrom, ...(purpose ? { purpose } : {}) })
  const { id: _id, ...cutout } = stored
  // can it be built with the host's other cutouts (utils/geometry cutoutProblems)?
  const probe = { ...host, cutouts: [...(host.cutouts ?? []), { ...stored, id: '__notch' }] }
  const problem = cutoutProblems(probe).at(-1)?.problem
  if (problem === 'splits') return { problem: 'splits' }
  if (problem === 'overlaps' || problem === 'outside') return { problem: 'overlaps' }
  return { cutout, ...(edge ? { edge } : {}), face }
}
