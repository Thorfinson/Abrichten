import type { Board, Project } from '../types/furniture'
import type { StaticSimulation } from '../services/static-sim'
import { DEFAULT_PAYLOAD_KG } from '../services/static-calc'
import { notCheckedText, unsureText, unsupportedText, loadPathText, fittingsText, freeTopText, sectionText, bearingText, type Translate } from '../services/contactText'
import { hardwareById, hardwareName } from '../data/hardware'
import { ratedText } from './staticReason'
import { activeAssemblies, assemblyCounts } from './activeParts'
import { answerText, NOT_CHECKED_OF_PIECE, problemPlaces, staticAnswer, staticCounts, type ProblemPlace, type StaticAnswer, type StaticCounts } from './staticLevels'
import { collectFindings, withDesignFindings, type DesignFinding, type Finding, type FindingKind, type FindingList, type Severity, type T } from './findings'
import { findingsNow, type FindingsNow } from './findingStates'
import { partLabelsIn, partTitle } from './partLabel'
import { saidText } from './saidText'
import { printTextsOf } from './textMarks'
import type { Lang } from '../types/furniture'
import { isSpatialQuery, queryParts, type SpatialQuery } from './spatialQuery'
import type { Texts } from './texts'

/*
 * The reading interface (decision 0224, spec 11 part 2): the statics and the list of findings as the window computes
 * and words them, and the spatial questions, for whoever reads the model without the window's views — a script
 * (scripts/evaluate-project.mjs reads a file, runs the statics and hands both in) and the assistant in the window (which
 * hands in the project the window holds and the window's own run of the statics). One wording of a result for both:
 * the same fields, the same fixed words, the same sentences. Nothing here runs the statics or reads a file, and
 * nothing here reads the design module: its entries come in as the list's own type (DesignEntriesRead).
 *
 * How to read a part: `verdict`, never `status` alone. `status` is the rating of the part's own bending; `verdict` is
 * 'ok' only when nothing about the part asks for a look and nothing is in doubt. A part rated ok whose numbers are
 * unsure has the verdict 'unknown'. An appliance placeholder (`appliance`) is not computed: its 'ok' says only that its
 * supports hold it, and its `why` says so.
 *
 * How to read the whole: `statics.verdict` is about the parts, one by one. 'partsHold' never means that the piece holds:
 * `statics.notChecked` names what no verdict covers (the joints' strength, whether the piece stands stiff sideways), and
 * `statics.answer` is the window's sentence, which says both. `ok` is "nothing found that needs a look", no more.
 */

/** The payload per shelf the window starts with (the statics legend's start value), for the script beside this interface */
export { DEFAULT_PAYLOAD_KG }

/**
 * The contract: the version of this interface, the fields of a result and the values that are fixed words. A change to
 * any of them is a new version. Texts (`text`, `why`, `answer`, `limits`) are the app's own sentences in the language asked for
 * and are for people: a tool does not parse them.
 */
export const INTERFACE = Object.freeze({
  // 2 (decision 0471): the verdict 'holds' is 'partsHold'; the answer in words, what it does not cover, and which part is an appliance
  version: 2,
  result: ['ok', 'interface', 'code', 'file', 'sha256', 'format', 'scope', 'payloadKg', 'statics', 'findings', 'lines'],
  code: ['version', 'sources'],
  scope: ['kind', 'assemblies', 'leftOut', 'parts'],
  scopeKinds: ['counting', 'all'],
  statics: ['verdict', 'answer', 'notChecked', 'counts', 'limits', 'parts', 'problems'],
  staticsVerdicts: ['none', 'fails', 'unsure', 'warnings', 'partsHold'],
  staticsNotChecked: NOT_CHECKED_OF_PIECE,
  part: ['id', 'label', 'name', 'status', 'appliance', 'unsure', 'verdict', 'why'],
  statuses: ['ok', 'warning', 'critical', 'unsupported', 'notChecked'],
  partVerdicts: ['ok', 'look', 'unknown'],
  problem: ['id', 'kind', 'text'],
  problemKinds: ['critical', 'unsupported', 'pathBroken', 'jointAir', 'contact', 'notChecked', 'unsure'],
  findings: ['list', 'pending', 'absent'],
  finding: ['key', 'kind', 'severity', 'partIds', 'text'],
  severities: ['critical', 'warning', 'unknown', 'notChecked', 'info']
})

/**
 * The contract of a spatial question (queryAnswer): its own version, beside INTERFACE, which it leaves as it is.
 * `box` is the box around the part in the room's axes, mm; `turned` says that the part is turned at an angle and was
 * found by that box, which is larger than the part.
 */
