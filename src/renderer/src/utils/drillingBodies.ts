import type { Board, Joint } from '../types/furniture'
import { FASTENER_RULES } from '../data/fasteners'
import { boardFace } from './boardFace'
import { boardBox } from './snap'
import { jointContact, jointDrillings } from './drillings'
import { roomAxisOfDim } from './machiningFace'
import type { RoomAxis } from './cutoutPlace'

/** Sheet metal of a bracket or plate (mm) */
const METAL_MM = 2

export interface BodyBox { centre: [number, number, number]; size: [number, number, number] }

const AXES: RoomAxis[] = ['x', 'y', 'z']
const idx = (k: RoomAxis): number => AXES.indexOf(k)

/** A box from ranges per room axis. */
function box(r: Record<RoomAxis, [number, number]>): BodyBox {
  const c = AXES.map((k) => (r[k][0] + r[k][1]) / 2) as [number, number, number]
  const s = AXES.map((k) => Math.max(0.5, Math.abs(r[k][1] - r[k][0]))) as [number, number, number]
  return { centre: c, size: s }
}
const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)]

/**
 * The bodies of a joint's fasteners that have one (data/fasteners body: angle brackets, joist hangers, flat
 * connectors), as boxes of the room, at the places the drilling list gives them (jointDrillings). A bracket is an L
 * in the inner corner: one leg on the face of the part that touches with its face, one on the face of the other
 * that looks toward the first part's middle; its width is the fastener's diameter, each leg as long as its length.
 * A flat connector is a plate across the seam, on the face both parts share, or on the face of the part that
 * touches with its edge. One rule for the 3D view and its test.
 */
export function fastenerBodies(joint: Joint, a: Board, b: Board): BodyBox[] {
  const withBody = joint.fasteners.filter((f) => f.quantity > 0 && FASTENER_RULES[f.type]?.body)
  if (withBody.length === 0) return []
  const contact = jointContact(a, b)
  if (contact === 'noContact' || contact === 'turned') return []
  const places = jointDrillings({ ...joint, fasteners: withBody }, a, b).places
  const A = boardBox(a), B = boardBox(b)
  const out: BodyBox[] = []
  for (const p of places) {
    const f = withBody.find((x) => x.id === p.fastenerId)
    if (!f) continue
    const w = Math.max(10, f.diameter), leg = Math.max(10, f.length)
    const n = contact.normal, l = contact.line
    const pt = [p.point.x, p.point.y, p.point.z]
    const along: [number, number] = [pt[idx(l)] - w / 2, pt[idx(l)] + w / 2]
    const plane = contact.plane
    // the part touching with its face, and the other (with an edge); face to face: a plate only
    const faceIsA = contact.faceA && !contact.faceB, faceIsB = contact.faceB && !contact.faceA
    const body = FASTENER_RULES[f.type].body
    if (body === 'bracket' && (faceIsA || faceIsB)) {
      const E = faceIsA ? b : a
      const boxF = faceIsA ? A : B, boxE = faceIsA ? B : A
      const sideE = faceIsA ? contact.sideB : contact.sideA
      const tE = roomAxisOfDim(E, boardFace(E).thicknessAxis).room
      const midF = (boxF.min[tE] + boxF.max[tE]) / 2, midE = (boxE.min[tE] + boxE.max[tE]) / 2
      const up = midF >= midE ? 1 : -1
      const faceE = up > 0 ? boxE.max[tE] : boxE.min[tE]
      const r1 = { x: [0, 0], y: [0, 0], z: [0, 0] } as Record<RoomAxis, [number, number]>
      const r2 = { x: [0, 0], y: [0, 0], z: [0, 0] } as Record<RoomAxis, [number, number]>
      // leg on the face part: flat on the contact plane, standing off the edge part's face
      r1[n] = span(plane, plane + sideE * METAL_MM); r1[tE] = span(faceE, faceE + up * leg); r1[l] = along
      // leg on the edge part's face, running into it from the contact plane
      r2[n] = span(plane, plane + sideE * leg); r2[tE] = span(faceE, faceE + up * METAL_MM); r2[l] = along
      out.push(box(r1), box(r2))
      continue
    }
    // a plate across the seam, on a face: both parts' common face (same thickness axis), else the edge part's
    const tA = roomAxisOfDim(a, boardFace(a).thicknessAxis).room, tB = roomAxisOfDim(b, boardFace(b).thicknessAxis).room
    const host = tA === tB ? null : faceIsA ? b : faceIsB ? a : null
    const t = host ? roomAxisOfDim(host, boardFace(host).thicknessAxis).room : tA
    if (t === n) continue   // face to face: no seam to cover on a face
    const hostBox = host ? boardBox(host) : { max: { x: Math.max(A.max.x, B.max.x), y: Math.max(A.max.y, B.max.y), z: Math.max(A.max.z, B.max.z) } }
    const top = hostBox.max[t]
    const r = { x: [0, 0], y: [0, 0], z: [0, 0] } as Record<RoomAxis, [number, number]>
    r[t] = span(top, top + METAL_MM)
    r[n] = host ? span(plane, plane + (host === a ? contact.sideA : contact.sideB) * leg / 2) : span(plane - leg / 2, plane + leg / 2)
    r[l] = along
    out.push(box(r))
  }
  return out
}
