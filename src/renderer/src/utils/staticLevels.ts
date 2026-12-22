import type { JointType } from '../types/furniture'
import type { BoardStatic, StaticContact, StaticSimulation } from '../services/static-sim'
import { jointAir } from '../services/static-sim'
import { GRAVITY, type StaticStatus } from '../services/static-calc'
import { needsLook, type Translate } from '../services/contactText'

/**
 * The statics view in three levels (components/panels/StaticSummaryPanel.tsx), read from one simulation and never
 * computed anew: 1 does the piece hold (one sentence, the count by rating, what is unsure or not checked apart);
 * 2 where the load path breaks (the chain of parts from a part down to the floor, or to where it ends); 3 why at
 * this part and what to do. Only the simulation's own answers (services/static-sim) are put together here: what
 * it does not know stays unknown. The calculation is about the parts alone, so nothing reads "holds" of the piece: the best
 * answer is that its parts hold, said in one breath with what was not looked at (NOT_CHECKED_OF_PIECE).
 */

/** Rated boards: the worst first (as the summary sorts) */
export const STATUS_RANK: Record<StaticStatus, number> = { critical: 0, unsupported: 1, notChecked: 2, warning: 3, ok: 4 }

export interface StaticCounts {
  /** By rating; every board has exactly one */
  critical: number
  unsupported: number
  warning: number
  ok: number
  /** Apart from the rating: the model cannot rate it (its reason in BoardStatic.notChecked) */
  notChecked: number
  /** Apart from the rating: a reason to doubt its numbers (BoardStatic.unsure) */
  unsure: number
  /** Apart from the rating: its load does not reach the floor (BoardStatic.loadPath) */
  pathBroken: number
  /** Contacts that need a look (not harmless, services/contactText needsLook) */
  contacts: number
}

export function staticCounts(sim: StaticSimulation): StaticCounts {
  const out: StaticCounts = { critical: 0, unsupported: 0, warning: 0, ok: 0, notChecked: 0, unsure: 0, pathBroken: 0, contacts: 0 }
  for (const r of sim.results.values()) {
    out[r.status]++
    if (r.unsure) out.unsure++
    if (r.loadPath) out.pathBroken++
  }
  out.contacts = sim.contacts.filter(needsLook).length
  return out
}

/** The statics light's counts in the HUD (components/overlays/ContextHUD), and what the assistant's outline says of that
 *  light: parts that fail (critical, no support, load path broken) and parts not known (not checked, unsure) apart */
export function hudStaticCounts(sim: StaticSimulation): { problems: string[]; unknown: string[] } {
  const problems: string[] = [], unknown: string[] = []
  for (const r of sim.results.values()) {
    if (r.status === 'critical' || r.status === 'unsupported' || r.loadPath) problems.push(r.boardId)
    else if (r.status === 'notChecked' || r.unsure) unknown.push(r.boardId)
  }
  return { problems, unknown }
}

/**
 * What no answer of the statics covers, for any piece (decision 0471): the strength of its joints (what screws, glue and
 * fittings hold against their load) and whether it stands stiff against being pushed over sideways (bracing is named as an
 * indicator only, utils/stability racking). One statement for the piece, never a doubt on every part: that would say
 * nothing of any. Everything that gives the short answer says it with the answer, from here: the window, the reading
 * interface and its script, the assistant, the papers.
 */
