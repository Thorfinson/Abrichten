import type { Board, Fastener, FastenerType, Joint, JointType, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardBox } from './snap'
import { jointContact } from './drillings'
import { computeJointPosition } from './geometry'
import type { RoomAxis } from './cutoutPlace'

/**
 * Joints from contacts (decision 0151): the pairs of parts that touch and have no joint yet, proposed as joints of a
 * chosen type with chosen fasteners — nothing is added until the user (or a script's request) confirms the proposals it
 * keeps (store addJoints). Touching: the parts' boxes meet on a plane (a gap or an overlap of at most TOUCH_MM) with an
 * area on it; parts turned at an angle are left out and counted. Only the parts that count (the tick).
 */

/** A gap or an overlap up to this still counts as touching, mm */
export const CONTACT_TOUCH_MM = 0.5

export interface ContactProposal {
  /** the pair, as the joint's part A and part B (in list order) */
  a: string
  b: string
  /** the assembly the joint is stored in: part A's */
  assemblyId: string
  /** the axis across the contact, and the contact's length along it and its width across it, mm */
  normal: RoomAxis
  length: number
  width: number
  /** each part touches with its face, or with an edge */
  faceA: boolean
  faceB: boolean
}

/** The touching pairs without a joint among the parts that count; with `ids`, only pairs with both parts in them */
export function contactProposals(project: Pick<Project, 'assemblies'>, ids?: readonly string[]): { proposals: ContactProposal[]; turned: number } {
  const keep = ids ? new Set(ids) : null
  const parts = activeAssemblies(project).flatMap((a) => a.boards.filter((b) => !keep || keep.has(b.id)).map((b) => ({ b, assemblyId: a.id })))
  const joined = new Set(project.assemblies.flatMap((a) => a.joints).flatMap((j) => [`${j.boardA}|${j.boardB}`, `${j.boardB}|${j.boardA}`]))
  const proposals: ContactProposal[] = []
  let turned = 0
  const boxes = parts.map((p) => boardBox(p.b))
  for (let i = 0; i < parts.length; i++) {
    for (let k = i + 1; k < parts.length; k++) {
      const A = boxes[i], B = boxes[k]
      // a quick reject: apart along some axis by more than touching
      if ((['x', 'y', 'z'] as const).some((ax) => A.min[ax] > B.max[ax] + CONTACT_TOUCH_MM || B.min[ax] > A.max[ax] + CONTACT_TOUCH_MM)) continue
      const a = parts[i], b = parts[k]
      if (joined.has(`${a.b.id}|${b.b.id}`)) continue
      const c = jointContact(a.b, b.b)
      if (c === 'turned') { turned++; continue }
      if (c === 'noContact') continue
      // touching, not reaching into each other (an overlap is a collision or a groove, not a contact)
      const depth = Math.min(A.max[c.normal], B.max[c.normal]) - Math.max(A.min[c.normal], B.min[c.normal])
      if (depth > CONTACT_TOUCH_MM) continue
      const cross = Math.min(A.max[c.cross], B.max[c.cross]) - Math.max(A.min[c.cross], B.min[c.cross])
      proposals.push({ a: a.b.id, b: b.b.id, assemblyId: a.assemblyId, normal: c.normal, length: Math.round((c.lineRange[1] - c.lineRange[0]) * 10) / 10,
        width: Math.round(cross * 10) / 10, faceA: c.faceA, faceB: c.faceB })
    }
  }
  return { proposals, turned }
}

/** The fasteners a proposed joint gets: a kind, its size, and one piece per `spacingMm` along the contact (at least `min`) */
export interface FastenerRule {
  type: FastenerType
  diameter: number
  length: number
  spacingMm: number
  min?: number
}

/** The pieces a rule gives along a contact of `length` mm */
export const piecesAlong = (rule: FastenerRule, length: number): number => Math.max(rule.min ?? 1, Math.round(length / Math.max(1, rule.spacingMm)))

/** The joint a proposal becomes, with the chosen type and fasteners (none: a glued or loose joint), placed where the parts touch */
export function proposedJoint(p: ContactProposal, boards: Map<string, Board>, type: JointType, rule?: FastenerRule, fastenerId?: () => string): Omit<Joint, 'id'> {
  const a = boards.get(p.a)!, b = boards.get(p.b)!
  const fasteners: Fastener[] = rule ? [{
    id: fastenerId ? fastenerId() : `${p.a}-${p.b}-f`, type: rule.type, diameter: rule.diameter, length: rule.length,
    quantity: piecesAlong(rule, p.length), headType: 'countersunk', material: 'steel'
  }] : []
  return { type, boardA: p.a, boardB: p.b, position: computeJointPosition(a, b), fasteners }
}
