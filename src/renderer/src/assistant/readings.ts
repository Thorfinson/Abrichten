import type { Board, Project } from '../types/furniture'
import { getMaterialById } from '../data/materials'
import { useUIStore } from '../store/useUIStore'
import { useSeenFindings } from '../components/findings/seenFindings'
import { activeAssemblies, assemblyCounts, countingJoints } from '../utils/activeParts'
import { projectCollisionUnknowns, projectCollisions } from '../utils/collision'
import { evaluate, evaluatedFindings, evaluationHead, inScope, queriedParts, queryAnswer, queryHead, type EvaluatedFinding, type EvaluatedPart, type QueriedPart } from '../utils/evaluation'
import { findingCounts, withDesignFindings, type Finding, type FindingKind, type Severity } from '../utils/findings'
import { applyStates, boardsById, needsAttention, stateCounts, type StatedList } from '../utils/findingStates'
import { impactLines, impactReport } from '../utils/impactReport'
import { installationChecks } from '../utils/installation'
import { installationCheckLines, installationEstimatedText } from '../utils/installationText'
import { keyDimCounts } from '../utils/keyDimView'
import { keyDimensionChecks, keyDimensionLine, keyDimName, type KeyDimCheck } from '../utils/keyDims'
import { partLabels, partTitle } from '../utils/partLabel'
import { isCutoutProblem, isCutoutUnknown, roomCounts, roomReport } from '../utils/roomChecks'
import { roomValues } from '../utils/roomModel'
import { cutoutCheckText, roomFieldWord, roomFindingText, roomValueText, type RoomWords } from '../utils/roomText'
import type { SpatialQuery } from '../utils/spatialQuery'
import { hudStaticCounts } from '../utils/staticLevels'
import { TOOL_BUDGET, withinBudget } from './budget'
import { entriesAnswer, entriesCounts, entriesRead, entriesStatus } from './entries'
import { useProposals } from './proposals'
import { payloadNow, projectNow, staticsOf, windowFindings, words, type Words } from './window'

/*
 * What the assistant's reading tools answer (spec 11 part 2): the project in outline, parts, the statics, the list of
 * findings, the key dimensions, the room, an appliance's installation check, the entries, and the impact of a proposal.
 * Each answer is made through the app's own readers — the reading interface a script has (utils/evaluation), the list
 * the window shows, the checks' own words — and says what it does not know: a part is read by its verdict, an open
 * value is open, and a check that was not worked out is named, never read as "nothing found". Each keeps to a stated
 * budget and names what it left out (./budget).
 *
 * The lines are data for the assistant: labels in English, the app's own sentences in the language the window shows.
 * `data` is what an answer was made from, whole, for whoever compares it (a test, the next tool); `text` is what the
 * model is handed.
 */

export interface Reading {
  ok: boolean
  text: string
  data?: unknown
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] | undefined => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined)
const refuse = (text: string): Reading => ({ ok: false, text })

/** A part as the app names it, by id: its label and name; the id for one that is not there */
function titles(project: Project): (id: string) => string {
  const labels = partLabels(project.assemblies)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  return (id) => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
}

const round = (v: number): number => Math.round(v * 1000) / 1000

// ── The list of findings, as the window shows it or as the reading interface gives it ──

export interface FindingsRead {
  /** 'window': the list the window shows; 'evaluation': worked out here through the reading interface */
  source: 'window' | 'evaluation'
  list: StatedList
}

/**
 * The list of findings of the model now, with where the person stands with each: the one the window shows where a
 * window shows one; else the list of the reading interface (the statics and the checks it runs from the model, the
 * entries read against them), which names every check it did not work out as pending.
 */
