#!/usr/bin/env node
/*
 * Headless editing of a project file (docs/specs/01-headless-editing.md): open a file, apply the app's
 * own store actions by name, write the result through the app's guarded write. No window, no auto-save.
 *
 *   node scripts/edit-project.mjs [--dry-run] [--lang de|en] FILE REQUEST.json
 *   node scripts/edit-project.mjs [--dry-run] [--lang de|en] FILE -        (request on stdin)
 *
 * The request:
 *   {
 *     "expectedSha256": "<hash of the file the request was written against>",
 *     "workspace": "design",                      // optional; "assembly" applies the design lock as in the app
 *     "at": "2026-01-01T12:00:00.000Z",          // optional: the time of the change (updatedAt, a release's time)
 *     "actions": [ { "action": "updateBoard", "args": ["<assembly id>", "<board id>", { "width": 580 }] } ]
 *   }
 * Ids of new things may be named, so one request can create parts and join them: in the object given (a part's
 * "id" in addBoard, addBoardsBatch, addAssemblyWithBoards; a joint's in addJoint; a cutout's in a part's "cutouts";
 * a room element's, a key dimension's, a project material's or hardware item's), or on the action for what the store
 * makes from a name ({ "action": "addAssembly", "id": "regal", "args": ["Regal"] }; addAssemblyWithBoards,
 * addAssemblyStep, duplicateBoard, splitBoard (the new piece), notchAround (the cutout); "ids": [...] for duplicateBoards;
 * each joint's "id" in addJoints). A named id is 1 to 64 letters, digits, "-" or
 * "_", and used by nothing else in the project. With every new id named and "at" given, the same request on the same
 * file writes the same bytes. A request whose actions together change nothing but the time is refused (no-op).
 * The room (spec 07) is written the same way, as the file holds it (docs/dev/file-format.md#room):
 *   { "action": "setRoom", "args": [{ "elements": [...] }] }, "setRoomElement" for one element by its id,
 *   "removeRoomElement" with an id; a description the app would read differently is refused.
 * Every text in German and English (spec 13, decision 0422): "setTextLanguage" states the language the texts are
 * written in; "setTexts" writes texts of one object in a language ({ "board": id } … { "project": true }, "de" | "en",
 * { path: text }), "takeTextTable" a table of texts written elsewhere ("de" | "en", [{ "old", "new", "oldLang"?,
 * "kind"?, "id"?, "path"? }]). Every translation the request makes or changes, by whichever action, reads "not read by a
 * person" until a person confirms it in the window ("confirmTexts" is refused here); the result says how many
 * ("translations"). "writtenIn": "de" | "en" in the request is the language of the texts of the objects it makes, where
 * that is not the project's. A listing for a translator, read only:
 *   node scripts/edit-project.mjs --texts de|en [--state missing|older|unread|all] FILE
 * gives every text with its object, path, field, `of` and its text in that language (store/textActions textsFor); a
 * text filled in comes back through setTexts with that `of`, and lands as older if its field changed meanwhile.
 * Refused besides: a file of a newer or an unreadable format (decision 0170, code "newer-format"), and a file a running
 * app holds with unsaved changes, or before it has said whether it has any (its state file, decision 0171, code
 * "app-unsaved"; --even-if-unsaved edits all the same, the app then asks which version holds). The result names the
 * file's format (formatVersion) and, when an app holds the file, what it said (appState).
 * The result is one JSON object on stdout. Exit code 0: written (or, with --dry-run, would be written);
 * 1: refused, the file is byte-identical; 2: wrong use of the command.
 *
 * As a module: import { editProject, ACTIONS } from './scripts/edit-project.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
// the app's TypeScript sources, with every import form they use, and the app's words (scripts/lib/app.mjs)
import { app, packageVersion, translator } from './lib/app.mjs'
// what a running app holds (its state file, decision 0171)
import { appHolding, appStateDir as defaultAppStateDir } from './lib/appState.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')
// the list of actions, their argument kinds, the window's checks, what only a person may do, the ids a request names
// and the run itself: the app's own door, which the assistant in the window comes through too (spec 11 part 2)
const { PROJECT_ACTIONS, ActionRefusal, checkActionCalls, runActions, orderAfterRun, editOutcome } = await app('renderer/src/store/projectActions.ts')
const { formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, refusalOf, conflictOf, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { FORMULA_FIELDS } = await app('renderer/src/utils/boardFormulas.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { FORMAT_VERSION, formatState, isReadOnlyFormat } = await app('shared/projectFile.ts')
const { contentHash, writeProjectFile, writeTarget } = await app('main/safeWrite.ts')
const { setClock, setIdSource } = await app('renderer/src/store/idSource.ts')
const { LISTED_STATES, textsFor } = await app('renderer/src/store/textActions.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')

const store = () => useProjectStore.getState()

// ── The fixed list of actions a script may call ─────────────────────────────
// The project store's editing actions with the kinds of their arguments: the app's own list
// (src/renderer/src/store/projectActions.ts PROJECT_ACTIONS), which the assistant's proposals take too.
export const ACTIONS = PROJECT_ACTIONS

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v) => typeof v === 'string'

/** A refused run: `code` says which rule, `message` says it in the app's words, `details` lists lines */
const Refusal = ActionRefusal

