import type { Assembly, FastenerType, JointType, PartFace, Project } from '../types/furniture'
import { fastenerRule } from '../data/fasteners'
import { activeAssemblies, countingJoints } from './activeParts'
import { squareToRoom } from './machiningFace'
import { placedBodies, type PlacedBody } from './drillingBodies'
import { bodiesOverlap, freeSeats, type BodyBox, type SeatCandidate } from './fastenerSeat'

/**
 * The check of the bodies of brackets and plates (decision 0377): an angle bracket, a joist hanger or a flat connector
 * is a piece of steel with a width and a length, and it has to lie on the faces of its two parts, clear of every other
 * part and of every other joint's bracket. Asked of the body as the one rule places it (utils/fastenerSeat, through
 * utils/drillingBodies placedBodies), so it judges what the 3D view draws and the drilling list drills for:
 *
 *  - wider than a face it sits on, at its place over the face's edge, or a leg longer than the face reaches;
 *  - through or into another part that counts, with the corner that would be free;
 *  - on the place of another joint's bracket, or several pieces of one joint on each other — both asked of the part of
 *    the body that lies on its faces: what hangs over a face is said once, as that;
 *  - not known: a part turned at an angle, parts that do not meet, no inner corner, a side the joint states that names
 *    no corner. Never silence: a body the rule cannot place is said.
 *
 * It informs and blocks nothing. Not checked: the bracket's real shape and holes (the app knows its width and legs),
 * whether a hand and a screwdriver fit beside it (the reach check asks that of its screws), and parts with cutouts,
 * which count as their whole box.
 */

export const BODY_REASONS = ['wider', 'overEdge', 'legLong', 'notFlush', 'through', 'throughUnknown', 'shared', 'crowded', 'turned', 'apart', 'noCorner', 'faceToFace', 'statedGone'] as const
export type BodyReason = (typeof BODY_REASONS)[number]

/**
 * How much a reason asks for. What the check decides is a warning: nothing fails and no part is cut wrong, but the
 * bracket cannot be put on as planned — another one has to be bought, or it sits elsewhere and its screws with it; the
 * builder has to see it before ordering and before the pilot holes are drilled. What the check cannot read is "not
 * known", never fine.
 */
export const BODY_SEVERITY: Record<BodyReason, 'warning' | 'unknown'> = {
  wider: 'warning', overEdge: 'warning', legLong: 'warning', notFlush: 'warning', through: 'warning', shared: 'warning', crowded: 'warning',
  throughUnknown: 'unknown', turned: 'unknown', apart: 'unknown', noCorner: 'unknown', faceToFace: 'unknown', statedGone: 'unknown'
}

/** A place of a body in words' terms: the side, and for an angle the part it lies at there (the stem) */
export interface SeatRef {
  kind: 'corner' | 'plate'
  side: PartFace
  partId?: string
}

export interface BodyProblem {
  reason: BodyReason
  jointId: string
  jointType: JointType
  fastenerId: string
  fastenerType: FastenerType
  body: 'bracket' | 'plate'
  /** the joint's two parts */
  boardA: string
  boardB: string
  /** where the body sits; missing: not known */
  at?: SeatRef
  /** the part the reason names: whose face it is, or the part in the way */
  partId?: string
  /** the face's size, the body's, and by how much the body is larger (notFlush: the step), mm */
  faceMm?: number
  bodyMm?: number
  overMm?: number
  /** through: the place that would be free; null: none of this joint's is */
  free?: SeatRef | null
  /** shared: the other joint */
  other?: { jointId: string; jointType: JointType; boardA: string; boardB: string }
  /** crowded: how many pieces lie on each other */
  count?: number
  /** statedGone: the side the joint states, and why it is not followed */
  stated?: PartFace
  statedWhy?: 'acrossJoint' | 'noCorner'
}

/** A body as placed, with its joint's parts and what the check found of it */
export interface CheckedBody extends PlacedBody {
  jointType: JointType
  boardA: string
  boardB: string
  problems: BodyProblem[]
}

export interface BodyCheck {
  /** every body of the joints that count, as placed */
  bodies: CheckedBody[]
  /** what was found, each once (a shared place stands at the first of its two joints), in the joints' order */
  problems: BodyProblem[]
}

const refOf = (c: SeatCandidate): SeatRef => (c.seat.kind === 'corner' ? { kind: 'corner', side: c.seat.side, partId: c.seat.stemId } : { kind: 'plate', side: c.seat.side })

/** The key a finding of the check has: its joint, its fastener, the reason and what the reason names, by id */
export function bodyProblemKey(p: Pick<BodyProblem, 'jointId' | 'fastenerId' | 'reason' | 'partId' | 'other'>): string {
  const about = p.reason === 'shared' ? p.other?.jointId : p.partId
  return ['fastenerBody', p.jointId, p.fastenerId, p.reason, ...(about ? [about] : [])].join(':')
}

const cache = new WeakMap<Assembly[], BodyCheck>()

/** The check for the parts and joints that count; worked out once per version of the assemblies */
export function fastenerBodyCheck(project: Pick<Project, 'assemblies'>): BodyCheck {
  const hit = cache.get(project.assemblies)
  if (hit) return hit
  const out = check(project)
  cache.set(project.assemblies, out)
  return out
}

