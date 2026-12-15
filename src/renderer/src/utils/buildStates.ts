import type { Board, Compensation, Project } from '../types/furniture'
import { boardWeightKg, takesPayload, type StaticSimulation } from '../services/static-sim'
import type { StaticStatus } from '../services/static-calc'
import { getMaterialById } from '../data/materials'
import { staticInputs } from './activeParts'
import { builtStatics, finishedStatics, needsSupport, standingNeeds, stepIndexOf, type AssemblyPlan } from './assemblySteps'
import { madeOnBench } from './restingOn'
import { worldAligned } from './projection'
import type { TipDirection } from './stability'

/*
 * Checks per build state (R07, decision 0093): for every assembly step, the parts installed up to that step and the joints
 * between them, computed with the statics that computes the finished piece (services/static-sim simulateStatics) on that
 * subset. Does what stands so far stand on its own — no part without support that the finished piece carries, no load
 * path that only the finished piece closes, no partial piece that tips — and does it need a temporary support? Every
 * state is computed empty (no payload, nothing placed), as it is while it is built; a part's wall fixings are made in the
 * step that installs it. Also per step: a check list (what must be right, how to check it, which later step depends on
 * it) and whether two people are needed.
 */

/** A part this heavy or heavier needs two people: the reference mass of ISO 11228-1 for lifting by one person, 25 kg */
export const TWO_PERSON_KG = 25
/** A part this long or longer needs two people to carry and place it, whatever it weighs (an assumption), mm */
export const TWO_PERSON_LENGTH_MM = 2000

export interface BuildState {
  /** The step (index into the plan's steps) */
  step: number
  /** The parts installed up to and with this step */
  installed: string[]
  /**
   * Installed parts that have no support now but are carried in the finished piece: they need a temporary support
   * until `until` (the first later step after which they are carried; missing: not computed, or never before the end)
   */
  needSupport: { id: string; now: StaticStatus; final: StaticStatus; until?: number }[]
  /** Installed parts whose load does not reach the floor now, although it does in the finished piece */
  pathBroken: string[]
  /** Pieces standing so far that tip on their own (their centre of gravity beyond an edge), with the directions */
  tips: { ids: string[]; dirs: TipDirection[] }[]
  /** Pieces standing so far that only a wall fixing of unknown capacity keeps from tipping */
  held: string[][]
  /** Installed parts the check cannot rate now (material or values missing) */
  notChecked: string[]
  /**
   * Installed parts things are put on (a shelf, a worktop: a lying part its role gives the payload, or one with a payload or
   * placed loads of its own) that are not carried yet as in the finished piece: without support, its load path broken, or
   * resting on other parts than there (a worktop on its end posts before the middle post is in). Do not load them before
   * step `until` + 1 (the first later step after which they are; missing: not before the end). Decision 0167
   */
  noLoadYet: { id: string; until?: number }[]
  /**
   * The parts put in at this step that rest on a part not installed yet — they lie or stand on it from above, or are
   * fastened down onto it (utils/restingOn, decision 0339) —, each with those parts and the step that installs the last
   * of them (`until`; missing: not computed, or one of them is in no step). The statics may find such a part carried
   * without them (a board on its rails, before the batten under its middle); what stands so is not the piece as
   * planned, so the step does not read "stands on its own", and says what is missing. Said at the step that lays the
   * part, not again at every step until the missing part comes
   */
  restsOnMissing: { id: string; on: string[]; until?: number }[]
  /** Something needs a temporary support or a prop at this step, or a part of it was laid on a part that is not there
   *  yet (restsOnMissing): what stands does not stand on its own as planned */
  temporarySupport: boolean
}

/** The finished piece as the build states compare with it: every part that counts, empty; the same run the suggested
 *  order reads its support graph from (utils/assemblySteps finishedStatics) */
export function finishedState(project: Project): StaticSimulation {
  return finishedStatics(project)
}

