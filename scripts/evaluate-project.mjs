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
 * What is stable is INTERFACE: the result's fields and what their values may be. A tool reads these and nothing
 * else of the app; tests/unit/evaluate-contract.test.mjs breaks when either side changes. The contract and the wording
 * of a result are the app's own (src/renderer/src/utils/evaluation.ts), where the assistant in the window reads the
 * project the window holds through the same interface (spec 11 part 2); this script reads a file, runs the statics and
 * reads the entries file beside it.
 *
 * `code.sources` is the hash of the sources the result was computed with (scripts/build-stamp.mjs, the hash a build is
 * stamped with), `scope.kind` 'counting' (the ticked assemblies, as the window) or 'all'.
 *
 * How to read a part: `verdict`, never `status` alone. `status` is the rating of the part's own bending; `verdict` is
 * 'ok' only when nothing about the part asks for a look and nothing is in doubt. A part rated ok whose numbers are
 * unsure has the verdict 'unknown'. An appliance placeholder (`appliance`) is not computed itself, whatever its status.
 *
 * How to read the whole: `statics.verdict` is about the parts, never the piece. The strength of the joints and the
 * sideways stability are never checked (`statics.notChecked`), also where the exit code is 0.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, packageVersion, translator } from './lib/app.mjs'
import { sourcesHash } from './build-stamp.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics, clearStaticCache } = await app('renderer/src/services/static-sim.ts')
// the reading interface itself: the contract, the scope, the wording of a run and of a spatial answer
const evaluation = await app('renderer/src/utils/evaluation.ts')
const { fileFormatOf } = await app('renderer/src/utils/fileFormat.ts')
const { contentHash } = await app('main/safeWrite.ts')
// the design module's entries file beside the project file, read as the window and the export command read it
const { readDesignFile } = await app('main/designFile.ts')
const { readDesignText } = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')

/** The payload per shelf the window starts with, kg (the statics legend's start value) */
export const DEFAULT_PAYLOAD_KG = evaluation.DEFAULT_PAYLOAD_KG

/** The scope and one run of the statics for a project that passed the file check: the ticked assemblies, or all */
function runLoaded(loaded, { all, payloadKg }) {
  const project = evaluation.inScope(loaded, all)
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
 * and are for people: a tool does not parse them. The app's own object (utils/evaluation INTERFACE).
 */
export const INTERFACE = evaluation.INTERFACE

/**
 * The contract of a spatial question (queryProject): its own version, beside INTERFACE, which it leaves as it is.
 * `box` is the box around the part in the room's axes, mm; `turned` says that the part is turned at an angle and was
 * found by that box, which is larger than the part.
 */
export const QUERY_INTERFACE = evaluation.QUERY_INTERFACE

/** A project file read as every evaluation reads it: the bytes' hash, the format, the project in the scope asked for */
async function readInScope(file, all, t) {
  const head = { code: { version: packageVersion, sources: (await sourcesHash()).hash }, file: resolve(file) }
  try {
    const bytes = await readFile(resolve(file))
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
    const project = evaluation.inScope(validateProject(structuredClone(raw)), all)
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
  const answer = evaluation.queryAnswer(project, query, all)
  if (!answer) return { ...result, error: { code: 'empty-query', message: 'The query names no region and no plane.' } }
  result.scope = answer.scope
  result.query = answer.query
  result.parts = answer.parts
  result.lines = [`${evaluation.queryHead(answer)} · code: ${result.code.version} ${result.code.sources.slice(0, 12)}`, ...answer.lines]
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
  // the scope: the assemblies that count (the tick), or every one; named in the result either way. One run of the
  // statics, worded by the app (utils/evaluation evaluate): a verdict per part, the window's "problems only" filter, and
  // the one list of findings of what this run worked out — the rest is named as pending, never as none
  const { project, sim } = runLoaded(loaded, { all, payloadKg })
  const ev = evaluation.evaluate(project, sim, { t, lang, all, payloadKg })
  result.scope = ev.scope
  result.payloadKg = ev.payloadKg
  result.statics = ev.statics
  // the entries are read after the other checks, against their findings, and their own findings added last
  const entries = await designEntries(resolve(file), project, t, lang, ev.now)
  const read = evaluation.withEntries(ev, entries)
  result.findings = read.findings
  // the head line is data, not a sentence; the window's answer sentence is the first line under it
  result.lines = [`${evaluation.evaluationHead(ev)} · code: ${result.code.version} ${result.code.sources.slice(0, 12)}`, ...read.lines]
  result.ok = read.ok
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
