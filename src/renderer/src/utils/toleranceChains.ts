import type { Board, MeasuredSizes, Project, WorkshopTolerances } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { boardBox, type SnapBox } from './snap'
import { squareToRoom } from './machiningFace'
import { dimDirection, type BoardDim } from './projection'
import { boardFace } from './boardFace'
import type { RoomAxis } from './cutoutPlace'
import { acrossAxes, overlapAlong } from './gapReport'
import { faceSide, keyDimensionChecks, mmText, type KeyDimCheck } from './keyDims'
import { limitState, toleranceLimits } from './limits'
import { stepIndexOf } from './assemblySteps'
import { MAX_MM } from './validateProject'

/**
 * Tolerance chains and measured sizes (stages 3 and 4 of "key dimensions and tolerances", decision 0226). A key
 * dimension lies between two faces; what sets their distance in the built piece is a chain of parts that touch: the
 * sizes of the parts the chain runs through, and the places where one part is put on another. This is the one place
 * that finds the chain of a key dimension and says, worst case, whether it holds:
 *
 *  - a **size** link: the chain runs through a part along the dimension's axis, so that size of the part is in it;
 *  - a **position** link: two parts touch across the axis, so where one sits on the other along the axis — a
 *    drilling, a marking, a stop — is in it;
 *  - parts that touch along the axis hand the chain on without adding to it.
 *
 * Each link is taken with the tolerance the project states for its kind (Project.tolerances: a cut size, a sheet's
 * thickness, a position); a size that was measured (Project.measured) has no tolerance left and moves the expected
 * value by what it is off; a compensating part (Board.compensation along the axis, decision 0153) adds none and takes
 * up what the others add. A tolerance that is not stated is not taken as 0: the chain then says how much each link may
 * deviate, and no worst case. Annotations and records only: nothing here changes a part.
 */

/** Faces this close (mm) touch, as the joints proposed from contacts take it (utils/jointsFromContacts) */
export const CHAIN_TOUCH_MM = 0.5
/** Two parts touch when they share more than this (mm) both ways */
const MIN_SHARED_MM = 1
/** The largest tolerance a project may state, ± mm */
export const MAX_TOLERANCE_MM = 100
const EPS = 1e-6
const round = (v: number): number => Math.round(v * 1000) / 1000

export type { BoardDim }
const DIMS: readonly BoardDim[] = ['width', 'height', 'depth']

/** Which of a part's sizes lies along a room axis (a part square to the room) */
export function dimAlong(board: Board, k: RoomAxis): BoardDim {
  return DIMS.find((d) => Math.abs(dimDirection(board, d)[k]) > 1e-6) ?? 'width'
}

export interface ChainLink {
  kind: 'size' | 'position'
  /** size: the part the chain runs through; position: the part that is placed … */
  boardId: string
  /** … on this part */
  onId?: string
  /** size: which of the part's sizes, whether it is its sheet thickness, and what it is in the model, mm */
  dim?: BoardDim
  thickness?: boolean
  model?: number
  /** size: as measured after machining (Project.measured), mm */
  measured?: number
  /** size: +1 a larger size makes the dimension larger, −1 smaller */
  sign?: 1 | -1
  /** The part takes up a tolerance along the axis: its size is set when it is fitted */
  compensates?: boolean
  /** What it may be off, ± mm: 0 when measured or compensating; undefined: the project does not state it */
  tolerance?: number
}

/**
 *  notMeasured    the key dimension itself cannot be measured in the model (a part missing, turned, not counting)
 *  open           no chain of touching parts links the two faces: the dimension is set at the room or by hand
 *  notJudged      the chain is known, but the dimension has no limits or is to be marked: nothing to hold
 *  modelOut       the model itself is outside the limits and nothing is measured: the key dimension says so already
 *  holds          worst case within the limits, without compensation
 *  noTolerances   a link's tolerance is not stated: no worst case; `share` says what each link may be off
 *  compensated    worst case outside the limits, and the compensating parts can take it up
 *  beyond         worst case outside the limits by more than the compensating parts can take up
 *  uncompensated  worst case outside the limits and no compensating part in the chain
 *  forecastOut    the measured sizes put the expected value outside the limits, and nothing takes it up
 */
export type ChainState = 'notMeasured' | 'open' | 'notJudged' | 'modelOut' | 'holds' | 'noTolerances' | 'compensated' | 'beyond' | 'uncompensated' | 'forecastOut'

