#!/usr/bin/env node
/*
 * The supported interface for evaluating a project file outside the window (decision 0224): the statics and the list of
 * findings as the window computes and words them, with what was read named — the scope and the code version.
 *
 *   node scripts/evaluate-project.mjs [--lang de|en] [--all] [--payload KG] [--text] FILE
 *
 * The result is one JSON object on stdout (with --text: the lines a person reads). Exit code 0: evaluated, and nothing
 * needs a look; 1: something needs a look or is not known, or the file does not load; 2: wrong use.
 * As a module: import { evaluateProject, INTERFACE } from './scripts/evaluate-project.mjs'.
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
const { notCheckedText, unsureText, unsupportedText, loadPathText } = await app('renderer/src/services/contactText.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { partLabels, partTitle } = await app('renderer/src/utils/partLabel.ts')
const { fileFormatOf } = await app('renderer/src/utils/fileFormat.ts')
const { contentHash } = await app('main/safeWrite.ts')

/** The payload per shelf the window starts with, kg (the statics legend's start value) */
export const DEFAULT_PAYLOAD_KG = 20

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
  const project = all ? { ...loaded, assemblies: loaded.assemblies.map((a) => (assemblyCounts(a) ? a : { ...a, visible: true })) } : loaded
  const named = (a) => ({ id: a.id, name: a.name })
  const { boards, options } = staticInputs(project)
  result.scope = {
    kind: all ? 'all' : 'counting',
    assemblies: project.assemblies.filter(assemblyCounts).map(named),
    leftOut: project.assemblies.filter((a) => !assemblyCounts(a)).map(named),
    parts: boards.length
  }
  result.payloadKg = payloadKg

  clearStaticCache()
  const sim = simulateStatics(boards, { payloadKg, ...options })
  const labels = partLabels(project.assemblies)
  const byId = new Map(boards.map((b) => [b.id, b]))
  const title = (id) => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
  const kg = (v) => v.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: 1 })
  // the "problems only" filter of the window (utils/staticLevels problemPlaces), in its order
  const places = problemPlaces(sim)
  const placeOf = new Map(places.map((p) => [p.id, p.kind]))
  const parts = [...sim.results.values()].map((r) => {
    const kind = placeOf.get(r.boardId)
    const unsure = !!r.unsure?.length
    const why = [
      r.status === 'notChecked' ? notCheckedText(r, t) : null,
      unsupportedText(r, t, title), loadPathText(r, t, title),
      ...(r.unsure ?? []).map((u) => unsureText(u, t, title, kg))
    ].filter(Boolean)
    // ok only when nothing asks for a look and nothing is in doubt; a doubt is never ok, whatever the rating
    const verdict = kind && !UNKNOWN_KINDS.has(kind) ? 'look' : r.status === 'warning' ? 'look' : kind || unsure ? 'unknown' : 'ok'
    return { id: r.boardId, label: labels.get(r.boardId) ?? '', name: byId.get(r.boardId)?.name ?? '', status: r.status, unsure, verdict, why }
  }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const problems = places.map((p) => ({ id: p.id, kind: p.kind, text: `${title(p.id)}: ${t(`sim.level.place.${p.kind}`)}` }))
  result.statics = { verdict: staticAnswer(sim).verdict, counts: staticCounts(sim), limits: t('sim.limits'), parts, problems }

  // the one list of findings (utils/findings): what this run worked out; the rest is named as pending, never as none
  const found = collectFindings(project, { t, lang, unit: project.displayUnit, part: title }, { statics: sim, design: null, crossChecks: null })
  result.findings = {
    list: found.findings.map((f) => ({ key: f.key, kind: f.kind, severity: f.severity, partIds: f.partIds, text: f.text })),
    pending: found.pending, absent: found.absent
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
  if (args.length !== 1 || !['de', 'en'].includes(lang) || !Number.isFinite(payloadKg) || payloadKg < 0) {
    process.stderr.write('usage: node scripts/evaluate-project.mjs [--lang de|en] [--all] [--payload KG] [--text] FILE\n')
    return 2
  }
  const result = await evaluateProject(args[0], { lang, all, payloadKg })
  process.stdout.write(text ? `${(result.lines ?? [result.error.message]).join('\n')}\n` : `${JSON.stringify(result, null, 2)}\n`)
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2))
