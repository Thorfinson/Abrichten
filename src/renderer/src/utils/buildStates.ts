import type { Board, Compensation, Joint, Project } from '../types/furniture'
import { CONTACT_LIMITS, boardWeightKg, carriesWeight, takesPayload, turnedOffGrid, weightIsKnown, type StaticSimulation } from '../services/static-sim'
import type { StaticStatus } from '../services/static-calc'
import { carriesHardware, hasShelfPins } from '../data/hardware'
import { getMaterialById } from '../data/materials'
import { staticInputs } from './activeParts'
import { board3DAABB } from './collision'
import { builtStatics, finishedStatics, needsSupport, standingNeeds, stepIndexOf, type AssemblyPlan } from './assemblySteps'
import { worldAligned } from './projection'
import { madeOnBench } from './restingOn'
import { framesClosedAt } from './stepFrames'
import { stepPieces } from './stepPieces'
import { TEXT_LANGS, textsOf } from './texts'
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
/** A part shorter than this is not checked with a spirit level: a block or a pad is as level as what it lies on, mm */
export const SPIRIT_LEVEL_MIN_MM = 200
/** A sheet thinner than this bends to what it lies on or is fixed to: it is not checked with a spirit level either, mm */
export const STIFF_SHEET_MM = 10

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
   * a part that carries it there not installed yet (a worktop on its end posts before the middle post is in). A part
   * that is there and only takes no share yet, because nothing presses on it, is no reason to wait (decision 0472). Do
   * not load them before step `until` + 1 (the first later step after which they are; missing: not before the end).
   * Decision 0167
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
  const noLoadYet = installed.filter((id) => takesLoad(project, id) && !carriedAsFinished(now, finished, id, ids)).map((id) => ({ id }))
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

/** Carried now as in the finished piece: a support, its load reaching the floor, and every part that carries it there
 *  (BoardStatic.carriedBy) among those `installed` */