export interface ToleranceChain {
  check: KeyDimCheck
  state: ChainState
  links: ChainLink[]
  /** The parts of the chain, in its order, each once */
  parts: string[]
  /** The links that still carry a tolerance: neither measured nor compensating */
  toleranced: number
  /** The sum of their tolerances, ± mm; null while one is not stated */
  worst: number | null
  /** The value expected in the built piece: the model's, moved by what the measured sizes are off; null: not measurable */
  forecast: number | null
  /** How much each link that carries a tolerance may be off for the limits to hold, shared equally, ± mm; null: no limits */
  share: number | null
  /** The compensating parts: those in the chain, and the one the key dimension names when it is marked along the axis */
  compensators: string[]
  /** How far the worst case lies above and below the limits, mm (0: within) */
  over: number
  under: number
  /** Per compensating part with an assembly step: the parts of the chain installed in a later step — the chain is not
   *  closed when the compensating part is fitted */
  order: { partId: string; step: number; later: string[] }[]
}

interface Edge { to: number; cost: number; link?: Omit<ChainLink, 'tolerance' | 'measured' | 'compensates'> & { from: 'lo' | 'hi' } }

/** The graph of the faces across one axis: per part its low and its high face (2i, 2i + 1), linked through the part
 *  (a size), across a contact along the axis (nothing added), or by a contact across it (a position) */
function faceGraph(parts: Board[], boxes: SnapBox[], k: RoomAxis): Edge[][] {
  const edges: Edge[][] = parts.flatMap(() => [[], []])
  const [u, v] = acrossAxes(k)
  const link = (a: number, b: number, cost: number, l?: Edge['link']): void => { edges[a].push({ to: b, cost, link: l }); edges[b].push({ to: a, cost, link: l && { ...l, from: l.from === 'lo' ? 'hi' : 'lo' } }) }
  parts.forEach((p, i) => {
    const dim = dimAlong(p, k)
    const thickness = boardFace(p).thicknessAxis === dim
    // through the part: lo → hi
    edges[2 * i].push({ to: 2 * i + 1, cost: 1, link: { kind: 'size', boardId: p.id, dim, thickness, model: p[dim], from: 'lo' } })
    edges[2 * i + 1].push({ to: 2 * i, cost: 1, link: { kind: 'size', boardId: p.id, dim, thickness, model: p[dim], from: 'hi' } })
  })
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const A = boxes[i], B = boxes[j]
      const shared = (x: RoomAxis): boolean => overlapAlong(A, B, x) > MIN_SHARED_MM
      if (shared(u) && shared(v)) {
        // they touch along the axis: the chain goes on without a link
        if (Math.abs(A.max[k] - B.min[k]) <= CHAIN_TOUCH_MM) link(2 * i + 1, 2 * j, 0)
        if (Math.abs(B.max[k] - A.min[k]) <= CHAIN_TOUCH_MM) link(2 * j + 1, 2 * i, 0)
        continue
      }
      // they touch across the axis: where one sits on the other along it is a position; the longer one carries
      const touchAcross = [u, v].some((m) => { const o = m === u ? v : u
        return shared(k) && shared(o) && (Math.abs(A.max[m] - B.min[m]) <= CHAIN_TOUCH_MM || Math.abs(B.max[m] - A.min[m]) <= CHAIN_TOUCH_MM) })
      if (!touchAcross) continue
      const [placed, on] = A.max[k] - A.min[k] <= B.max[k] - B.min[k] ? [i, j] : [j, i]
      const l = { kind: 'position' as const, boardId: parts[placed].id, onId: parts[on].id, from: 'lo' as const }
      // a little dearer than a size, so a chain through one part's size is preferred to one over two positions
      for (const a of [2 * i, 2 * i + 1]) for (const b of [2 * j, 2 * j + 1]) link(a, b, 1.01, l)
    }
  }
  return edges
}

/** The cheapest way from one face to another: the fewest links */
function cheapest(edges: Edge[][], from: number, to: number): Edge[] | null {
  const dist = edges.map(() => Infinity), via: ({ at: number; edge: Edge } | null)[] = edges.map(() => null), done = edges.map(() => false)
  dist[from] = 0
  for (;;) {
    let at = -1
    for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (at < 0 || dist[i] < dist[at] - EPS)) at = i
    if (at < 0) return null
    if (at === to) break
    done[at] = true
    for (const e of edges[at]) if (dist[at] + e.cost < dist[e.to] - EPS) { dist[e.to] = dist[at] + e.cost; via[e.to] = { at, edge: e } }
  }
  const path: Edge[] = []
  for (let at = to; at !== from;) { const s = via[at]!; path.unshift(s.edge); at = s.at }
  return path
}

