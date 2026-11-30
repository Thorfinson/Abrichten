import type { Board, Fastener, Joint } from '../types/furniture'
import { fastenerRule } from '../data/fasteners'
import { bridgedGap, jointContact, jointDrillings } from './drillings'
import { bodyFasteners, groundedBoxes, seatBoxes, type BodyBox, type JointSeat } from './fastenerSeat'

export type { BodyBox }

/** The body of one fastener of a joint: its pieces as boxes of the room, and the seat they were placed by */
export interface PlacedBody {
  jointId: string
  fastener: Fastener
  /** where it sits and how that came about (utils/fastenerSeat); null: the parts do not meet, so it has no place */
  seat: JointSeat | null
  /** one entry per piece: an angle's two legs (on the wall, on the stem), or a plate */
  pieces: BodyBox[][]
  /** per piece, the part of it that lies on the faces of its two parts (utils/fastenerSeat groundedBoxes): what the
   *  check asks other parts and other brackets of */
  grounded: BodyBox[][]
}

/**
 * The bodies of a joint's fasteners that have one (data/fasteners body: angle brackets, joist hangers, flat
 * connectors), each with the place it was given: at the places the drilling list gives its pieces along the joint
 * (jointDrillings), in the seat the one rule gives it (utils/fastenerSeat, decision 0376) — an angle as an L in an
 * inner corner, its width the fastener's diameter and each leg as long as its length; a flat connector as a plate
 * across the seam. Where the parts are apart and the joint's screws are fixed into each part, the bracket reaches over
 * the gap (utils/drillings bridgedGap): its corner on the wall, the other leg over the gap onto the stem. `others`: the
 * parts that count, which an angle's corner is chosen clear of. One rule for the 3D view, the check of the bodies
 * (utils/fastenerBodyCheck) and their tests.
 */
export function placedBodies(joint: Joint, a: Board, b: Board, others?: Board[]): PlacedBody[] {
  const withBody = bodyFasteners(joint)
  if (withBody.length === 0) return []
  const none = (): PlacedBody[] => withBody.map((fastener) => ({ jointId: joint.id, fastener, seat: null, pieces: [], grounded: [] }))
  const touching = jointContact(a, b)
  if (touching === 'turned') return none()
  // apart: only a bracket whose own screws are fixed into each part, and whose leg reaches the other part
  const bridged = touching === 'noContact' ? bridgedGap(joint, a, b) : null
  if (touching === 'noContact' && !bridged?.bridges) return none()
  // over a gap the bracket is placed with its own screws, so the joint is read with them
  const { places, seats } = jointDrillings(bridged ? joint : { ...joint, fasteners: withBody }, a, b, others)
  return withBody.map((fastener) => {
    const seat = seats.get(fastener.id) ?? null
    const at = seat?.taken?.seat
    const pieces: BodyBox[][] = []
    if (at) {
      const width = Math.max(10, fastener.diameter), length = Math.max(10, fastener.length)
      for (const p of places) if (p.fastenerId === fastener.id && fastenerRule(fastener)?.body) pieces.push(seatBoxes(at, p.point[at.along], width, length))
    }
    return { jointId: joint.id, fastener, seat, pieces, grounded: at ? pieces.map((boxes) => groundedBoxes(boxes, at, a, b)) : [] }
  })
}

/** The boxes of every body of a joint, piece by piece (placedBodies) */
export function fastenerBodies(joint: Joint, a: Board, b: Board, others?: Board[]): BodyBox[] {
  return placedBodies(joint, a, b, others).flatMap((body) => body.pieces.flat())
}
