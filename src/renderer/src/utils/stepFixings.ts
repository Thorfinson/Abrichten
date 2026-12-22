import type { Board, Fastener, FastenerType, Joint, Project } from '../types/furniture'
import { FASTENER_RULES } from '../data/fasteners'
import { activeAssemblies } from './activeParts'
import { fastenerLines, type AssemblyPlan, type FastenerLine } from './assemblySteps'
import { jointDrillings } from './drillings'
import { fastenerBodyCheck } from './fastenerBodyCheck'
import { madeOnBench } from './restingOn'
import { stepPieces } from './stepPieces'
import { clipToBox, orientedBox, turnedAtAngle, type OrientedBox } from './orientedBox'
import { boardBox } from './snap'
import type { BodyBox } from './fastenerSeat'
import { toolLine } from './toolPath'

/*
 * The fixings of a step where they go (decision 0454): each screw and nail a step drives, at the place the drilling list
 * gives it (utils/drillings jointDrillings), going in where the tool is put on (utils/toolPath toolLine) and as deep as it
 * is long. The step view draws them and drives them in after the step's parts (components/views3d/StepFixings3D), and
 * the picture of a hand move draws those of its line (utils/assemblyLinePictures handMoveSvg).
 *
 * Only a place the drilling list places is drawn: a piece it does not place — the parts do not touch, which part it
 * goes through first is not given, it would come out over a cutout — has no fixing here, and the step panel says why
 * (the hand move's "not drilled" lines). One exception: a screw of a part turned at an angle, through its cut end
 * straight into the part it meets (turnedFixings, decision 0456). Fasteners that are not driven along a straight line
 * are left out: dowels and biscuits (put in before the parts meet), a cam connector (turned in its housing) and a
 * pocket screw (at an angle, by a jig). The angles and plates of the step's joints come onto their parts before the
 * screws (stepBodies, decision 0456). What is done on the bench is done before the piece goes in and comes in with it:
 * the joints of a glued piece (decision 0455) and, in a step built on the bench, the joints within its pieces and what
 * of an angle sits on a part of the step (decision 0457, utils/stepPieces).
 */

type P3 = [number, number, number]

/** Which fasteners get a fixing: driven along their axis */
const DRAWN = new Set<FastenerType>(['wood_screw', 'confirmat', 'nail'])
/** Whether a fastener of this kind is drawn as a fixing where the drilling list places it */
export const drawsFixing = (type: FastenerType): boolean => DRAWN.has(type)

export interface Fixing {
  jointId: string
  fastenerId: string
  type: FastenerType
  /** The point the tool is put on: where the head sits, on the face the fastener goes in through, mm in the room */
  head: P3
  /** Where its point ends: `length` mm from the head along `into` */
  tip: P3
  /** The direction it goes in, a unit vector along one room axis */
  into: P3
  diameter: number
  length: number
  /** Its line in the step's list of fasteners (utils/assemblySteps fastenerLines), so a hand move finds its own */
  line: number
  /** Driven on the bench, before the piece goes in: the part of the step it comes in with (decisions 0455, 0457). Null:
   *  driven where the part is installed */
  bench: string | null
}

/** Whether a fastener belongs to a line of the step's list, as utils/assemblyLevels jointsOfLine matches a joint */
function inLine(line: FastenerLine, joint: Joint, f: Fastener): boolean {
  // text-ok: the line's group key, the note as the file holds it (fastenerLines)
  const note = joint.note?.trim() || undefined
  return line.kind === 'fastener' && note === line.note && f.type === line.type && f.diameter === line.diameter && f.length === line.length && f.headType === line.headType
}

/**
 * The fixings of step `index` of `plan`: of the joints made in it (the joints whose second part goes in at this step),
 * every screw and nail the drilling list places, in the order of the step's list of fasteners, then of its joints, then
 * along each joint; and those of a joint with a part turned at an angle, which the drilling list does not place, through
 * its cut end (turnedFixings, decision 0456). Empty without the step.
 */
