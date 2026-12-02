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
 *   node scripts/edit-design.mjs --texts de|en [--state missing|older|unread|all] [--lang de|en] PROJECT_FILE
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
 *     "payloadKg": 20,                              // optional: the payload per shelf the findings are worked out for
 *                                                   // (only read when an entry points at a finding); default 20
 *     "writtenIn": "de" | "en",                     // optional: the language the texts of the entries it adds are in;
 *                                                   // where the project states the other, they say so (decision 0423)
 *     "actions": [ { "action": "addEntry", "args": [{ "kind": "decision", "statement": "…", "reason": "<why, about the piece>",
 *                    "wording": "<the person's own words>", "provenance": { "source": "<where it is recorded>" },
 *                    "links": [{ "kind": "part", "id": "<board id>" }] }] } ]
 *   }
 * The actions are those of the window (src/renderer/src/design/designModel.ts DESIGN_ACTIONS). --show prints
 * the view an AI assistant gets (designView.ts): the entries around the parts named, or about a topic, or those
 * open or not OK yet. The result is one JSON object on stdout. Exit code 0: written (or, with --dry-run, would
 * be written; --show: shown); 1: refused, both files byte-identical; 2: wrong use of the command.
 *
 * A finding of the checks is accepted by an entry (decision 0233): a decision in force ("status": "decided") that
 * gives its "reason" and points at the finding, "links": [{ "kind": "finding", "id": "<the finding's key>" }]. The keys
 * are those of the list of findings (scripts/evaluate-project.mjs prints them). The link is written only to a finding
 * the checks give now, so this script then runs every check of the list; "confirm" checks an entry against the finding
 * as it is. Written here, the acceptance reads "entered by a script, not confirmed in the window" until a person
 * confirms it in the window, like every entry. In the result each entry says which findings it accepts and whether
 * each acceptance holds ("accepted"), is of a finding that changed since ("changed"), is no longer needed ("gone") or
 * cannot be told ("unknown").
 *
 * The texts in the other language (spec 13, decision 0423) are written by the actions translateEntry, setEntryBase and
 * takeTextTable; what this script writes reads "translated by a script, not read by a person" until a person confirms it
 * in the window (confirmTranslation is the window's only). --texts lists, read only, every text of the entries and
 * bundles to be had in the language named, with the hash a translation made against it names ("of"): a translator
 * fills the listing in, and it comes back as translateEntry with that "of", so a text changed since lands as older.
 *
 * As a module: import { editDesign, showDesign, showTexts, DESIGN_ACTIONS } from './scripts/edit-design.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
// the app's TypeScript sources, with every import form they use, and the app's words (scripts/lib/app.mjs)
import { app, packageVersion, translator, WORDS } from './lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, refusalOf, conflictOf, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')
const model = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { problemText, reasonText, refusalText } = await app('renderer/src/design/designText.ts')
const { designView, designViewText } = await app('renderer/src/design/designView.ts')
const { entryTextList, TEXT_LIST_STATES } = await app('renderer/src/design/entryTexts.ts')
const { designFileContent } = await app('shared/designFile.ts')
// the list of findings, every check worked out, for the entries that point at a finding (decision 0233)
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { findingsNow } = await app('renderer/src/utils/findingStates.ts')
const { designPathFor, writeDesignFile } = await app('main/designFile.ts')
const { contentHash, writeTarget } = await app('main/safeWrite.ts')
// the files in attachments/ beside the project file, for an entry that names one (decision 0355)
const { listAttachments } = await app('main/bundleFolder.ts')
const { soundAttachmentNames } = await app('shared/bundle.ts')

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
  const extra = Object.keys(request).filter((k) => !['expectedSha256', 'agent', 'by', 'at', 'payloadKg', 'writtenIn', 'actions'].includes(k))
  if (extra.length) throw new Refusal('invalid-request', `Unknown fields in the request: ${extra.join(', ')}.`)
  if (!(request.expectedSha256 === null || (isStr(request.expectedSha256) && /^[0-9a-f]{64}$/.test(request.expectedSha256)))) {
    throw new Refusal('invalid-request', 'The request must name the SHA-256 of the entries file it was written against (expectedSha256, 64 hex digits), or null when there is none yet.')
  }
  if (!model.AGENTS.includes(request.agent)) throw new Refusal('invalid-request', `agent is one of ${model.AGENTS.join(', ')}: who writes must be said.`)
  if (request.by !== undefined && !(isStr(request.by) && request.by.trim())) throw new Refusal('invalid-request', 'by is a text.')
  if (request.at !== undefined && !(model.isDateText(request.at) && request.at.length === 10)) throw new Refusal('invalid-request', 'at is a date YYYY-MM-DD.')
  if (request.payloadKg !== undefined && !(typeof request.payloadKg === 'number' && Number.isFinite(request.payloadKg) && request.payloadKg >= 0)) throw new Refusal('invalid-request', 'payloadKg is a number of kg, 0 or more.')
  if (request.writtenIn !== undefined && request.writtenIn !== 'de' && request.writtenIn !== 'en') throw new Refusal('invalid-request', 'writtenIn is "de" or "en": the language the texts of the entries added are in.')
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

