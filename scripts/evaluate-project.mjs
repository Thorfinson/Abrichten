#!/usr/bin/env node
/*
 * The supported interface for evaluating a project file outside the window (decision 0224): the statics and the list of
 * findings as the window computes and words them, with what was read named — the scope and the code version.
 *
 *   node scripts/evaluate-project.mjs [--lang de|en] [--all] [--payload KG] [--text] FILE
 *   node scripts/evaluate-project.mjs --parts [--region X0,Y0,Z0,X1,Y1,Z1] [--inside] [--at AXIS=MM] [--not-at AXIS=MM] [--all] [--text] FILE
 *
 * The second form is a spatial question (queryProject, QUERY_INTERFACE): the parts that reach into a region (`-` for an
 * open side: `-,700,-,-,900,-` is the slab between two heights), the parts at a plane (`--at y=720`), the parts at one
 * plane and not another (`--at y=720 --not-at y=400`). Exit code 0: answered; 1: the file does not load; 2: wrong use.
 *
 * The result is one JSON object on stdout (with --text: the lines a person reads). Exit code 0: evaluated, and nothing
 * needs a look; 1: something needs a look or is not known, or the file does not load; 2: wrong use.
 * As a module: import { evaluateProject, INTERFACE, queryProject, QUERY_INTERFACE } from './scripts/evaluate-project.mjs'.
 *
 * What is stable is INTERFACE below: the result's fields and what their values may be. A tool reads these and nothing
 * else of the app; tests/unit/evaluate-contract.test.mjs breaks when either side changes.
 *
 * `code.sources` is the hash of the sources the result was computed with (scripts/build-stamp.mjs, the hash a build is
 * stamped with), `scope.kind` 'counting' (the ticked assemblies, as the window) or 'all'.
 *
 * How to read a part: `verdict`, never `status` alone. `status` is the rating of the part's own bending; `verdict` is
 * 'ok' only when nothing about the part asks for a look and nothing is in doubt. A part rated ok whose numbers are
 * unsure has the verdict 'unknown'.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, packageVersion, translator } from './lib/app.mjs'
import { sourcesHash } from './build-stamp.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { staticInputs, assemblyCounts } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics, clearStaticCache } = await app('renderer/src/services/static-sim.ts')
const { problemPlaces, staticAnswer, staticCounts } = await app('renderer/src/utils/staticLevels.ts')
const { notCheckedText, unsureText, unsupportedText, loadPathText, fittingsText, sectionText, bearingText } = await app('renderer/src/services/contactText.ts')
const { hardwareById, hardwareName } = await app('renderer/src/data/hardware.ts')
const { ratedText } = await app('renderer/src/utils/staticReason.ts')
const { collectFindings, withDesignFindings } = await app('renderer/src/utils/findings.ts')
const { findingsNow } = await app('renderer/src/utils/findingStates.ts')
const { partLabels, partTitle } = await app('renderer/src/utils/partLabel.ts')
const { fileFormatOf } = await app('renderer/src/utils/fileFormat.ts')
const { contentHash } = await app('main/safeWrite.ts')
const { queryParts, isSpatialQuery } = await app('renderer/src/utils/spatialQuery.ts')
const { activeAssemblies } = await app('renderer/src/utils/activeParts.ts')
// the design module's entries file beside the project file, read as the window and the export command read it
const { readDesignFile } = await app('main/designFile.ts')
const { readDesignText } = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')

/** The payload per shelf the window starts with, kg (the statics legend's start value) */
export const DEFAULT_PAYLOAD_KG = 20

/** The scope and one run of the statics for a project that passed the file check: the ticked assemblies, or all */
function runLoaded(loaded, { all, payloadKg }) {
  const project = all ? { ...loaded, assemblies: loaded.assemblies.map((a) => (assemblyCounts(a) ? a : { ...a, visible: true })) } : loaded
  const { boards, options } = staticInputs(project)
  clearStaticCache()
  return { loaded, project, boards, sim: simulateStatics(boards, { payloadKg, ...options }) }
}

/**
 * The structural check of a project a script holds in memory, run as the window runs it: the file check of opening
 * (the project given is not changed), the scope (`all`: also the unticked assemblies), the statics' own inputs with
 * the graded materials (utils/activeParts staticInputs) and one run with `payloadKg` per shelf. The one door through
 * which a script runs the statics: evaluateProject reads it for a file, scripts/check-cases.mjs for a project with a
 * case's loads on it. Returns the checked project (`loaded`), the project in scope, its boards and the simulation —
 * the app's own objects, for a script of this repository; the contract below is what an outside tool reads.
 */
