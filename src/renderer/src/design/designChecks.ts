import type { Board, Project } from '../types/furniture'
import { assemblyCounts, countingJoints } from '../utils/activeParts'
import { isBuilt, jointMachiningOf, partMachining } from '../utils/machining'
import { boardFace } from '../utils/boardFace'
import { buildState, finishedState, installedUpTo, type BuildState } from '../utils/buildStates'
import type { StaticSimulation } from '../services/static-sim'
import type { FindingsNow } from '../utils/findingStates'
import { changedAspects, modelIndex, partFieldValue, resolveLink, type ModelIndex, type ResolvedLink } from './designRefs'
import { acceptedNow, entryDoor, type Agent, type DesignCheck, type DesignEntry, type DesignFile, type DesignHistoryRecord, type DesignLink, type EntryDoor, type HowKnown, type RelationKind } from './designModel'

/*
 * What the entries say against the model as it is now (decisions 0071, 0072), computed every time and never
 * stored: what each pointer finds, what changed since an entry was written or checked, the result of each
 * criterion on each part it points at (met, not met, unknown), and the four kinds of "not OK yet" — unchecked,
 * uncertain, outdated, contradictory. "To check" is never green, and unknown is never met. A superseded entry
 * is shown as such and is never used: no criterion of it is evaluated and nothing of it counts.
 *
 * A pointer at a finding of the checks (decision 0233) is read against the findings the caller hands in: a finding
 * that is gone is reported as a pointer at a missing id is — an entry that accepted it is no longer needed —, one that
 * changed since as a part that changed. Without findings handed in, or while the finding's check is not worked out,
 * nothing is said about the pointer: not known is neither gone nor there.
 */

export const NOT_OK_KINDS = ['unchecked', 'uncertain', 'outdated', 'contradictory'] as const
export type NotOkKind = (typeof NOT_OK_KINDS)[number]

/** Why an entry is not OK yet, one reason each; in words: designText.ts reasonText */
export type DesignReason =
  | { kind: 'unchecked'; code: 'neverChecked' }
  | { kind: 'unchecked'; code: 'noCriterion' }
  | { kind: 'unchecked'; code: 'criterionUnknown'; part: string; why: UnknownWhy; step?: string }
  | { kind: 'unchecked'; code: 'isolated' }
  | { kind: 'uncertain'; code: 'known'; known: Extract<HowKnown, 'assumed' | 'open'> }
  | { kind: 'uncertain'; code: 'decidedBy'; agent: Exclude<Agent, 'person'> }
  | { kind: 'uncertain'; code: 'viaScript' }
  | { kind: 'uncertain'; code: 'viaAssistant' }
  | { kind: 'uncertain'; code: 'openQuestion' }
  | { kind: 'uncertain'; code: 'restsOnProposal'; entry: string }
  | { kind: 'uncertain'; code: 'restsOnQuestion'; entry: string }
  | { kind: 'outdated'; code: 'changed'; link: DesignLink; aspects: string[] }
  | { kind: 'outdated'; code: 'missing'; link: DesignLink; ambiguous: boolean }
  | { kind: 'outdated'; code: 'missingEntry'; entry: string; relation: RelationKind }
  | { kind: 'outdated'; code: 'supersededSource'; entry: string }
  // `of`: the entry whose mark it is, so its words read the mark in either language (decision 0423)
  | { kind: 'outdated'; code: 'marked'; reason: string; of?: DesignEntry }
  | { kind: 'contradictory'; code: 'notMetInModel'; part: string; step?: string }
  | { kind: 'contradictory'; code: 'supersedesLive'; entry: string }
  | { kind: 'contradictory'; code: 'cycle'; entry: string }

export type CheckResult = 'met' | 'notMet' | 'unknown'
/**
 * Why a criterion is unknown or not met on a part; at a step (an entry that names one): notInstalled, not yet installed
 * after it; stepMissing, the step is gone; and for "stands": needsSupport, it needs a temporary support there (or is
 * not carried in the finished piece); notRated, the statics cannot rate it
 */
export type UnknownWhy = 'missing' | 'notCounted' | 'notBuilt' | 'noRole' | 'noPart' | 'notInstalled' | 'stepMissing' | 'needsSupport' | 'notRated' | 'computing'