/** A time as the file holds it, in UTC */
const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/

/** The request as the fixed list allows it, or a refusal */
function checkRequest(request) {
  if (!isObj(request)) throw new Refusal('invalid-request', 'The request is not a JSON object.')
  const extra = Object.keys(request).filter((k) => !['expectedSha256', 'workspace', 'at', 'writtenIn', 'actions'].includes(k))
  if (extra.length) throw new Refusal('invalid-request', `Unknown fields in the request: ${extra.join(', ')}.`)
  if (request.writtenIn !== undefined && request.writtenIn !== 'de' && request.writtenIn !== 'en') {
    throw new Refusal('invalid-request', 'writtenIn is "de" or "en": the language of the texts of the objects the request makes.')
  }
  if (!isStr(request.expectedSha256) || !/^[0-9a-f]{64}$/.test(request.expectedSha256)) {
    throw new Refusal('invalid-request', 'The request must name the SHA-256 of the file it was written against (expectedSha256, 64 hex digits).')
  }
  if (request.workspace !== undefined && request.workspace !== 'design' && request.workspace !== 'assembly') {
    throw new Refusal('invalid-request', 'workspace is "design" or "assembly".')
  }
  if (request.at !== undefined && !(isStr(request.at) && AT_RE.test(request.at) && Number.isFinite(Date.parse(request.at)))) {
    throw new Refusal('invalid-request', 'at is a time in UTC, as the file holds it ("2026-01-01T12:00:00.000Z").')
  }
  // the actions themselves: names of the list, their arguments in number, the ids they may name
  checkActionCalls(request.actions)
}

/** Parts without an id, or one id twice, are refused before anything is edited (E16, E17) */
function checkIds(raw, lang) {
  const lines = []
  const seen = new Map()
  const asmIds = new Set()
  for (const [i, a] of (Array.isArray(raw?.assemblies) ? raw.assemblies : []).entries()) {
    const where = typeof a?.name === 'string' && a.name ? a.name : `${lang === 'de' ? 'Baugruppe' : 'assembly'} ${i + 1}`
    if (!isStr(a?.id) || !a.id) lines.push(`${where}: ${lang === 'de' ? 'Baugruppe ohne Kennung' : 'assembly without an id'}`)
    else if (asmIds.has(a.id)) lines.push(formatLoadChange({ kind: 'duplicate', where: 'Projekt', field: 'assemblies', before: a.id }, lang))
    else asmIds.add(a.id)
    for (const [j, b] of (Array.isArray(a?.boards) ? a.boards : []).entries()) {
      const part = typeof b?.name === 'string' && b.name ? b.name : `${where}, ${lang === 'de' ? 'Teil' : 'part'} ${j + 1}`
      if (!isStr(b?.id) || !b.id) { lines.push(`${part}: ${lang === 'de' ? 'Teil ohne Kennung' : 'part without an id'}`); continue }
      if (seen.has(b.id)) lines.push(formatLoadChange({ kind: 'duplicate', where: `${seen.get(b.id)} / ${where}`, field: 'boards', before: b.id }, lang))
      else seen.set(b.id, where)
    }
  }
  return lines
}

/**
 * Sizes the file holds otherwise than their formula gives (E19). Loading sets each to what its formula
 * gives (utils/validateProject with utils/boardFormulas evaluateFormulas, decision 0015), so they are read
 * off the loaded project, never evaluated here again. The loader neither drops nor reorders parts, so the
 * file's parts and the loaded ones pair up by place (ids were checked before: none missing, none twice).
 */
function formulaMismatches(raw, loaded) {
  return loaded.assemblies.flatMap((a, i) => a.boards.flatMap((b, j) => {
    const before = raw.assemblies[i]?.boards?.[j]
    return FORMULA_FIELDS.flatMap(([dim, key]) => (typeof b[key] === 'string' && before?.[dim] !== b[dim]
      ? [{ assemblyId: a.id, boardId: b.id, field: dim, formula: b[key], value: before?.[dim], evaluated: b[dim] }]
      : []))
  }))
}

/**
 * Open `file`, apply `request.actions` through the project store, and write the result through the
 * window's guarded write (src/main/safeWrite.ts writeProjectFile), or with `dryRun` only report it.
 * Never throws for a refused run: the result says { ok: false, error: { code, message, details } }, and
 * the file is byte-identical. `lang`: the language of the messages (the app's texts), default German.
 */