export function runStatics(project, { all = false, payloadKg = DEFAULT_PAYLOAD_KG } = {}) {
  return runLoaded(validateProject(structuredClone(project)), { all, payloadKg })
}

/**
 * The contract: the version of this interface, the fields of a result and the values that are fixed words. A change to
 * any of them is a new version. Texts (`text`, `why`, `limits`) are the app's own sentences in the language asked for
 * and are for people: a tool does not parse them.
 */
export const INTERFACE = Object.freeze({
  version: 1,
  result: ['ok', 'interface', 'code', 'file', 'sha256', 'format', 'scope', 'payloadKg', 'statics', 'findings', 'lines'],
  code: ['version', 'sources'],
  scope: ['kind', 'assemblies', 'leftOut', 'parts'],
  scopeKinds: ['counting', 'all'],
  statics: ['verdict', 'counts', 'limits', 'parts', 'problems'],
  staticsVerdicts: ['none', 'fails', 'unsure', 'warnings', 'holds'],
  part: ['id', 'label', 'name', 'status', 'unsure', 'verdict', 'why'],
  statuses: ['ok', 'warning', 'critical', 'unsupported', 'notChecked'],
  partVerdicts: ['ok', 'look', 'unknown'],
  problem: ['id', 'kind', 'text'],
  problemKinds: ['critical', 'unsupported', 'pathBroken', 'jointAir', 'contact', 'notChecked', 'unsure'],
  findings: ['list', 'pending', 'absent'],
  finding: ['key', 'kind', 'severity', 'partIds', 'text'],
  severities: ['critical', 'warning', 'unknown', 'notChecked', 'info']
})

/**
 * The contract of a spatial question (queryProject): its own version, beside INTERFACE, which it leaves as it is.
 * `box` is the box around the part in the room's axes, mm; `turned` says that the part is turned at an angle and was
 * found by that box, which is larger than the part.
 */
export const QUERY_INTERFACE = Object.freeze({
  version: 1,
  result: ['ok', 'interface', 'code', 'file', 'sha256', 'format', 'scope', 'query', 'parts', 'lines'],
  query: ['region', 'inside', 'at', 'notAt'],
  part: ['id', 'label', 'name', 'assemblyId', 'role', 'box', 'turned']
})

/** A project file read as every evaluation reads it: the bytes' hash, the format, the project in the scope asked for */
async function readInScope(file, all, t) {
  const head = { code: { version: packageVersion, sources: (await sourcesHash()).hash }, file: resolve(file) }
  try {
    const bytes = await readFile(resolve(file))
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
    const loaded = validateProject(structuredClone(raw))
    const project = all ? { ...loaded, assemblies: loaded.assemblies.map((a) => (assemblyCounts(a) ? a : { ...a, visible: true })) } : loaded
    return { head: { ...head, sha256: contentHash(bytes), format: fileFormatOf(raw) }, project }
  } catch (err) {
    return { head, error: { code: 'invalid-file', message: t('actions.invalidProjectFile', { reason: err.message }) } }
  }
}

/**
 * A spatial question about a project file (utils/spatialQuery): the parts that count (`all`: of every assembly) in a
 * region, at a plane, at one plane and not another. `query`: { region?: { min: {x?, y?, z?}, max: {…} }, inside?,
 * at?: {x?, y?, z?}, notAt?: {…} }. A query that asks for nothing is refused: it would list every part as "found".
 */
export async function queryProject(file, query, { lang = 'de', all = false } = {}) {
  const t = await translator(lang)
  const { head, project, error } = await readInScope(file, all, t)
  const result = { ok: false, interface: QUERY_INTERFACE.version, ...head }
  if (error) return { ...result, error }
  if (!isSpatialQuery(query)) return { ...result, error: { code: 'empty-query', message: 'The query names no region and no plane.' } }
  const labels = partLabels(project.assemblies)
  const round = (v) => Math.round(v * 1000) / 1000
  const corner = (p) => ({ x: round(p.x), y: round(p.y), z: round(p.z) })
  result.scope = { kind: all ? 'all' : 'counting', parts: activeAssemblies(project).reduce((n, a) => n + a.boards.length, 0) }
  result.query = { ...(query.region ? { region: query.region } : {}), ...(query.inside ? { inside: true } : {}), ...(query.at ? { at: query.at } : {}), ...(query.notAt ? { notAt: query.notAt } : {}) }
  result.parts = queryParts(project, query).map((f) => ({ id: f.board.id, label: labels.get(f.board.id) ?? '', name: f.board.name, assemblyId: f.assemblyId,
    role: f.board.role ?? null, box: { min: corner(f.box.min), max: corner(f.box.max) }, turned: f.turned }))
  const mm = (v) => String(round(v))
  result.lines = [
    `parts: ${result.parts.length} of ${result.scope.parts} · scope: ${result.scope.kind} · code: ${result.code.version} ${result.code.sources.slice(0, 12)}`,
    ...result.parts.map((p) => `${partTitle(p.label, p.name)}: x ${mm(p.box.min.x)}–${mm(p.box.max.x)}, y ${mm(p.box.min.y)}–${mm(p.box.max.y)}, z ${mm(p.box.min.z)}–${mm(p.box.max.z)}${p.turned ? ' (turned: the box around it)' : ''}`)
  ]
  result.ok = true
  return result
}

