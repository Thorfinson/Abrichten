import type { InsertWay, PartInsertion } from './insertionWays'
import type { Point } from './stepCallouts'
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

/**
 * The motion of a step: its parts in `order`, each starting where its arrow starts — the arrow of its free way
 * (utils/stepWays stepArrows, the print's arrow: the part's face travels from the arrow's tail to its tip) — and
 * staggered so the whole ends within MOTION_CAP_MS. A part no free arrow stands for does not move. The parts of one
 * piece (`pieces`, utils/stepPieces: glued before, or put together on the bench; decisions 0455, 0457) go in as one, at
 * the turn of the first of them, along the way of the first of them that has one. `wait`: how long what moves stands out
 * at its start before it goes in, ms — while its fixings are driven on the bench; a part that fades in does so at once.
 */
export function stepMotion(order: readonly string[], arrows: readonly StepArrow[], pieces: readonly (readonly string[])[] = [], wait = 0): StepMotion {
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
    return ids.map((id) => ({ id, from: way, delay: (way ? wait : 0) + i * stagger }))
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
