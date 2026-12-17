import type { Project } from '../types/furniture'
import { partsAtStep, type AssemblyPlan } from './assemblySteps'
import { insertionOf, wayDirection, wayIn, type InsertWay, type PartInsertion } from './insertionWays'
import { builtAsOne } from './restingOn'
import type { Point } from './stepCallouts'
import { stepPieces } from './stepPieces'
import type { PartWay, StepArrow } from './stepWays'

/*
 * The motion of the shown step's parts in the step view (components/views3d/StepMotion3D.tsx, decision 0351): when a
 * step is shown after an earlier one, its parts start a little way out along the way they come in by and move into
 * place, one after the other. What moves, from where, in which order and for how long: the rules, without a window.
 *
 * Only a way the insertion check found is ever shown (utils/insertionPaths, decision 0141): a part moves along its free
 * way — the one the instruction names and the arrow shows — and a part without a free way, or with a way that is not
 * known, does not move at all: it fades in where it stands. While the check's result has not arrived the view plays
 * nothing (components/views3d/StepPicture3D). The check asks a straight way only, so the motion is a straight line:
 * turning and tilting are not checked and are not shown.
 *
 * A piece built on the bench is put together first, out on its way where it then comes in from (benchBuild, decision
 * 0464): its parts come onto each other one by one, then its screws are driven (utils/stepFixings), then it goes in.
 */

/** How long one part moves, ms */
export const MOVE_MS = 900
/** How long after the part before it a part starts, ms — less where the step has many parts (MOTION_CAP_MS) */
export const STAGGER_MS = 220
/** The whole motion of a step ends within this, however many parts it has, ms */
export const MOTION_CAP_MS = 2500

/** How a part of the shown step appears: from `from` (its start, as a displacement from its place in mm) into its
 *  place, or — `from` null — in its place, fading in: it has no way the check found */
export interface MotionPart {
  id: string
  from: Point | null
  /** When it starts, ms after the motion's start */
  delay: number
  /** Built on the bench: how it comes onto its piece before the piece goes in */
  build?: BuildPart
}

/** How a part comes onto its piece on the bench: from `from` (a displacement from its place in the piece, mm), fading
 *  in; `from` null: it only fades in (the first part of a piece, and one no straight way leads onto it for) */
export interface BuildPart { from: Point | null; delay: number }

export interface BenchBuild {
  parts: Map<string, BuildPart>
  /** When the last part is on its piece, ms after the start: at most BUILD_CAP_MS */
  total: number
}

export interface StepMotion {
  parts: MotionPart[]
  /** When the last part is in place, ms after the start: at most MOTION_CAP_MS after the wait */
  total: number
}

/**
 * The order in which the parts of a step go in, as the insertion check gives it: a part whose way passes another part
 * of its own step must be in before that part (PartInsertion.ways[way].sameStep), so it comes first; where the check
 * says nothing, the step's own order holds. Two parts in each other's way keep the step's order (no order puts that
 * right; the step panel says it).
 */
export function orderInStep(ids: readonly string[], insertion: readonly PartInsertion[] | null, ways: ReadonlyMap<string, PartWay> | null): string[] {
  if (!insertion || !ways) return [...ids]
  const own = new Set(ids)
  const checkOf = new Map(insertion.filter((p) => own.has(p.id)).map((p) => [p.id, p]))
  // waits.get(b): the parts that go in before b
  const waits = new Map<string, Set<string>>()
  for (const id of ids) {
    const way = ways.get(id)
    const check = checkOf.get(id)
    if (!check || way?.kind !== 'free') continue
    for (const later of check.ways[way.way as InsertWay].sameStep) {
      if (!own.has(later) || later === id) continue
      waits.set(later, (waits.get(later) ?? new Set()).add(id))
    }
  }
  const out: string[] = []
  const left = [...ids]
  const done = new Set<string>()
  while (left.length) {
    // the first part in the step's order that waits for none still to come; in a ring, the first of what is left
    let k = left.findIndex((id) => [...(waits.get(id) ?? [])].every((b) => done.has(b)))
    if (k < 0) k = 0
    const [id] = left.splice(k, 1)
    done.add(id)
    out.push(id)
  }
  return out
}

/** How long one part takes to come onto its piece on the bench, ms */
export const BUILD_MS = 500
/** How long after the part before it the next one comes, ms — less where the step has many (BUILD_CAP_MS) */
export const BUILD_STAGGER_MS = 350
/** The pieces of a step are put together within this, however many parts they have, ms */
export const BUILD_CAP_MS = 3500
/** How far out of its place in the piece a part starts, mm */
export const BUILD_SLIDE_MM = 150

/**
 * How the pieces of a step built on the bench are put together (decision 0464): their parts in the order of the step,
 * parts glued before as one, each from the side the insertion check finds free past the parts of the piece that are
 * there already. At a step that only glues pieces for later ones (PlannedStep.glued, decision 0466) batten by batten.
 * Null for a step that is not built on the bench, or whose parts are not joined to each other.
 */
