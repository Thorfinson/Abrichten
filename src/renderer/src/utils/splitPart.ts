import type { Assembly, Board, BoardCutout, Fastener, Joint, JointType, KeyDimension, MachiningStep, PlacedLoad, Project } from '../types/furniture'
import { countingJoints } from './activeParts'
import { boardBox } from './snap'
import { roomAxisOfDim, squareToRoom } from './machiningFace'
import { resizeFromFace, type BoardDim } from './projection'
import { boardFace } from './boardFace'
import { computeJointPosition, faceCutout } from './geometry'
import { storedFromFace, type RoomAxis } from './cutoutPlace'
import { fixedIntoEach, jointContact, type Contact } from './drillings'
import { edgeFrame } from './machining'
import { partFrame } from './endCuts'
import { FORMULA_FIELDS } from './boardFormulas'
import { isSawn } from './cuttingDims'

/**
 * Split a part (decision 0151): a part cut across a room axis at a place into two, with a joint gap between them. The
 * first keeps the part's id (and so its label, its step, what points at it), the second is new, right after it in the
 * same assembly and step. What the part carries goes where it lies: a cutout or machining step to the piece it is on (a
 * rectangle or a groove across the cut is split in two; a round hole across the cut stays on the piece with its centre
 * and is said), an edge band to the piece that keeps that edge (the cut edges are not banded), a joint to the piece
 * that touches its partner — to both when both do, its fasteners shared by where they lie —, a key dimension's face to
 * the piece that has it. One call is one change.
 */

export interface SplitOptions {
  /** The room axis the cut lies across: 'x' a part split into a left and a right piece, 'y' a lower and an upper, 'z' a back and a front */
  axis: RoomAxis
  /** Where the cut lies on the axis, mm (the middle of the joint gap) */
  at: number
  /** The joint gap between the two pieces, mm (0: they touch); missing: 0 */
  gap?: number
  /** A joint between the two pieces of this type, when they touch (gap 0); missing: none */
  joinWith?: JointType
}

/** 'endCuts': the part's ends are sawn at an angle (Board.endCuts, decision 0379) and the split would not leave each
 *  statement with the end it is about — a cut along its length, or a piece so short that another of its sizes becomes
 *  its length */
export type SplitProblem = 'turned' | 'ready' | 'thickness' | 'outside' | 'endCuts'

/** What happens to one thing the part carries: on the first piece, the second, both (split or copied), or left out */
export interface SplitItem { n: number; to: 'first' | 'second' | 'both' | 'dropped'; warn?: 'circleCrosses' | 'inGap' | 'grooveCrosses' }

export interface SplitPlan {
  /** the part as it is, its assembly */
  boardId: string
  assemblyId: string
  first: Board
  /** the second piece, without its id, its number and what is written on the piece (the first keeps both) */
  second: Omit<Board, 'id' | 'partNo' | 'writtenMark'>
  /** joints that stay on the first piece, move to the second, are shared (a copy on the second), or touch neither now */
  joints: { jointId: string; ownerId: string; to: 'first' | 'second' | 'both' | 'neither'; stated?: boolean }[]
  cutouts: SplitItem[]
  machining: SplitItem[]
  /** hardware without an edge, wall fixings and placed loads: on the first piece (said) */
  firstKeeps: ('hardware' | 'wallFixings')[]
  /** key dimensions whose face now lies on the second piece */
  keyDims: string[]
  /** the formula of the split dimension, dropped on both pieces */
  formulaDropped?: string
}

const MIN_PIECE_MM = 1
const DIMS: BoardDim[] = ['width', 'height', 'depth']
const round = (v: number): number => Math.round(v * 1000) / 1000

/**
 * How the part would be split, or why it cannot be: turned at an angle, bought ready, the cut across its thickness,
 * or the cut (with the gap) not inside the part leaving at least 1 mm on each side.
 */