export interface PartResult {
  partId: string
  result: CheckResult
  /** the value the criterion read (a dimension), live from the model */
  value?: number
  why?: UnknownWhy
  /** checked as built after this step (its id): the entry names it; missing: the finished piece */
  step?: string
}

/** The statics a criterion "stands" reads, worked out once per version of the model and only when asked; null: not
 *  worked out yet (StaticsSource) */
interface StaticsOf {
  finished: () => StaticSimulation | null
  at: (stepIndex: number) => BuildState | null
}

/**
 * Where the statics a criterion "stands" reads come from, when not worked out here (decision 0260): the window hands
 * over what its background runs have (components/findings/designFindings), so the report never runs the statics on
 * the window's thread. Null where a run for the project is not there yet: the criterion is unknown ("being worked out")
 * until it is. `version`: an object that is another one once a run arrives, so a report made before is not kept;
 * `subscribe`: called when it may be. Without a source (a script, a test) the statics are worked out here.
 */
export interface StaticsSource {
  finished: (project: Project) => StaticSimulation | null
  at: (project: Project, stepIndex: number) => BuildState | null
  version: () => object
  subscribe: (listener: () => void) => () => void
}
let source: StaticsSource | null = null
/** The window's source of the statics (null: worked out here) */
export function setStaticsSource(s: StaticsSource | null): void {
  source = s
}
const NO_SOURCE = {}
/** What the statics handed over are now: a report is kept per version (designReport) */
export const staticsVersion = (): object => source?.version() ?? NO_SOURCE
/** Listens for a change of the statics handed over (none without a source) */
export const subscribeStatics = (listener: () => void): (() => void) => source?.subscribe(listener) ?? (() => {})

const staticsCache = new WeakMap<Project, StaticsOf>()
function staticsOf(project: Project): StaticsOf {
  if (source) {
    const from = source
    return { finished: () => from.finished(project), at: (i) => from.at(project, i) }
  }
  const hit = staticsCache.get(project)
  if (hit) return hit
  let finished: StaticSimulation | null = null
  const states = new Map<number, BuildState>()
  const s: StaticsOf = {
    finished: () => (finished ??= finishedState(project)),
    at: (i) => { if (!states.has(i)) states.set(i, buildState(project, i, s.finished()!)); return states.get(i)! }
  }
  staticsCache.set(project, s)
  return s
}

/** Where a criterion is checked: as built after a step (its place in the order), with the parts installed by then */
export interface CheckAt {
  stepIndex: number
  installed: ReadonlySet<string>
}

const installedCache = new WeakMap<Project, Map<number, Set<string>>>()
/** The parts installed up to a step (utils/buildStates installedUpTo), once per version of the model */
function installedOf(project: Project, stepIndex: number): Set<string> {
  let m = installedCache.get(project)
  if (!m) { m = new Map(); installedCache.set(project, m) }
  if (!m.has(stepIndex)) m.set(stepIndex, installedUpTo(project, stepIndex))
  return m.get(stepIndex)!
}

export interface LinkReport {
  link: DesignLink
  found: ResolvedLink
  /** aspects changed since it was written or checked (empty: none, or never fingerprinted) */
  changed: string[]
}

export interface EntryReport {
  entry: DesignEntry
  superseded: boolean
  /** the entries that supersede it */
  supersededBy: string[]
  /** through which door it came, as it stands (designModel entryDoor): the window, a script, confirmed in the window, or not known */
  door: EntryDoor
  links: LinkReport[]
  /** per part the entry points at, when it has a criterion */
  results: PartResult[]
  /** over all its parts; null: no criterion */
  result: CheckResult | null
  reasons: DesignReason[]
  notOk: NotOkKind[]
  /** decided, not yet entered in the model */
  open: boolean
  /** something it rests on changed or is gone, or it is marked: to be looked at again */
  toCheck: boolean
  /** points at an id the model or the file does not have */
  missing: boolean
}

export interface DesignReport {
  entries: EntryReport[]
  byId: Map<string, EntryReport>
  /** the entries that point at each part, superseded ones included */
  byPart: Map<string, EntryReport[]>
  /** the entries that name each assembly step (by its id), superseded ones included: checked as built after it */
  byStep: Map<string, EntryReport[]>
  /** the file names another project than the one open (copies share an id: a hint) */
  otherProject: string | null
}