export const QUERY_INTERFACE = Object.freeze({
  version: 1,
  result: ['ok', 'interface', 'code', 'file', 'sha256', 'format', 'scope', 'query', 'parts', 'lines'],
  query: ['region', 'inside', 'at', 'notAt'],
  part: ['id', 'label', 'name', 'assemblyId', 'role', 'box', 'turned']
})

export interface EvaluationWords {
  t: T
  lang: 'de' | 'en'
  /**
   * The project's texts in `lang` (spec 13): a part's label and name, an assembly's name, and every text a finding
   * names are said through it (the assistant's, assistant/toldTexts). Missing — a script's reading of a file — they are
   * said by the print rule in `lang` (resolverOf): a text with none in `lang` stands in the other with its tag.
   */
  tx?: Texts
}

/** The one resolver an evaluation says a project's texts through: the one handed in, or the print rule in a language
 *  (utils/textMarks printTextsOf; in a project that states no language for its texts, as the file holds them) */
const resolverOf = (project: Project, by: Texts | Lang): Texts => (typeof by === 'string' ? printTextsOf(project, by) : by)

/** A part's label and name, and an assembly's, as an evaluation names them: through its resolver */
function namesOf(project: Project, tx: Texts): { labels: Map<string, string>; part: (b: Board) => string; assembly: (a: { id: string; name: string }) => string } {
  const byId = new Map(project.assemblies.map((a) => [a.id, a]))
  return {
    labels: partLabelsIn(project.assemblies, tx),
    part: (b) => saidText(tx, 'board', b, 'name'),
    // text-ok: an id that is no assembly of the project keeps the name it was handed
    assembly: (a) => { const held = byId.get(a.id); return held ? saidText(tx, 'assembly', held, 'name') : a.name }
  }
}

export type PartVerdict = 'ok' | 'look' | 'unknown'
export interface EvaluatedPart {
  id: string
  label: string
  name: string
  status: string
  /** An appliance placeholder: not computed itself, its status says only whether its supports hold it */
  appliance: boolean
  unsure: boolean
  verdict: PartVerdict
  why: string[]
}
export interface EvaluatedStatics {
  verdict: StaticAnswer['verdict']
  /** The window's short answer: what was computed and, in the same sentence, what never is */
  answer: string
  /** What the verdict does not cover, whatever it says (utils/staticLevels) */
  notChecked: readonly string[]
  counts: StaticCounts
  limits: string
  parts: EvaluatedPart[]
  problems: { id: string; kind: ProblemPlace['kind']; text: string }[]
}
export interface EvaluatedFinding { key: string; kind: FindingKind; severity: Severity; partIds: string[]; text: string }
export interface EvaluatedFindings { list: EvaluatedFinding[]; pending: FindingKind[]; absent: FindingKind[] }
export interface EvaluationScope { kind: 'counting' | 'all'; assemblies: { id: string; name: string }[]; leftOut: { id: string; name: string }[]; parts: number }

/**
 * The entries not OK yet of the design module, as the list of findings reads them (utils/findings DesignFinding), handed
 * in by the caller: a script reads the entries file beside the project file, the window its design store. `findings`
 * null: no entries, the check is not there. `unread`: entries are there and cannot be used, so their check was not
 * worked out — never "not there".
 */
export interface DesignEntriesRead {
  findings: DesignFinding[] | null
  unread: boolean
}

/** The project in the scope asked for: the assemblies that count (the tick), or with `all` every one */
export function inScope(loaded: Project, all: boolean): Project {
  return all ? { ...loaded, assemblies: loaded.assemblies.map((a) => (assemblyCounts(a) ? a : { ...a, visible: true })) } : loaded
}

/** What a problem kind means for the part: to look at, or not known */
const UNKNOWN_KINDS = new Set<ProblemPlace['kind']>(['notChecked', 'unsure'])

/** What an evaluation worked out before the entries are read against it */
export interface Evaluation {
  scope: EvaluationScope
  payloadKg: number
  statics: EvaluatedStatics
  /** the one list of findings without the entries (utils/findings): what this run worked out, the rest named as pending */
  checked: FindingList
  /** the findings of the other checks as this run worked them out, for an entry that points at one (decision 0233) */
  now: FindingsNow
  /** a part as the app names it: its label and name */
  title: (id: string) => string
}

