#!/usr/bin/env node
/*
 * Headless editing of the design module's entries (docs/specs/06-design-decisions.md, 09-design-module.md): the
 * entries file beside a project file (decision 0070; format: docs/dev/design-module-format.md), written with the
 * same actions and checks as the window and through the same guarded write as the project file
 * (src/main/safeWrite.ts writeProjectFile). The project file is read, never written.
 *
 *   node scripts/edit-design.mjs [--dry-run] [--lang de|en] PROJECT_FILE REQUEST.json
 *   node scripts/edit-design.mjs [--dry-run] [--lang de|en] PROJECT_FILE -          (request on stdin)
 *   node scripts/edit-design.mjs --show [--lang de|en] [--part ID ...] [--topic WORD] PROJECT_FILE
 *
 * The request:
 *   {
 *     "expectedSha256": "<hash of the entries file the request was written against>" | null,   // null: none yet
 *     "agent": "person" | "ai" | "tool",           // who writes: an AI's decision never reads as a person's. Whoever it
 *                                                  // says, the entry records that it came through this script, and reads
 *                                                  // "entered by a script, not confirmed in the window" until a person
 *                                                  // confirms it there (decision 0194); the request cannot say otherwise
 *     "by": "<who>",                                // optional
 *     "at": "YYYY-MM-DD",                           // optional, the date stamped; default today
 *     "actions": [ { "action": "addEntry", "args": [{ "kind": "decision", "statement": "…", "reason": "<why, about the piece>",
 *                    "wording": "<the person's own words>", "provenance": { "source": "<where it is recorded>" },
 *                    "links": [{ "kind": "part", "id": "<board id>" }] }] } ]
 *   }
 * The actions are those of the window (src/renderer/src/design/designModel.ts DESIGN_ACTIONS). --show prints
 * the view an AI assistant gets (designView.ts): the entries around the parts named, or about a topic, or those
 * open or not OK yet. The result is one JSON object on stdout. Exit code 0: written (or, with --dry-run, would
 * be written; --show: shown); 1: refused, both files byte-identical; 2: wrong use of the command.
 *
 * As a module: import { editDesign, showDesign, DESIGN_ACTIONS } from './scripts/edit-design.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
// the app's TypeScript sources, with every import form they use, and the app's words (scripts/lib/app.mjs)
import { app, packageVersion, WORDS } from './lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, refusalOf, conflictOf, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')
const model = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { problemText, reasonText, refusalText } = await app('renderer/src/design/designText.ts')
const { designView, designViewText } = await app('renderer/src/design/designView.ts')
const { designFileContent } = await app('shared/designFile.ts')
const { designPathFor, writeDesignFile } = await app('main/designFile.ts')
const { contentHash, writeTarget } = await app('main/safeWrite.ts')

export const DESIGN_ACTIONS = model.DESIGN_ACTIONS

const words = WORDS

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v) => typeof v === 'string'

class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** The request as the fixed list allows it, or a refusal */
function checkRequest(request) {
  if (!isObj(request)) throw new Refusal('invalid-request', 'The request is not a JSON object.')
  const extra = Object.keys(request).filter((k) => !['expectedSha256', 'agent', 'by', 'at', 'actions'].includes(k))
  if (extra.length) throw new Refusal('invalid-request', `Unknown fields in the request: ${extra.join(', ')}.`)
  if (!(request.expectedSha256 === null || (isStr(request.expectedSha256) && /^[0-9a-f]{64}$/.test(request.expectedSha256)))) {
    throw new Refusal('invalid-request', 'The request must name the SHA-256 of the entries file it was written against (expectedSha256, 64 hex digits), or null when there is none yet.')
  }
  if (!model.AGENTS.includes(request.agent)) throw new Refusal('invalid-request', `agent is one of ${model.AGENTS.join(', ')}: who writes must be said.`)
  if (request.by !== undefined && !(isStr(request.by) && request.by.trim())) throw new Refusal('invalid-request', 'by is a text.')
  if (request.at !== undefined && !(model.isDateText(request.at) && request.at.length === 10)) throw new Refusal('invalid-request', 'at is a date YYYY-MM-DD.')
  if (!Array.isArray(request.actions) || request.actions.length === 0) throw new Refusal('invalid-request', 'The request needs a non-empty list of actions.')
  request.actions.forEach((a, i) => {
    if (!isObj(a) || !isStr(a.action)) throw new Refusal('invalid-request', `Action ${i + 1}: { "action": name, "args": [...] } expected.`)
    if (!Object.hasOwn(DESIGN_ACTIONS, a.action)) throw new Refusal('unknown-action', `Action ${i + 1}: „${a.action}“ is not on the list of actions on entries.`, Object.keys(DESIGN_ACTIONS))
    const extraKeys = Object.keys(a).filter((k) => k !== 'action' && k !== 'args')
    if (extraKeys.length) throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): unknown fields ${extraKeys.join(', ')}.`)
    const kinds = DESIGN_ACTIONS[a.action]
    const args = a.args ?? []
    const required = kinds.filter((k) => !k.endsWith('?')).length
    if (!Array.isArray(args) || args.length < required || args.length > kinds.length) {
      throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): ${kinds.length === required ? required : `${required} to ${kinds.length}`} arguments expected.`)
    }
  })
}