const RESTS_ON: ReadonlySet<RelationKind> = new Set(['reads', 'dependsOn'])

/**
 * One criterion on one part, against the model now; with `at`, as built after a step: a part not installed by then
 * does not meet it, a joint counts only once both its parts are in, and "stands" reads that step's build state.
 */
export function evaluateCheck(check: DesignCheck, board: Board, index: ModelIndex, assemblyId: string | undefined, at?: CheckAt): Omit<PartResult, 'partId'> {
  if (at) {
    const asm = index.project.assemblies.find((a) => a.id === assemblyId)
    if (!asm || !assemblyCounts(asm)) return { result: 'unknown', why: 'notCounted' }
    if (!at.installed.has(board.id)) return { result: 'notMet', why: 'notInstalled' }
  }
  switch (check.kind) {
    case 'stands': {
      const s = staticsOf(index.project)
      const finished = s.finished()
      if (!finished) return { result: 'unknown', why: 'computing' }
      const r = finished.results.get(board.id)
      if (!r) return { result: 'unknown', why: 'notCounted' }
      if (r.status === 'notChecked') return { result: 'unknown', why: 'notRated' }
      if (r.status === 'unsupported' || r.loadPath) return { result: 'notMet', why: 'needsSupport' }
      if (!at) return { result: 'met' }
      const st = s.at(at.stepIndex)
      if (!st) return { result: 'unknown', why: 'computing' }
      if (st.notChecked.includes(board.id)) return { result: 'unknown', why: 'notRated' }
      const needs = st.needSupport.some((n) => n.id === board.id) || st.pathBroken.includes(board.id) || st.tips.some((p) => p.ids.includes(board.id))
      return needs ? { result: 'notMet', why: 'needsSupport' } : { result: 'met' }
    }
    case 'jointType': {
      if (!at) break
      const has = countingJoints(index.project.assemblies).some((j) => j.type === check.type &&
        ((j.boardA === board.id && at.installed.has(j.boardB)) || (j.boardB === board.id && at.installed.has(j.boardA))))
      return { result: has ? 'met' : 'notMet' }
    }
  }
  return evaluateFinished(check, board, index, assemblyId)
}

function evaluateFinished(check: DesignCheck, board: Board, index: ModelIndex, assemblyId: string | undefined): Omit<PartResult, 'partId'> {
  switch (check.kind) {
    case 'stands':
      return evaluateCheck(check, board, index, assemblyId)
    case 'dimension': {
      const value = check.field === 'thickness' ? boardFace(board).thickness : (partFieldValue(board, check.field) as number)
      // a rounding error of a drag (600.0000001) is no miss
      const eps = 1e-6
      const met = (check.min === undefined || value >= check.min - eps) && (check.max === undefined || value <= check.max + eps)
      return { result: met ? 'met' : 'notMet', value }
    }
    case 'jointType': {
      // which joints count: utils/activeParts; a part of an unticked assembly has none that count
      const asm = index.project.assemblies.find((a) => a.id === assemblyId)
      if (!asm || !assemblyCounts(asm)) return { result: 'unknown', why: 'notCounted' }
      const has = countingJoints(index.project.assemblies).some((j) => (j.boardA === board.id || j.boardB === board.id) && j.type === check.type)
      return { result: has ? 'met' : 'notMet' }
    }
    case 'machining': {
      const steps = partMachining(board, jointMachiningOf(index.project.assemblies))
        .filter((s) => s.step.kind === check.machining && (!check.face || s.step.face === check.face) && (!check.edge || s.step.edge === check.edge))
      if (steps.some(isBuilt)) return { result: 'met' }
      return steps.length ? { result: 'notMet', why: 'notBuilt' } : { result: 'notMet' }
    }
    case 'role':
      return board.role === check.role ? { result: 'met' } : { result: 'notMet', ...(board.role ? {} : { why: 'noRole' as const }) }
  }
}

/**
 * The record that decided an entry: the last one that set it to decided; none while it never was. Putting an entry into
 * the model is no decision (decision 0245): a script or a tool that moves a person's decision there did not take it, so
 * that record is never read as the one that decided (inModelRecord says who put it there).
 */