/** The parts installed up to step `index` (those of the counted assemblies only, decision 0004) */
export function installedUpTo(project: Project, index: number): Set<string> {
  const at = stepIndexOf(project.assemblySteps)
  const counted = new Set(staticInputs(project).boards.map((b) => b.id))
  return new Set([...at].filter(([id, i]) => i <= index && counted.has(id)).map(([id]) => id))
}

/** The build state after step `index`, against the finished piece (finishedState; computed when not given). */
export function buildState(project: Project, index: number, finished: StaticSimulation = finishedState(project)): BuildState {
  const ids = installedUpTo(project, index)
  const now = builtStatics(project, ids)
  const installed = [...ids].sort()
  // what needs a temporary support: one reading, which the suggested order measures its variants by (decision 0337)
  const placed = (project.assemblySteps?.[index]?.boardIds ?? []).filter((id) => ids.has(id))
  const needs = standingNeeds(now, finished, installed, { project, placed })
  const { needSupport, pathBroken, tips, restsOnMissing } = needs
  const held = now.stability.pieces.filter((p) => p.alone === 'held').map((p) => p.ids)
  const notChecked = installed.filter((id) => now.results.get(id)?.status === 'notChecked')
  const noLoadYet = installed.filter((id) => takesLoad(project, id) && !carriedAsFinished(now, finished, id)).map((id) => ({ id }))
  return { step: index, installed, needSupport, pathBroken, tips, held, notChecked, noLoadYet, restsOnMissing, temporarySupport: needsSupport(needs) }
}

/** A part things are put on: lying with a role that holds things (services/static-sim takesPayload), or with a payload or placed loads of its own */
function takesLoad(project: Project, id: string): boolean {
  const b = project.assemblies.flatMap((a) => a.boards).find((x) => x.id === id)
  if (!b) return false
  if (typeof b.loadKg === 'number') return b.loadKg > 0 || (b.loads?.length ?? 0) > 0
  const w = worldAligned(b)
  return (b.loads?.length ?? 0) > 0 || (w.height < Math.min(w.width, w.depth) && takesPayload(b, getMaterialById(b.materialId, project.customMaterials)))
}

/** Carried now as in the finished piece: a support, its load reaching the floor, on the same parts (BoardStatic.carriedBy) */
function carriedAsFinished(now: StaticSimulation, finished: StaticSimulation, id: string): boolean {
  const n = now.results.get(id), f = finished.results.get(id)
  if (!n || !f || n.status === 'unsupported' || n.loadPath) return false
  const on = (r: typeof n): string => [...new Set((r.carriedBy ?? []).map((c) => (c.wall ? '@wall' : c.to ?? '@floor')))].sort().join('|')
  return on(n) === on(f)
}

/** Every step's build state, with how long each temporary support is needed (the first later step that carries the part). */
export function buildStates(project: Project): BuildState[] {
  const finished = finishedState(project)
  const states = (project.assemblySteps ?? []).map((_, i) => buildState(project, i, finished))
  const at = stepIndexOf(project.assemblySteps)
  for (const s of states) {
    for (const n of s.needSupport) {
      const later = states.find((x) => x.step > s.step && !x.needSupport.some((y) => y.id === n.id))
      if (later) n.until = later.step
    }
    for (const n of s.noLoadYet) {
      const later = states.find((x) => x.step > s.step && !x.noLoadYet.some((y) => y.id === n.id))
      if (later) n.until = later.step
    }
    // what a part was laid on too early comes with the step that installs the last of it
    for (const r of s.restsOnMissing) {
      const last = Math.max(...r.on.map((id) => at.get(id) ?? Infinity))
      if (Number.isFinite(last)) r.until = last
    }
  }
  return states
}

// ── The check list of a step ────────────────────────────────────────────────────