type ChainProject = Pick<Project, 'assemblies' | 'keyDimensions'> & Partial<Pick<Project, 'assemblySteps' | 'language' | 'tolerances' | 'measured'>>

const chainsCache = new WeakMap<object, ToleranceChain[]>()

/**
 * The chain of every key dimension of the project (the stated ones and the niche sizes), in their order. `checks`:
 * the key dimensions' checks, when already worked out; without them the chains are worked out once per version of the
 * project (the properties card asks at every look at a part).
 */
export function toleranceChains(project: ChainProject, checks?: KeyDimCheck[]): ToleranceChain[] {
  if (checks) return chainsOf(project, checks)
  const hit = chainsCache.get(project)
  if (hit) return hit
  const out = chainsOf(project, keyDimensionChecks(project))
  chainsCache.set(project, out)
  return out
}

function chainsOf(project: ChainProject, checks: KeyDimCheck[]): ToleranceChain[] {
  const parts = activeAssemblies(project).flatMap((a) => a.boards).filter(squareToRoom)
  const boxes = parts.map(boardBox)
  const at = new Map(parts.map((p, i) => [p.id, i]))
  const byId = new Map(parts.map((p) => [p.id, p]))
  const graphs = new Map<RoomAxis, Edge[][]>()
  const tol = project.tolerances ?? {}
  const steps = project.assemblySteps ?? []
  const stepOf = stepIndexOf(steps)

  return checks.map((check): ToleranceChain => {
    const none = { check, links: [], parts: [], toleranced: 0, worst: null, forecast: check.actual, share: null, compensators: [], over: 0, under: 0, order: [] }
    const k = check.axis
    const ia = at.get(check.dim.a.boardId), ib = at.get(check.dim.b.boardId)
    if (!k || !check.at || check.actual === null || ia === undefined || ib === undefined) return { ...none, state: 'notMeasured', forecast: null }
    if (!graphs.has(k)) graphs.set(k, faceGraph(parts, boxes, k))
    const from = 2 * ia + (faceSide(check.dim.a.face) > 0 ? 1 : 0), to = 2 * ib + (faceSide(check.dim.b.face) > 0 ? 1 : 0)
    const path = cheapest(graphs.get(k)!, from, to)
    if (!path) return { ...none, state: 'open' }

    // the dimension grows with the far face's place when that face is the higher one
    const d = check.at[1] >= check.at[0] ? 1 : -1
    const links: ChainLink[] = path.flatMap((e): ChainLink[] => {
      if (!e.link) return []
      const { from: side, ...l } = e.link
      const part = byId.get(l.boardId)!
      const compensates = l.kind === 'size' && part.compensation?.axis === k
      if (l.kind === 'position') return [{ ...l, tolerance: tol.positionMm }]
      const measured = project.measured?.[l.boardId]?.[l.dim!]
      return [{ ...l, sign: ((side === 'lo' ? 1 : -1) * d) as 1 | -1, ...(measured !== undefined ? { measured } : {}), ...(compensates ? { compensates: true } : {}),
        tolerance: compensates || measured !== undefined ? 0 : l.thickness ? tol.thicknessMm : tol.cutMm }]
    })
    const chainParts = [...new Set(links.flatMap((l) => (l.onId ? [l.boardId, l.onId] : [l.boardId])))]
    const carrying = links.filter((l) => !l.compensates && l.measured === undefined)
    const worst = carrying.every((l) => l.tolerance !== undefined) ? round(carrying.reduce((s, l) => s + l.tolerance!, 0)) : null
    const anyMeasured = links.some((l) => l.measured !== undefined)
    const forecast = round(check.actual + links.reduce((s, l) => s + (l.measured !== undefined ? l.sign! * (l.measured - l.model!) : 0), 0))
    const named = check.dim.compensatedBy
    const compensators = [...new Set([...links.filter((l) => l.compensates).map((l) => l.boardId), ...(named && byId.get(named)?.compensation?.axis === k ? [named] : [])])]
    const order = compensators.flatMap((partId) => {
      const step = stepOf.get(partId)
      return step === undefined ? [] : [{ partId, step, later: chainParts.filter((id) => id !== partId && (stepOf.get(id) ?? -1) > step) }]
    })
    const base = { check, links, parts: chainParts, toleranced: carrying.length, worst, forecast, compensators, order }

    const limits = check.dim.mark ? null : toleranceLimits(check.dim) ?? (check.dim as { range?: { min?: number; max?: number } }).range ?? null
    if (!limits || (limits.min === undefined && limits.max === undefined)) return { ...base, state: 'notJudged', share: null, over: 0, under: 0 }
    const room = Math.min(limits.max === undefined ? Infinity : limits.max - forecast, limits.min === undefined ? Infinity : forecast - limits.min)
    const share = carrying.length ? round(Math.max(0, room) / carrying.length) : null
    // the model itself is out and nothing was measured: the key dimension's own finding
    if (!anyMeasured && limitState(check.actual, limits) === 'out') return { ...base, state: 'modelOut', share, over: 0, under: 0 }
    const w = worst ?? 0
    const over = limits.max === undefined ? 0 : round(Math.max(0, forecast + w - limits.max))
    const under = limits.min === undefined ? 0 : round(Math.max(0, limits.min - (forecast - w)))
    const within = over <= EPS && under <= EPS
    if (within) return { ...base, state: worst === null ? 'noTolerances' : 'holds', share, over: 0, under: 0 }
    // outside: a dimension too large asks the compensating parts to give less, one too small to give more (utils/compensation takesUp)
    const give = compensators.map((id) => byId.get(id)!.compensation!)
    const minus = give.reduce((s, c) => s + (c.minusMm ?? 0), 0), plus = give.reduce((s, c) => s + (c.plusMm ?? 0), 0)
    const state: ChainState = compensators.length ? (over <= minus + EPS && under <= plus + EPS ? 'compensated' : 'beyond')
      : limitState(forecast, limits) === 'out' ? 'forecastOut' : 'uncompensated'
    return { ...base, state, share, over, under }
  })
}