export async function findingsRead(project: Project, w: Words): Promise<FindingsRead> {
  const shown = await windowFindings(project)
  if (shown) return { source: 'window', list: shown }
  const sim = await staticsOf(project)
  const ev = evaluate(project, sim, { ...w, payloadKg: payloadNow() })
  const entries = entriesRead(project, ev.now, w)
  const found = withDesignFindings(ev.checked, entries.read.findings)
  const list = entries.read.unread ? { ...found, pending: [...found.pending, 'design' as FindingKind], absent: found.absent.filter((k) => k !== 'design') } : found
  const seen = useSeenFindings.getState().seen[project.id] ?? {}
  return { source: 'evaluation', list: applyStates(list, boardsById(project), { acceptances: entries.acceptances, seen }) }
}

const notWorkedOut = (list: Pick<StatedList, 'pending' | 'absent'>, w: Words): string[] => [
  ...(list.pending.length ? [w.t('findings.pending', { kinds: list.pending.map((k) => w.t(`findings.kind.${k}`)).join(', ') })] : []),
  ...(list.absent.length ? [w.t('findings.absent', { kinds: list.absent.map((k) => w.t(`findings.kind.${k}`)).join(', ') })] : [])
]

// ── The project in outline ──────────────────────────────────────────────────

/** The project in outline: its assemblies and counts, and what each light of the status row counts */
export async function outline(): Promise<Reading> {
  const w = words()
  const project = projectNow()
  const ui = useUIStore.getState()
  const all = project.assemblies.flatMap((a) => a.boards)
  const counting = activeAssemblies(project).flatMap((a) => a.boards)
  const joints = countingJoints(project.assemblies)
  const entries = entriesStatus()
  const [sim, found] = await Promise.all([staticsOf(project).catch(() => null), findingsRead(project, w).catch(() => null)])
  const keyDims = keyDimensionChecks(project)
  const collisions = { count: projectCollisions(project).length, notJudged: projectCollisionUnknowns(project).length }
  const room = project.room ? roomCounts(roomReport(project)) : null
  const asking = found ? findingCounts(found.list.findings.filter(needsAttention)) : null
  const statics = sim ? hudStaticCounts(sim) : null
  const kd = keyDims.length ? keyDimCounts(keyDims) : null
  const lights = {
    findings: asking && found ? { critical: asking.critical, warning: asking.warning, open: asking.unknown + asking.notChecked, accepted: stateCounts(found.list.findings).accepted, pending: found.list.pending, absent: found.list.absent, source: found.source } : null,
    statics: statics ? { fail: statics.problems.length, notKnown: statics.unknown.length, payloadKg: payloadNow() } : null,
    collisions,
    joints: joints.length,
    keyDimensions: kd ? { out: kd.out.length, notChecked: kd.unknown.length, toMark: kd.mark.length } : null,
    room,
    entries: entriesCounts(project)
  }
  const data = {
    name: project.name, unit: project.displayUnit, language: project.language, workspace: ui.workspace,
    assemblies: project.assemblies.map((a) => ({ id: a.id, name: a.name, parentId: a.parentId ?? null, counts: assemblyCounts(a), parts: a.boards.length })),
    parts: { counting: counting.length, all: all.length }, joints: joints.length, steps: project.assemblySteps?.length ?? 0,
    keyDimensions: keyDims.length, roomElements: project.room?.elements.length ?? null, entries, lights
  }
  const head = [
    `project: "${project.name}" · unit ${project.displayUnit} · workspace: ${ui.workspace}${ui.workspace === 'design' ? '' : ' (the design is read only here: no change can be proposed)'}`,
    `parts: ${counting.length} counting, ${all.length} in all · joints: ${joints.length} · assembly steps: ${data.steps} · key dimensions: ${keyDims.length} · room: ${project.room ? `${project.room.elements.length} ${project.room.elements.length === 1 ? 'element' : 'elements'}` : 'none'} · entries: ${entries.status === 'loaded' ? `${entries.count} (${entries.name})` : entries.status === 'unusable' ? 'a file that cannot be used' : 'none'}`,
    `assemblies (${project.assemblies.length}; an unticked one is a variant: it counts in no list, total or check):`
  ]
  const tail = [
    'the lights of the status row:',
    lights.findings
      ? `- findings (every check): ${lights.findings.critical} critical, ${lights.findings.warning} warning, ${lights.findings.open} open (not known or not checked); ${lights.findings.accepted} accepted by an entry${lights.findings.pending.length ? `; not worked out: ${lights.findings.pending.join(', ')}` : ''}`
      : '- findings (every check): not worked out',
    lights.statics ? `- statics (${lights.statics.payloadKg} kg per shelf): ${lights.statics.fail} parts fail (critical, no support, load path broken), ${lights.statics.notKnown} not known (not checked, unsure)` : '- statics: not worked out',
    `- collisions: ${collisions.count}, ${collisions.notJudged} overlaps not judged`,
    `- joints: ${joints.length}`,
    lights.keyDimensions ? `- key dimensions: ${lights.keyDimensions.out} out of their limits, ${lights.keyDimensions.notChecked} not checked, ${lights.keyDimensions.toMark} to mark` : '- key dimensions: none',
    room ? `- room: ${room.problems} against the room, ${room.unknown} not known (a value is open)` : '- room: none',
    lights.entries ? `- entries: ${lights.entries.notOk} not OK yet, ${lights.entries.open} decided and not in the model, of ${lights.entries.total} in use` : `- entries: ${entries.status === 'unusable' ? 'a file that cannot be used' : 'none'}`,
    'Grey or 0 is "nothing found by this check", never a proof; "open" and "not known" are never OK.'
  ]
  const items = project.assemblies.map((a) => `- ${a.name} [id ${a.id}]: ${a.boards.length} ${a.boards.length === 1 ? 'part' : 'parts'}${assemblyCounts(a) ? '' : ', unticked'}${a.parentId ? `, inside ${a.parentId}` : ''}`)
  return { ok: true, data, text: withinBudget(head, items, { what: 'assemblies', narrow: 'Ask find_parts with an assembly_id.', tail }).text }
}