/**
 * The project file as the window would load it: read, never written. One the loader would repair (an id given
 * twice or missing, a size off its formula) is refused, as scripts/edit-project.mjs refuses it: entries point
 * by id, and a repair would give new ids.
 */
async function loadModel(path, t, lang) {
  const target = await writeTarget(path)
  const bytes = await readFile(target).catch((err) => { throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.code ?? err.message })) })
  let raw
  try {
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (content.length > MAX_FILE_CHARS) throw new Error('file too large')
    raw = JSON.parse(content)
  } catch (err) {
    throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
  }
  let project, repairs
  try {
    project = validateProject(structuredClone(raw))
    repairs = describeLoadChanges(raw, project).filter(isRepair)
  } catch (err) {
    throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
  }
  if (repairs.length) {
    throw new Refusal('needs-repair', lang === 'de' ? 'Laden würde die Projektdatei ändern. Öffne und speichere sie zuerst in der App.' : 'Loading would change the project file. Open and save it in the app first.', repairs.map((c) => formatLoadChange(c, lang)))
  }
  return { project, sha256: contentHash(bytes) }
}

/** The entries file beside the project file: none, or its content, hash and reading */
async function loadEntries(projectPath) {
  const path = designPathFor(projectPath)
  let bytes
  try {
    bytes = await readFile(await writeTarget(path))
  } catch (err) {
    if (err.code === 'ENOENT') return { path, hash: null, reading: null }
    throw new Refusal('invalid-entries', err.code ?? err.message)
  }
  let content
  try {
    content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return { path, hash: contentHash(bytes), reading: { design: null, problems: [{ code: 'notJson', where: 'file', value: 'not UTF-8' }], unknown: [], newer: false } }
  }
  return { path, hash: contentHash(bytes), reading: model.readDesignText(content) }
}

/** Every entry in short: status, the four kinds of "not OK yet" with their reasons, the criterion's result */
function summary(design, project, t, lang) {
  const report = designReport(design, project)
  const w = { t, lang, unit: project.displayUnit, index: modelIndex(project) }
  return report.entries.map((r) => ({
    id: r.entry.id, kind: r.entry.kind, status: r.entry.status, ...(r.superseded ? { supersededBy: r.supersededBy } : {}), door: r.door,
    open: r.open, toCheck: r.toCheck, missing: r.missing, notOk: r.notOk,
    ...(r.result ? { result: r.result } : {}),
    reasons: r.reasons.map((x) => ({ kind: x.kind, code: x.code, text: reasonText(x, w) }))
  }))
}

/**
 * Apply `request.actions` to the entries beside `projectFile` and write them through the guarded write, or with
 * `dryRun` only report it. Never throws for a refused run: the result says { ok: false, error: { code,
 * message, details } }, and both files are byte-identical. `lang`: the language of the messages.
 */