/**
 * A project in its scope (inScope) and one run of the statics on it, worded as the window words them: the scope named,
 * a verdict per part that hands "unsure" on, the window's "problems only" filter in its order (utils/staticLevels
 * problemPlaces), and the one list of findings of what this run worked out; the checks it did not work out (the checks
 * of the assembly steps, the drilling list, the cross-checks of the outputs) are named as pending or absent, never read
 * as "nothing found".
 */
export function evaluate(project: Project, sim: StaticSimulation, o: EvaluationWords & { all?: boolean; payloadKg?: number }): Evaluation {
  const { t, lang } = o
  const all = o.all ?? false
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const tx = o.tx ?? resolverOf(project, lang)
  const names = namesOf(project, tx)
  const named = (a: { id: string; name: string }): { id: string; name: string } => ({ id: a.id, name: names.assembly(a) })
  const scope: EvaluationScope = {
    kind: all ? 'all' : 'counting',
    assemblies: project.assemblies.filter(assemblyCounts).map(named),
    leftOut: project.assemblies.filter((a) => !assemblyCounts(a)).map(named),
    parts: boards.length
  }
  const labels = names.labels
  const byId = new Map<string, Board>(boards.map((b) => [b.id, b]))
  const title = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), names.part(b)) : id }
  const kg = (v: number): string => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  const words = t as unknown as Translate
  // a fitting by its name, as the window's statics view names it (decision 0303)
  const hardwareOf = (id: string): string => { const item = hardwareById(id, project.customHardware); return item ? hardwareName(item, lang) : id }
  // the "problems only" filter of the window (utils/staticLevels problemPlaces), in its order
  const places = problemPlaces(sim)
  const placeOf = new Map(places.map((p) => [p.id, p.kind]))
  const parts = [...sim.results.values()].map((r): EvaluatedPart => {
    const kind = placeOf.get(r.boardId)
    const unsure = !!r.unsure?.length
    const why = [
      r.status === 'notChecked' ? notCheckedText(r, words, kg) : null,
      r.appliance && r.status !== 'unsupported' ? words('sim.applianceNote') : null, freeTopText(r, words),
      ratedText(r, words, lang, title),
      unsupportedText(r, words, title), fittingsText(r, words, hardwareOf), loadPathText(r, words, title),
      ...(r.unsure ?? []).map((u) => unsureText(u, words, title, kg)),
      sectionText(r, words, title), bearingText(r, words, title)
    ].filter((line): line is string => !!line)
    // ok only when nothing asks for a look and nothing is in doubt; a doubt is never ok, whatever the rating
    const verdict: PartVerdict = kind && !UNKNOWN_KINDS.has(kind) ? 'look' : r.status === 'warning' ? 'look' : kind || unsure ? 'unknown' : 'ok'
    const b = byId.get(r.boardId)
    return { id: r.boardId, label: labels.get(r.boardId) ?? '', name: b ? names.part(b) : '', status: r.status, appliance: r.appliance === true, unsure, verdict, why }
  }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const problems = places.map((p) => ({ id: p.id, kind: p.kind, text: `${title(p.id)}: ${t(`sim.level.place.${p.kind}`)}` }))
  const statics: EvaluatedStatics = {
    verdict: staticAnswer(sim).verdict, answer: answerText(sim, words, lang), notChecked: NOT_CHECKED_OF_PIECE,
    counts: staticCounts(sim), limits: t('sim.limits'), parts, problems
  }
  // the one list of findings (utils/findings): what this run worked out; the rest is named as pending, never as none.
  // The entries are read after the other checks, against their findings, and their own findings added last (withEntries)
  const checked = collectFindings(project, { t, lang, unit: project.displayUnit, part: title, tx }, { statics: sim, design: null, crossChecks: null })
  return { scope, payloadKg: o.payloadKg ?? DEFAULT_PAYLOAD_KG, statics, checked, now: findingsNow(checked, project), title }
}

const asEvaluated = (f: Finding): EvaluatedFinding => ({ key: f.key, kind: f.kind, severity: f.severity, partIds: f.partIds, text: f.text })

/** The findings of a list as the interface hands them on: the contract's fields, and what was not worked out */
export function evaluatedFindings(found: FindingList, unread = false): EvaluatedFindings {
  return {
    list: found.findings.map(asEvaluated),
    // entries that are there and cannot be read: their check was not worked out, which is not "there is none"
    pending: unread ? [...found.pending, 'design'] : found.pending,
    absent: unread ? found.absent.filter((k) => k !== 'design') : found.absent
  }
}

export interface EvaluationResult {
  findings: EvaluatedFindings
  /** the lines a person reads, after the head line: the answer of the statics, its problems, then what asks for a look */
  lines: string[]
  /** evaluated, and nothing it found needs a look; what the statics never checks (statics.notChecked) is not in it */
  ok: boolean
}