export function decidedRecord(e: DesignEntry): DesignHistoryRecord | undefined {
  return [...(e.history ?? [])].reverse().find((h) => h.status === 'decided')
}

/** The record that put an entry into the model: the last one that set it to "in the model"; none while it never was */
export function inModelRecord(e: DesignEntry): DesignHistoryRecord | undefined {
  return [...(e.history ?? [])].reverse().find((h) => h.status === 'inModel')
}

/** The agent that decided an entry: who set it to decided, else who wrote it (its provenance); never who put it into the
 *  model (decision 0245) */
export function decidedBy(e: DesignEntry): Agent | undefined {
  return decidedRecord(e)?.agent ?? e.provenance?.agent
}

const reportCache = new WeakMap<DesignFile, WeakMap<Project, WeakMap<object, WeakMap<object, DesignReport>>>>()
/** The place in the cache of a report worked out without findings */
const NO_FINDINGS = {}

/**
 * The report of every entry against the model now; worked out once per version of entries, model, findings and the
 * statics handed over (StaticsSource).
 * `findings`: the findings of the checks as they are now, for the entries that point at one (utils/findingStates
 * findingsNow); those of another version of the model are not read.
 */
export function designReport(design: DesignFile, project: Project, findings?: FindingsNow | null): DesignReport {
  const now = findings && findings.project === project ? findings : null
  const version = staticsVersion()
  let inner = reportCache.get(design)
  let byFindings = inner?.get(project)
  let byVersion = byFindings?.get(now ?? NO_FINDINGS)
  const hit = byVersion?.get(version)
  if (hit) return hit
  const report = buildReport(design, project, now)
  if (!inner) { inner = new WeakMap(); reportCache.set(design, inner) }
  if (!byFindings) { byFindings = new WeakMap(); inner.set(project, byFindings) }
  if (!byVersion) { byVersion = new WeakMap(); byFindings.set(now ?? NO_FINDINGS, byVersion) }
  byVersion.set(version, report)
  return report
}