export async function editDesign(projectFile, request, { dryRun = false, lang = 'de' } = {}) {
  const t = translateFrom(words[lang])
  const projectPath = resolve(projectFile)
  const result = { ok: false, dryRun, file: projectPath, version: packageVersion }
  try {
    checkRequest(request)
    const { project, sha256 } = await loadModel(projectPath, t, lang)
    result.projectSha256 = sha256
    const entries = await loadEntries(projectPath)
    result.entriesFile = entries.path
    result.sha256Before = entries.hash
    if (entries.hash !== request.expectedSha256) {
      throw new Refusal('changed', t('fileChanged.conflict_changed', { name: entries.path.split(/[\\/]/).pop() }))
    }
    let design
    if (entries.reading) {
      if (!entries.reading.design) {
        throw new Refusal('needs-repair', t('design.panel.problems', { name: entries.path.split(/[\\/]/).pop() }), entries.reading.problems.map((p) => problemText(p, t)))
      }
      if (entries.reading.newer) throw new Refusal('newer', t('design.refused.notWritable', { why: t('design.panel.readOnlyNewer') }))
      design = entries.reading.design
      if (entries.reading.unknown.length) result.unknownFields = entries.reading.unknown
    } else {
      design = model.emptyDesign(project.id)
    }
    // the door is this script, whoever the request says writes (decision 0194): set here, never taken from the request
    const ctx = { project, at: request.at ?? model.todayText(), agent: request.agent, ...(request.by ? { by: request.by } : {}), via: 'script' }
    result.actions = []
    for (const [i, { action, args = [] }] of request.actions.entries()) {
      try {
        const out = model.applyDesignAction(design, action, args, ctx)
        design = out.design
        result.actions.push({ action, ...(out.returned !== undefined ? { returned: out.returned } : {}) })
      } catch (err) {
        if (err instanceof model.DesignRefusal) throw new Refusal('rule', refusalText(err, t), [`${i + 1}: ${action}`])
        throw err
      }
    }
    const content = designFileContent(design)
    // the result must read as it is: the same check as reading it in the window
    const back = model.readDesignText(content)
    if (!back.design) throw new Refusal('rule', t('design.panel.problems', { name: entries.path.split(/[\\/]/).pop() }), back.problems.map((p) => problemText(p, t)))
    result.sha256After = contentHash(Buffer.from(content, 'utf8'))
    result.entries = summary(design, project, t, lang)
    if (dryRun) {
      result.ok = true
      result.written = false
      return result
    }
    try {
      const written = await writeDesignFile(projectPath, content, request.expectedSha256)
      result.sha256After = written.hash
    } catch (err) {
      const conflict = conflictOf(err)
      const refusal = refusalOf(err)
      if (conflict) throw new Refusal(conflict.reason, t(`fileChanged.conflict_${conflict.reason}`, { name: conflict.name }))
      if (refusal) throw new Refusal('refused-write', t(refusal.key, { name: refusal.name, folder: refusal.folder }))
      throw new Refusal('write-failed', t('func.saveFailed', { reason: err.message }))
    }
    result.ok = true
    result.written = true
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    return result
  }
}

/**
 * The view of the entries an AI assistant gets (designView.ts): around the parts named, about a topic, or
 * those open or not OK yet. Reads both files, writes nothing.
 */
export async function showDesign(projectFile, { partIds = [], topic, lang = 'de' } = {}) {
  const t = translateFrom(words[lang])
  const projectPath = resolve(projectFile)
  const result = { ok: false, file: projectPath, version: packageVersion }
  try {
    const { project } = await loadModel(projectPath, t, lang)
    const entries = await loadEntries(projectPath)
    result.entriesFile = entries.path
    result.sha256 = entries.hash
    if (!entries.reading) {
      result.ok = true
      result.entries = null
      return result
    }
    if (!entries.reading.design) {
      throw new Refusal('needs-repair', t('design.panel.problems', { name: entries.path.split(/[\\/]/).pop() }), entries.reading.problems.map((p) => problemText(p, t)))
    }
    const view = designView(entries.reading.design, project, { partIds, topic }, t, lang)
    result.ok = true
    result.view = view
    result.text = designViewText(view, t, entries.path.split(/[\\/]/).pop())
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    return result
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = [
  'Usage: node scripts/edit-design.mjs [--dry-run] [--lang de|en] PROJECT_FILE REQUEST.json|-',
  '       node scripts/edit-design.mjs --show [--lang de|en] [--part ID ...] [--topic WORD] PROJECT_FILE'
].join('\n')

async function main(argv) {
  const flags = { dryRun: false, lang: 'de', show: false, partIds: [], topic: undefined }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') flags.dryRun = true
    else if (a === '--show') flags.show = true
    else if (a === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (a === '--part' && argv[i + 1]) flags.partIds.push(argv[++i])
    else if (a === '--topic' && argv[i + 1]) flags.topic = argv[++i]
    else if (a.startsWith('--')) return usage(`unknown option ${a}`)
    else rest.push(a)
  }
  if (flags.show) {
    if (rest.length !== 1 || flags.dryRun) return usage()
    const result = await showDesign(rest[0], flags)
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
    return result.ok ? 0 : 1
  }
  if (rest.length !== 2 || flags.partIds.length || flags.topic) return usage()
  let request
  try {
    const text = rest[1] === '-' ? await readStdin() : await readFile(rest[1], 'utf8')
    request = JSON.parse(text)
  } catch (err) {
    return usage(`the request does not read: ${err.message}`)
  }
  const result = await editDesign(rest[0], request, flags)
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  return result.ok ? 0 : 1
}

function usage(why) {
  process.stderr.write(`${why ? `${why}\n` : ''}${USAGE}\n`)
  return 2
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}