export function splitPlan(project: Pick<Project, 'assemblies' | 'keyDimensions'>, boardId: string, o: SplitOptions): SplitPlan | { problem: SplitProblem } {
  const assembly = project.assemblies.find((a) => a.boards.some((b) => b.id === boardId))
  const b = assembly?.boards.find((x) => x.id === boardId)
  if (!assembly || !b) return { problem: 'outside' }
  if (!squareToRoom(b)) return { problem: 'turned' }
  if (!isSawn(b) || b.origin === 'ready') return { problem: 'ready' }
  const dim = DIMS.find((d) => roomAxisOfDim(b, d).room === o.axis)!
  const face = boardFace(b)
  if (face.thicknessAxis === dim) return { problem: 'thickness' }
  const gap = Math.max(0, o.gap ?? 0)
  const box = boardBox(b)
  const plus = roomAxisOfDim(b, dim).sign > 0
  const L = b[dim]
  // the cut in the part's own frame, from the min end of its dimension
  const s = plus ? o.at - box.min[o.axis] : box.max[o.axis] - o.at
  const s0 = round(s - gap / 2), s1 = round(s + gap / 2)
  if (s0 < MIN_PIECE_MM || L - s1 < MIN_PIECE_MM) return { problem: 'outside' }
  const A: 'u' | 'v' = face.uAxis === dim ? 'u' : 'v'

  const formulaKey = FORMULA_FIELDS.find(([d]) => d === dim)![1]
  const { [formulaKey]: dropped, id: _id, partNo: _no, writtenMark: _mark, ...rest } = b
  const firstBase: Board = { ...b, [dim]: s0, position: resizeFromFace(b, dim, 1, s0), [formulaKey]: undefined }
  // text-ok: the new piece's name is the field's with " (2)"; its translation takes the same (store/textActions copiedTexts)
  const secondBase: Omit<Board, 'id' | 'partNo' | 'writtenMark'> = { ...rest, name: `${b.name} (2)`, [dim]: round(L - s1), position: resizeFromFace(b, dim, -1, round(L - s1)) } // part-name-ok: the name of the new piece; lists add its own label

  // edge bands: the edges across the cut belong to the piece that keeps them; the cut edges are not banded
  const [lowEdge, highEdge] = A === 'u' ? (['e3', 'e4'] as const) : (['e1', 'e2'] as const)
  const band = b.edgeBanding
  const firstBand = band ? { ...band, [highEdge]: undefined } : undefined
  const secondBand = band ? { ...band, [lowEdge]: undefined } : undefined

  // cutouts, on the face from its min corner: by where they lie along the cut's axis
  const cutsFirst: BoardCutout[] = [], cutsSecond: BoardCutout[] = []
  const cutouts: SplitItem[] = (b.cutouts ?? []).map((raw, i) => {
    const c = faceCutout(b, raw)
    const lo = A === 'u' ? c.x : c.z, size = A === 'u' ? c.width : c.depth, hi = lo + size
    const onFirst = (x0: number, x1: number): BoardCutout => storedFromFace({ ...firstBase, cutouts: [] }, along(c, A, x0, x1 - x0, 'min'))
    const onSecond = (x0: number, x1: number): BoardCutout => storedFromFace({ ...secondBase, id: '', cutouts: [] } as Board, along(c, A, x0 - s1, x1 - x0, 'max'))
    if (hi <= s0 + 1e-6) { cutsFirst.push(onFirst(lo, hi)); return { n: i + 1, to: 'first' } }
    if (lo >= s1 - 1e-6) { cutsSecond.push(onSecond(lo, hi)); return { n: i + 1, to: 'second' } }
    if (lo >= s0 - 1e-6 && hi <= s1 + 1e-6) return { n: i + 1, to: 'dropped', warn: 'inGap' }
    if (c.shape === 'circle') {
      const mid = lo + size / 2
      if (mid < s) { cutsFirst.push(onFirst(lo, hi)); return { n: i + 1, to: 'first', warn: 'circleCrosses' } }
      cutsSecond.push(onSecond(lo, hi)); return { n: i + 1, to: 'second', warn: 'circleCrosses' }
    }
    const parts: SplitItem['to'][] = []
    if (s0 - lo >= MIN_PIECE_MM) { cutsFirst.push({ ...onFirst(lo, s0), id: raw.id }); parts.push('first') }
    if (hi - s1 >= MIN_PIECE_MM) { cutsSecond.push({ ...onSecond(s1, hi), id: `${raw.id}-2` }); parts.push('second') }
    return { n: i + 1, to: parts.length === 2 ? 'both' : parts[0] ?? 'dropped' }
  })

  // machining: a step on an edge across the cut stays with the piece that has the edge (a groove by where it lies);
  // a step along the cut's axis goes to both (through), a stopped groove to the pieces its length reaches
  const stepsFirst: MachiningStep[] = [], stepsSecond: MachiningStep[] = []
  const machining: SplitItem[] = (b.machining ?? []).map((m, i) => {
    const { along: runs, atMax } = edgeFrame(m.edge)
    if (runs !== A) {
      // the edge lies across the cut's axis at the low or the high end
      if (m.kind !== 'groove') {
        if (!atMax) { stepsFirst.push(m); return { n: i + 1, to: 'first' } }
        stepsSecond.push(m); return { n: i + 1, to: 'second' }
      }
      const off = m.offset ?? 0, w = m.width ?? 0
      const g0 = atMax ? L - off - w : off, g1 = g0 + w
      if (g1 <= s0 + 1e-6) { stepsFirst.push(atMax ? { ...m, offset: round(s0 - g1) } : m); return { n: i + 1, to: 'first' } }
      if (g0 >= s1 - 1e-6) { stepsSecond.push(atMax ? m : { ...m, offset: round(g0 - s1) }); return { n: i + 1, to: 'second' } }
      return { n: i + 1, to: 'dropped', warn: 'grooveCrosses' }
    }
    if (m.kind !== 'groove' || m.length === undefined) { stepsFirst.push(m); stepsSecond.push({ ...m, id: `${m.id}-2` }); return { n: i + 1, to: 'both' } }
    const g0 = m.startFrom === 'max' ? L - (m.start ?? 0) - m.length : (m.start ?? 0), g1 = g0 + m.length
    const to: SplitItem['to'][] = []
    if (g0 < s0 - MIN_PIECE_MM) { stepsFirst.push({ ...m, start: round(g0), startFrom: 'min', length: round(Math.min(g1, s0) - g0) }); to.push('first') }
    if (g1 > s1 + MIN_PIECE_MM) { const st = Math.max(g0, s1); stepsSecond.push({ ...m, id: `${m.id}-2`, start: round(st - s1), startFrom: 'min', length: round(g1 - st) }); to.push('second') }
    return { n: i + 1, to: to.length === 2 ? 'both' : to[0] ?? 'dropped' }
  })

  // hardware: at an edge across the cut with the piece that has the edge; else on the first piece
  const hwFirst = (b.hardware ?? []).filter((h) => h.edge !== highEdge)
  const hwSecond = (b.hardware ?? []).filter((h) => h.edge === highEdge)
  const firstKeeps: SplitPlan['firstKeeps'] = [
    ...((b.hardware ?? []).some((h) => !h.edge || (h.edge !== lowEdge && h.edge !== highEdge)) ? ['hardware' as const] : []),
    ...(b.wallFixings?.length ? ['wallFixings' as const] : [])
  ]
  // placed loads (width × depth from the min corner): by their middle along the cut's axis, cut to the piece
  const loadAxis = dim === 'width' ? 'x' : dim === 'depth' ? 'z' : null
  const loadsFirst: PlacedLoad[] = [], loadsSecond: PlacedLoad[] = []
  for (const l of b.loads ?? []) {
    if (!loadAxis) { loadsFirst.push(l); continue }
    const size = loadAxis === 'x' ? l.w : l.d, p = l[loadAxis]
    if (p + size / 2 < s) loadsFirst.push(loadAxis === 'x' ? { ...l, w: round(Math.min(l.w, s0 - l.x)) } : { ...l, d: round(Math.min(l.d, s0 - l.z)) })
    else { const start = Math.max(p, s1); const cut = round(p + size - start); loadsSecond.push(loadAxis === 'x' ? { ...l, x: round(start - s1), w: cut } : { ...l, z: round(start - s1), d: cut }) }
  }
  const nonEmpty = <T,>(list: T[]): T[] | undefined => (list.length ? list : undefined)
  // ends sawn at an angle (decision 0379): a statement is about an end of the part's length, in the part's own frame.
  // Split across its length, the first piece keeps the 'min' end and the second the 'max' end, each with its statement;
  // any other split, or one that changes which size of a piece is its length, width or thickness, is refused
  const endCuts = b.endCuts ?? []
  if (endCuts.length) {
    const was = partFrame(b), one = partFrame(firstBase), two = partFrame(secondBase)
    const same = (f: typeof was): boolean => f.lengthAxis === was.lengthAxis && f.widthAxis === was.widthAxis && f.thicknessAxis === was.thicknessAxis
    if (dim !== was.lengthAxis || !same(one) || !same(two)) return { problem: 'endCuts' }
  }
  const first: Board = { ...firstBase, edgeBanding: firstBand, cutouts: nonEmpty(cutsFirst), machining: nonEmpty(stepsFirst), hardware: nonEmpty(hwFirst),
    loads: nonEmpty(loadsFirst.filter((l) => l.w > 0 && l.d > 0)), ...(endCuts.length ? { endCuts: nonEmpty(endCuts.filter((c) => c.end === 'min')) } : {}) }
  const second: Omit<Board, 'id' | 'partNo' | 'writtenMark'> = { ...secondBase, edgeBanding: secondBand, cutouts: nonEmpty(cutsSecond), machining: nonEmpty(stepsSecond),
    hardware: nonEmpty(hwSecond), loads: nonEmpty(loadsSecond.filter((l) => l.w > 0 && l.d > 0)), wallFixings: undefined, compensation: undefined,
    ...(endCuts.length ? { endCuts: nonEmpty(endCuts.filter((c) => c.end === 'max')) } : {}) }

  // joints: by which piece touches the partner now
  const all = new Map(project.assemblies.flatMap((a) => a.boards).map((x) => [x.id, x]))
  const counting = new Set(countingJoints(project.assemblies).map((j) => j.id))
  const probe = { ...second, id: `${b.id}#2` } as Board
  const joints: SplitPlan['joints'] = []
  for (const a of project.assemblies) for (const j of a.joints) {
    if (j.boardA !== b.id && j.boardB !== b.id) continue
    const partner = all.get(j.boardA === b.id ? j.boardB : j.boardA)
    if (!partner) continue
    const t1 = jointContact(first, partner) !== 'noContact', t2 = jointContact(probe, partner) !== 'noContact'
    const to = t1 && t2 ? 'both' : t1 ? 'first' : t2 ? 'second' : counting.has(j.id) ? 'neither' : 'first'
    joints.push({ jointId: j.id, ownerId: a.id, to, ...(j.fasteners.some((f) => f.positions?.length || f.positionsAcross?.length) ? { stated: true } : {}) })
  }
  // key dimensions: the part's face across the cut's axis that the second piece keeps (the far end of the part's own
  // dimension: '+' when it runs along the room axis, '-' when against it) now lies on the second piece
  const secondFace = secondFaceOf(plus, o.axis)
  const keyDims = (project.keyDimensions ?? []).filter((k) => (k.a.boardId === b.id && k.a.face === secondFace) || (k.b.boardId === b.id && k.b.face === secondFace)).map((k) => k.id)

  return {
    boardId: b.id, assemblyId: assembly.id, first, second, joints, cutouts, machining, firstKeeps, keyDims,
    ...(typeof dropped === 'string' ? { formulaDropped: dropped } : {})
  }
}

