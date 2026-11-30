import type { Assembly, Board, Joint, JointType, MachiningKind, MachiningStep, Project } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { activeAssemblies, countingJoints } from './activeParts'
import { boardBox } from './snap'
import { boxToFace, faceRoomName, fromFace, roomAxisOfDim, squareToRoom } from './machiningFace'
import { edgeRoomNames, type EdgeKey } from './faceDrawing'
import type { RoomAxis } from './cutoutPlace'
import { describeEndCuts, endCutRef, type EndCutNames } from './endCutText'
import { endCutStates } from './endCuts'

/**
 * Machining on a part that does not go through (spec 08), from one place for 3D, cut list, shop drawing and DXF:
 * the steps stored on the part (Board.machining), and what its joints ask for — the groove or rebate of a dado or
 * rabbet joint in its host, and the miter of a miter joint on both parts ([decision 0033]). Everything is placed on
 * the part's face (u, v from the face's min corner, utils/boardFace) and through its thickness (t from the 'min'
 * face): a stored step from its reference edge, so it keeps its place from that edge when the part changes size;
 * a step from a joint from where the other part is now, so it follows the parts.
 */

/** Why a step cannot be made as it is given; said in every output, never left out silently. */
export type MachiningProblem =
  | 'deeper'    // as deep as the part is thick, or deeper: not built
  | 'outside'   // reaches past the face across its edge (a groove off the part, a rebate as wide as the face): not built
  | 'longer'    // a stopped groove longer than its edge: built to the end of the edge
  | 'tooBig'    // a chamfer or round larger than the part's thickness or face: not built
  | 'noDepth'   // from a dado or rabbet joint whose let-in part does not reach in: depth not known, not built

const NOT_BUILT: ReadonlySet<MachiningProblem> = new Set(['deeper', 'outside', 'tooBig', 'noDepth'])
export const isBuilt = (s: { problems: MachiningProblem[] }): boolean => !s.problems.some((p) => NOT_BUILT.has(p))

export interface StepSource {
  kind: 'part' | 'joint'
  /** joint steps: the joint, its type and the other part */
  jointId?: string
  jointType?: JointType
  partnerId?: string
}

/** A machining step placed on the part: the region it takes away, u0..u1 × v0..v1 on the face and t0..t1 through
 *  the thickness (a groove or rebate: its box; a chamfer or round: the box around the edge it takes off). */
export interface PlacedStep {
  /** Its number in the part's own list (1, 2 …); steps from joints are numbered after them */
  n: number
  step: MachiningStep
  source: StepSource
  /** the face axis it runs along: 'u' for E1/E2, 'v' for E3/E4 */
  along: 'u' | 'v'
  /** length along its edge (mm), as built; through: the whole edge */
  length: number
  through: boolean
  u0: number; u1: number; v0: number; v1: number; t0: number; t1: number
  problems: MachiningProblem[]
}