/**
 * One thing to check at a step (StepChecks.items); the words are the window's (montage.check.*):
 *  joints   the joints made here: every fastener in, the joint closed (no gap)
 *  glue     glued joints made here: they cannot be undone; fit dry first
 *  plumb    standing parts installed here: plumb, with a spirit level on two faces
 *  level    lying parts installed here: level along and across
 *  square   a frame closed here: its two diagonals equal (the diagonal of its front, mm)
 *  wall     wall fixings made here: pieces, and whether a capacity is entered; the wall and its plugs are checked on site
 *  support  a temporary support or a prop is needed (BuildState), until a later step
 *  noLoad   parts things are put on that are not carried yet as in the finished piece: do not load them before a later step
 *  later    later steps fasten to parts installed here: what they depend on
 *  earlier  what must hold before: the earlier steps whose parts are joined in this step (decision 0212)
 *  placed   parts of this step that are only placed here: every joint of theirs is made in a later step (`at`: the first)
 *  propFree parts that needed a temporary support or a prop after the step before and no longer do: it can go now
 *  brittle  parts of stone or glass set here (their material's category) — in a bed or glued in this step, or too
 *           heavy for one person (TWO_PERSON_KG; an unknown weight counts): a slab set down is not lifted off again
 *           without risking a break (decision 0215). A light pane or shelf that is only laid in is not named
 *  toMeasure parts made to measure after a site survey (Board.origin 'survey'): their size in the model is the planned
 *           one, they are cut after measuring on site, and a cut cannot be undone
 *  play     parts of this step that can still be shifted: every joint of theirs made here only presses (laid in loose,
 *           an elastic bed)
 *  adjust   parts of this step that take up a tolerance (Board.compensation, decision 0153): set here
 */
export type CheckItem =
  | { kind: 'joints'; joints: number; fasteners: number }
  | { kind: 'glue'; joints: number }
  | { kind: 'plumb'; ids: string[] }
  | { kind: 'level'; ids: string[] }
  | { kind: 'square'; widthMm: number; heightMm: number; diagonalMm: number }
  | { kind: 'wall'; pieces: number; unknownCapacity: number }
  | { kind: 'support'; ids: string[]; until?: number; tips: boolean }
  | { kind: 'noLoad'; ids: string[]; until?: number }
  | { kind: 'later'; steps: number[] }
  | { kind: 'earlier'; steps: number[] }
  | { kind: 'placed'; ids: string[]; at: number }
  | { kind: 'propFree'; ids: string[] }
  | { kind: 'brittle'; ids: string[] }
  | { kind: 'toMeasure'; ids: string[] }
  | { kind: 'play'; ids: string[] }
  | { kind: 'adjust'; parts: { id: string; compensation: Compensation }[] }

export interface StepChecks {
  items: CheckItem[]
  /** Two people are needed: for the heaviest part (TWO_PERSON_KG) or the longest (TWO_PERSON_LENGTH_MM) */
  twoPeople?: { reason: 'weight'; id: string; kg: number } | { reason: 'size'; id: string; mm: number }
  /** The heaviest part of the step, kg (parts of unknown weight left out) */
  heaviestKg: number
  /** Parts of the step whose weight is not known (their material or its density missing): two people not decided by weight */
  weightUnknown: string[]
}

/** The material categories of a slab that breaks rather than bends: set once (decision 0215) */
const BRITTLE: ReadonlySet<string> = new Set(['stone', 'glass'])

/** The parts a build state asks a temporary support or a prop for: without support, their load path open, or in a piece that tips */
export const proppedIds = (s: BuildState): string[] => [...new Set([...s.needSupport.map((n) => n.id), ...s.pathBroken, ...s.tips.flatMap((t) => t.ids)])].sort()

/**
 * The check list and the crew of step `index` of `plan` (utils/assemblySteps planAssembly). `state`: its build state, if
 * computed; `before`: the build state of the step before it, if computed — then the list says which temporary supports
 * can go after this step.
 */