function buildReport(design: DesignFile, project: Project, findings: FindingsNow | null): DesignReport {
  const index = modelIndex(project, findings)
  const byId = new Map(design.entries.map((e) => [e.id, e]))
  const supersededBy = new Map<string, string[]>()
  const pointedAt = new Set<string>()
  for (const e of design.entries) {
    for (const r of e.relations ?? []) {
      pointedAt.add(r.to)
      if (r.kind === 'supersedes') supersededBy.set(r.to, [...(supersededBy.get(r.to) ?? []), e.id])
    }
  }
  const inCycle = (id: string): boolean => {
    const seen = new Set<string>()
    const walk = (at: string): boolean => (byId.get(at)?.relations ?? []).some((r) => {
      if (r.kind !== 'supersedes') return false
      if (r.to === id) return true
      if (seen.has(r.to)) return false
      seen.add(r.to)
      return walk(r.to)
    })
    return walk(id)
  }

  const entries = design.entries.map((e): EntryReport => {
    const superseded = e.status === 'superseded'
    const links: LinkReport[] = (e.links ?? []).map((link) => {
      const found = resolveLink(index, link)
      return { link, found, changed: found.exists ? changedAspects(index, link) ?? [] : [] }
    })
    const base = { entry: e, superseded, supersededBy: supersededBy.get(e.id) ?? [], links, door: entryDoor(e) }
    if (superseded) {
      // kept and shown, never used: nothing of it is evaluated or counted
      return { ...base, results: [], result: null, reasons: [], notOk: [], open: false, toCheck: false, missing: false }
    }
    const reasons: DesignReason[] = []
    for (const l of links) {
      // a finding that is not known (no findings handed in, its check not worked out) is neither gone nor there
      if (l.found.unknown) continue
      if (!l.found.exists) reasons.push({ kind: 'outdated', code: 'missing', link: l.link, ambiguous: !!l.found.ambiguous })
      else if (l.changed.length) reasons.push({ kind: 'outdated', code: 'changed', link: l.link, aspects: l.changed })
    }
    for (const r of e.relations ?? []) {
      const other = byId.get(r.to)
      if (!other) { reasons.push({ kind: 'outdated', code: 'missingEntry', entry: r.to, relation: r.kind }); continue }
      if (r.kind === 'supersedes') {
        if (other.status !== 'superseded') reasons.push({ kind: 'contradictory', code: 'supersedesLive', entry: other.id })
        continue
      }
      if (!RESTS_ON.has(r.kind)) continue
      if (other.status === 'superseded') reasons.push({ kind: 'outdated', code: 'supersededSource', entry: other.id })
      else if (other.kind === 'question') reasons.push({ kind: 'uncertain', code: 'restsOnQuestion', entry: other.id })
      else if (other.status === 'proposed' && (e.status === 'decided' || e.status === 'inModel')) reasons.push({ kind: 'uncertain', code: 'restsOnProposal', entry: other.id })
    }
    // text-ok: the reason as the entry holds it; said in a language from the entry (`of`, designText reasonText)
    if (e.toCheck) reasons.push({ kind: 'outdated', code: 'marked', reason: e.toCheck, of: e })
    if (inCycle(e.id)) reasons.push({ kind: 'contradictory', code: 'cycle', entry: e.id })

    // the criterion on every part it points at; with steps named, as built after each of them
    const results: PartResult[] = []
    if (e.check) {
      const steps = links.filter((l) => l.link.kind === 'step')
      for (const l of links) {
        if (l.link.kind !== 'part') continue
        if (!steps.length) {
          if (!l.found.board) results.push({ partId: l.link.id, result: 'unknown', why: 'missing' })
          else results.push({ partId: l.link.id, ...evaluateCheck(e.check, l.found.board, index, l.found.assemblyId) })
          continue
        }
        for (const s of steps) {
          const step = s.link.id
          if (!l.found.board) results.push({ partId: l.link.id, step, result: 'unknown', why: 'missing' })
          else if (s.found.stepIndex === undefined) results.push({ partId: l.link.id, step, result: 'unknown', why: 'stepMissing' })
          else {
            const at = { stepIndex: s.found.stepIndex, installed: installedOf(project, s.found.stepIndex) }
            results.push({ partId: l.link.id, step, ...evaluateCheck(e.check, l.found.board, index, l.found.assemblyId, at) })
          }
        }
      }
      if (!results.length) results.push({ partId: '', result: 'unknown', why: 'noPart' })
    }
    const result: CheckResult | null = !e.check ? null
      : results.some((r) => r.result === 'notMet') ? 'notMet'
        : results.some((r) => r.result === 'unknown') ? 'unknown' : 'met'
    if (e.kind === 'requirement' && !e.check) reasons.push({ kind: 'unchecked', code: 'noCriterion' })
    for (const r of results) {
      const step = r.step ? { step: r.step } : {}
      if (r.result === 'unknown') reasons.push({ kind: 'unchecked', code: 'criterionUnknown', part: r.partId, why: r.why ?? 'noPart', ...step })
      if (r.result === 'notMet' && e.status === 'inModel') reasons.push({ kind: 'contradictory', code: 'notMetInModel', part: r.partId, ...step })
    }
    if (links.length && e.kind !== 'question' && !e.checked) reasons.push({ kind: 'unchecked', code: 'neverChecked' })
    if (!links.length && !(e.relations ?? []).length && !pointedAt.has(e.id)) reasons.push({ kind: 'unchecked', code: 'isolated' })
    if (e.known === 'assumed' || e.known === 'open') reasons.push({ kind: 'uncertain', code: 'known', known: e.known })
    const agent = decidedBy(e)
    // a person's word accepted it as it stands (decision 0444): an AI's or a tool's decision has a person behind it now
    if ((e.status === 'decided' || e.status === 'inModel') && (agent === 'ai' || agent === 'tool') && base.door !== 'byWord' && !acceptedNow(e)) reasons.push({ kind: 'uncertain', code: 'decidedBy', agent })
    // it reads as a person's decision, but a script entered it and no person has confirmed it in the window (decision 0194)
    else if ((e.status === 'decided' || e.status === 'inModel') && base.door === 'script') reasons.push({ kind: 'uncertain', code: 'viaScript' })
    // the same for one the assistant entered: a person set its status in the window, which is no confirmation (decision 0342)
    else if ((e.status === 'decided' || e.status === 'inModel') && base.door === 'assistant') reasons.push({ kind: 'uncertain', code: 'viaAssistant' })
    if (e.kind === 'question') reasons.push({ kind: 'uncertain', code: 'openQuestion' })

    const notOk = NOT_OK_KINDS.filter((k) => reasons.some((r) => r.kind === k))
    return {
      ...base, results, result, reasons, notOk,
      open: e.status === 'decided',
      toCheck: notOk.includes('outdated'),
      missing: reasons.some((r) => r.code === 'missing' || r.code === 'missingEntry')
    }
  })

  const byPart = new Map<string, EntryReport[]>()
  for (const r of entries) {
    for (const id of new Set(r.links.filter((l) => l.link.kind === 'part').map((l) => l.link.id))) {
      byPart.set(id, [...(byPart.get(id) ?? []), r])
    }
    // a cutout belongs to its part, and so does an entry about it
    for (const l of r.links) {
      const host = l.found.host?.id
      if (host && !(byPart.get(host) ?? []).includes(r)) byPart.set(host, [...(byPart.get(host) ?? []), r])
    }
  }
  const byStep = new Map<string, EntryReport[]>()
  for (const r of entries) {
    for (const id of new Set(r.links.filter((l) => l.link.kind === 'step').map((l) => l.link.id))) byStep.set(id, [...(byStep.get(id) ?? []), r])
  }
  const otherProject = design.project?.id && design.project.id !== project.id ? design.project.id : null
  return { entries, byId: new Map(entries.map((r) => [r.entry.id, r])), byPart, byStep, otherProject }
}