function carriedAsFinished(now: StaticSimulation, finished: StaticSimulation, id: string, installed: ReadonlySet<string>): boolean {
  const n = now.results.get(id), f = finished.results.get(id)
  if (!n || !f || n.status === 'unsupported' || n.loadPath) return false
  return (f.carriedBy ?? []).every((c) => c.wall || !c.to || installed.has(c.to))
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
 *  joints   the joints made here: every fastener in, the joint closed (no gap) — `open` of them are not to be closed:
 *           laid in loose, in a bed, or drawn with a gap; `screwless` are planned as screwed with no screw named
 *  glue     glued joints made here, also those of a piece glued here for a later step: they cannot be undone; fit dry first
 *  plumb    standing parts installed here: plumb, with a spirit level on two faces
 *  level    lying parts installed here: level along and across. Neither for a part turned at an angle, a short one
 *           (SPIRIT_LEVEL_MIN_MM) and a thin sheet (STIFF_SHEET_MM)
 *  square   a frame closed here, one item per frame (utils/stepFrames): its parts, the opening between them, and its two
 *           diagonals equal, mm
 *  wall     wall fixings made here: pieces, and whether a capacity is entered; the wall and its plugs are checked on site
 *  support  a temporary support or a prop is needed (BuildState), until a later step
 *  noLoad   parts things are put on whose supports in the finished piece are not all there: do not load them before a later step
 *  later    later steps fasten to parts installed here: what they depend on
 *  earlier  what must hold before: the earlier steps whose parts are joined in this step (decision 0212)
 *  placed   parts of this step that are only placed here: every joint of theirs is made in a later step (`at`: the first),
 *           and nothing of their own holds them (runners, shelf pins, a wall fixing)
 *  propFree parts that needed a temporary support or a prop after the step before and no longer do: it can go now
 *  brittle  what is of stone, ceramic or glass (the material's category) and set down here: a slab, or an appliance as a
 *           whole (a sink, a hob; not one whose main plate is of something else, an oven with a pane) — in a bed or glued
 *           in this step, or too heavy for one person (TWO_PERSON_KG; an unknown weight counts): set down, it is not
 *           lifted off again without risking a break (decision 0215). A light pane or shelf that is only laid in is not
 *           named, nor a standing one: glued it is said as glue
 *  toMeasure parts made to measure after a site survey (Board.origin 'survey'): their size in the model is the planned
 *           one, they are cut after measuring on site, and a cut cannot be undone
 *  play     parts of this step that can still be shifted: every joint of theirs made here only presses (laid in loose,
 *           an elastic bed); not what is named as brittle
 *  adjust   parts of this step that take up a tolerance (Board.compensation, decision 0153): set here
 * What goes in as one (utils/stepPieces) is one here too: the joints within it do not tell whether it is placed, loose or
 * heavy, and the plates of one part to order are named by its main plate (decision 0472).
 */
export type CheckItem =
  | { kind: 'joints'; joints: number; fasteners: number; open?: number; screwless?: number }
  | { kind: 'glue'; joints: number }
  | { kind: 'plumb'; ids: string[] }
  | { kind: 'level'; ids: string[] }
  | { kind: 'square'; ids: string[]; widthMm: number; heightMm: number; diagonalMm: number }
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
  /** Two people are needed: for the heaviest that goes in (TWO_PERSON_KG) or the longest (TWO_PERSON_LENGTH_MM), else
   *  because the step's own text says so. `ids`: the parts of it, where several go in as one (else `id` alone) */
  twoPeople?: { reason: 'weight'; id: string; ids?: string[]; kg: number } | { reason: 'size'; id: string; ids?: string[]; mm: number } | { reason: 'note' }
  /** The heaviest that goes in at once, kg: a part, or parts that go in as one (parts of unknown weight left out) */
  heaviestKg: number
  /** Parts of the step whose weight is not known (services/static-sim weightIsKnown: their material or its density missing, or
   *  thick metal that may be solid or hollow): two people not decided by weight */
  weightUnknown: string[]
}

/** The material categories of what breaks rather than bends: set once (decision 0215). Ceramic is entered as stone */
const BRITTLE: ReadonlySet<string> = new Set(['stone', 'glass'])

/** The parts the two people of a step are needed for; none where only its text asks for them */
export const crewParts = (c: Pick<StepChecks, 'twoPeople'>): string[] => (!c.twoPeople || c.twoPeople.reason === 'note' ? [] : c.twoPeople.ids ?? [c.twoPeople.id])

/** "Two people", as a person writes it in a step's text, in both languages; not where it says that they are not needed */
const TWO_PEOPLE = /\b(?:zwei|2) (?:Personen|Leuten?|Mann)\b|\bzu zweit\b|\b(?:two|2) (?:people|persons)\b/gi
/** Right before it, what takes it back: a "not" that belongs to the two people — with no more between them than a word that
 *  belongs there too, and no comma ("Nicht allein, zu zweit einsetzen" asks for two) —, or "one or" */
const NOT_BEFORE = /(?:^|[^\p{L}])(?:(?<!(?:nicht|nie|niemals|not|never)\s+)(?:keine?|nicht|ohne|no|not|without)(?:\s+(?:unbedingt|zwingend|extra|mehr|need|needs|require|requires|necessarily))?|(?:allein|alleine|eine?r?|eine Person|1|alone|one|one person)\s+(?:oder|bis|or|to))\s+$/iu
/** Right after it: "are not needed", with the verb that belongs to the two people and no comma ("Zwei Personen heben an,
 *  Zwingen sind nicht nötig" asks for two), or "or alone" */
const NOT_AFTER = /^(?:\s+[^\s.,;:!?]+)?\s+(?:(?:sind|ist|wären|wäre|are|is)(?:\s+(?:hier|dafür|dazu|dabei|also|here))?\s+(?:nicht|not)\s+(?:unbedingt\s+)?(?:nötig|notwendig|erforderlich|gebraucht|needed|required|necessary)|brauch(?:t|st|en)\s+(?:es|du|man|ihr|sie|wir)(?:\s+(?:hier|dafür|dazu|dabei))?\s+nicht(?!\s+nur))(?![\p{L}])|^\s+(?:oder|or)\s+(?:allein|alone)(?![\p{L}])/iu
/** Whether a text asks for two people. Only a negation that belongs to them counts: in doubt it is two */
export const saysTwoPeople = (text: string): boolean =>
  [...text.matchAll(TWO_PEOPLE)].some((m) => !NOT_BEFORE.test(text.slice(0, m.index)) && !NOT_AFTER.test(text.slice(m.index + m[0].length)))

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
  const all = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  // what goes in as one is one thing here (utils/stepPieces): lifted, set and joined on as a whole. The plates that are
  // one part to order are named by their main plate
  const pieces = stepPieces(project, plan)
  const unitOf = (id: string): readonly string[] => pieces.get(id)?.ids ?? [id]
  const units = [...new Map(boards.map((b) => [unitOf(b.id)[0], unitOf(b.id)])).values()]
  const at = stepIndexOf(project.assemblySteps)
  const named = (ids: readonly string[]): string[] => [...new Set(ids.map((id) => { const main = plan.oneParts.get(id); return main !== undefined && at.get(main) === at.get(id) ? main : id }))]
  /** A part's weight, kg; undefined: not known (services/static-sim weightIsKnown) */
  const weightOf = (b: Board): number | undefined => {
    const material = getMaterialById(b.materialId, project.customMaterials)
    return weightIsKnown(b, material) ? boardWeightKg(b, material) : undefined
  }
  /** The joints of the step that fasten this part, or the piece it goes in with, to something else */
  const joinedOut = (id: string): Joint[] => { const own = new Set(unitOf(id)); return step.joints.filter((j) => own.has(j.boardA) !== own.has(j.boardB)) }

  const fasteners = step.joints.reduce((s, j) => s + j.fasteners.reduce((n, f) => n + Math.max(0, f.quantity), 0), 0)
  // what the plan leaves open: loose, in a bed, or drawn with air between the two parts
  const open = step.joints.filter((j) => j.type === 'loose' || j.type === 'bed' || drawnApart(all.get(j.boardA), all.get(j.boardB))).length
  const screwless = step.joints.filter((j) => (j.type === 'screw' || j.type === 'pocket_screw') && !j.fasteners.some((f) => f.quantity > 0)).length
  if (step.joints.length) items.push({ kind: 'joints', joints: step.joints.length, fasteners, ...(open ? { open } : {}), ...(screwless ? { screwless } : {}) })
  // a piece that goes in here was glued before this step (decision 0455): it comes finished. At the step that glues it
  // for a later one (PlannedStep.glued) its joints are what the step makes, and cannot be undone
  const glued = step.joints.filter((j) => j.type === 'glued' && (step.glued.length > 0 || !madeOnBench(project, j))).length
  if (glued) items.push({ kind: 'glue', joints: glued })
  // the plates of the step by the part they are, like one part
  const outside = new Map<string, Board[]>()
  for (const b of boards) outside.set(named([b.id])[0], [...(outside.get(named([b.id])[0]) ?? []), b])
  // more that cannot be undone (decision 0215): stone, ceramic or glass set here, a part cut to measure on site
  // set, not just laid: in a bed or glued in this step, or too heavy for one person to lift off again (unknown weight counts)
  const brittle = [...outside].filter(([id, plates]) => {
    const main = all.get(id)!
    if (main.role !== 'appliance' && !plates.some(liesFlat)) return false
    if (!BRITTLE.has(getMaterialById(main.materialId, project.customMaterials)?.category ?? '')) return false
    const own = new Set(plates.map((b) => b.id))
    if (step.joints.some((j) => own.has(j.boardA) !== own.has(j.boardB) && (j.type === 'bed' || j.type === 'glued'))) return true
    const weights = plates.map(weightOf)
    return weights.includes(undefined) || weights.reduce<number>((s, kg) => s + (kg ?? 0), 0) >= TWO_PERSON_KG
  }).map(([id]) => id)
  if (brittle.length) items.push({ kind: 'brittle', ids: brittle })
  const toMeasure = boards.filter((b) => b.origin === 'survey').map((b) => b.id)
  if (toMeasure.length) items.push({ kind: 'toMeasure', ids: named(toMeasure) })
  // what a spirit level says something about: a part of several plates by its outside
  const levelled = [...outside].filter(([, plates]) => !plates.some(turnedOffGrid) && (plates.length > 1 || !limp(plates[0], project))).map(([id, plates]) => ({ id, ...sizeAround(plates) }))
  const standing = levelled.filter((w) => w.height >= Math.max(w.width, w.depth) && w.height >= SPIRIT_LEVEL_MIN_MM).map((w) => w.id)
  const lying = levelled.filter((w) => w.height < Math.min(w.width, w.depth) && Math.max(w.width, w.depth) >= SPIRIT_LEVEL_MIN_MM).map((w) => w.id)
  if (standing.length) items.push({ kind: 'plumb', ids: standing })
  if (lying.length) items.push({ kind: 'level', ids: lying })
  for (const f of framesClosedAt(project, plan, index)) items.push({ kind: 'square', ...f })
  const fixings = boards.flatMap((b) => b.wallFixings ?? [])
  if (fixings.length) items.push({ kind: 'wall', pieces: fixings.reduce((s, f) => s + f.quantity, 0), unknownCapacity: fixings.filter((f) => f.capacityKg === undefined).reduce((s, f) => s + f.quantity, 0) })
  // where there is play: parts whose joints made here only press, and parts that take up a tolerance
  const play = boards.filter((b) => {
    const made = joinedOut(b.id)
    return !brittle.includes(named([b.id])[0]) && made.length > 0 && made.every((j) => j.type === 'loose' || j.type === 'bed')
  }).map((b) => b.id)
  if (play.length) items.push({ kind: 'play', ids: named(play) })
  const adjust = boards.flatMap((b) => (b.compensation ? [{ id: b.id, compensation: b.compensation }] : []))
  if (adjust.length) items.push({ kind: 'adjust', parts: adjust })
  // (a part laid on a part that is not there yet is no case for a prop: the state's own line says what is missing)
  if (state?.temporarySupport && proppedIds(state).length) {
    const ids = named(proppedIds(state))
    const until = state.needSupport.reduce<number | undefined>((u, n) => (n.until === undefined ? u : Math.max(u ?? 0, n.until)), undefined)
    items.push({ kind: 'support', ids, ...(until !== undefined ? { until } : {}), tips: state.tips.length > 0 })
  }
  // load-bearing only once carried as in the finished piece: do not load before (decision 0167)
  if (state?.noLoadYet.length) {
    const until = state.noLoadYet.reduce<number | undefined>((u, n) => (n.until === undefined ? u : Math.max(u ?? 0, n.until)), undefined)
    items.push({ kind: 'noLoad', ids: named(state.noLoadYet.map((n) => n.id)), ...(until !== undefined ? { until } : {}) })
  }
  // later steps whose joints fasten to a part installed here
  const here = new Set(boards.map((b) => b.id))
  const later = plan.steps.filter((s) => s.index > index && s.joints.some((j) => here.has(j.boardA) || here.has(j.boardB))).map((s) => s.index)
  if (later.length) items.push({ kind: 'later', steps: later })
  // what must hold before (decision 0212): the earlier steps whose parts are joined in this step
  const earlier = [...new Set(step.joints.flatMap((j) => [at.get(j.boardA), at.get(j.boardB)]).filter((i): i is number => i !== undefined && i < index))].sort((a, b) => a - b)
  if (earlier.length) items.push({ kind: 'earlier', steps: earlier })
  // parts only placed here: they (or the piece they go in with) have joints to other parts, and every one of them is
  // made in a later step
  const placed = units.flatMap((ids) => {
    const own = new Set(ids)
    if (boards.some((b) => own.has(b.id) && ((b.wallFixings ?? []).some(carriesWeight) || carriesHardware(b, 'slides', project.customHardware) || hasShelfPins(b, project.customHardware)))) return []
    const steps = plan.steps.flatMap((s) => (s.joints.some((j) => own.has(j.boardA) !== own.has(j.boardB)) ? [s.index] : []))
    return steps.length && steps.every((i) => i > index) ? [{ ids, at: steps[0] }] : []
  })
  if (placed.length) items.push({ kind: 'placed', ids: named(placed.flatMap((p) => p.ids)), at: Math.min(...placed.map((p) => p.at)) })
  // a temporary support that can go: needed after the step before, no longer after this one
  if (state && before) {
    const now = new Set(proppedIds(state))
    const free = proppedIds(before).filter((id) => !now.has(id))
    if (free.length) items.push({ kind: 'propFree', ids: named(free) })
  }

  // two people: for the heaviest that goes in by weight, else for the longest by size, each a part or what goes in as
  // one; else because the step's own text says so — a person knows of a reason the model does not (an awkward place)
  const weightUnknown: string[] = []
  let heaviest: { ids: string[]; kg: number } | null = null, longest: { ids: string[]; mm: number } | null = null
  for (const ids of units) {
    const parts = ids.map((id) => all.get(id)!), names = named(ids)
    let kg = 0
    for (const b of parts) {
      const own = weightOf(b)
      if (own !== undefined) kg += own
      else weightUnknown.push(b.id)
    }
    if (kg > (heaviest?.kg ?? 0)) heaviest = { ids: names, kg }
    const size = sizeAround(parts), mm = Math.max(size.width, size.height, size.depth)
    if (mm > (longest?.mm ?? 0)) longest = { ids: names, mm }
  }
  const who = (ids: string[]): { id: string; ids?: string[] } => ({ id: ids[0], ...(ids.length > 1 ? { ids } : {}) })
  const says = TEXT_LANGS.map((lang) => textsOf(project, lang)).some((tx) => saysTwoPeople(tx('step', step.step, 'title')) || saysTwoPeople(tx('step', step.step, 'note')))
  const twoPeople: StepChecks['twoPeople'] = heaviest && heaviest.kg >= TWO_PERSON_KG ? { reason: 'weight', ...who(heaviest.ids), kg: Math.round(heaviest.kg * 10) / 10 }
    : longest && longest.mm >= TWO_PERSON_LENGTH_MM ? { reason: 'size', ...who(longest.ids), mm: Math.round(longest.mm) }
    : says ? { reason: 'note' } : undefined
  return { items, ...(twoPeople ? { twoPeople } : {}), heaviestKg: Math.round((heaviest?.kg ?? 0) * 10) / 10, weightUnknown: named(weightUnknown) }
}