/**
 * The entries not OK yet of the entries file beside the project file, as the list of findings reads them: through the
 * one reader the window's list and the export command ask (components/findings/designFindingList designFindingsOf).
 * `findings` null: no entries file, the check is not there. `unread`: a file is there and cannot be used, so its check
 * was not worked out — never "not there". The file is read, never written. `now`: the findings of the other checks as
 * this run worked them out (utils/findingStates findingsNow), for an entry that points at one (decision 0233): a
 * finding of a check this run did not make is not known, never gone.
 */
async function designEntries(file, project, t, lang, now) {
  const obs = await readDesignFile(file)
  if (obs.kind !== 'file' && obs.kind !== 'unavailable') return { findings: null, unread: false }
  const design = obs.kind === 'file' ? readDesignText(obs.content).design : null
  if (!design) return { findings: null, unread: true }
  return { findings: designFindingsOf(designReport(design, project, now), { t, lang, unit: project.displayUnit, index: modelIndex(project, now) }), unread: false }
}

/** What a problem kind means for the part: to look at, or not known */
const UNKNOWN_KINDS = new Set(['notChecked', 'unsure'])

/**
 * A project file evaluated as the window evaluates it. `all`: every assembly, also the unticked ones (the window
 * computes the ticked ones: 'counting'). `payloadKg`: the payload per shelf. Never throws for a file that does not
 * load: the result then has `ok: false` and `error`.
 */