// ── Parts ───────────────────────────────────────────────────────────────────

function materialName(project: Project, id: string, lang: 'de' | 'en'): string {
  const m = getMaterialById(id, project.customMaterials)
  return m ? (lang === 'de' ? m.name : m.nameEn) : id
}

const boxLine = (p: Pick<QueriedPart, 'box' | 'turned'>): string =>
  `box x ${round(p.box.min.x)}–${round(p.box.max.x)}, y ${round(p.box.min.y)}–${round(p.box.max.y)}, z ${round(p.box.min.z)}–${round(p.box.max.z)}${p.turned ? ' (turned: the box around it)' : ''}`

function partLine(project: Project, b: Board, found: QueriedPart, w: Words): string {
  const rot = b.rotation && (b.rotation.x || b.rotation.y || b.rotation.z) ? ` · turned (${b.rotation.x}, ${b.rotation.y}, ${b.rotation.z})°` : ''
  // its ends sawn at an angle (decision 0379): the box is then the stock piece, its length the length over the long points
  const cuts = b.endCuts?.length ? ` · end cuts at ${b.endCuts.map((c) => `"${c.end}"`).join(' and ')} (the box is the stock piece; part_details gives them)` : ''
  return `- ${partTitle(found.label, b.name)} [id ${b.id}] · assembly ${found.assemblyId}${b.role ? ` · role ${b.role}` : ''} · ${b.width} × ${b.height} × ${b.depth} mm · ${materialName(project, b.materialId, w.lang)} [${b.materialId}] · at (${b.position.x}, ${b.position.y}, ${b.position.z})${rot} · ${boxLine(found)}${cuts}`
}