export async function editProject(file, request, { dryRun = false, lang = 'de', ignoreAppState = false, appStateDir = defaultAppStateDir() } = {}) {
  const t = await translator(lang)
  const path = resolve(file)
  const result = { ok: false, dryRun, file: path, version: packageVersion }
  // the workspace the lock reads (store/designLock.ts): "assembly" when the request names it, else the design
  const workspace = request?.workspace === 'assembly' ? 'assembly' : 'design'
  // what the store refuses and says (the assembly workspace's lock; a part beyond 100 m in size or from
  // the origin, or not above 0) comes back in the window's own sentence, as App.tsx shows it (runActions)
  setDesignLockSource(() => workspace)
  try {
    checkRequest(request)
    // the time of the change, when the request names it: updatedAt, a release's time, a plan set's date
    if (request.at !== undefined) {
      const at = new Date(request.at).toISOString()
      setClock(() => at)
    }
    // the file the request was written against, and nothing else
    const target = await writeTarget(path)
    result.target = target
    const bytes = await readFile(target).catch((err) => { throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.code ?? err.message })) })
    result.sha256Before = contentHash(bytes)
    if (result.sha256Before !== request.expectedSha256) {
      throw new Refusal('changed', t('fileChanged.conflict_changed', { name: target.split(/[\\/]/).pop() }))
    }
    // a running app that holds this file (its state file, decision 0171): with unsaved changes there, or while it has not
    // said yet, an edit here would set the file against the window's work; refused unless told otherwise
    const held = await appHolding(target, appStateDir).catch(() => null)
    if (held) {
      result.appState = { pid: held.pid, unsaved: held.unsaved, lastSave: held.lastSave, readOnly: held.readOnly, hash: held.file?.hash ?? null }
      if (held.unsaved !== false && !ignoreAppState) {
        const name = target.split(/[\\/]/).pop()
        throw new Refusal('app-unsaved', lang === 'de'
          ? `Abrichten (Prozess ${held.pid}) hält „${name}“ ${held.unsaved === null ? 'und hat noch nicht gesagt, ob es ungespeicherte Änderungen gibt' : 'mit ungespeicherten Änderungen'}. Speichere oder verwirf sie in der App zuerst, oder gib --even-if-unsaved an (die App fragt dann, was gelten soll).`
          : `Abrichten (process ${held.pid}) holds “${name}” ${held.unsaved === null ? 'and has not said yet whether it has unsaved changes' : 'with unsaved changes'}. Save or discard them in the app first, or pass --even-if-unsaved (the app then asks which version holds).`)
      }
    }
    let raw
    try {
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      if (content.length > MAX_FILE_CHARS) throw new Error('file too large')
      raw = JSON.parse(content)
    } catch (err) {
      throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
    }
    // the file's format (decision 0170): a newer or an unreadable one is never written, what this app does not
    // know would be changed or lost
    const format = formatState(raw?.formatVersion)
    result.formatVersion = { file: format.kind === 'unknown' ? null : format.version, app: FORMAT_VERSION }
    if (isReadOnlyFormat(raw?.formatVersion)) {
      throw new Refusal('newer-format', format.kind === 'newer'
        ? t('fileFormat.saveRefusedNewer', { file: format.version, app: FORMAT_VERSION })
        : t('fileFormat.saveRefusedUnknown', { value: JSON.stringify(raw.formatVersion), app: FORMAT_VERSION }))
    }
    const ids = checkIds(raw, lang)
    if (ids.length) throw new Refusal('ids', lang === 'de' ? 'Die Datei hat Teile ohne oder mit doppelter Kennung; ein Skript könnte das falsche treffen.' : 'The file has parts without an id or with the same id twice; a script could hit the wrong one.', ids)

    // load as the window does; a file the loader would change is not edited (its repairs would be written
    // silently). Among them a size that disagrees with its formula: the loader gives it the formula's size
    // (decision 0015), which a script would write unasked, so it is said and the file is refused
    let repairs
    try {
      repairs = store().loadProject(raw).filter(isRepair)
    } catch (err) {
      throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
    }
    const loaded = store().project
    result.formulaMismatch = formulaMismatches(raw, loaded)
    if (repairs.length) {
      throw new Refusal('needs-repair', lang === 'de' ? 'Laden würde die Datei ändern. Öffne und speichere sie zuerst in der App.' : 'Loading would change the file. Open and save it in the app first.', repairs.map((c) => formatLoadChange(c, lang)))
    }
    const labels = partLabels(loaded.assemblies)
    result.partNumbersAssigned = loaded.assemblies.flatMap((a, i) => a.boards.flatMap((b, j) =>
      raw.assemblies[i]?.boards?.[j]?.partNo == null && b.partNo != null ? [{ assemblyId: a.id, boardId: b.id, partNo: b.partNo, label: labels.get(b.id) }] : []))

    // the actions, one after the other, each through the store, each one a change: the app's own run, with the
    // window's checks, what only a person may do and the ids the request names (store/projectActions.ts)
    // what it writes in a text reads "not read by a person" until a person confirms it in the window (decision 0422)
    result.actions = []
    runActions(useProjectStore, request.actions, {
      t, lang, door: 'script', mac: process.platform === 'darwin', ...(request.writtenIn ? { writtenIn: request.writtenIn } : {}),
      onRun: ({ action, returned }) => { result.actions.push({ action, ...(returned !== undefined ? { returned } : {}) }) },
      onTexts: (texts) => { result.translations = { unread: texts.count, text: texts.text } }
    })

    // an order a person confirmed that this run changed is a suggestion again (decision 0338): what a script put in
    // order was not checked by anyone. The rule is the door's, for a script and for a proposal of the assistant
    const order = orderAfterRun(useProjectStore, loaded, t, 'script')
    if (order) result.assemblyOrder = order

    // the file content, by the window's own serialisation; it must open as it is, and the actions together must
    // change something. What changed is said in the words of the load report, by id
    const { content, changes, added } = editOutcome(loaded, store().project, t, lang)
    result.changes = changes
    result.added = added
    result.sha256After = contentHash(Buffer.from(content, 'utf8'))

    if (dryRun) {
      result.ok = true
      result.written = false
      return result
    }
    try {
      const { revision, notes } = await writeProjectFile(path, content, new Set([request.expectedSha256]))
      result.sha256After = revision.hash
      result.notes = notes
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
  } finally {
    setDesignLockSource(() => 'design')
    setIdSource(null)
    setClock(null)
  }
}

