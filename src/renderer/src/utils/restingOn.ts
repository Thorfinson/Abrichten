import type { AssemblyStep, Board, Project } from '../types/furniture'
import { carriesHardware, hasShelfPins } from '../data/hardware'
import { CONTACT_LIMITS, carriesWeight, fastenedJoint, turnedOffGrid } from '../services/static-sim'
import { activeAssemblies, activeJoints } from './activeParts'
import { worldAligned } from './projection'

/**
 * What an assembly order must keep of the finished piece, as geometry and joints say it (decision 0339).
 *
 * What rests on what: a part is never installed after a part that rests on it. A part rests on another when
 *  - it lies or stands on it from above with contact: its underside on the other's top, the two overlapping in plan; or
 *  - it is fastened down onto it: a joint between the two that holds, and the same from above across a gap that glue,
 *    a bed or hardware may explain;
 *  - and the part below is there without it: it stands on the floor, hangs on a wall, on shelf pins or on runners, lies
 *    on a part itself, or is joined to a part that does not lie on it. A part below that has none of these hangs on what
 *    lies on it (a batten glued under a beam and held by nothing else): it cannot be there first, so the beam does not
 *    rest on it.
 * Not rested on: a part that carries nothing (Board.carriesNothing, decision 0220: a plinth strip under the floors, put
 * in last), as in the statics; and a sheet let into rabbets that stands on edge (the thinner part of a rabbet joint: a back panel). A
 * rabbet is open to one side, and the sheet is laid in from there once the parts around it stand. A part that only
 * touches its edge from above, without a joint down onto it, does not rest on it: the top of a carcass does not wait
 * for its back panel. A sheet in a groove (a dado joint) is no such case: it must be in before the groove is closed.
 * This is not who carries whom in the statics. There a batten screwed under a board that lies on other supports too
 * hangs on that board (decisions 0312, 0315), which is right for the forces and wrong for the bench: the board is laid
 * on the batten, so the batten is there first. The limits are the statics' own (CONTACT_LIMITS): air up to touchMm is
 * rounding, a part may sink explainedMm into the part below, and a joint reaches across up to explainedMm.
 *
 * What is built as one piece: parts glued along their length, face to face (builtAsOne). They go in together.
 *
 * Not judged: a part turned at an angle (its box around it is too generous to say what lies on it).
 */

/** Overlaps in plan below this are rounding noise (as in the statics) */
const MIN_OVERLAP_MM = 0.5
/** Two parts are one piece where they are joined over this share of the shorter one's length (services/static-composite COMPOSITE_COVER) */
const ALONG_COVER = 0.9