export const NOT_CHECKED_OF_PIECE = ['joints', 'sideways'] as const
/** …as a part of a sentence: "not checked: whether the joints …"; it follows a semicolon or stands for itself (asSentence) */
export const notCheckedOfPiece = (t: Translate): string => t('sim.notCheckedOfPiece.said')
export const asSentence = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`

/** The short answer in two or three words, where there is no room for its sentence (the legend's head, a proposal's card),
 *  and beside it the two words of what it does not cover; null where the answer is no good news anyway */
export function shortAnswer(verdict: StaticAnswer['verdict'], t: Translate): { answer: string; notChecked: string | null } {
  return { answer: t(`sim.legendAnswer.${verdict}`), notChecked: verdict === 'fails' || verdict === 'none' ? null : t('sim.notCheckedOfPiece.short') }
}

/** Load handed on and lost: more than this (N) makes the whole run's balance unsure (as the summary says) */
export const BALANCE_SLACK_N = 0.5 * GRAVITY

/**
 * The answer of level 1, before it is put in words:
 *  none      no part is computed
 *  fails     a part breaks or bends too far (critical), has no support, or its load does not reach the floor
 *  unsure    nothing fails, but a part is not checked or unsure, the balance lost load, or a weight is unknown
 *  warnings  no part fails, nothing is unsure, some parts are near their limit
 *  partsHold every part holds by this calculation. It is no answer about the piece: NOT_CHECKED_OF_PIECE is said with it
 */
export interface StaticAnswer {
  verdict: 'none' | 'fails' | 'unsure' | 'warnings' | 'partsHold'
  /** What fails, the worst first; `u`: the highest utilisation of the critical parts, percent (only when it breaks, ≥ 100) */
  fails: { kind: 'critical' | 'unsupported' | 'pathBroken'; count: number; u?: number }[]
  /** Why the answer is not sure; also listed when something fails */
  doubts: { kind: 'notChecked' | 'unsure' | 'balance' | 'unknownWeight'; count: number }[]
  warnings: number
}

/**
 * The stability of the free-standing pieces for the answer of level 1 (utils/stability, decision 0092), counted by piece: `tips`
 * a piece tips with the outside load or on its own; `unsure` it does not tip, but a direction is marginal, held by a wall
 * fixing of unknown capacity, or uncertain. Said next to the answer, which is about the parts holding.
 */
export function stabilityCounts(sim: Pick<StaticSimulation, 'stability'>): { tips: number; unsure: number } {
  let tips = 0, unsure = 0
  for (const p of sim.stability.pieces) {
    if (p.alone === 'tips' || p.directions.some((d) => d.status === 'tips')) tips++
    else if (p.alone === 'held' || p.directions.some((d) => d.status !== 'ok')) unsure++
  }
  return { tips, unsure }
}

export function staticAnswer(sim: StaticSimulation): StaticAnswer {
  const c = staticCounts(sim)
  const worstU = Math.max(0, ...[...sim.results.values()].filter((r) => r.status === 'critical').map((r) => r.uMax))
  const fails: StaticAnswer['fails'] = [
    ...(c.critical ? [{ kind: 'critical' as const, count: c.critical, ...(worstU >= 1 ? { u: Math.round(worstU * 100) } : {}) }] : []),
    ...(c.unsupported ? [{ kind: 'unsupported' as const, count: c.unsupported }] : []),
    ...(c.pathBroken ? [{ kind: 'pathBroken' as const, count: c.pathBroken }] : [])
  ]
  const lost = sim.balance.droppedN + sim.balance.stuckN
  const doubts: StaticAnswer['doubts'] = [
    ...(c.notChecked ? [{ kind: 'notChecked' as const, count: c.notChecked }] : []),
    ...(c.unsure ? [{ kind: 'unsure' as const, count: c.unsure }] : []),
    ...(lost > BALANCE_SLACK_N ? [{ kind: 'balance' as const, count: Math.round((lost / GRAVITY) * 10) / 10 }] : []),
    ...(sim.balance.unknownWeight ? [{ kind: 'unknownWeight' as const, count: sim.balance.unknownWeight }] : [])
  ]
  const verdict = sim.results.size === 0 ? 'none' : fails.length ? 'fails' : doubts.length ? 'unsure' : c.warning ? 'warnings' : 'partsHold'
  return { verdict, fails, doubts, warnings: c.warning }
}

/**
 * A weight in kg as the language writes it, to a tenth: "55,2" in German, "55.2" in English. The one format of every
 * weight the statics view writes itself (the answer, the load balance, the table, level 3), so the answer never says
 * "55.2 kg" above a paragraph that says "55,2 kg".
 */
export function kgText(kg: number, lang: string): string {
  // || 0: no "-0,0"
  return (Math.round(kg * 10) / 10 || 0).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** The answer's doubts in words, each a part of a list: "3 parts unsure"; the window's sentence and the papers' block */
export const doubtList = (a: StaticAnswer, t: Translate, lang: string): string[] => a.doubts.map((d) => (d.kind === 'balance'
  ? t('sim.level.doubt.balance', { kg: kgText(d.count, lang) })
  : t(`sim.level.doubt.${d.kind}`, { count: d.count })))

/**
 * The sentence of level 1 in words: whether the parts hold, what is not known, and with every answer but "does not hold" what
 * is never checked (notCheckedOfPiece). A weight in it is formatted before it is put in (kgText). Whether a free-standing
 * piece tips (utils/stability) is said with the answer.
 */
export function answerText(sim: StaticSimulation, t: Translate, lang: string): string {
  const a = staticAnswer(sim)
  if (a.verdict === 'none') return t('sim.level.answer.none')
  const fail = a.fails.map((f) => (f.kind === 'critical' && f.u !== undefined
    ? t('sim.level.fail.criticalU', { count: f.count, u: f.u })
    : t(`sim.level.fail.${f.kind}`, { count: f.count })))
  const doubt = doubtList(a, t, lang)
  const st = stabilityCounts(sim)
  const stability = [
    ...(st.tips ? [t('sim.level.stability.tips', { count: st.tips })] : []),
    ...(st.unsure ? [t('sim.level.stability.unsure', { count: st.unsure })] : [])
  ].map((x) => ` ${x}`).join('')
  if (a.verdict === 'fails') return `${t('sim.level.answer.fails', { list: fail.join(', ') })}${doubt.length ? ` ${t('sim.level.answer.also', { list: doubt.join(', ') })}` : ''}${stability}`
  const notChecked = notCheckedOfPiece(t)
  if (a.verdict === 'unsure') return `${t('sim.level.answer.unsure', { list: doubt.join(', '), notChecked })}${stability}`
  if (a.verdict === 'warnings') return `${t('sim.level.answer.warnings', { count: a.warnings, notChecked })}${stability}`
  return `${t('sim.level.answer.partsHold', { notChecked })}${stability}`
}

/** One part of a load chain: where its load goes (parts by id, the floor as null), in kg, downward positive */
export interface ChainLink {
  id: string
  /** Steps from the part the chain starts at */
  depth: number
  status: StaticStatus | null
  /** Where its load goes: a part by id, the floor (null), or a wall fixing (null with `wall`, decision 0091) */
  to: { id: string | null; kg: number; wall?: true }[]
  /** The path stops here: no support, or it hands its load nowhere (and is not on the floor) */
  ends: boolean
}

export interface LoadChain {
  links: ChainLink[]
  /** The load of the first part reaches the floor, or a wall fixing (the simulation's own answer, BoardStatic.loadPath) */
  reachesFloor: boolean
  /** Only a wall fixing takes it, no part of the chain stands on the floor (a hung cabinet): reachesFloor says it arrives */
  onlyWall: boolean
  /** Where it ends when it does not (the simulation's answer; the part itself when it has no support) */
  endsIn: string[]
}

/** Below this (kg) a force handed on is rounding, not a path */
const CHAIN_MIN_KG = 0.05

/** A board standing on the floor as the simulation reads it (services/static-sim FLOOR_Y_MM), mm */
const FLOOR_Y_MM = 0.5

/**
 * Where a board's reactions go, summed per part (and the floor), kg. A board that lies on the floor itself and is
 * not bent (model 'none': a bottom on the floor, a plinth) hands no reactions: all it carries goes to the floor,
 * also across a gap something explains (a levelling foot, BoardStatic.gaps 'floor').
 */
function handedTo(r: BoardStatic): ChainLink['to'] {
  // what goes into a wall fixing (StaticReaction.wall) is kept apart from the floor: the wall carries it, not the floor
  const by = new Map<string | null, number>()
  for (const x of r.reactions) { const k = x.wall ? WALL_KEY : x.to; by.set(k, (by.get(k) ?? 0) + x.F / GRAVITY) }
  const onFloor = r.box.y0 <= FLOOR_Y_MM + 1e-6 || !!r.gaps?.some((g) => g.kind === 'floor')
  if (by.size === 0 && r.status !== 'unsupported' && onFloor) by.set(null, r.totalLoadN / GRAVITY)
  return [...by].filter(([, kg]) => Math.abs(kg) >= CHAIN_MIN_KG)
    .map(([id, kg]): ChainLink['to'][number] => ({ ...(id === WALL_KEY ? { id: null, wall: true as const } : { id }), kg: Math.round(kg * 10) / 10 }))
    .sort((p, q) => (p.id === null ? 1 : q.id === null ? -1 : q.kg - p.kg) || (p.wall ? 1 : 0) - (q.wall ? 1 : 0))
}

/** The key of the wall in handedTo: no part id, as a NUL is never typed into one */
const WALL_KEY = String.fromCharCode(0) + 'wall'

/**
 * The chain of parts the load of `id` goes through down to the floor, breadth first (a part on two supports
 * gives two branches; a part reached twice is listed once). Read off the reactions the simulation handed on, so
 * it shows what was computed, also where the path ends (BoardStatic.loadPath).
 */
export function loadChain(sim: StaticSimulation, id: string): LoadChain {
  const start = sim.results.get(id)
  const links: ChainLink[] = []
  const seen = new Set<string>([id])
  const queue: { id: string; depth: number }[] = [{ id, depth: 0 }]
  for (let i = 0; i < queue.length; i++) {
    const { id: at, depth } = queue[i]
    const r = sim.results.get(at)
    const to = r ? handedTo(r) : []
    const ends = !r || r.status === 'unsupported' || to.length === 0
    links.push({ id: at, depth, status: r?.status ?? null, to, ends })
    for (const t of to) {
      if (t.id === null || seen.has(t.id)) continue
      seen.add(t.id)
      queue.push({ id: t.id, depth: depth + 1 })
    }
  }
  // arrived: on the floor, or in a wall fixing (as the load balance counts it, StaticBalance.wallN)
  const floor = links.some((l) => l.to.some((t) => t.id === null && !t.wall && t.kg > 0))
  const wall = links.some((l) => l.to.some((t) => t.wall && t.kg > 0))
  const reachesFloor = !!start && start.status !== 'unsupported' && !start.loadPath && (floor || wall)
  const endsIn = start?.loadPath?.endsIn ?? (reachesFloor ? [] : links.filter((l) => l.ends).map((l) => l.id))
  return { links, reachesFloor, onlyWall: wall && !floor, endsIn }
}

/** The parts of a chain, for the highlight on the model */
export const chainIds = (c: LoadChain): Set<string> => new Set(c.links.map((l) => l.id))

/** A place that asks for a look (level 2): what fails first, then what is not known */
export interface ProblemPlace { id: string; kind: 'critical' | 'unsupported' | 'pathBroken' | 'jointAir' | 'contact' | 'notChecked' | 'unsure' }

/** Every place that asks for a look, the worst first: critical (highest utilisation first), no support, load path, joint across air, a problem contact, then not checked and unsure */
export function problemPlaces(sim: StaticSimulation): ProblemPlace[] {
  const problemContact = new Set(sim.contacts.filter((c) => c.class === 'problem').map((c) => c.a))
  const order: ProblemPlace['kind'][] = ['critical', 'unsupported', 'pathBroken', 'jointAir', 'contact', 'notChecked', 'unsure']
  const out: (ProblemPlace & { u: number })[] = []
  for (const r of sim.results.values()) {
    const kind: ProblemPlace['kind'] | null = r.status === 'critical' ? 'critical' : r.status === 'unsupported' ? 'unsupported'
      : r.loadPath ? 'pathBroken' : jointAir(r) ? 'jointAir' : problemContact.has(r.boardId) ? 'contact'
      : r.status === 'notChecked' ? 'notChecked' : r.unsure ? 'unsure' : null
    if (kind) out.push({ id: r.boardId, kind, u: r.uMax })
  }
  return out.sort((p, q) => order.indexOf(p.kind) - order.indexOf(q.kind) || q.u - p.u || (p.id < q.id ? -1 : 1)).map(({ id, kind }) => ({ id, kind }))
}

/** What to do at a part (level 3), before it is put in words; the contacts' own advice is services/contactText */
export type Advice =
  | { code: 'thicker'; min: number; now: number }
  | { code: 'thickerNoHelp' }
  | { code: 'support' }
  | { code: 'pathEnds'; parts: string[] }
  | { code: 'closeGap'; jointType: JointType; mm: number; by: string }
  | { code: 'pins'; kg: number; cap: number }
  | { code: 'wall'; kg: number; cap: number }
  | { code: 'wallUnknown' }
  | { code: 'notChecked' }
  | { code: 'contact'; contact: StaticContact }
  | { code: 'nothing' }

export function adviceFor(r: BoardStatic, contacts: StaticContact[]): Advice[] {
  const out: Advice[] = []
  if (r.status === 'notChecked') out.push({ code: 'notChecked' })
  if (r.status === 'unsupported') out.push({ code: 'support' })
  if (r.pinLoad && r.pinLoad.kg > r.pinLoad.capacityKg) out.push({ code: 'pins', kg: r.pinLoad.kg, cap: r.pinLoad.capacityKg })
  // what its wall fixings carry against what they hold (decision 0091): overloaded, or not known because no capacity is entered
  const wall = r.wallLoad
  if (wall && wall.capacityKg !== undefined && wall.kg > wall.capacityKg) out.push({ code: 'wall', kg: wall.kg, cap: wall.capacityKg })
  else if (wall && wall.capacityKg === undefined) out.push({ code: 'wallUnknown' })
  if ((r.status === 'critical' || r.status === 'warning') && r.minThicknessMm !== null) {
    out.push(Number.isFinite(r.minThicknessMm) ? { code: 'thicker', min: r.minThicknessMm, now: r.thicknessMm } : { code: 'thickerNoHelp' })
  }
  if (r.loadPath) out.push({ code: 'pathEnds', parts: r.loadPath.endsIn })
  const air = jointAir(r)
  if (air?.jointType) out.push({ code: 'closeGap', jointType: air.jointType, mm: air.mm, by: air.by })
  for (const c of contacts) if (needsLook(c) && c.remedies.length) out.push({ code: 'contact', contact: c })
  if (!out.length && r.status === 'ok') out.push({ code: 'nothing' })
  return out
}