export function benchBuild(project: Pick<Project, 'assemblies'>, plan: AssemblyPlan, index: number): BenchBuild | null {
  const step = plan.steps[index]
  if (!step?.step.bench) return null
  const boards = new Map(partsAtStep(step).map((p) => [p.board.id, p.board]))
  const ahead = step.glued.map((piece) => piece.map((p) => p.board.id))
  const glued = ahead.length ? [] : builtAsOne(project).map((ids) => ids.filter((id) => boards.has(id))).filter((ids) => ids.length > 1)
  const gluedOf = new Map(glued.flatMap((ids) => ids.map((id) => [id, { ids, bench: false }])))
  const froms: [string[], Point | null][] = []
  const pieces = stepPieces(project, plan)
  const made = ahead.length ? ahead : [...new Set([...boards.keys()].flatMap((id) => pieces.get(id) ?? []))].map((p) => p.ids)
  for (const piece of made) {
    const groups = [...new Map(piece.map((id) => { const ids = gluedOf.get(id)?.ids ?? [id]; return [ids[0], ids] })).values()]
    const found = new Map(insertionOf(groups.flatMap((ids, k) => ids.map((id) => ({ board: boards.get(id)!, step: k }))), gluedOf).map((p) => [p.id, p]))
    groups.forEach((ids, k) => {
      const way = k > 0 ? wayIn(found.get(ids[0])!) : undefined
      if (!way) { froms.push([ids, null]); return }
      const { axis, sign } = wayDirection(way)
      froms.push([ids, [axis === 'x' ? sign * BUILD_SLIDE_MM : 0, axis === 'y' ? sign * BUILD_SLIDE_MM : 0, axis === 'z' ? sign * BUILD_SLIDE_MM : 0]])
    })
  }
  if (froms.length === 0) return null
  const stagger = froms.length > 1 ? Math.min(BUILD_STAGGER_MS, (BUILD_CAP_MS - BUILD_MS) / (froms.length - 1)) : 0
  return {
    parts: new Map(froms.flatMap(([ids, from], i) => ids.map((id): [string, BuildPart] => [id, { from, delay: i * stagger }]))),
    total: BUILD_MS + (froms.length - 1) * stagger
  }
}

/** How far a part is seen (0 to 1) and how far out of its place in the piece it is at `elapsed` ms after the start */
export function buildOffset(part: BuildPart, elapsed: number): { seen: number; out: Point } {
  const seen = Math.min(1, Math.max(0, (elapsed - part.delay) / BUILD_MS))
  const left = (1 - seen) ** 3
  return { seen, out: part.from && left > 0 ? [part.from[0] * left, part.from[1] * left, part.from[2] * left] : [0, 0, 0] }
}

/**
 * The motion of a step: its parts in `order`, each starting where its arrow starts — the arrow of its free way
 * (utils/stepWays stepArrows, the print's arrow: the part's face travels from the arrow's tail to its tip) — and
 * staggered so the whole ends within MOTION_CAP_MS. A part no free arrow stands for does not move. The parts of one
 * piece (`pieces`, utils/stepPieces: glued before, or put together on the bench; decisions 0455, 0457) go in as one, at
 * the turn of the first of them, along the way of the first of them that has one. `wait`: how long what moves stands out
 * at its start before it goes in, ms — while it is put together (`build`, benchBuild) and its fixings are driven on the
 * bench; a part that fades in does so at once.
 */
export function stepMotion(order: readonly string[], arrows: readonly StepArrow[], pieces: readonly (readonly string[])[] = [], wait = 0, build: BenchBuild | null = null): StepMotion {
  const from = new Map<string, Point>()
  for (const a of arrows) {
    if (!a.known) continue
    for (const id of a.ids) from.set(id, [a.from[0] - a.to[0], a.from[1] - a.to[1], a.from[2] - a.to[2]])
  }
  const pieceOf = new Map<string, readonly string[]>()
  for (const p of pieces) for (const id of p) pieceOf.set(id, p)
  const seen = new Set<string>()
  const groups: string[][] = []
  for (const id of order) {
    if (seen.has(id)) continue
    const piece = pieceOf.get(id)
    const ids = piece ? order.filter((x) => piece.includes(x)) : [id]
    for (const x of ids) seen.add(x)
    groups.push(ids)
  }
  const n = groups.length
  const stagger = n > 1 ? Math.min(STAGGER_MS, (MOTION_CAP_MS - MOVE_MS) / (n - 1)) : 0
  const parts = groups.flatMap((ids, i) => {
    const way = ids.map((id) => from.get(id)).find((p) => p !== undefined) ?? null
    return ids.map((id): MotionPart => {
      const built = build?.parts.get(id)
      return { id, from: way, delay: (way ? wait : 0) + i * stagger, ...(built ? { build: built } : {}) }
    })
  })
  return { parts, total: n ? wait + MOVE_MS + (n - 1) * stagger : 0 }
}

/**
 * How far a part is on its way at `elapsed` ms after the motion's start: 0 at its start (and while it waits), 1 in its
 * place. Eased out: it comes in fast and settles.
 */
export function motionProgress(delay: number, elapsed: number): number {
  const t = Math.min(1, Math.max(0, (elapsed - delay) / MOVE_MS))
  return 1 - (1 - t) ** 3
}

/**
 * Whether a change of the shown step starts the motion: forward only, from a step that was shown before. Entering the
 * workspace, stepping back and showing the same step again start none (a replay is asked for by itself).
 */
export const startsMotion = (before: number | null, now: number): boolean => before !== null && before >= 0 && now > before