const isFindingLink = (l) => isObj(l) && l.kind === 'finding'
/** An entry of the file points at a finding, or an action of the request is to make one do so */
const pointsAtFinding = (design, actions = []) => design.entries.some((e) => (e.links ?? []).some(isFindingLink)) ||
  actions.some((a) => (a.args ?? []).some((x) => isFindingLink(x) || (isObj(x) && Array.isArray(x.links) && x.links.some(isFindingLink))))

/**
 * The findings of the checks as they are now (utils/findingStates FindingsNow), every check of the list worked out as
 * the export command works them out (utils/findingsDocument), without the entries themselves: what a link to a
 * finding is written and read against. In the window's words, plurals and all.
 */
async function findingsFor(project, lang, payloadKg = DEFAULT_FINDINGS_SETTINGS.payloadKg) {
  return findingsNow(findingsOfProject(project, await translator(lang), lang, { payloadKg }, null), project)
}

/** Whether an entry's acceptance of a finding holds: for the finding as it is, changed since, gone, or not known */
function acceptanceState(link, findings) {
  const now = findings?.get(link.id)
  if (now) return now.mark === link.seen?.self ? 'accepted' : 'changed'
  return findings?.presence(link.id) === 'gone' ? 'gone' : 'unknown'
}

/** Every entry in short: status, the four kinds of "not OK yet" with their reasons, the criterion's result, and the
 *  findings it accepts */