type Axis = 'x' | 'y' | 'z'
interface Box { id: string; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
type Model = Pick<Project, 'assemblies'> & Partial<Pick<Project, 'customHardware'>>

const lo = (b: Box, k: Axis): number => (k === 'x' ? b.x0 : k === 'y' ? b.y0 : b.z0)
const hi = (b: Box, k: Axis): number => (k === 'x' ? b.x1 : k === 'y' ? b.y1 : b.z1)
const ext = (b: Box, k: Axis): number => hi(b, k) - lo(b, k)
const shared = (p: Box, q: Box, k: Axis): number => Math.min(hi(p, k), hi(q, k)) - Math.max(lo(p, k), lo(q, k))
/** The axis of a box's largest extent (x before z before y on a tie, as the statics takes it) */
const longest = (b: Box): Axis => (['x', 'z', 'y'] as const).reduce((best, k) => (ext(b, k) > ext(b, best) + 1e-9 ? k : best))

const boxesOf = (project: Model): Map<string, Box> => new Map(activeAssemblies(project).flatMap((a) => a.boards).filter((b: Board) => !turnedOffGrid(b)).map((b): [string, Box] => {
  const w = worldAligned(b)
  return [b.id, { id: b.id, x0: w.position.x, x1: w.position.x + w.width, y0: w.position.y, y1: w.position.y + w.height, z0: w.position.z, z1: w.position.z + w.depth }]
}))

interface Read { hardware: Project['customHardware']; rests: Map<string, Set<string>>; one: string[][] }
const cache = new WeakMap<object, Read>()

function read(project: Model): Read {
  const hit = cache.get(project.assemblies)
  if (hit && hit.hardware === project.customHardware) return hit
  const boards = new Map(activeAssemblies(project).flatMap((a) => a.boards).map((b: Board): [string, Board] => [b.id, b]))
  const boxes = boxesOf(project)
  // the joints that hold, per pair, and whether one of them is glued
  const pairs = new Map<string, { a: string; b: string; glued: boolean }>()
  const joined = new Map<string, Set<string>>()
  for (const { joint } of activeJoints(project)) {
    if (!fastenedJoint(joint) || joint.boardA === joint.boardB) continue
    const [a, b] = joint.boardA < joint.boardB ? [joint.boardA, joint.boardB] : [joint.boardB, joint.boardA]
    const p = pairs.get(`${a}|${b}`) ?? { a, b, glued: false }
    p.glued ||= joint.type === 'glued'
    pairs.set(`${a}|${b}`, p)
    joined.set(a, (joined.get(a) ?? new Set()).add(b))
    joined.set(b, (joined.get(b) ?? new Set()).add(a))
  }

  // a sheet let into rabbets and standing on edge: the thinner part of a rabbet joint whose thickness is not its
  // height. It is laid in from the rabbet's open side afterwards, so what only touches its edge does not rest on it
  const thin = (b: Box): number => Math.min(ext(b, 'x'), ext(b, 'y'), ext(b, 'z'))
  const laidIn = new Set<string>()
  for (const { joint } of activeJoints(project)) {
    if (joint.type !== 'rabbet' || joint.boardA === joint.boardB) continue
    const P = boxes.get(joint.boardA), Q = boxes.get(joint.boardB)
    if (!P || !Q || Math.abs(thin(P) - thin(Q)) < 1e-9) continue
    const sheet = thin(P) < thin(Q) ? P : Q
    if (ext(sheet, 'y') > thin(sheet) + 1e-9) laidIn.add(sheet.id)
  }

  // ── what lies on what, by contact from above or a joint down onto it ──
  const below = new Map<string, Set<string>>(), above = new Map<string, Set<string>>()
  // sorted by their tops, so that only the parts whose top can meet an underside are looked at
  const byTop = [...boxes.values()].sort((p, q) => p.y1 - q.y1)
  for (const upper of boxes.values()) {
    for (const lower of byTop) {
      // the gap between the lower part's top and the upper part's underside: negative where the upper part sinks in
      const gap = upper.y0 - lower.y1
      if (gap > CONTACT_LIMITS.explainedMm) continue
      if (gap < -CONTACT_LIMITS.explainedMm) break
      if (lower === upper || lower.y0 >= upper.y0 || boards.get(lower.id)!.carriesNothing) continue
      if (shared(upper, lower, 'x') <= MIN_OVERLAP_MM || shared(upper, lower, 'z') <= MIN_OVERLAP_MM) continue
      // with contact, or fastened down onto it across what a joint may bridge
      if (gap > CONTACT_LIMITS.touchMm && !joined.get(upper.id)?.has(lower.id)) continue
      // the edge of a sheet laid into rabbets is no bearing, unless the part is fastened down onto it
      if (laidIn.has(lower.id) && !joined.get(upper.id)?.has(lower.id)) continue
      below.set(upper.id, (below.get(upper.id) ?? new Set()).add(lower.id))
      above.set(lower.id, (above.get(lower.id) ?? new Set()).add(upper.id))
    }
  }
  // the part below is there without what lies on it; else it hangs on that, and nothing rests on it
  const there = new Map<string, boolean>()
  const isThere = (id: string): boolean => {
    const known = there.get(id)
    if (known !== undefined) return known
    const b = boards.get(id)!, box = boxes.get(id)!
    // what it lies on is lower than it, so this ends
    const holds = box.y0 <= CONTACT_LIMITS.floorMm || (b.wallFixings ?? []).some(carriesWeight)
      || hasShelfPins(b, project.customHardware) || carriesHardware(b, 'slides', project.customHardware)
      || [...(below.get(id) ?? [])].some(isThere)
      || [...(joined.get(id) ?? [])].some((other) => !above.get(id)?.has(other))
    there.set(id, holds)
    return holds
  }
  const rests = new Map<string, Set<string>>()
  for (const [upper, lowers] of below) {
    const on = [...lowers].filter(isThere)
    if (on.length) rests.set(upper, new Set(on))
  }

  // ── what is built as one piece ──
  const parent = new Map<string, string>()
  const find = (id: string): string => { let r = id; while (parent.get(r) !== r) r = parent.get(r)!; return r }
  for (const { a, b, glued } of pairs.values()) {
    const P = boxes.get(a), Q = boxes.get(b), A = boards.get(a), B = boards.get(b)
    if (!glued || !P || !Q || !A || !B) continue
    // like parts only: of one material and one role, and no appliance (a device glued to the carcass beside it is a
    // device, a worktop glued onto a rail is a worktop)
    if (A.materialId !== B.materialId || A.role !== B.role || A.role === 'appliance') continue
    const along = longest(P)
    if (longest(Q) !== along || shared(P, Q, along) < ALONG_COVER * Math.min(ext(P, along), ext(Q, along))) continue
    const [k, m] = (['x', 'y', 'z'] as const).filter((x) => x !== along)
    const meet = (x: Axis): boolean => Math.abs(shared(P, Q, x)) <= CONTACT_LIMITS.touchMm
    const level = (x: Axis): boolean => Math.abs(lo(P, x) - lo(Q, x)) <= CONTACT_LIMITS.touchMm && Math.abs(hi(P, x) - hi(Q, x)) <= CONTACT_LIMITS.touchMm
    const over = (x: Axis): boolean => shared(P, Q, x) >= ALONG_COVER * Math.min(ext(P, x), ext(Q, x))
    // beside each other, level with each other; or one on the other, over (nearly) all of the narrower one's width
    const faceToFace = (across: Axis, other: Axis): boolean => meet(across) && (across === 'y' ? over(other) : level(other))
    if (!faceToFace(k, m) && !faceToFace(m, k)) continue
    for (const id of [a, b]) if (!parent.has(id)) parent.set(id, id)
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb)
  }
  const groups = new Map<string, string[]>()
  for (const id of [...parent.keys()].sort()) groups.set(find(id), [...(groups.get(find(id)) ?? []), id])
  const out: Read = { hardware: project.customHardware, rests, one: [...groups.keys()].sort().map((k) => groups.get(k)!) }
  cache.set(project.assemblies, out)
  return out
}