export interface PartSummary {
  /** the entries that concern the part and are in use */
  entries: EntryReport[]
  /** superseded entries about it: shown apart, never used */
  superseded: EntryReport[]
  counts: Record<NotOkKind, number>
  results: Record<CheckResult, number>
}

/** What the entries say about one part, summarised: per kind of "not OK yet" and per criterion result */
export function partSummary(report: DesignReport, partId: string): PartSummary {
  const all = report.byPart.get(partId) ?? []
  const entries = all.filter((r) => !r.superseded)
  const counts = Object.fromEntries(NOT_OK_KINDS.map((k) => [k, entries.filter((r) => r.notOk.includes(k)).length])) as Record<NotOkKind, number>
  const results: Record<CheckResult, number> = { met: 0, notMet: 0, unknown: 0 }
  for (const r of entries) for (const p of r.results) if (p.partId === partId) results[p.result]++
  return { entries, superseded: all.filter((r) => r.superseded), counts, results }
}

export const DESIGN_FILTERS = ['all', 'open', 'toCheck', 'missing', 'notOk', 'proposed'] as const
/** A filter of the panel: one of the list above, or one kind of "not OK yet" (the panel splits "not OK" by kind) */
export type DesignFilter = (typeof DESIGN_FILTERS)[number] | NotOkKind

/** The entries a filter shows; superseded ones only under "all", after the others */
export function filterEntries(report: DesignReport, filter: DesignFilter): EntryReport[] {
  const live = report.entries.filter((r) => !r.superseded)
  switch (filter) {
    case 'all': return [...live, ...report.entries.filter((r) => r.superseded)]
    case 'open': return live.filter((r) => r.open)
    case 'toCheck': return live.filter((r) => r.toCheck)
    case 'missing': return live.filter((r) => r.missing)
    case 'notOk': return live.filter((r) => r.notOk.length > 0)
    case 'proposed': return live.filter((r) => r.entry.status === 'proposed')
    case 'unchecked': case 'uncertain': case 'outdated': case 'contradictory': return live.filter((r) => r.notOk.includes(filter))
  }
}

/** How many entries in use are not OK yet, per kind, and how many are open: for the HUD light */
export function designCounts(report: DesignReport): { notOk: number; toCheck: number; open: number; total: number } {
  const live = report.entries.filter((r) => !r.superseded)
  return { notOk: live.filter((r) => r.notOk.length > 0).length, toCheck: live.filter((r) => r.toCheck).length, open: live.filter((r) => r.open).length, total: live.length }
}