/** The axis an edge runs along, the axis across it, and which end of the face it lies at. */
export function edgeFrame(edge: EdgeKey): { along: 'u' | 'v'; across: 'u' | 'v'; atMax: boolean } {
  return { along: edge === 'e1' || edge === 'e2' ? 'u' : 'v', across: edge === 'e1' || edge === 'e2' ? 'v' : 'u', atMax: edge === 'e2' || edge === 'e4' }
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/**
 * A step on the part's face, measured from its edge (the one rule for where a stored step is): across from the
 * edge inward, along from the edge's start (or its end), through the thickness from the face it is on.
 */
export function placeStep(board: Board, step: MachiningStep, n: number, source: StepSource = { kind: 'part' }): PlacedStep {
  const f = boardFace(board)
  const { along, across, atMax } = edgeFrame(step.edge)
  const alongLen = along === 'u' ? f.u : f.v
  const acrossLen = across === 'u' ? f.u : f.v
  const T = f.thickness
  const problems: MachiningProblem[] = []
  // across: [a0, a1] measured from the edge inward; t: [d0, d1] from the face the step is on
  let a0 = 0, a1 = 0, depth = 0
  let s0 = 0, s1 = alongLen, through = true
  switch (step.kind) {
    case 'groove': {
      a0 = step.offset ?? 0; a1 = a0 + (step.width ?? 0); depth = step.depth ?? 0
      if (depth >= T) problems.push('deeper')
      if (a1 > acrossLen) problems.push('outside')
      if (step.length !== undefined) {
        through = false
        const start = step.start ?? 0
        const len = step.length
        if (start + len > alongLen + 1e-6) problems.push('longer')
        s0 = step.startFrom === 'max' ? Math.max(0, alongLen - start - len) : Math.min(alongLen, start)
        s1 = step.startFrom === 'max' ? Math.max(0, alongLen - start) : Math.min(alongLen, start + len)
      }
      break
    }
    case 'rebate':
      a1 = step.width ?? 0; depth = step.depth ?? 0
      if (depth >= T) problems.push('deeper')
      if (a1 >= acrossLen) problems.push('outside')
      break
    case 'chamfer':
    case 'round':
      a1 = step.size ?? 0; depth = step.size ?? 0
      if (depth > T || a1 > acrossLen) problems.push('tooBig')
      break
  }
  const [c0, c1] = atMax ? [acrossLen - a1, acrossLen - a0] : [a0, a1]
  const [t0, t1] = step.face === 'min' ? [0, Math.min(depth, T)] : [Math.max(0, T - depth), T]
  const [u0, u1, v0, v1] = along === 'u' ? [s0, s1, c0, c1] : [c0, c1, s0, s1]
  return {
    n, step, source, along, through, length: round(s1 - s0),
    u0: round(u0), u1: round(u1), v0: round(v0), v1: round(v1), t0: round(t0), t1: round(t1), problems
  }
}

// ── Steps from joints ─────────────────────────────────────────────────────────

const AXES: RoomAxis[] = ['x', 'y', 'z']
const EPS = 0.05

/**
 * The groove or rebate a dado or rabbet joint needs in its host (boardA, as the joint dialog and the carcass
 * generator make it): where the let-in part (boardB) reaches into the host, as deep as it reaches in, as wide
 * as it is there, along their overlap. One rule for 3D, cut list and DXF. Where the let-in part only touches
 * the host, the model says nothing about the depth: the step is listed with 'noDepth' and not built — never a
 * guessed depth.
 */
export function jointGroove(host: Board, letIn: Board, joint: Pick<Joint, 'id' | 'type'>, n: number): PlacedStep {
  const a = boardBox(host), b = boardBox(letIn)
  const min = { x: 0, y: 0, z: 0 }, max = { x: 0, y: 0, z: 0 }
  for (const k of AXES) { min[k] = Math.max(a.min[k], b.min[k]); max[k] = Math.min(a.max[k], b.max[k]) }
  const r = boxToFace(host, min, max)
  const f = boardFace(host)
  const clip = (p: [number, number], len: number): [number, number] => [Math.max(0, p[0]), Math.min(len, p[1])]
  const [u0, u1] = clip(r.u, f.u), [v0, v1] = clip(r.v, f.v), [t0, t1] = clip(r.t, f.thickness)
  const source: StepSource = { kind: 'joint', jointId: joint.id, jointType: joint.type, partnerId: letIn.id }
  // the groove runs along its longer side on the face; it lies at an edge when it reaches that edge
  const along: 'u' | 'v' = u1 - u0 >= v1 - v0 ? 'u' : 'v'
  const [c0, c1, acrossLen] = along === 'u' ? [v0, v1, f.v] : [u0, u1, f.u]
  const [s0, s1, alongLen] = along === 'u' ? [u0, u1, f.u] : [v0, v1, f.v]
  const atMin = c0 <= EPS, atMax = c1 >= acrossLen - EPS
  const nearMax = atMax || (!atMin && acrossLen - c1 < c0)
  const edge: EdgeKey = along === 'u' ? (nearMax ? 'e2' : 'e1') : (nearMax ? 'e4' : 'e3')
  const onMin = t0 <= EPS, onMax = t1 >= f.thickness - EPS
  const depth = round(t1 - t0)
  const kind: MachiningKind = atMin || atMax ? 'rebate' : 'groove'
  const through = s0 <= EPS && s1 >= alongLen - EPS
  const step: MachiningStep = {
    id: `joint:${joint.id}`, kind, edge, face: onMax && !onMin ? 'max' : 'min',
    width: round(c1 - c0), depth,
    ...(kind === 'groove' ? { offset: round(nearMax ? acrossLen - c1 : c0) } : {}),
    ...(!through ? { length: round(s1 - s0), start: round(s0) } : {})
  }
  const problems: MachiningProblem[] = []
  const touching = u1 - u0 <= EPS || v1 - v0 <= EPS || depth <= EPS
  if (touching) problems.push('noDepth')
  else if (onMin && onMax) problems.push('deeper')
  else if (!onMin && !onMax) problems.push('outside')   // inside the part: no groove reaches it
  else if (atMin && atMax) problems.push('outside')
  return { n, step, source, along, through, length: round(s1 - s0), u0, u1, v0, v1, t0, t1, problems }
}

/**
 * The miter a miter joint marks on one of its parts. The two parts meet at a corner of an L, their lengths at
 * right angles; the miter halves the corner (45°). The long point (Spitzmaß) is the part's length from its far
 * end to the outer corner of the L, the short point that less the other part's width there. `across`: the cut
 * runs through the thickness (two panels at a box corner) rather than across the face (a frame).
 */
export interface MiterMark {
  jointId: string
  partnerId: string
  /** degrees, 45 for parts at right angles */
  angle: number
  /** the end of the face that is mitered (E1–E4, named as for edge banding) */
  end: EdgeKey
  longPoint: number
  shortPoint: number
  /** the model's length of the part along the miter's length axis; less than the long point when the part stops short of the corner */
  modelLength: number
  across: 'face' | 'thickness'
  /** where the long point lies across the part: the face edge (across: face) or the face (across: thickness) that is outside */
  outside: { edge?: EdgeKey; face?: 'min' | 'max' }
  /** in the part's face frame: the axis along its length and the axis across it in the plane of the corner */
  lengthAxis: 'u' | 'v'
  crossAxis: 'u' | 'v' | 't'
  /** the long point at the far end of the length axis (true) or at its start */
  atMax: boolean
  outsideAtMax: boolean
}

export type MiterProblem = 'turned' | 'notCorner'

const FACE_DIM = (board: Board, dim: BoardAxis): 'u' | 'v' | 't' => {
  const f = boardFace(board)
  return dim === f.uAxis ? 'u' : dim === f.vAxis ? 'v' : 't'
}
const longestDim = (b: Board): BoardAxis => (['width', 'height', 'depth'] as BoardAxis[]).reduce((a, d) => (b[d] > b[a] ? d : a), 'width' as BoardAxis)

/** The miter marks of a miter joint on its two parts, or why there are none. */
export function miterMarks(a: Board, b: Board, jointId: string): { marks: { boardId: string; mark: MiterMark }[]; problem?: MiterProblem } {
  if (!squareToRoom(a) || !squareToRoom(b)) return { marks: [], problem: 'turned' }
  const la = roomAxisOfDim(a, longestDim(a)).room, lb = roomAxisOfDim(b, longestDim(b)).room
  if (la === lb) return { marks: [], problem: 'notCorner' }
  const boxA = boardBox(a), boxB = boardBox(b)
  const one = (p: Board, boxP: typeof boxA, boxQ: typeof boxA, L: RoomAxis, C: RoomAxis, partnerId: string): MiterMark | null => {
    // the end of P nearer the other part, and the outer corner along P's length
    const qMid = (boxQ.min[L] + boxQ.max[L]) / 2
    const atMaxEnd = Math.abs(boxP.max[L] - qMid) < Math.abs(boxP.min[L] - qMid)
    const corner = atMaxEnd ? Math.max(boxP.max[L], boxQ.max[L]) : Math.min(boxP.min[L], boxQ.min[L])
    const far = atMaxEnd ? boxP.min[L] : boxP.max[L]
    const longPoint = round(Math.abs(corner - far))
    const qWidth = boxQ.max[L] - boxQ.min[L]
    const modelLength = round(boxP.max[L] - boxP.min[L])
    // a corner: P ends at the other part (not running past it), and the other part ends at P across
    const endGap = atMaxEnd ? corner - boxP.max[L] : boxP.min[L] - corner
    if (endGap > qWidth + EPS) return null
    // Q runs away from P across: that side of P is inside, the other outside
    const qBeyondMax = boxQ.max[C] > boxP.max[C] + EPS, qBeyondMin = boxQ.min[C] < boxP.min[C] - EPS
    if (qBeyondMax === qBeyondMin) return null
    const outsideAtMaxRoom = qBeyondMin   // Q extends below P across: P's outside is at max
    // into P's face frame
    const dimOf = (room: RoomAxis): BoardAxis => (['width', 'height', 'depth'] as BoardAxis[]).find((d) => roomAxisOfDim(p, d).room === room)!
    const lDim = dimOf(L), cDim = dimOf(C)
    const lSign = roomAxisOfDim(p, lDim).sign, cSign = roomAxisOfDim(p, cDim).sign
    const lengthAxis = FACE_DIM(p, lDim) as 'u' | 'v'
    const crossAxis = FACE_DIM(p, cDim)
    const atMax = atMaxEnd === (lSign > 0)
    const outsideAtMax = outsideAtMaxRoom === (cSign > 0)
    const end: EdgeKey = lengthAxis === 'u' ? (atMax ? 'e4' : 'e3') : (atMax ? 'e2' : 'e1')
    const across = crossAxis === 't' ? 'thickness' : 'face'
    const outside: MiterMark['outside'] = across === 'thickness'
      ? { face: outsideAtMax ? 'max' : 'min' }
      : { edge: crossAxis === 'u' ? (outsideAtMax ? 'e4' : 'e3') : (outsideAtMax ? 'e2' : 'e1') }
    return {
      jointId, partnerId, angle: 45, end, longPoint, shortPoint: round(longPoint - qWidth), modelLength,
      across, outside, lengthAxis, crossAxis, atMax, outsideAtMax
    }
  }
  const ma = one(a, boxA, boxB, la, lb, b.id)
  const mb = one(b, boxB, boxA, lb, la, a.id)
  if (!ma || !mb) return { marks: [], problem: 'notCorner' }
  return { marks: [{ boardId: a.id, mark: ma }, { boardId: b.id, mark: mb }] }
}

// ── All steps of a part ───────────────────────────────────────────────────────

/** What the joints of the parts that count ask of each part: grooves and rebates in hosts, miter marks, and
 *  joints that ask for something the model cannot give (said in the outputs). */
export interface JointMachining {
  grooves: Map<string, PlacedStep[]>
  miters: Map<string, MiterMark[]>
  /** miter joints whose marks cannot be told, per part */
  miterProblems: Map<string, { jointId: string; partnerId: string; problem: MiterProblem }[]>
}

const GROOVE_JOINTS: ReadonlySet<JointType> = new Set(['dado', 'rabbet'])

/** The machining the counting joints ask for (dado and rabbet: groove or rebate in boardA; miter: both parts). */
export function jointMachining(project: Pick<Project, 'assemblies'>): JointMachining {
  return machiningFromJoints(activeAssemblies(project).flatMap((a) => a.boards), countingJoints(project.assemblies))
}

/** As jointMachining, for a list of parts and joints (only joints between two of the parts are read). */
export function machiningFromJoints(boards: Board[], joints: Joint[]): JointMachining {
  const byId = new Map(boards.map((b) => [b.id, b]))
  const out: JointMachining = { grooves: new Map(), miters: new Map(), miterProblems: new Map() }
  const push = <T>(map: Map<string, T[]>, id: string, v: T): void => { map.set(id, [...(map.get(id) ?? []), v]) }
  for (const j of joints) {
    const a = byId.get(j.boardA), b = byId.get(j.boardB)
    if (!a || !b || a.id === b.id) continue
    if (GROOVE_JOINTS.has(j.type)) push(out.grooves, a.id, jointGroove(a, b, j, 0))
    else if (j.type === 'miter') {
      const r = miterMarks(a, b, j.id)
      for (const m of r.marks) push(out.miters, m.boardId, m.mark)
      if (r.problem) {
        push(out.miterProblems, a.id, { jointId: j.id, partnerId: b.id, problem: r.problem })
        push(out.miterProblems, b.id, { jointId: j.id, partnerId: a.id, problem: r.problem })
      }
    }
  }
  return out
}

/** Every machining step of a part: its own (numbered as stored), then those its joints ask for. */
export function partMachining(board: Board, joints?: JointMachining): PlacedStep[] {
  const own = (board.machining ?? []).map((s, i) => placeStep(board, s, i + 1))
  const derived = (joints?.grooves.get(board.id) ?? []).map((g, i) => ({ ...g, n: own.length + i + 1 }))
  return [...own, ...derived]
}

const jointCache = new WeakMap<Assembly[], JointMachining>()
/** jointMachining for the project's assemblies, worked out once per version of them (the 3D view asks per part). */
export function jointMachiningOf(assemblies: Assembly[]): JointMachining {
  let m = jointCache.get(assemblies)
  if (!m) { m = jointMachining({ assemblies }); jointCache.set(assemblies, m) }
  return m
}

/** The region a placed step takes away, as a box of the room (centre and size, mm): what the joint markers draw. */
export function stepWorldBox(board: Board, s: Pick<PlacedStep, 'u0' | 'u1' | 'v0' | 'v1' | 't0' | 't1'>): { centre: [number, number, number]; size: [number, number, number] } {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (const u of [s.u0, s.u1]) for (const v of [s.v0, s.v1]) for (const t of [s.t0, s.t1]) {
    const p = fromFace(board, { u, v, t })
    ;[p.x, p.y, p.z].forEach((c, i) => { lo[i] = Math.min(lo[i], c); hi[i] = Math.max(hi[i], c) })
  }
  return { centre: [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2) as [number, number, number], size: [0, 1, 2].map((i) => hi[i] - lo[i]) as [number, number, number] }
}

/** The parts of these assemblies by id (the joints' partners may be in any of them). */
export function boardsById(assemblies: Assembly[]): Map<string, Board> {
  return new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
}

// ── Words ─────────────────────────────────────────────────────────────────────

type T = (key: string, options?: Record<string, unknown>) => string
const n1 = (v: number): string => String(Math.round(v * 10) / 10)

/**
 * A step as the workshop reads it, the same in cut list, shop drawing and DXF: "Nut 4 × 3 · 10 von E2 vorn ·
 * unten · durchgehend". Edges and faces are named in the room. `label`: the other part's label, for a step from
 * a joint.
 */
export function describeStep(board: Board, s: PlacedStep, t: T, label?: (id: string) => string): string {
  const names = edgeNames(board, t)
  const face = t(`cutout.edge.${faceRoomName(board, s.step.face)}`)
  const st = s.step
  const size = st.kind === 'groove' || st.kind === 'rebate' ? `${n1(st.width ?? 0)} × ${n1(st.depth ?? 0)}` : `${n1(st.size ?? 0)}`
  const parts = [`${t(`machining.kind.${st.kind}`)} ${size}`]
  if (st.kind === 'groove') parts.push(t('machining.fromEdge', { mm: n1(st.offset ?? 0), edge: names[st.edge] }))
  else parts.push(t('machining.atEdge', { edge: names[st.edge] }))
  parts.push(t('machining.onFace', { face }))
  if (st.kind === 'groove') parts.push(s.through ? t('machining.through') : t('machining.stopped', { length: n1(s.length), start: n1(st.start ?? 0) }))
  if (s.source.kind === 'joint') parts.push(t('machining.fromJoint', { type: t(`joints.${s.source.jointType}`), part: label?.(s.source.partnerId ?? '') ?? '' }))
  const text = parts.join(' · ')
  const problems = s.problems.map((p) => t(`machining.problem.${p}`))
  return problems.length ? `${text} – ${problems.join(', ')}` : text
}

/** "Gehrung 45° an E3 links · Spitzmaß 600, innen 582 · über die Dicke"; and when the part stops short of the corner, that it must be sawn to the long point. */
export function describeMiter(board: Board, m: MiterMark, t: T, label?: (id: string) => string): string {
  const names = edgeNames(board, t)
  const parts = [
    t('machining.miter', { angle: m.angle, edge: names[m.end] }),
    t('machining.longPoint', { long: n1(m.longPoint), short: n1(m.shortPoint) }),
    t(m.across === 'thickness' ? 'machining.miterThickness' : 'machining.miterFace')
  ]
  if (label) parts.push(t('machining.withPart', { part: label(m.partnerId) }))
  const short = m.longPoint - m.modelLength
  const text = parts.join(' · ')
  return short > EPS ? `${text} – ${t('machining.shortOfCorner', { mm: n1(short) })}` : text
}

/** "E2 vorn": each edge E1–E4 with its name in the room. */
function edgeNames(board: Board, t: T): Record<EdgeKey, string> {
  const room = edgeRoomOf(board)
  return { e1: `E1 ${t(`cutout.edge.${room.e1}`)}`, e2: `E2 ${t(`cutout.edge.${room.e2}`)}`, e3: `E3 ${t(`cutout.edge.${room.e3}`)}`, e4: `E4 ${t(`cutout.edge.${room.e4}`)}` }
}

// the room's names of the four face edges, as the outputs write them next to "E1" (utils/faceDrawing)
const edgeRoomOf = (board: Board) => edgeRoomNames(board.rotation ? board : { ...board, rotation: { x: 0, y: 0, z: 0 } })

/** How the words of a part's end cuts name its edges and faces: as every other machining line does */
export function endCutNames(board: Board, t: T): EndCutNames {
  return { edge: edgeNames(board, t), face: (face) => t('machining.onFace', { face: t(`cutout.edge.${faceRoomName(board, face)}`) }) }
}

/** A line of describeMachining; `endCut`: it says the cuts of one end of the part (Board.endCuts, decision 0379) */
export interface MachiningLine { n: number; text: string; warn: boolean; endCut?: true }

/** All machining of a part in words, numbered: its steps (own, then from joints), then its miters, then the
 *  miter joints whose marks cannot be told, then the ends it states as sawn at an angle (utils/endCutText). One list
 *  for cut list, shop drawing and DXF. A part without end cuts gets the list it got before. */
export function describeMachining(board: Board, joints: JointMachining, t: T, label?: (id: string) => string): MachiningLine[] {
  const steps = partMachining(board, joints).map((s) => ({ n: s.n, text: describeStep(board, s, t, label), warn: s.problems.length > 0 }))
  let k = steps.length
  const miters = (joints.miters.get(board.id) ?? []).map((m) => ({ n: ++k, text: describeMiter(board, m, t, label), warn: m.longPoint - m.modelLength > EPS }))
  const problems = (joints.miterProblems.get(board.id) ?? []).map((p) => ({ n: ++k, text: t(`machining.miterProblem.${p.problem}`, { part: label?.(p.partnerId) ?? '' }), warn: true }))
  if (endCutStates(board).length === 0) return [...steps, ...miters, ...problems]
  const ends = describeEndCuts(board, endCutNames(board, t), t).map((e): MachiningLine => ({ n: ++k, text: e.text, warn: e.warn, endCut: true }))
  return [...steps, ...miters, ...problems, ...ends]
}

/**
 * What each line of describeMachining is, in the same order, by something that stays when another line goes: a step's
 * own id (a groove a joint asks for carries its joint's), a miter and a miter that cannot be told by their joint.
 * A number in the list moves when a step before it is removed; this does not (utils/findings: a finding's key).
 */
export function machiningRefs(board: Board, joints: JointMachining): string[] {
  return [
    ...partMachining(board, joints).map((s) => s.step.id),
    ...(joints.miters.get(board.id) ?? []).map((m) => `miter:${m.jointId}`),
    ...(joints.miterProblems.get(board.id) ?? []).map((p) => `miter?:${p.jointId}`),
    ...[...endCutStates(board)].sort((a, b) => (a.statement.end === b.statement.end ? 0 : a.statement.end === 'min' ? -1 : 1)).map((s) => endCutRef(s.statement.end))
  ]
}