export function stepFixings(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): Fixing[] {
  const step = plan.steps[index]
  if (!step || step.joints.length === 0) return []
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const boards = new Map<string, Board>(counting.map((b) => [b.id, b]))
  const lines = fastenerLines(step.joints)
  const onBench = benchOf(project, plan, index)
  const out: Fixing[] = []
  for (const joint of step.joints) {
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    if (!a || !b || !joint.fasteners.some((f) => f.quantity > 0 && DRAWN.has(f.type))) continue
    const bench = onBench(joint)
    const line = (f: Fastener): number => lines.findIndex((l) => inLine(l, joint, f))
    if (turnedAtAngle(a) || turnedAtAngle(b)) {
      // what its point may go into: what stands by then, not a panel that comes later
      out.push(...turnedFixings(joint, a, b, plan.steps.slice(0, index + 1).flatMap((s) => s.boards.map((p) => p.board)), line, bench))
      continue
    }
    for (const place of jointDrillings(joint, a, b, counting).places) {
      if (!place.placed || !DRAWN.has(place.type) || !FASTENER_RULES[place.type]?.driven) continue
      const f = joint.fasteners.find((x) => x.id === place.fastenerId)
      const at = toolLine(place, boards)
      if (!f || !at || !(f.length > 0) || !(f.diameter > 0)) continue
      const head: P3 = [at.p.x, at.p.y, at.p.z]
      head['xyz'.indexOf(at.axis)] = at.from
      const into: P3 = [0, 0, 0]
      into['xyz'.indexOf(at.axis)] = -at.dir
      const tip: P3 = [head[0] + into[0] * f.length, head[1] + into[1] * f.length, head[2] + into[2] * f.length]
      out.push({ jointId: joint.id, fastenerId: f.id, type: f.type, head, tip, into, diameter: f.diameter, length: f.length, line: lines.findIndex((l) => inLine(l, joint, f)), bench: bench ?? (place.tool !== undefined ? onBench(joint, place.firstId) : null) })
    }
  }
  // the order of the step's list; within a line the joints' and the places' own order (a stable sort)
  return out.map((x, i) => ({ x, i })).sort((p, q) => (p.x.line - q.x.line) || (p.i - q.i)).map((p) => p.x)
}

/**
 * What is done on the bench at step `index`, by joint: the part of the step it comes in with, else null. A joint of a
 * glued piece, and of one put together before it goes in (utils/stepPieces), in any step; in a step built on the bench also
 * what of an angle or plate sits on a part of the step (`into`: the part a bracket's screw goes into, or the part the
 * bracket sits on).
 */
function benchOf(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): (joint: Joint, into?: string) => string | null {
  const step = plan.steps[index]
  const here = new Set(step.boards.map((p) => p.board.id))
  const pieces = stepPieces(project, plan)
  return (joint, into) => {
    if (madeOnBench(project, joint)) return joint.boardA
    const a = pieces.get(joint.boardA), within = a !== undefined && a === pieces.get(joint.boardB)
    if (!step.step.bench) return within && a.bench ? joint.boardA : null
    if (into !== undefined) return here.has(into) ? into : null
    return within ? joint.boardA : null
  }
}

/** How far a part turned at an angle may stand off the face it is fixed to and still meet it, mm; and what stays of the
 *  wood under the point of a screw that would come out of it */
const TURNED_TOUCH_MM = 2
/** The share of the cut end across which its screws are spread, from its middle */
const TURNED_SPREAD = 0.6
/** The least distance of pre-drilled screws from each other along a row and from the edge, in diameters (EN 1995-1-1,
 *  table 8.2) */
const SPACING_D = 5, EDGE_D = 3
const AXES = ['x', 'y', 'z'] as const

/** Whether a point lies in one of the parts (as their boxes in the room have it), other than `not` */
const inSome = (parts: readonly Board[], p: P3, not: string): boolean => parts.some((b) => {
  if (b.id === not) return false
  const x = boardBox(b)
  return AXES.every((k, i) => p[i] >= x.min[k] - 0.5 && p[i] <= x.max[k] + 0.5)
})

/** How far from `p` along `d` the line leaves the real box `o` (0 where it does not pass through it) */
function exitAlong(o: OrientedBox, p: P3, d: P3): number {
  let t = Infinity
  for (let i = 0; i < 3; i++) {
    const u = o.axes[i], h = o.half[i]
    const e = (o.c.x - p[0]) * u.x + (o.c.y - p[1]) * u.y + (o.c.z - p[2]) * u.z
    const f = d[0] * u.x + d[1] * u.y + d[2] * u.z
    if (Math.abs(f) < 1e-9) { if (Math.abs(e) > h) return 0; continue }
    t = Math.min(t, Math.max((e - h) / f, (e + h) / f))
  }
  return Number.isFinite(t) ? Math.max(0, t) : 0
}