/** Per part that rests on another: the parts it rests on (the head of this file). Worked out once per version of the parts. */
export const restingOn = (project: Model): Map<string, Set<string>> => read(project).rests

/**
 * The parts that are built as one piece: of one material and one role, glued along their length, face to face, over
 * (nearly) all of the shorter one — two battens side by side, level with each other, or one on the other. Each group in the order of its ids,
 * the groups by their first. They are sections of the statics (services/static-composite, decision 0305), read here
 * without what the statics needs to compute them as one — one timber, a rating — because an order must not depend on
 * what can be rated (decision 0336): however they are computed, the glue makes them one before or as they go in.
 * Not: parts only screwed or nailed along their length, which the statics computes as one section too. Those are
 * still two parts on the bench — two cabinet sides screwed face to face are two cabinets —, and one may wait for a
 * fastener of the other to be driven.
 */
export const builtAsOne = (project: Model): string[][] => read(project).one

const pieceIndex = new WeakMap<string[][], Map<string, number>>()

/**
 * Whether a joint is made on the bench (decision 0455): its two parts are built as one piece (builtAsOne), so they are
 * glued, pressed and screwed together before the piece goes in. Its fasteners are driven there, with the piece free all
 * round: the reach of the tool is not asked of them where the piece is installed, and the step that installs the piece
 * does not drive them.
 */
export function madeOnBench(project: Model, joint: { boardA: string; boardB: string }): boolean {
  const one = builtAsOne(project)
  let at = pieceIndex.get(one)
  if (!at) {
    at = new Map(one.flatMap((ids, i) => ids.map((id): [string, number] => [id, i])))
    pieceIndex.set(one, at)
  }
  const a = at.get(joint.boardA)
  return a !== undefined && a === at.get(joint.boardB)
}

/**
 * The parts of a plan that are installed after a part resting on them, each once, in the order of the parts: the
 * count a plan is measured by (utils/assemblySteps PlanMeasure.partsAfterTheirLoad). A part in the same step as what
 * rests on it is not after it, and a part in no step is not installed at all (the build state of the step that
 * installs what rests on it says that it is missing).
 */
export function partsAfterTheirLoad(project: Model, steps: readonly AssemblyStep[] | undefined): string[] {
  if (!steps?.length) return []
  const at = new Map<string, number>()
  steps.forEach((s, i) => { for (const id of s.boardIds) if (!at.has(id)) at.set(id, i) })
  const late = new Set<string>()
  for (const [upper, lowers] of restingOn(project)) {
    const u = at.get(upper)
    if (u === undefined) continue
    for (const lower of lowers) if ((at.get(lower) ?? -1) > u) late.add(lower)
  }
  return activeAssemblies(project).flatMap((a) => a.boards.map((b) => b.id)).filter((id) => late.has(id))
}

/**
 * The parts put in at a step (`placed`; missing: every part installed so far) that rest on a part that is not among
 * the parts installed by then (`installed`), each with those parts: they are laid on something that is not there. A
 * part they rest on that is in no step at all counts too.
 */
export function restingOnMissing(project: Model, installed: ReadonlySet<string>, placed?: Iterable<string>): { id: string; on: string[] }[] {
  const out: { id: string; on: string[] }[] = []
  const asked = placed ? new Set(placed) : installed
  for (const [upper, lowers] of restingOn(project)) {
    if (!installed.has(upper) || !asked.has(upper)) continue
    const missing = [...lowers].filter((id) => !installed.has(id)).sort()
    if (missing.length) out.push({ id: upper, on: missing })
  }
  return out.sort((p, q) => (p.id < q.id ? -1 : 1))
}