/**
 * A face rectangle (from the face's min corner) with its extent along axis A replaced, measured along A from `ref`: the
 * first piece keeps the part's min edge, the second its max edge, so a cutout is measured from the edge its piece kept
 * (one measured from the edge that is now the cut is measured from the other). Across A its reference edge stays.
 */
function along(c: BoardCutout, A: 'u' | 'v', start: number, size: number, ref: 'min' | 'max'): BoardCutout {
  const round1 = c.shape === 'circle'
  return A === 'u'
    ? { ...c, x: round(start), width: round1 ? c.width : round(size), uFrom: ref }
    : { ...c, z: round(start), depth: round1 ? c.depth : round(size), vFrom: ref }
}

/** A joint's fasteners shared between the two pieces by the length of the contact each has with the partner along the cut's axis */
function shareFasteners(fasteners: Fastener[], share: number, second: boolean): Fastener[] {
  return fasteners.map((given) => {
    // a place across the joint stated piece by piece goes with those pieces: a share of them keeps only one for all
    const { positionsAcross, ...rest } = given
    const f: Fastener = positionsAcross && (positionsAcross.length === 1 || (given.positions?.length && !second)) ? given : rest
    if (f.positions?.length) return second ? { ...f, id: `${f.id}-2`, positions: undefined, positionsFrom: undefined, quantity: Math.max(1, Math.round(f.quantity * share)) } : f
    const q = f.quantity === 0 ? 0 : Math.max(1, Math.round(f.quantity * (second ? share : 1 - share)))
    return { ...f, ...(second ? { id: `${f.id}-2` } : {}), quantity: q }
  })
}

