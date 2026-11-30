import type { Board, FastenerType, HeadType, Joint } from '../types/furniture'
import { fastenerLines } from './assemblySteps'
import { computeJointPosition } from './geometry'
import type { Point } from './stepCallouts'

/*
 * The fastener counts of the shown step in the step view (components/views3d/StepPicture3D.tsx, decision 0350): per
 * kind and size of fastener the step's joints take, how many, at which joints, and where its tag stands. The counts
 * are the step panel's own (utils/assemblySteps fastenerLines, without the joints' notes), so the model and the list
 * say the same number.
 */

/** A step with up to this many kinds of fastener shows a tag for each; with more, the view shows none and the step
 *  panel lists them: a picture with a tag on every joint says nothing */
export const FASTENER_TAGS_MAX = 4

export interface FastenerGroup {
  /** What makes two fasteners the same kind and size: type, diameter, length and head */
  key: string
  type: FastenerType
  diameter: number
  length: number
  headType: HeadType
  /** How many pieces the step drives */
  qty: number
  /** The joints of the step that take it, and where each is (the middle of where its two parts touch), mm */
  jointIds: string[]
  places: Point[]
  /** Where its tag stands: at the joint in the middle of its joints (the one nearest to their centre), so the tag
   *  sits on the model and not between its parts */
  at: Point
}

/** What makes two fasteners one kind and size */
export const fastenerKey = (f: { type: FastenerType; diameter: number; length: number; headType: HeadType }): string =>
  `${f.type}|${f.diameter}|${f.length}|${f.headType}`

/**
 * The fasteners of `joints` (the joints a step makes) by kind and size, in the order of the step panel's list. A joint
 * without fasteners (glued, a groove) has no count, and a joint one of whose parts is not there has no place: it is
 * counted, and left out of the places. A kind none of whose joints has a place has nowhere to stand and is left out.
 */
export function fastenerGroups(joints: readonly Joint[], boardOf: (id: string) => Board | undefined): FastenerGroup[] {
  const out: FastenerGroup[] = []
  for (const line of fastenerLines([...joints], false)) {
    if (line.kind !== 'fastener') continue
    const key = fastenerKey(line)
    const jointIds: string[] = []
    const places: Point[] = []
    for (const j of joints) {
      if (!j.fasteners.some((f) => f.quantity > 0 && fastenerKey(f) === key)) continue
      jointIds.push(j.id)
      const a = boardOf(j.boardA), b = boardOf(j.boardB)
      if (!a || !b) continue
      const p = computeJointPosition(a, b)
      places.push([p.x, p.y, p.z])
    }
    if (places.length === 0) continue
    const centre = places.reduce<Point>((c, p) => [c[0] + p[0] / places.length, c[1] + p[1] / places.length, c[2] + p[2] / places.length], [0, 0, 0])
    const far = (p: Point): number => (p[0] - centre[0]) ** 2 + (p[1] - centre[1]) ** 2 + (p[2] - centre[2]) ** 2
    const at = places.reduce((best, p) => (far(p) < far(best) ? p : best))
    out.push({ key, type: line.type, diameter: line.diameter, length: line.length, headType: line.headType, qty: line.qty, jointIds, places, at })
  }
  return out
}

/** The groups the view tags: all of them while they are few, none when there are more than FASTENER_TAGS_MAX */
export const fastenerTags = (groups: readonly FastenerGroup[]): readonly FastenerGroup[] => (groups.length > FASTENER_TAGS_MAX ? [] : groups)