/**
 * The screws and nails of a joint between a part turned at an angle (a brace, a diagonal, its ends cut to the faces it
 * meets) and a straight part, which the drilling list does not place (decisions 0456, 0462): through the turned part's
 * cut end straight into the straight part, along the normal of the face it meets there — the face of the straight part
 * its middle lies furthest beyond —, each head where the line comes out of the turned part.
 *
 * Where on the cut end: side by side along the axis the part is turned about, where all go equally deep, if the end is
 * wide enough for them; else one behind the other along the slope of the cut. The row stands in the middle of the end,
 * or as near to it as it must for every screw to fit: its point in the straight part or in what lies behind it, its head
 * on the turned part. Where no place on the end fits, the screw is too long (or too short for the joint): it is drawn
 * in the middle, its point TURNED_TOUCH_MM short of where it would come out into the open, its head standing out by
 * the rest. Two parts turned at an angle, or parts that do not meet: none.
 */
function turnedFixings(joint: Joint, a: Board, b: Board, there: readonly Board[], line: (f: Fastener) => number, bench: string | null): Fixing[] {
  const tA = turnedAtAngle(a)
  if (tA === turnedAtAngle(b)) return []
  const turned = tA ? a : b, straight = tA ? b : a
  const o = orientedBox(turned)
  const sb = boardBox(straight)
  const met = clipToBox(o, { x0: sb.min.x, y0: sb.min.y, z0: sb.min.z, x1: sb.max.x, y1: sb.max.y, z1: sb.max.z }, TURNED_TOUCH_MM)
  if (!met) return []
  let face: { k: number; side: 1 | -1; beyond: number } | null = null
  AXES.forEach((k, i) => {
    const below = sb.min[k] - o.c[k], above = o.c[k] - sb.max[k]
    const beyond = Math.max(below, above)
    if (beyond > 0 && (!face || beyond > face.beyond)) face = { k: i, side: above >= below ? 1 : -1, beyond }
  })
  if (!face) return []
  const { k, side } = face as { k: number; side: 1 | -1 }
  const into: P3 = [0, 0, 0]
  into[k] = -side
  const range = (i: number): [number, number] => [met[`${AXES[i]}0` as 'x0'], met[`${AXES[i]}1` as 'x1']]
  const spanOf = (i: number): number => range(i)[1] - range(i)[0]
  const mid = (i: number): number => (range(i)[0] + range(i)[1]) / 2
  const across = [0, 1, 2].filter((i) => i !== k)
  // the room axis the part is turned about, where it is turned about one
  const about = across.find((i) => o.axes.some((v) => Math.abs(v[AXES[i]]) > 1 - 1e-9))
  const faceAt = side > 0 ? sb.max[AXES[k]] : sb.min[AXES[k]]
  const thick = sb.max[AXES[k]] - sb.min[AXES[k]]
  const out: Fixing[] = []
  for (const f of joint.fasteners) {
    if (!(f.quantity > 0) || !DRAWN.has(f.type) || !FASTENER_RULES[f.type]?.driven || !(f.length > 0) || !(f.diameter > 0)) continue
    const row = (f.quantity - 1) * SPACING_D * f.diameter, edge = EDGE_D * f.diameter
    const fitsIn = (i: number): boolean => spanOf(i) + 1e-6 >= row + 2 * edge
    const longer = spanOf(across[0]) >= spanOf(across[1]) ? across[0] : across[1]
    const along = about !== undefined && fitsIn(about) ? about : across.find((i) => i !== about && fitsIn(i)) ?? longer
    const slope = about === undefined ? along : across.find((i) => i !== about)!
    const step = Math.max(SPACING_D * f.diameter, (spanOf(along) * TURNED_SPREAD) / f.quantity)
    const spacing = f.quantity > 1 ? Math.min(step, Math.max(spanOf(along) - 2 * edge, spanOf(along) * TURNED_SPREAD) / (f.quantity - 1)) : 0
    /** The row moved by `shift` along the slope: per screw where it meets the face, what of it is in the turned part, and
     *  how deep its point may go */
    const placed = (shift: number): { p: P3; through: number; depth: number; fits: boolean; inEnd: boolean }[] =>
      Array.from({ length: f.quantity }, (_, n) => {
        const p: P3 = [0, 0, 0]
        p[k] = faceAt
        for (const i of across) p[i] = mid(i) + (i === along ? (n - (f.quantity - 1) / 2) * spacing : 0) + (i === slope ? shift : 0)
        const through = exitAlong(o, p, [-into[0], -into[1], -into[2]])
        const wanted = f.length - through
        const inWood = (d: number): boolean => d <= thick - TURNED_TOUCH_MM || inSome(there, [p[0] + into[0] * d, p[1] + into[1] * d, p[2] + into[2] * d], turned.id)
        // the point and what stays under it lie in wood; else as deep as that holds
        const ok = (d: number): boolean => inWood(d) && inWood(d + TURNED_TOUCH_MM)
        let depth = Math.max(0, wanted)
        while (depth > thick - TURNED_TOUCH_MM && !ok(depth)) depth = Math.max(thick - TURNED_TOUCH_MM, depth - 1)
        const [lo, hi] = range(slope)
        return { p, through, depth, fits: wanted > 0 && depth === wanted, inEnd: p[slope] - lo >= edge - 1e-6 && hi - p[slope] >= edge - 1e-6 }
      })
    let chosen = placed(0)
    for (let s = 1; s <= spanOf(slope) / 2 && !chosen.every((x) => x.fits); s++) {
      const better = [placed(s), placed(-s)].find((r) => r.every((x) => x.fits && x.inEnd))
      if (better) chosen = better
    }
    for (const { p, depth } of chosen) {
      const tip: P3 = [p[0] + into[0] * depth, p[1] + into[1] * depth, p[2] + into[2] * depth]
      const head: P3 = [tip[0] - into[0] * f.length, tip[1] - into[1] * f.length, tip[2] - into[2] * f.length]
      out.push({ jointId: joint.id, fastenerId: f.id, type: f.type, head, tip, into, diameter: f.diameter, length: f.length, line: line(f), bench })
    }
  }
  return out
}