/** A cut across the joint's width: a fastener with a stated place across goes to the piece that place lies in, measured
 *  from that piece's own start (the other piece gets none of it); the rest are shared as along the joint. */
function shareAcross(fasteners: Fastener[], was: Contact, own: Contact, other: Contact, share: number, second: boolean): Fastener[] {
  const start = was.crossRange[0]
  const off = (v: number, [lo, hi]: [number, number]): number => Math.max(lo - (start + v), start + v - hi, 0)
  // on the cut itself or in its gap: the nearer piece, the first where both are as near
  const mine = (v: number): boolean => { const a = off(v, own.crossRange), b = off(v, other.crossRange); return second ? a < b : a <= b }
  const moved = (v: number): number => round(Math.max(0, Math.min(own.crossRange[1] - own.crossRange[0], start + v - own.crossRange[0])))
  return fasteners.flatMap((f): Fastener[] => {
    const list = f.positionsAcross
    if (!list?.length || fixedIntoEach(f)) return shareFasteners([f], share, second)
    const id = second ? `${f.id}-2` : f.id
    if (list.length === 1) return mine(list[0]) ? [{ ...f, id, positionsAcross: [moved(list[0])] }] : []
    const keep = list.flatMap((v, i) => (mine(v) ? [i] : []))
    if (!keep.length) return []
    return [{ ...f, id, quantity: keep.length, positionsAcross: keep.map((i) => moved(list[i])), ...(f.positions?.length ? { positions: keep.map((i) => f.positions![i]) } : {}) }]
  })
}