/** An evaluation with the entries read against it: the list of findings, the lines, and whether anything needs a look */
export function withEntries(ev: Evaluation, entries: DesignEntriesRead): EvaluationResult {
  const findings = evaluatedFindings(withDesignFindings(ev.checked, entries.findings), entries.unread)
  const open = findings.list.filter((f) => f.severity !== 'info')
  return {
    findings,
    lines: [ev.statics.answer, ...ev.statics.problems.map((p) => p.text), ...open.map((f) => `[${f.severity}] ${f.text}`)],
    ok: ev.statics.parts.every((p) => p.verdict === 'ok') && open.length === 0
  }
}

/** The head line of an evaluation: data, not a sentence; the verdict never without what it does not cover */
export const evaluationHead = (ev: Pick<Evaluation, 'statics' | 'scope'>): string =>
  `statics: ${verdictHead(ev.statics.verdict)} · scope: ${ev.scope.kind} · parts: ${ev.scope.parts}`

/** A verdict as a head line of data says it, with what no verdict covers: "partsHold (not checked: joints, sideways)" */
export const verdictHead = (verdict: StaticAnswer['verdict']): string => `${verdict} (not checked: ${NOT_CHECKED_OF_PIECE.join(', ')})`

export interface QueriedPart {
  id: string
  label: string
  name: string
  assemblyId: string
  role: string | null
  box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
  turned: boolean
}
export interface QueryAnswer {
  scope: { kind: 'counting' | 'all'; parts: number }
  query: SpatialQuery
  parts: QueriedPart[]
  /** the lines a person reads, after the head line */
  lines: string[]
}

const round = (v: number): number => Math.round(v * 1000) / 1000

/**
 * The parts that count in a project in its scope and meet a query (utils/spatialQuery queryParts), each as the
 * interface names a part: its id, label and name, its assembly, its role, the box around it. With an empty query:
 * every part that counts — a list, which is no answer to a spatial question (queryAnswer). Label and name through the
 * resolver `by`, or by the print rule in the language `by` names (spec 13); by default in the language the project's
 * texts are written in, as the file holds them.
 */
export function queriedParts(project: Project, query: SpatialQuery = {}, by: Texts | Lang = project.textLanguage ?? 'de'): QueriedPart[] {
  const names = namesOf(project, resolverOf(project, by))
  const corner = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({ x: round(p.x), y: round(p.y), z: round(p.z) })
  return queryParts(project, query).map((f): QueriedPart => ({ id: f.board.id, label: names.labels.get(f.board.id) ?? '', name: names.part(f.board), assemblyId: f.assemblyId,
    role: f.board.role ?? null, box: { min: corner(f.box.min), max: corner(f.box.max) }, turned: f.turned }))
}

/**
 * A spatial question about a project in its scope (utils/spatialQuery): the parts in a region, at a plane, at one plane
 * and not another. `query`: { region?: { min: {x?, y?, z?}, max: {…} }, inside?, at?: {x?, y?, z?}, notAt?: {…} }.
 * Null for a query that asks for nothing: it would list every part as "found". The parts named in `lang` (queriedParts).
 */
export function queryAnswer(project: Project, query: SpatialQuery, all = false, by?: Texts | Lang): QueryAnswer | null {
  if (!isSpatialQuery(query)) return null
  const scope: QueryAnswer['scope'] = { kind: all ? 'all' : 'counting', parts: activeAssemblies(project).reduce((n, a) => n + a.boards.length, 0) }
  const asked: SpatialQuery = { ...(query.region ? { region: query.region } : {}), ...(query.inside ? { inside: true } : {}), ...(query.at ? { at: query.at } : {}), ...(query.notAt ? { notAt: query.notAt } : {}) }
  const parts = queriedParts(project, query, by)
  const mm = (v: number): string => String(round(v))
  const lines = parts.map((p) => `${partTitle(p.label, p.name)}: x ${mm(p.box.min.x)}–${mm(p.box.max.x)}, y ${mm(p.box.min.y)}–${mm(p.box.max.y)}, z ${mm(p.box.min.z)}–${mm(p.box.max.z)}${p.turned ? ' (turned: the box around it)' : ''}`)
  return { scope, query: asked, parts, lines }
}

/** The head line of a spatial answer */
export const queryHead = (a: Pick<QueryAnswer, 'parts' | 'scope'>): string => `parts: ${a.parts.length} of ${a.scope.parts} · scope: ${a.scope.kind}`