/** A chain that is to look at: its worst case, or what was measured, is outside the limits and nothing takes it up */
export const isChainProblem = (c: ToleranceChain): boolean => c.state === 'uncompensated' || c.state === 'beyond' || c.state === 'forecastOut'

/**
 * Which sizes of a part lie in a chain, and what follows for cutting it: `exact` — a chain it is in holds only when the
 * size is held (to ± `share`, the tightest of its chains; null: not known); else every chain it is in is compensated or
 * not judged, and the size may vary. Per part id, per size.
 */
export function chainSizes(chains: readonly ToleranceChain[]): Map<string, { dim: BoardDim; exact: boolean; share: number | null; dims: number[] }[]> {
  const out = new Map<string, { dim: BoardDim; exact: boolean; share: number | null; dims: number[] }[]>()
  for (const c of chains) {
    const exact = c.state !== 'compensated' && c.state !== 'notJudged'
    for (const l of c.links) {
      if (l.kind !== 'size' || l.compensates) continue
      const list = out.get(l.boardId) ?? []
      let row = list.find((r) => r.dim === l.dim)
      if (!row) { row = { dim: l.dim!, exact: false, share: null, dims: [] }; list.push(row) }
      row.dims.push(c.check.n)
      if (exact) { row.share = !row.exact || row.share === null ? c.share : c.share === null ? row.share : Math.min(row.share, c.share); row.exact = true }
      out.set(l.boardId, list)
    }
  }
  return out
}

// ── Words ─────────────────────────────────────────────────────────────────────

type T = (key: string, values?: Record<string, unknown>) => string

/** The links in words: "Regal 3 Boden (Breite 564) · Lage Regal 5 Fachboden auf Regal 1 Seite" */
export function chainLinksText(c: ToleranceChain, t: T, lang: string, label: (id: string) => string): string {
  return c.links.map((l) => (l.kind === 'position'
    ? t('keyDims.chain.position', { part: label(l.boardId), on: label(l.onId!) })
    : t(l.compensates ? 'keyDims.chain.sizeCompensates' : l.measured !== undefined ? 'keyDims.chain.sizeMeasured' : 'keyDims.chain.size',
      { part: label(l.boardId), dim: t(`keyDims.chain.dim.${l.thickness ? 'thickness' : l.dim}`), mm: mmText(l.model!, lang), measured: l.measured === undefined ? '' : mmText(l.measured, lang) }))).join(' · ')
}