/** The size around these parts in the room, mm */
function sizeAround(parts: readonly Board[]): { width: number; height: number; depth: number } {
  const boxes = parts.map(worldAligned)
  const ext = (lo: (w: typeof boxes[number]) => number, size: (w: typeof boxes[number]) => number): number => Math.max(...boxes.map((w) => lo(w) + size(w))) - Math.min(...boxes.map(lo))
  return { width: ext((w) => w.position.x, (w) => w.width), height: ext((w) => w.position.y, (w) => w.height), depth: ext((w) => w.position.z, (w) => w.depth) }
}

const liesFlat = (b: Board): boolean => { const w = worldAligned(b); return w.height < Math.min(w.width, w.depth) }

/** A sheet that bends to what it is fixed to or lies on (STIFF_SHEET_MM): wood, a panel, cork, metal; stone and glass
 *  stay flat, and an appliance is no sheet, however thin it is drawn */
const limp = (b: Board, project: Pick<Project, 'customMaterials'>): boolean =>
  b.role !== 'appliance' && Math.min(b.width, b.height, b.depth) < STIFF_SHEET_MM && !BRITTLE.has(getMaterialById(b.materialId, project.customMaterials)?.category ?? '')

/** The two parts of a joint are drawn with a gap between them: more than rounding, and no more than a joint may bridge
 *  (farther apart its screw goes through another part). Not judged for a part turned at an angle */
function drawnApart(a: Board | undefined, b: Board | undefined): boolean {
  if (!a || !b || turnedOffGrid(a) || turnedOffGrid(b)) return false
  const p = board3DAABB(a), q = board3DAABB(b)
  const gap = Math.max(p.minX - q.maxX, q.minX - p.maxX, p.minY - q.maxY, q.minY - p.maxY, p.minZ - q.maxZ, q.minZ - p.maxZ)
  return gap > CONTACT_LIMITS.touchMm && gap <= CONTACT_LIMITS.explainedMm
}