/**
 * The project's assemblies with the plan applied: the first piece in the part's place, the second right after it with
 * `secondId`, the joints re-pointed or shared, a joint between the pieces (`jointId`) when asked for and they touch,
 * the second in the part's assembly step, key dimensions re-pointed. `ids` gives the ids of the copied joints.
 */
export function applySplit(project: Pick<Project, 'assemblies' | 'assemblySteps' | 'keyDimensions'>, plan: SplitPlan, o: SplitOptions, newId: () => string, secondId: string):
  { assemblies: Assembly[]; assemblySteps?: Project['assemblySteps']; keyDimensions?: KeyDimension[] } {
  const second: Board = { ...plan.second, id: secondId } as Board
  const byJoint = new Map(plan.joints.map((j) => [j.jointId, j]))
  const all = new Map(project.assemblies.flatMap((a) => a.boards).map((x) => [x.id, x]))
  const overlap = (piece: Board, partner: Board): number => {
    const P = boardBox(piece), Q = boardBox(partner)
    return Math.max(0, Math.min(P.max[o.axis], Q.max[o.axis]) - Math.max(P.min[o.axis], Q.min[o.axis]))
  }
  const copies = new Map<string, Joint[]>()
  let assemblies = project.assemblies.map((a) => {
    const joints = a.joints.flatMap((j): Joint[] => {
      const e = byJoint.get(j.id)
      if (!e) return [j]
      const repoint = (id: string): Joint => ({ ...j, boardA: j.boardA === plan.boardId ? id : j.boardA, boardB: j.boardB === plan.boardId ? id : j.boardB })
      if (e.to === 'second') { const moved = repoint(secondId); return [{ ...moved, position: computeJointPosition(all.get(moved.boardA) ?? second, all.get(moved.boardB) ?? second) }] }
      if (e.to !== 'both') return [j]
      const partner = all.get(j.boardA === plan.boardId ? j.boardB : j.boardA)!
      const o1 = overlap(plan.first, partner), o2 = overlap(second, partner)
      const share = o1 + o2 > 0 ? o2 / (o1 + o2) : 0.5
      const copy = repoint(secondId)
      const was = jointContact(all.get(plan.boardId)!, partner), c1 = jointContact(plan.first, partner), c2 = jointContact(second, partner)
      const wide = typeof was !== 'string' && typeof c1 !== 'string' && typeof c2 !== 'string' && was.cross === o.axis && c1.cross === o.axis && c2.cross === o.axis
      const shared = (isSecond: boolean): Fastener[] =>
        wide ? shareAcross(j.fasteners, was, isSecond ? c2 : c1, isSecond ? c1 : c2, share, isSecond) : shareFasteners(j.fasteners, share, isSecond)
      const kept: Joint = { ...j, fasteners: shared(false), position: computeJointPosition(plan.first, partner) }
      copies.set(a.id, [...(copies.get(a.id) ?? []), { ...copy, id: newId(), fasteners: shared(true), position: computeJointPosition(second, partner) }])
      return [kept]
    })
    const i = a.boards.findIndex((b) => b.id === plan.boardId)
    const boards = i < 0 ? a.boards : [...a.boards.slice(0, i), plan.first, second, ...a.boards.slice(i + 1)]
    return i < 0 && joints.every((j, k) => j === a.joints[k]) ? a : { ...a, boards, joints }
  })
  assemblies = assemblies.map((a) => (copies.has(a.id) ? { ...a, joints: [...a.joints, ...copies.get(a.id)!] } : a))
  if (o.joinWith && (o.gap ?? 0) === 0) {
    assemblies = assemblies.map((a) => (a.id === plan.assemblyId ? { ...a, joints: [...a.joints, { id: newId(), type: o.joinWith!, boardA: plan.boardId, boardB: secondId, position: computeJointPosition(plan.first, second), fasteners: [] }] } : a))
  }
  const steps = project.assemblySteps?.map((st) => {
    const k = st.boardIds.indexOf(plan.boardId)
    return k < 0 ? st : { ...st, boardIds: [...st.boardIds.slice(0, k + 1), secondId, ...st.boardIds.slice(k + 1)] }
  })
  // the key dimensions whose face the second piece keeps point at it now
  const moving = new Set(plan.keyDims)
  const secondBox = boardBox(second), firstBox = boardBox(plan.first)
  const secondFace = secondFaceOf(secondBox.min[o.axis] >= firstBox.max[o.axis] - 1e-6, o.axis)
  const keyDimensions = project.keyDimensions?.map((k) => {
    if (!moving.has(k.id)) return k
    const flip = (end: KeyDimension['a']): KeyDimension['a'] => (end.boardId === plan.boardId && end.face === secondFace ? { ...end, boardId: secondId } : end)
    return { ...k, a: flip(k.a), b: flip(k.b) }
  })
  return { assemblies, ...(steps ? { assemblySteps: steps } : {}), ...(keyDimensions ? { keyDimensions } : {}) }
}

/** The face across the cut's axis that the second piece keeps: '+axis' when it lies at the axis' high end */
const secondFaceOf = (high: boolean, axis: RoomAxis): KeyDimension['a']['face'] => `${high ? '+' : '-'}${axis}` as KeyDimension['a']['face']