/** What the chain says, one sentence: its worst case against the limits, what takes it up, or why it is not judged */
export function chainStateText(c: ToleranceChain, t: T, lang: string, label: (id: string) => string): string {
  const mm = (v: number | null): string => (v === null ? '–' : mmText(v, lang))
  // what is expected in the built piece: the worst case around the expected value, or the value alone where a
  // tolerance is not stated
  const band = c.worst === null ? t('keyDims.chain.bandNoWorst', { forecast: mm(c.forecast) })
    : t('keyDims.chain.band', { worst: mm(c.worst), low: mm(c.forecast === null ? null : c.forecast - c.worst), high: mm(c.forecast === null ? null : c.forecast + c.worst) })
  const values = { n: c.toleranced, band, forecast: mm(c.forecast), share: mm(c.share), by: mm(Math.max(c.over, c.under)), parts: c.compensators.map(label).join(', ') }
  const key = c.state === 'noTolerances' && c.share === null ? 'noTolerancesNoShare' : c.state
  return t(`keyDims.chain.state.${key}`, values)
}

/** The whole line for lists: the links, then the sentence; '' when there is nothing to say (not measurable) */
export function chainText(c: ToleranceChain, t: T, lang: string, label: (id: string) => string): string {
  if (c.state === 'notMeasured') return ''
  if (c.state === 'open') return t('keyDims.chain.state.open')
  const links = c.links.length ? chainLinksText(c, t, lang, label) : t('keyDims.chain.direct')
  const late = c.order.filter((o) => o.later.length).map((o) => t('keyDims.chain.later', { part: label(o.partId), step: o.step + 1, parts: o.later.map(label).join(', ') }))
  return [`${t('keyDims.chain.label')}: ${links}`, chainStateText(c, t, lang, label), ...late].filter(Boolean).join(' — ')
}

// ── The tolerances in one line ────────────────────────────────────────────────

type LineT = (key: string, options?: Record<string, unknown>) => string

/** The kinds of a workshop tolerance, in the order they are edited and said */
export const TOLERANCE_KINDS = ['cutMm', 'thicknessMm', 'positionMm'] as const satisfies readonly (keyof WorkshopTolerances)[]

/**
 * The workshop's tolerances in one line, for the places that only state them (the sheet layout and the bar plan,
 * decision 0395): "Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage ± 1 mm". A kind that is not stated is named as
 * such, never as 0 (decision 0226); with none stated the line is "keine angegeben". The numbers read as the fields of
 * the key dimensions panel show them (utils/keyDims mmText), where they are edited.
 */
export function tolerancesLine(tolerances: WorkshopTolerances | null | undefined, t: LineT, lang: string): string {
  const stated = TOLERANCE_KINDS.filter((kind) => typeof tolerances?.[kind] === 'number')
  if (stated.length === 0) return t('keyDims.tolerances.line.none')
  return TOLERANCE_KINDS.map((kind) => {
    const what = t(`keyDims.tolerances.${kind}`), mm = tolerances?.[kind]
    return typeof mm === 'number' ? t('keyDims.tolerances.line.value', { what, mm: mmText(mm, lang) }) : t('keyDims.tolerances.line.notStated', { what })
  }).join(' · ')
}

// ── Reading a file ────────────────────────────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The workshop's tolerances from a file or the store: each 0 to MAX_TOLERANCE_MM, else that one is dropped; none left:
 *  the whole is dropped. Unknown fields stay. */
export function cleanTolerances(v: unknown): WorkshopTolerances | undefined {
  if (!isRecord(v)) return undefined
  const { cutMm, thicknessMm, positionMm, ...rest } = v
  const ok = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MAX_TOLERANCE_MM ? x : undefined)
  const out = { ...rest, ...(ok(cutMm) !== undefined ? { cutMm: ok(cutMm) } : {}), ...(ok(thicknessMm) !== undefined ? { thicknessMm: ok(thicknessMm) } : {}), ...(ok(positionMm) !== undefined ? { positionMm: ok(positionMm) } : {}) }
  return Object.keys(out).length ? out : undefined
}

/** One part's measured sizes: each above 0 up to MAX_MM, else dropped; none left: undefined */
export function cleanMeasured(v: unknown): MeasuredSizes | undefined {
  if (!isRecord(v)) return undefined
  const out: MeasuredSizes = {}
  for (const d of DIMS) { const x = v[d]; if (typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= MAX_MM) out[d] = x }
  return Object.keys(out).length ? out : undefined
}

/** Project.measured from a file: per part id its usable sizes; a part that is not in the project is kept (it may come
 *  back by an undo or a merge) and never read. None: undefined */
export function cleanMeasuredSizes(v: unknown): Record<string, MeasuredSizes> | undefined {
  if (!isRecord(v)) return undefined
  const out: Record<string, MeasuredSizes> = {}
  for (const [id, sizes] of Object.entries(v)) { const clean = id ? cleanMeasured(sizes) : undefined; if (clean) out[id] = clean }
  return Object.keys(out).length ? out : undefined
}