/**
 * The texts of `file` for a translator into `lang` (read only): each with its object, path, the field's language and
 * text, its `of`, its text in `lang` and how the two stand; `state` keeps those without a text in `lang` ("missing"),
 * those whose text in `lang` is the older side ("older"), those a door wrote there and no person read ("unread"), or all.
 * The file's hash comes with it, for the request that brings the texts back. Never throws for a file that does not read.
 */
export async function listProjectTexts(file, { lang, state = 'all' } = {}) {
  const path = resolve(file)
  const result = { ok: false, file: path, version: packageVersion, lang, state }
  try {
    if (lang !== 'de' && lang !== 'en') throw new Refusal('invalid-request', '--texts takes "de" or "en".')
    if (!LISTED_STATES.includes(state)) throw new Refusal('invalid-request', `--state is one of ${LISTED_STATES.join(', ')}.`)
    const bytes = await readFile(path).catch((err) => { throw new Refusal('invalid-file', err.code ?? err.message) })
    result.sha256 = contentHash(bytes)
    let raw
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
    } catch (err) {
      throw new Refusal('invalid-file', err.message)
    }
    const project = validateProject(raw)
    result.textLanguage = project.textLanguage ?? null
    result.texts = textsFor(project, lang, state)
    result.count = result.texts.length
    result.ok = true
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message }
    return result
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/edit-project.mjs [--dry-run] [--lang de|en] [--even-if-unsaved] [--app-state DIR] FILE REQUEST.json|-\n' +
  '       node scripts/edit-project.mjs --texts de|en [--state missing|older|unread|all] FILE'

async function main(argv) {
  const flags = { dryRun: false, lang: 'de' }
  const rest = []
  let texts = null, state
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') flags.dryRun = true
    else if (argv[i] === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (argv[i] === '--even-if-unsaved') flags.ignoreAppState = true
    else if (argv[i] === '--app-state' && argv[i + 1]) flags.appStateDir = resolve(argv[++i])
    else if (argv[i] === '--texts' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) texts = argv[++i]
    else if (argv[i] === '--state' && LISTED_STATES.includes(argv[i + 1])) state = argv[++i]
    else if (argv[i].startsWith('--')) return usage(`unknown option ${argv[i]}`)
    else rest.push(argv[i])
  }
  if (texts) {
    if (rest.length !== 1) return usage()
    const listed = await listProjectTexts(rest[0], { lang: texts, ...(state ? { state } : {}) })
    process.stdout.write(JSON.stringify(listed, null, 2) + '\n')
    return listed.ok ? 0 : 1
  }
  if (state || rest.length !== 2) return usage()
  let request
  try {
    const text = rest[1] === '-' ? await readStdin() : await readFile(rest[1], 'utf8')
    request = JSON.parse(text)
  } catch (err) {
    return usage(`the request does not read: ${err.message}`)
  }
  const result = await editProject(rest[0], request, flags)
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