function check(project: Pick<Project, 'assemblies'>): BodyCheck {
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const byId = new Map(counting.map((b) => [b.id, b]))
  const bodies: CheckedBody[] = []
  const problems: BodyProblem[] = []
  for (const joint of countingJoints(project.assemblies)) {
    if (!joint.fasteners.some((f) => f.quantity > 0 && fastenerRule(f)?.body)) continue
    const a = byId.get(joint.boardA), b = byId.get(joint.boardB)
    if (!a || !b || a.id === b.id) continue
    const turned = !squareToRoom(a) || !squareToRoom(b)
    for (const placed of placedBodies(joint, a, b, counting)) {
      const f = placed.fastener
      const body = fastenerRule(f)!.body!
      const mine: BodyProblem[] = []
      const say = (reason: BodyReason, extra: Partial<BodyProblem> = {}): void => {
        mine.push({ reason, jointId: joint.id, jointType: joint.type, fastenerId: f.id, fastenerType: f.type, body, boardA: a.id, boardB: b.id, ...extra })
      }
      const seat = placed.seat
      const taken = seat?.taken
      if (turned) say('turned')
      else if (!seat) say('apart')
      else if (!taken) say(seat.unknown ?? 'noCorner')
      if (seat && taken) {
        const at = refOf(taken)
        if (seat.statedProblem && seat.stated) say('statedGone', { at, stated: seat.stated, statedWhy: seat.statedProblem })
        // the width once, on the face it fits least; a leg per part
        const width = taken.misfits.filter((m) => m.kind === 'wider' || m.kind === 'overEdge').sort((p, q) => q.overMm - p.overMm)[0]
        for (const m of taken.misfits) {
          if ((m.kind === 'wider' || m.kind === 'overEdge') && m !== width) continue
          say(m.kind, { at, partId: m.partId, faceMm: m.faceMm, bodyMm: m.bodyMm, overMm: m.overMm })
        }
        const free = freeSeats(seat).find((c) => c !== taken)
        for (const id of taken.blockedBy) say('through', { at, partId: id, free: free ? refOf(free) : null })
        for (const id of taken.maybeBlockedBy) say('throughUnknown', { at, partId: id })
        // pieces of the one fastener on each other
        const on = new Set<number>()
        placed.grounded.forEach((p, i) => placed.grounded.forEach((q, j) => { if (i < j && piecesOverlap(p, q)) { on.add(i); on.add(j) } }))
        if (on.size) say('crowded', { at, count: on.size })
      }
      bodies.push({ ...placed, jointType: joint.type, boardA: a.id, boardB: b.id, problems: mine })
      problems.push(...mine)
    }
  }
  // two bodies of different fasteners in the same space: once per pair, at the first of the two
  const where = (x: CheckedBody): SeatRef | undefined => (x.seat?.taken ? refOf(x.seat.taken) : undefined)
  for (const [i, j] of overlappingBodies(bodies)) {
    const x = bodies[i], y = bodies[j]
    const base = (p: CheckedBody, q: CheckedBody): BodyProblem => ({
      reason: 'shared', jointId: p.jointId, jointType: p.jointType, fastenerId: p.fastener.id, fastenerType: p.fastener.type, body: fastenerRule(p.fastener)!.body!,
      boardA: p.boardA, boardB: p.boardB, ...(where(p) ? { at: where(p) } : {}), other: { jointId: q.jointId, jointType: q.jointType, boardA: q.boardA, boardB: q.boardB }
    })
    // two brackets of one joint: its pieces lie on each other
    const own = x.jointId === y.jointId
    const first: BodyProblem = own ? { ...base(x, y), reason: 'crowded', other: undefined, count: 2 } : base(x, y)
    x.problems.push(first)
    y.problems.push(own ? { ...base(y, x), reason: 'crowded', other: undefined, count: 2 } : base(y, x))
    problems.push(first)
  }
  return { bodies, problems }
}

const piecesOverlap = (p: BodyBox[], q: BodyBox[]): boolean => p.some((x) => q.some((y) => bodiesOverlap(x, y)))

/** The pairs of bodies (by index, the earlier first) of which a piece of one takes the space of a piece of the other */
function overlappingBodies(bodies: CheckedBody[]): [number, number][] {
  // every piece with its body and its range on x, swept along x so that only neighbours are compared
  const pieces = bodies.flatMap((b, at) => b.grounded.filter((boxes) => boxes.length > 0).map((boxes) => ({
    at, boxes, min: Math.min(...boxes.map((x) => x.centre[0] - x.size[0] / 2)), max: Math.max(...boxes.map((x) => x.centre[0] + x.size[0] / 2))
  }))).sort((p, q) => p.min - q.min)
  const found = new Set<string>()
  const out: [number, number][] = []
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length && pieces[j].min < pieces[i].max; j++) {
      const p = pieces[i], q = pieces[j]
      if (p.at === q.at || !piecesOverlap(p.boxes, q.boxes)) continue
      const pair: [number, number] = p.at < q.at ? [p.at, q.at] : [q.at, p.at]
      const key = pair.join(':')
      if (!found.has(key)) { found.add(key); out.push(pair) }
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1])
}

/** The worst of a body's problems: what the 3D view marks it with; null: nothing found */
export function bodyState(problems: readonly Pick<BodyProblem, 'reason'>[]): 'warning' | 'unknown' | null {
  if (problems.some((p) => BODY_SEVERITY[p.reason] === 'warning')) return 'warning'
  return problems.length ? 'unknown' : null
}