function summary(design, project, t, lang, findings = null) {
  const report = designReport(design, project, findings)
  const w = { t, lang, unit: project.displayUnit, index: modelIndex(project, findings) }
  return report.entries.map((r) => {
    const accepts = model.acceptedFindings(r.entry)
    return {
      id: r.entry.id, kind: r.entry.kind, status: r.entry.status, ...(r.superseded ? { supersededBy: r.supersededBy } : {}), door: r.door,
      open: r.open, toCheck: r.toCheck, missing: r.missing, notOk: r.notOk,
      ...(r.result ? { result: r.result } : {}),
      ...(accepts.length ? { accepts: accepts.map((l) => ({ finding: l.id, state: acceptanceState(l, findings) })) } : {}),
      reasons: r.reasons.map((x) => ({ kind: x.kind, code: x.code, text: reasonText(x, w) }))
    }
  })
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
    // a link to a finding is written and checked against the findings as they are: worked out only when one is asked for
    const findings = pointsAtFinding(design, request.actions) ? await findingsFor(project, lang, request.payloadKg) : null
    if (findings) result.findingsFor = { payloadKg: request.payloadKg ?? DEFAULT_FINDINGS_SETTINGS.payloadKg }
    // the door is this script, whoever the request says writes (decision 0194): set here, never taken from the request
    // an entry names only a file that is in attachments/ now, with the bytes its name says (decision 0355)
    const attachments = soundAttachmentNames(await listAttachments(projectPath))
    const ctx = { project, at: request.at ?? model.todayText(), agent: request.agent, ...(request.by ? { by: request.by } : {}), ...(request.writtenIn ? { writtenIn: request.writtenIn } : {}), findings, attachments, via: 'script' }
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
    result.entries = summary(design, project, t, lang, findings)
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
    const findings = pointsAtFinding(entries.reading.design) ? await findingsFor(project, lang) : null
    const view = designView(entries.reading.design, project, { partIds, topic, findings }, t, lang)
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

/**
 * Every text of the entries and bundles to be had in `textsLang`, read only (decision 0423): of each, the text in its own
 * language with the hash a translation made against it names ("of"), its state, and its translation where there is one;
 * `state` picks those not translated ("missing"), older than their text ("older"), translated by a script or the
 * assistant and not read by a person ("unread"), or all. Texts whose language is not stated are counted, not listed.
 * Reads both files, writes nothing.
 */
export async function showTexts(projectFile, { textsLang, state = 'all', lang = 'de' } = {}) {
  const t = translateFrom(words[lang])
  const projectPath = resolve(projectFile)
  const result = { ok: false, file: projectPath, version: packageVersion }
  try {
    if (textsLang !== 'de' && textsLang !== 'en') throw new Refusal('invalid-request', '--texts names the language the texts are to be had in: de or en.')
    if (!TEXT_LIST_STATES.includes(state)) throw new Refusal('invalid-request', `--state is one of ${TEXT_LIST_STATES.join(', ')}.`)
    const { project } = await loadModel(projectPath, t, lang)
    const entries = await loadEntries(projectPath)
    result.entriesFile = entries.path
    result.sha256 = entries.hash
    if (entries.reading && !entries.reading.design) {
      throw new Refusal('needs-repair', t('design.panel.problems', { name: entries.path.split(/[\\/]/).pop() }), entries.reading.problems.map((p) => problemText(p, t)))
    }
    const design = entries.reading?.design ?? model.emptyDesign(project.id)
    const textLanguage = model.textLanguageOf(project)
    const { texts, unstated } = entryTextList([...design.entries, ...(design.bundles ?? [])], textLanguage, textsLang, state)
    result.ok = true
    Object.assign(result, { lang: textsLang, state, textLanguage: textLanguage ?? null, texts, unstated })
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
  '       node scripts/edit-design.mjs --show [--lang de|en] [--part ID ...] [--topic WORD] PROJECT_FILE',
  '       node scripts/edit-design.mjs --texts de|en [--state missing|older|unread|all] [--lang de|en] PROJECT_FILE'
].join('\n')

async function main(argv) {
  const flags = { dryRun: false, lang: 'de', show: false, partIds: [], topic: undefined, textsLang: undefined, state: undefined }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') flags.dryRun = true
    else if (a === '--show') flags.show = true
    else if (a === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (a === '--texts' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.textsLang = argv[++i]
    else if (a === '--state' && TEXT_LIST_STATES.includes(argv[i + 1])) flags.state = argv[++i]
    else if (a === '--part' && argv[i + 1]) flags.partIds.push(argv[++i])
    else if (a === '--topic' && argv[i + 1]) flags.topic = argv[++i]
    else if (a.startsWith('--')) return usage(`unknown option ${a}`)
    else rest.push(a)
  }
  if (flags.textsLang) {
    if (rest.length !== 1 || flags.dryRun || flags.show || flags.partIds.length || flags.topic) return usage()
    const result = await showTexts(rest[0], flags)
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
    return result.ok ? 0 : 1
  }
  if (flags.state) return usage('--state goes with --texts')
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
