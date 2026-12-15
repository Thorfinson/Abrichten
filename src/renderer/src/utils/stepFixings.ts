import type { Board, Fastener, FastenerType, Joint, Project } from '../types/furniture'
import { FASTENER_RULES } from '../data/fasteners'
import { activeAssemblies } from './activeParts'
import { fastenerLines, type AssemblyPlan, type FastenerLine } from './assemblySteps'
import { jointDrillings } from './drillings'
import { toolLine } from './toolPath'

/*
 * The fixings of a step where they go (decision 0454): each screw and nail a step drives, at the place the drilling list
 * gives it (utils/drillings jointDrillings), going in where the tool is put on (utils/toolPath toolLine) and as deep as it
 * is long. The step view draws them and drives them in after the step's parts (components/views3d/StepFixings3D), and
 * the picture of a hand move draws those of its line (utils/assemblyLinePictures handMoveSvg).
 *
 * Only a place the drilling list places is ever drawn: a piece it does not place — the parts do not touch, a part is
 * turned, which part it goes through first is not given, it would come out over a cutout — has no fixing here, and the
 * step panel says why (the hand move's "not drilled" lines). Fasteners that are not driven along a straight line are
 * left out: dowels and biscuits (put in before the parts meet), a cam connector (turned in its housing), a pocket screw
 * (at an angle, by a jig) and the bodies of brackets and plates (drawn by components/views3d/FastenerBodies3D).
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
 * along each joint. Empty without the step.
 */
export function stepFixings(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): Fixing[] {
  const step = plan.steps[index]
  if (!step || step.joints.length === 0) return []
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const boards = new Map<string, Board>(counting.map((b) => [b.id, b]))
  const lines = fastenerLines(step.joints)
  const out: Fixing[] = []
  for (const joint of step.joints) {
    const a = boards.get(joint.boardA), b = boards.get(joint.boardB)
    if (!a || !b || !joint.fasteners.some((f) => f.quantity > 0 && DRAWN.has(f.type))) continue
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
      out.push({ jointId: joint.id, fastenerId: f.id, type: f.type, head, tip, into, diameter: f.diameter, length: f.length, line: lines.findIndex((l) => inLine(l, joint, f)) })
    }
  }
  // the order of the step's list; within a line the joints' and the places' own order (a stable sort)
  return out.map((x, i) => ({ x, i })).sort((p, q) => (p.x.line - q.x.line) || (p.i - q.i)).map((p) => p.x)
}

// ── Driving them in ──────────────────────────────────────────────────────────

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
  /** When the last one is in, ms after the play's start */
  total: number
}

/**
 * When each fixing starts, played after `after` ms (the step's parts moving in): those of `only` (a line of the step's
 * list; null: all) one after the other in the list's order, the whole within FIXING_CAP_MS. The others are not played.
 */
export function fixingPlay(fixings: readonly Fixing[], after: number, only: number | null = null): FixingPlay {
  const played = fixings.flatMap((f, i) => (only === null || f.line === only ? [i] : []))
  const n = played.length
  if (n === 0) return { delay: fixings.map(() => null), total: 0 }
  const longest = Math.max(...played.map((i) => driveMs(fixings[i].type)))
  const stagger = n > 1 ? Math.min(FIXING_STAGGER_MS, Math.max(0, FIXING_CAP_MS - longest) / (n - 1)) : 0
  const start = after > 0 ? after + FIXING_PAUSE_MS : 0
  const delay: (number | null)[] = fixings.map(() => null)
  played.forEach((i, k) => { delay[i] = start + k * stagger })
  return { delay, total: start + (n - 1) * stagger + longest }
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