export function stepChecks(project: Project, plan: AssemblyPlan, index: number, state?: BuildState, before?: BuildState): StepChecks {
  const step = plan.steps[index]
  const items: CheckItem[] = []
  if (!step) return { items, heaviestKg: 0, weightUnknown: [] }
  const boards = step.boards.map((p) => p.board)
  const fasteners = step.joints.reduce((s, j) => s + j.fasteners.reduce((n, f) => n + Math.max(0, f.quantity), 0), 0)
  if (step.joints.length) items.push({ kind: 'joints', joints: step.joints.length, fasteners })
  // a piece glued on the bench was glued before this step (decision 0455): it goes in finished, and comes out again
  const glued = step.joints.filter((j) => j.type === 'glued' && !madeOnBench(project, j)).length
  if (glued) items.push({ kind: 'glue', joints: glued })
  // more that cannot be undone (decision 0215): a slab of stone or glass set here, a part cut to measure on site
  // set, not just laid: in a bed or glued in this step, or too heavy for one person to lift off again (unknown weight counts)
  const brittle = boards.filter((b) => {
    const material = getMaterialById(b.materialId, project.customMaterials)
    if (!BRITTLE.has(material?.category ?? '')) return false
    const bedded = step.joints.some((j) => (j.boardA === b.id || j.boardB === b.id) && (j.type === 'bed' || j.type === 'glued'))
    const weighed = typeof b.weightKg === 'number' || (!!material && material.density > 0)
    return bedded || !weighed || boardWeightKg(b, material) >= TWO_PERSON_KG
  }).map((b) => b.id)
  if (brittle.length) items.push({ kind: 'brittle', ids: brittle })
  const toMeasure = boards.filter((b) => b.origin === 'survey').map((b) => b.id)
  if (toMeasure.length) items.push({ kind: 'toMeasure', ids: toMeasure })
  const aligned = boards.map((b) => ({ b, w: worldAligned(b) }))
  const standing = aligned.filter(({ w }) => w.height >= Math.max(w.width, w.depth)).map(({ b }) => b.id)
  const lying = aligned.filter(({ w }) => w.height < Math.min(w.width, w.depth)).map(({ b }) => b.id)
  if (standing.length) items.push({ kind: 'plumb', ids: standing })
  if (lying.length) items.push({ kind: 'level', ids: lying })
  // a frame closed in this step: standing parts joined here to a lying one, or two standing ones joined across
  const all = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  const framed = new Set(step.joints.flatMap((j) => [j.boardA, j.boardB]))
  const frame = [...framed].map((id) => all.get(id)).filter((b): b is Board => !!b).map(worldAligned)
  const stands = frame.filter((w) => w.height >= Math.max(w.width, w.depth)).length
  if (frame.length >= 3 && stands >= 2) {
    const x0 = Math.min(...frame.map((w) => w.position.x)), x1 = Math.max(...frame.map((w) => w.position.x + w.width))
    const y0 = Math.min(...frame.map((w) => w.position.y)), y1 = Math.max(...frame.map((w) => w.position.y + w.height))
    const width = x1 - x0, height = y1 - y0
    items.push({ kind: 'square', widthMm: Math.round(width), heightMm: Math.round(height), diagonalMm: Math.round(Math.hypot(width, height)) })
  }
  const fixings = boards.flatMap((b) => b.wallFixings ?? [])
  if (fixings.length) items.push({ kind: 'wall', pieces: fixings.reduce((s, f) => s + f.quantity, 0), unknownCapacity: fixings.filter((f) => f.capacityKg === undefined).reduce((s, f) => s + f.quantity, 0) })
  // where there is play: parts whose joints made here only press, and parts that take up a tolerance
  const play = boards.filter((b) => {
    const made = step.joints.filter((j) => j.boardA === b.id || j.boardB === b.id)
    return made.length > 0 && made.every((j) => j.type === 'loose' || j.type === 'bed')
  }).map((b) => b.id)
  if (play.length) items.push({ kind: 'play', ids: play })
  const adjust = boards.flatMap((b) => (b.compensation ? [{ id: b.id, compensation: b.compensation }] : []))
  if (adjust.length) items.push({ kind: 'adjust', parts: adjust })
  // (a part laid on a part that is not there yet is no case for a prop: the state's own line says what is missing)
  if (state?.temporarySupport && proppedIds(state).length) {
    const ids = proppedIds(state)
    const until = state.needSupport.reduce<number | undefined>((u, n) => (n.until === undefined ? u : Math.max(u ?? 0, n.until)), undefined)
    items.push({ kind: 'support', ids, ...(until !== undefined ? { until } : {}), tips: state.tips.length > 0 })
  }
  // load-bearing only once carried as in the finished piece: do not load before (decision 0167)
  if (state?.noLoadYet.length) {
    const until = state.noLoadYet.reduce<number | undefined>((u, n) => (n.until === undefined ? u : Math.max(u ?? 0, n.until)), undefined)
    items.push({ kind: 'noLoad', ids: state.noLoadYet.map((n) => n.id), ...(until !== undefined ? { until } : {}) })
  }
  // later steps whose joints fasten to a part installed here
  const here = new Set(boards.map((b) => b.id))
  const later = plan.steps.filter((s) => s.index > index && s.joints.some((j) => here.has(j.boardA) || here.has(j.boardB))).map((s) => s.index)
  if (later.length) items.push({ kind: 'later', steps: later })
  // what must hold before (decision 0212): the earlier steps whose parts are joined in this step
  const at = stepIndexOf(project.assemblySteps)
  const earlier = [...new Set(step.joints.flatMap((j) => [at.get(j.boardA), at.get(j.boardB)]).filter((i): i is number => i !== undefined && i < index))].sort((a, b) => a - b)
  if (earlier.length) items.push({ kind: 'earlier', steps: earlier })
  // parts only placed here: they have joints, and every one of them is made in a later step
  const madeAt = new Map<string, number[]>()
  for (const s of plan.steps) for (const j of s.joints) for (const id of [j.boardA, j.boardB]) if (here.has(id)) madeAt.set(id, [...(madeAt.get(id) ?? []), s.index])
  const placed = boards.filter((b) => madeAt.has(b.id) && madeAt.get(b.id)!.every((i) => i > index)).map((b) => b.id)
  if (placed.length) items.push({ kind: 'placed', ids: placed, at: Math.min(...placed.flatMap((id) => madeAt.get(id)!)) })
  // a temporary support that can go: needed after the step before, no longer after this one
  if (state && before) {
    const now = new Set(proppedIds(state))
    const free = proppedIds(before).filter((id) => !now.has(id))
    if (free.length) items.push({ kind: 'propFree', ids: free })
  }

  // two people: the heaviest part by weight, else the longest by size
  let heaviest: { id: string; kg: number } | null = null
  const weightUnknown: string[] = []
  for (const b of boards) {
    const material = getMaterialById(b.materialId, project.customMaterials)
    const known = typeof b.weightKg === 'number' || (!!material && material.density > 0)
    if (!known) { weightUnknown.push(b.id); continue }
    const kg = boardWeightKg(b, material)
    if (!heaviest || kg > heaviest.kg) heaviest = { id: b.id, kg }
  }
  const longest = aligned.reduce<{ id: string; mm: number } | null>((best, { b, w }) => {
    const mm = Math.max(w.width, w.height, w.depth)
    return !best || mm > best.mm ? { id: b.id, mm } : best
  }, null)
  const twoPeople: StepChecks['twoPeople'] = heaviest && heaviest.kg >= TWO_PERSON_KG ? { reason: 'weight', id: heaviest.id, kg: Math.round(heaviest.kg * 10) / 10 }
    : longest && longest.mm >= TWO_PERSON_LENGTH_MM ? { reason: 'size', id: longest.id, mm: Math.round(longest.mm) } : undefined
  return { items, ...(twoPeople ? { twoPeople } : {}), heaviestKg: Math.round((heaviest?.kg ?? 0) * 10) / 10, weightUnknown }
}