/** An angle or a plate of the step (data/fasteners body), where the one rule seats it (utils/fastenerSeat) */
export interface FixingBody {
  jointId: string
  fastenerId: string
  /** its boxes where it sits: an angle's two legs, or a plate */
  boxes: BodyBox[]
  /** the way it comes onto its parts, a unit vector: an angle out of its inner corner, a plate onto its face */
  into: P3
  /** Put on on the bench: the part of the step it comes in with (Fixing.bench). Null: put on where the part is installed */
  bench: string | null
}

/**
 * The angles and plates of step `index` of `plan`: of the joints made in it, every piece the body check places
 * (utils/fastenerBodyCheck), in the order of the joints. A body without a place (the parts do not meet, no inner corner)
 * is not drawn here: the check says it.
 */
export function stepBodies(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): FixingBody[] {
  const step = plan.steps[index]
  if (!step || step.joints.length === 0) return []
  const order = new Map(step.joints.map((j, i) => [j.id, i]))
  const axis = (k: 'x' | 'y' | 'z'): number => 'xyz'.indexOf(k)
  const onBench = benchOf(project, plan, index)
  const joints = new Map(step.joints.map((j) => [j.id, j]))
  const here = new Set(step.boards.map((p) => p.board.id))
  return fastenerBodyCheck(project).bodies.flatMap((b) => {
    const seat = b.seat?.taken?.seat
    if (!order.has(b.jointId) || !seat) return []
    const into: P3 = [0, 0, 0]
    into[axis(seat.axis)] = -seat.dir
    // an angle's legs run away from its corner, on the wall's face along `axis` and into the stem along `normal`
    if (seat.kind === 'corner') into[axis(seat.normal)] = -seat.stemSide
    const n = Math.hypot(...into)
    const unit: P3 = [into[0] / n, into[1] / n, into[2] / n]
    const joint = joints.get(b.jointId)!
    // between a part of the step and an earlier one: it is on the step's part when that goes in
    const bench = onBench(joint) ?? onBench(joint, here.has(joint.boardA) ? joint.boardA : joint.boardB)
    return b.pieces.filter((boxes) => boxes.length > 0).map((boxes) => ({ jointId: b.jointId, fastenerId: b.fastener.id, boxes, into: unit, bench }))
  }).sort((p, q) => order.get(p.jointId)! - order.get(q.jointId)!)
}