const asAxes = (v: unknown): Partial<Record<'x' | 'y' | 'z', number>> | undefined => {
  if (!isObj(v)) return undefined
  const out: Partial<Record<'x' | 'y' | 'z', number>> = {}
  for (const k of ['x', 'y', 'z'] as const) if (typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = v[k] as number
  return out
}

/** The spatial question of an input, as utils/spatialQuery takes it; null when the input asks none */
function spatialOf(input: Record<string, unknown>): SpatialQuery | null {
  const region = isObj(input.region) ? { min: asAxes(input.region.min) ?? {}, max: asAxes(input.region.max) ?? {} } : undefined
  const at = asAxes(input.at), notAt = asAxes(input.not_at)
  const q: SpatialQuery = { ...(region ? { region } : {}), ...(input.inside === true ? { inside: true } : {}), ...(at && Object.keys(at).length ? { at } : {}), ...(notAt && Object.keys(notAt).length ? { notAt } : {}) }
  return q.region || q.at || q.notAt ? q : null
}

/**
 * Parts by id, by name, of an assembly, in a region or at a plane (the spatial questions of the reading interface,
 * utils/evaluation queryAnswer). Without a spatial question: the parts that count, or with `all` every one.
 */
export async function findParts(input: unknown): Promise<Reading> {
  const q = isObj(input) ? input : {}
  const w = words()
  const all = q.all === true
  const project = inScope(projectNow(), all)
  const ids = strings(q.ids)
  const name = typeof q.name === 'string' ? q.name.trim().toLowerCase() : ''
  const assemblyId = typeof q.assembly_id === 'string' ? q.assembly_id : undefined
  const spatial = spatialOf(q)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  let found: QueriedPart[]
  let head: string
  let answer: ReturnType<typeof queryAnswer> = null
  if (spatial) {
    answer = queryAnswer(project, spatial, all)
    if (!answer) return refuse('The query names no region and no plane.')
    found = answer.parts
    head = queryHead(answer)
  } else {
    found = queriedParts(project)
    head = `parts: ${found.length} · scope: ${all ? 'all' : 'counting'}`
  }
  const total = found.length
  if (ids) found = found.filter((p) => ids.includes(p.id))
  if (name) found = found.filter((p) => p.name.toLowerCase().includes(name) || partTitle(p.label, p.name).toLowerCase().includes(name))
  if (assemblyId) found = found.filter((p) => p.assemblyId === assemblyId)
  const missing = (ids ?? []).filter((id) => !found.some((p) => p.id === id))
  const unticked = missing.filter((id) => projectNow().assemblies.some((a) => !assemblyCounts(a) && a.boards.some((b) => b.id === id)))
  const lines = [
    ids || name || assemblyId ? `${head} · ${found.length} of them match` : head,
    ...(missing.length ? [`not among them: ${missing.join(', ')}${unticked.length ? ` (${unticked.join(', ')}: in an unticked assembly; ask with all: true)` : ''}`] : [])
  ]
  const items = found.map((p) => partLine(project, byId.get(p.id)!, p, w))
  return {
    ok: true, data: { ...(answer ? { scope: answer.scope, query: answer.query } : { scope: { kind: all ? 'all' : 'counting', parts: total } }), parts: found, missing },
    text: withinBudget(lines, items, { what: 'parts', narrow: 'Narrow the question: by assembly_id, by name, by a region, or by ids.' }).text
  }
}

/** How much one part's own fields may take in part_details, in characters */
const PART_JSON_BUDGET = 2500

/** Up to five parts in full: every field the project file holds of each, its joints, and the key dimensions that name it */
export async function partDetails(input: unknown): Promise<Reading> {
  const ids = strings(isObj(input) ? input.ids : undefined)
  if (!ids?.length) return refuse('ids: a list of part ids is needed.')
  const w = words()
  const project = projectNow()
  const title = titles(project)
  const keyDims = keyDimensionChecks(project)
  const counting = countingJoints(project.assemblies)
  const blocks: string[][] = []
  const data: unknown[] = []
  const missing: string[] = []
  for (const id of ids.slice(0, 5)) {
    const assembly = project.assemblies.find((a) => a.boards.some((b) => b.id === id))
    const board = assembly?.boards.find((b) => b.id === id)
    if (!assembly || !board) { missing.push(id); continue }
    // the joints that count (utils/activeParts): a joint belongs to its two parts, and counts while both do
    const joints = counting.filter((j) => j.boardA === id || j.boardB === id)
    const names = keyDims.filter((c) => c.dim.a.boardId === id || c.dim.b.boardId === id)
    const json = JSON.stringify(board)
    data.push({ assemblyId: assembly.id, board, joints, keyDimensions: names.map((c) => c.dim.id) })
    blocks.push([
      `${title(id)} [id ${id}] · assembly ${assembly.name} [id ${assembly.id}]${assemblyCounts(assembly) ? '' : ' (unticked: counts in no list or check)'}`,
      json.length > PART_JSON_BUDGET ? `  fields (cut after ${PART_JSON_BUDGET} of ${json.length} characters): ${json.slice(0, PART_JSON_BUDGET)} …` : `  fields: ${json}`,
      ...(joints.length ? [`  joints that count (${joints.length}):`, ...joints.map((j) => `  - ${j.type} [id ${j.id}] with ${title(j.boardA === id ? j.boardB : j.boardA)} [id ${j.boardA === id ? j.boardB : j.boardA}], ${j.fasteners?.length ?? 0} fastener kinds`)] : ['  joints that count: none']),
      ...(names.length ? ['  key dimensions that name it:', ...names.map((c) => `  - ${keyDimensionLine(c, w.t, w.lang, title)}`)] : [])
    ])
  }
  const head = [
    `parts in full: ${blocks.length}${ids.length > 5 ? ` (the first 5 of ${ids.length} asked: ask for the others again)` : ''}`,
    ...(missing.length ? [`not in the project: ${missing.join(', ')}`] : [])
  ]
  return { ok: blocks.length > 0 || missing.length === 0, data, text: withinBudget(head, blocks, { what: 'parts', narrow: 'Ask for fewer parts at once.', budget: TOOL_BUDGET * 2 }).text }
}

// ── The statics ─────────────────────────────────────────────────────────────

const VERDICTS = ['ok', 'look', 'unknown'] as const

/** The statics by verdict and per part, as the reading interface words a run (utils/evaluation evaluate) */
export async function statics(input: unknown): Promise<Reading> {
  const q = isObj(input) ? input : {}
  const w = words()
  const all = q.all === true
  const project = inScope(projectNow(), all)
  const payloadKg = payloadNow()
  let sim
  try {
    sim = await staticsOf(project)
  } catch (err) {
    return refuse(`statics: not worked out (${err instanceof Error ? err.message : String(err)}). This is not "holds".`)
  }
  const ev = evaluate(project, sim, { ...w, all, payloadKg })
  const ids = strings(q.part_ids)
  const verdict = VERDICTS.find((v) => v === q.verdict)
  // without a question: the parts that are not ok — to look at, and not known
  const wanted = (p: EvaluatedPart): boolean => (ids ? ids.includes(p.id) : verdict ? p.verdict === verdict : p.verdict !== 'ok')
  const parts = ev.statics.parts.filter(wanted)
  const by = (v: string): number => ev.statics.parts.filter((p) => p.verdict === v).length
  const head = [
    `${evaluationHead(ev)} · payload ${payloadKg} kg per shelf`,
    `parts by verdict: ${by('look')} to look at, ${by('unknown')} not known, ${by('ok')} ok (a verdict, never the status alone: a part rated ok whose numbers are unsure is "unknown")`,
    ...(ev.scope.leftOut.length ? [`left out (unticked): ${ev.scope.leftOut.map((a) => a.name).join(', ')}`] : []),
    ...(ev.statics.problems.length ? ['problems (the statics view\'s "problems only", in its order):', ...ev.statics.problems.map((p) => `- ${p.text} [id ${p.id}]`)] : ['problems: none']),
    ids ? `parts asked (${parts.length}):` : `parts with the verdict ${verdict ?? 'look or unknown'} (${parts.length}):`
  ]
  const items = parts.map((p) => `- [${p.verdict}] ${partTitle(p.label, p.name)} [id ${p.id}] · ${p.status}${p.unsure ? ' · unsure' : ''}${p.why.length ? `: ${p.why.join(' ')}` : ''}`)
  const missing = (ids ?? []).filter((id) => !parts.some((p) => p.id === id))
  const tail = [
    ...(missing.length ? [`not rated in this scope: ${missing.join(', ')}`] : []),
    'Stability and racking are among the findings (kind stability). The statics are a planning aid, not a certificate:',
    ev.statics.limits
  ]
  return {
    ok: true, data: { scope: ev.scope, payloadKg, statics: ev.statics },
    text: withinBudget(head, items, { what: 'parts', narrow: 'Ask by verdict or by part_ids.', tail }).text
  }
}

// ── The list of findings ────────────────────────────────────────────────────

/** The list of findings with where the person stands with each: open, seen, or accepted by an entry */
export async function findings(input: unknown): Promise<Reading> {
  const q = isObj(input) ? input : {}
  const w = words()
  const project = projectNow()
  let read: FindingsRead
  try {
    read = await findingsRead(project, w)
  } catch (err) {
    return refuse(`findings: not worked out (${err instanceof Error ? err.message : String(err)}). This is not "nothing found".`)
  }
  const severities = strings(q.severity), kinds = strings(q.kind)
  const partId = typeof q.part_id === 'string' ? q.part_id : undefined
  const state = typeof q.state === 'string' ? q.state : undefined
  const info = q.include_info === true || !!severities?.includes('info')
  const title = titles(project)
  const wanted = (f: Finding): boolean =>
    (info || f.severity !== 'info') && (!severities || severities.includes(f.severity)) && (!kinds || kinds.includes(f.kind)) &&
    (!partId || f.partIds.includes(partId)) && (!state || (f.state ?? 'open') === state)
  const list = read.list.findings.filter(wanted)
  const asking = findingCounts(read.list.findings.filter(needsAttention))
  const states = stateCounts(read.list.findings)
  const tag = (f: Finding): string => [
    f.severity, f.kind, ...(f.step !== undefined ? [w.t('findings.step', { n: f.step + 1 })] : []),
    ...(f.certainty === 'unsure' ? ['unsure'] : []), f.state ?? 'open'
  ].join(' · ')
  const head = [
    `findings: ${asking.critical} critical, ${asking.warning} warning, ${asking.unknown} not known, ${asking.notChecked} not checked (those that ask for attention) · ${states.accepted} accepted by an entry, ${states.seen} seen · read from ${read.source === 'window' ? 'the list the window shows' : 'the reading interface'}`,
    `${list.length} match${partId ? ` for ${title(partId)}` : ''}; each with its key, by which an entry points at it:`
  ]
  const items = list.map((f) => {
    const accepted = f.state === 'accepted' && f.acceptance ? ` – ${w.t('findings.accept.by', { entry: f.acceptance.entryId })}: ${f.acceptance.reason}` : ''
    const changed = f.changed ? ` (${w.t('findings.accept.changed', { entry: f.changed.entryId })})` : ''
    return `- [${tag(f)}] ${f.text.replace(/\s+/g, ' ').trim()}${accepted}${changed} {${f.key}}`
  })
  const tail = [
    ...(info ? [] : [`${read.list.findings.filter((f) => f.severity === 'info').length} for the record are left out (include_info: true shows them).`]),
    ...notWorkedOut(read.list, w),
    ...(read.list.waiting.length ? [w.t('findings.accept.waiting', { count: read.list.waiting.length })] : []),
    w.t('findings.limits')
  ]
  const evaluated: (EvaluatedFinding & { state: string; certainty: string })[] = list.map((f) => ({ key: f.key, kind: f.kind, severity: f.severity as Severity, partIds: f.partIds, text: f.text, state: f.state ?? 'open', certainty: f.certainty }))
  return {
    ok: true,
    data: { source: read.source, list: evaluated, all: evaluatedFindings(read.list), pending: read.list.pending, absent: read.list.absent },
    text: withinBudget(head, items, { what: 'findings', narrow: 'Narrow the question: by severity, kind, part_id or state.', tail }).text
  }
}

// ── Key dimensions, the room, an appliance ──────────────────────────────────

/** The key dimensions: what each measures in the model, its limits and whether it holds */
export async function keyDimensions(): Promise<Reading> {
  const w = words()
  const project = projectNow()
  const title = titles(project)
  const checks = keyDimensionChecks(project)
  if (!checks.length) return { ok: true, data: [], text: 'key dimensions: none' }
  const c = keyDimCounts(checks)
  const line = (k: KeyDimCheck): string => `- ${keyDimensionLine(k, w.t, w.lang, title)} [id ${k.dim.id}]`
  const head = [`key dimensions: ${checks.length} · ${c.out.length} out of their limits, ${c.unknown.length} not checked, ${c.mark.length} to mark (✓ within its limits, ✗ out, ✎ to mark at the bench, "not checked" is never ok):`]
  return {
    ok: true,
    data: checks.map((k) => ({ id: k.dim.id, n: k.n, name: keyDimName(k, w.lang), state: k.state, actual: k.actual, target: k.dim.target, minus: k.dim.minus ?? null, plus: k.dim.plus ?? null })),
    text: withinBudget(head, checks.map(line), { what: 'key dimensions', narrow: 'Ask part_details for the key dimensions that name a part.' }).text
  }
}

/** The room: every element with each of its values and how that value is known, and what the room check finds */
export async function room(): Promise<Reading> {
  const w = words()
  const project = projectNow()
  if (!project.room) return { ok: true, data: null, text: 'room: none (the project describes no room)' }
  const rw: RoomWords = { t: w.t, unit: project.displayUnit, lang: w.lang, part: titles(project), room: project.room }
  const report = roomReport(project)
  const counts = roomCounts(report)
  const found = [
    ...report.findings.filter((f) => f.state !== 'unknown').map((f) => roomFindingText(f, rw)),
    ...report.purposes.filter(isCutoutProblem).map((c) => cutoutCheckText(c, rw)),
    ...report.findings.filter((f) => f.state === 'unknown').map((f) => roomFindingText(f, rw)),
    ...report.purposes.filter(isCutoutUnknown).map((c) => cutoutCheckText(c, rw))
  ]
  const head = [
    `room: ${project.room.elements.length} ${project.room.elements.length === 1 ? 'element' : 'elements'} · ${counts.problems} findings against the room, ${counts.unknown} not known because a value is open`,
    'Each value says how it is known: measured, decided and computed are known; from a photo, estimated and assumed are to be taken with care; open is no value, and a check that needs it answers "not known".'
  ]
  const items = project.room.elements.map((e) => [
    `- ${e.name} [id ${e.id}] · ${w.t(`room.kind.${e.kind}`)}${e.facing ? ` · ${roomFieldWord('facing', w.t)} ${e.facing}` : ''}${e.tolerance !== undefined ? ` · ± ${e.tolerance} mm` : ''}`,
    `  ${roomValues(e).map(({ field, value }) => `${roomFieldWord(field, w.t)}: ${roomValueText(value, rw, field)}`).join(' · ')}`,
    ...(e.note ? [`  ${e.note.replace(/\s+/g, ' ').trim()}`] : [])
  ])
  const tail = found.length ? ['what the room check finds:', ...found.map((l) => `- ${l}`)] : ['what the room check finds: nothing']
  return {
    ok: true, data: { elements: project.room.elements, counts },
    text: withinBudget(head, items, { what: 'room elements', narrow: 'The room list in the window shows them all.', tail }).text
  }
}

/** An appliance's installation check: its niche, gaps, connection zones and fixing sides against the parts around it */
export async function applianceInstallation(input: unknown): Promise<Reading> {
  const partId = isObj(input) && typeof input.part_id === 'string' ? input.part_id : undefined
  const w = words()
  const project = projectNow()
  const title = titles(project)
  const checks = installationChecks(project).filter((c) => !partId || c.boardId === partId)
  if (!checks.length) {
    const board = partId ? project.assemblies.flatMap((a) => a.boards).find((b) => b.id === partId) : undefined
    if (partId && !board) return refuse(`not in the project: ${partId}`)
    return { ok: true, data: [], text: partId ? `${title(partId)} states no installation requirements, or its assembly is unticked: nothing is checked.` : 'No part that counts states installation requirements: nothing is checked.' }
  }
  const items = checks.map((c) => [
    `${title(c.boardId)} [id ${c.boardId}]${c.source ? ` · ${w.t('keyDims.sourceShort', { source: c.source })}` : ''}`,
    // estimated requirements: every line below is a result against values nobody has confirmed (decision 0364)
    ...(installationEstimatedText(c, w.t) ? [`  [estimated] ${installationEstimatedText(c, w.t)}`] : []),
    ...(c.turned ? [`  [unknown] ${w.t('install.turned')}`] : []),
    ...installationCheckLines(c, w.t, title).map((l) => `  [${l.state}] ${l.text}`)
  ])
  const head = [`installation checks: ${checks.length} (each line: ok — met, out — not met, unknown — cannot be measured in the model; the requirements are the maker's, entered per project; "estimated": filled in by the assistant and confirmed by no person yet, so a result against them is not known for sure):`]
  return { ok: true, data: checks, text: withinBudget(head, items, { what: 'appliances', narrow: 'Ask with a part_id.' }).text }
}

// ── The entries, and the impact of a proposal ───────────────────────────────

/** The entries: the decisions in force, those around the parts named or about a topic, or those open or not OK yet */
export async function entries(input: unknown): Promise<Reading> {
  const q = isObj(input) ? input : {}
  return entriesAnswer({ partIds: strings(q.part_ids), topic: typeof q.topic === 'string' ? q.topic : undefined }, words())
}

/** What a proposal would move: the impact report between the model as it is and as proposed (utils/impactReport) */
export async function proposalImpact(input: unknown): Promise<Reading> {
  const id = isObj(input) && typeof input.proposal_id === 'string' ? input.proposal_id : undefined
  const w = words()
  const waiting = useProposals.getState().pending
  const p = id ? waiting.find((x) => x.id === id) : waiting.filter((x) => x.kind === 'design').at(-1)
  if (!p) return refuse(id ? `No proposal ${id} is waiting.` : 'No proposal is waiting.')
  if (p.kind !== 'design') return refuse(`${p.id} proposes entries: it changes no part and no output.`)
  if (projectNow() !== p.basis) return refuse(w.t('proposal.stale'))
  const report = impactReport(p.basis, p.after, w.t, w.lang, { payloadKg: payloadNow() })
  const lines = impactLines(report, w.t)
  return {
    ok: true, data: report,
    text: withinBudget([`impact of proposal ${p.id} ("${p.title}"), every output and check made from the model as it is and as proposed (payload ${payloadNow()} kg per shelf):`], lines,
      { what: 'lines', narrow: 'The card over the canvas shows the proposal in full.', budget: TOOL_BUDGET * 2 }).text
  }
}

/** The reading tools by name (./tools.ts): each answers with its text and with what the text was made from */
export const READERS: Readonly<Record<string, (input: unknown) => Promise<Reading>>> = {
  project_outline: outline,
  find_parts: findParts,
  part_details: partDetails,
  statics,
  findings,
  key_dimensions: keyDimensions,
  room,
  appliance_installation: applianceInstallation,
  entries,
  proposal_impact: proposalImpact,
  // two options compared by the checks (spec 11 part 7): its reader lives with the variants (./build), loaded when asked
  compare_options: async (input) => (await import('./build')).compareOptions(input)
}