export async function evaluateProject(file, { lang = 'de', all = false, payloadKg = DEFAULT_PAYLOAD_KG } = {}) {
  const t = await translator(lang)
  const result = { ok: false, interface: INTERFACE.version, code: { version: packageVersion, sources: (await sourcesHash()).hash }, file: resolve(file) }
  let raw, loaded
  try {
    const bytes = await readFile(resolve(file))
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
    loaded = validateProject(structuredClone(raw))
    result.sha256 = contentHash(bytes)
  } catch (err) {
    result.error = { code: 'invalid-file', message: t('actions.invalidProjectFile', { reason: err.message }) }
    return result
  }
  result.format = fileFormatOf(raw)
  // the scope: the assemblies that count (the tick), or every one; named in the result either way
  const { project, boards, sim } = runLoaded(loaded, { all, payloadKg })
  const named = (a) => ({ id: a.id, name: a.name })
  result.scope = {
    kind: all ? 'all' : 'counting',
    assemblies: project.assemblies.filter(assemblyCounts).map(named),
    leftOut: project.assemblies.filter((a) => !assemblyCounts(a)).map(named),
    parts: boards.length
  }
  result.payloadKg = payloadKg

  const labels = partLabels(project.assemblies)
  const byId = new Map(boards.map((b) => [b.id, b]))
  const title = (id) => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
  const kg = (v) => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  // a fitting by its name, as the window's statics view names it (decision 0303)
  const hardwareOf = (id) => { const item = hardwareById(id, project.customHardware); return item ? hardwareName(item, lang) : id }
  // the "problems only" filter of the window (utils/staticLevels problemPlaces), in its order
  const places = problemPlaces(sim)
  const placeOf = new Map(places.map((p) => [p.id, p.kind]))
  const parts = [...sim.results.values()].map((r) => {
    const kind = placeOf.get(r.boardId)
    const unsure = !!r.unsure?.length
    const why = [
      r.status === 'notChecked' ? notCheckedText(r, t) : null,
      ratedText(r, t, lang, title),
      unsupportedText(r, t, title), fittingsText(r, t, hardwareOf), loadPathText(r, t, title),
      ...(r.unsure ?? []).map((u) => unsureText(u, t, title, kg)),
      sectionText(r, t, title), bearingText(r, t, title)
    ].filter(Boolean)
    // ok only when nothing asks for a look and nothing is in doubt; a doubt is never ok, whatever the rating
    const verdict = kind && !UNKNOWN_KINDS.has(kind) ? 'look' : r.status === 'warning' ? 'look' : kind || unsure ? 'unknown' : 'ok'
    return { id: r.boardId, label: labels.get(r.boardId) ?? '', name: byId.get(r.boardId)?.name ?? '', status: r.status, unsure, verdict, why }
  }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const problems = places.map((p) => ({ id: p.id, kind: p.kind, text: `${title(p.id)}: ${t(`sim.level.place.${p.kind}`)}` }))
  result.statics = { verdict: staticAnswer(sim).verdict, counts: staticCounts(sim), limits: t('sim.limits'), parts, problems }

  // the one list of findings (utils/findings): what this run worked out; the rest is named as pending, never as none
  // the entries are read after the other checks, against their findings, and their own findings added last
  const checked = collectFindings(project, { t, lang, unit: project.displayUnit, part: title }, { statics: sim, design: null, crossChecks: null })
  const entries = await designEntries(resolve(file), project, t, lang, findingsNow(checked, project))
  const found = withDesignFindings(checked, entries.findings)
  result.findings = {
    list: found.findings.map((f) => ({ key: f.key, kind: f.kind, severity: f.severity, partIds: f.partIds, text: f.text })),
    // an entries file that is there and cannot be read: its check was not worked out, which is not "there is none"
    pending: entries.unread ? [...found.pending, 'design'] : found.pending,
    absent: entries.unread ? found.absent.filter((k) => k !== 'design') : found.absent
  }
  const open = result.findings.list.filter((f) => f.severity !== 'info')
  // the head line is data, not a sentence: the window's answer sentence is composed in its panel and not exported
  result.lines = [
    `statics: ${result.statics.verdict} · scope: ${result.scope.kind} · parts: ${result.scope.parts} · code: ${result.code.version} ${result.code.sources.slice(0, 12)}`,
    ...problems.map((p) => p.text),
    ...open.map((f) => `[${f.severity}] ${f.text}`)
  ]
  result.ok = parts.every((p) => p.verdict === 'ok') && open.length === 0
  return result
}

async function main(argv) {
  const args = [...argv]
  const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true }
  const value = (name) => { const i = args.indexOf(name); if (i < 0) return undefined; const [, v] = args.splice(i, 2); return v }
  const lang = value('--lang') ?? 'de', text = flag('--text'), all = flag('--all'), payload = value('--payload')
  const payloadKg = payload === undefined ? DEFAULT_PAYLOAD_KG : Number(payload)
  const USAGE = 'usage: node scripts/evaluate-project.mjs [--lang de|en] [--all] [--payload KG] [--text] FILE\n'
    + '       node scripts/evaluate-project.mjs --parts [--region X0,Y0,Z0,X1,Y1,Z1] [--inside] [--at AXIS=MM] [--not-at AXIS=MM] [--all] [--text] FILE\n'
  // a spatial question: the parts in a region, at a plane, at one plane and not another
  if (flag('--parts')) {
    const region = value('--region'), inside = flag('--inside')
    const plane = (name) => { const out = {}; for (let v = value(name); v !== undefined; v = value(name)) { const m = /^([xyz])=(-?\d+(?:\.\d+)?)$/.exec(v); if (!m) return null; out[m[1]] = Number(m[2]) } return out }
    const at = plane('--at'), notAt = plane('--not-at')
    const sides = region === undefined ? null : region.split(',').map((v) => (v === '-' ? undefined : Number(v)))
    const badRegion = sides && (sides.length !== 6 || sides.some((v) => v !== undefined && !Number.isFinite(v)))
    if (args.length !== 1 || !['de', 'en'].includes(lang) || !at || !notAt || badRegion) { process.stderr.write(USAGE); return 2 }
    const side = (i) => Object.fromEntries(['x', 'y', 'z'].flatMap((k, n) => (sides[i + n] === undefined ? [] : [[k, sides[i + n]]])))
    const query = { ...(sides ? { region: { min: side(0), max: side(3) } } : {}), ...(inside ? { inside: true } : {}), ...(Object.keys(at).length ? { at } : {}), ...(Object.keys(notAt).length ? { notAt } : {}) }
    const found = await queryProject(args[0], query, { lang, all })
    if (found.error?.code === 'empty-query') { process.stderr.write(USAGE); return 2 }
    process.stdout.write(text ? `${(found.lines ?? [found.error.message]).join('\n')}\n` : `${JSON.stringify(found, null, 2)}\n`)
    return found.ok ? 0 : 1
  }
  if (args.length !== 1 || !['de', 'en'].includes(lang) || !Number.isFinite(payloadKg) || payloadKg < 0) {
    process.stderr.write(USAGE)
    return 2
  }
  const result = await evaluateProject(args[0], { lang, all, payloadKg })
  process.stdout.write(text ? `${(result.lines ?? [result.error.message]).join('\n')}\n` : `${JSON.stringify(result, null, 2)}\n`)
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2))