// ── Driving them in ──────────────────────────────────────────────────────────

/** How long the step's angles and plates take to come onto their parts, before the first screw, ms */
export const BODY_MS = 450
/** How far out of its place an angle or plate starts, mm */
export const BODY_SLIDE_MM = 40

/** How long one screw takes to go in, ms */
export const SCREW_MS = 700
/** How long one nail takes, ms: driven, not turned */
export const NAIL_MS = 320
/** How long after the piece before it a piece starts, ms — less where there are many (FIXING_CAP_MS) */
export const FIXING_STAGGER_MS = 160
/** The fixings of a step are all in within this after they start, however many there are, ms */
export const FIXING_CAP_MS = 3200
/** The pause between the last part in place and the first fixing, ms */
export const FIXING_PAUSE_MS = 250
/** How often a screw turns on its way in: enough to read as turning, not one turn per thread */
export const SCREW_TURNS = 6

/** How long a fixing of this kind takes to go in */
export const driveMs = (type: FastenerType): number => (type === 'nail' ? NAIL_MS : SCREW_MS)

export interface FixingPlay {
  /** When each fixing of the list starts, ms after the play's start; null: not in this play (it stands in its place) */
  delay: (number | null)[]
  /** When the step's angles and plates start to come on, ms after the play's start; null: not in this play */
  bodies: number | null
  /** When the last one is in, ms after the play's start */
  total: number
}

/**
 * When each fixing starts, played after `after` ms (the step's parts moving in): first `bodies` angles and plates come
 * onto their parts, all at once, within BODY_MS; then the fixings one after the other in the list's order, the whole
 * within FIXING_CAP_MS. Which of them: those driven where the parts are installed, or — `bench` — those driven on the
 * bench before (Fixing.bench); with `only`, those of that line of the step's list, wherever they are driven, and no
 * bodies. The others are not played.
 */
export function fixingPlay(fixings: readonly Fixing[], after: number, only: number | null = null, bodies = 0, bench = false): FixingPlay {
  const played = fixings.flatMap((f, i) => ((only === null ? (f.bench !== null) === bench : f.line === only) ? [i] : []))
  const n = played.length
  const withBodies = only === null && bodies > 0
  const start = after > 0 ? after + FIXING_PAUSE_MS : 0
  const delay: (number | null)[] = fixings.map(() => null)
  if (n === 0) return withBodies ? { delay, bodies: start, total: start + BODY_MS } : { delay, bodies: null, total: 0 }
  const longest = Math.max(...played.map((i) => driveMs(fixings[i].type)))
  const stagger = n > 1 ? Math.min(FIXING_STAGGER_MS, Math.max(0, FIXING_CAP_MS - longest) / (n - 1)) : 0
  const first = withBodies ? start + BODY_MS : start
  played.forEach((i, k) => { delay[i] = first + k * stagger })
  return { delay, bodies: withBodies ? start : null, total: first + (n - 1) * stagger + longest }
}

/** How far the bodies are on at `elapsed` ms after the play's start, 0 to 1, slowing as they meet their parts */
export function bodyProgress(start: number, elapsed: number): number {
  const t = Math.min(1, Math.max(0, (elapsed - start) / BODY_MS))
  return 1 - (1 - t) ** 2
}

/**
 * How far a fixing is in at `elapsed` ms after the play's start: 0 while it waits (its point at the face it goes in
 * through, the whole of it outside), 1 when its head sits on that face. A screw goes in evenly, as a screwdriver drives
 * it; a nail quickly at first and slower at the end.
 */
export function driveProgress(type: FastenerType, delay: number, elapsed: number): number {
  const t = Math.min(1, Math.max(0, (elapsed - delay) / driveMs(type)))
  return type === 'nail' ? 1 - (1 - t) ** 2 : t
}

/** Where a fixing's head is when it is `k` of the way in: out along its axis by the part still outside */
export function headAt(f: Pick<Fixing, 'head' | 'into' | 'length'>, k: number): P3 {
  const out = f.length * (1 - k)
  return [f.head[0] - f.into[0] * out, f.head[1] - f.into[1] * out, f.head[2] - f.into[2] * out]
}
