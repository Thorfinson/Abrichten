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
 *     "actions": [ { "action": "updateBoard", "args": ["<assembly id>", "<board id>", { "width": 580 }] } ]
 *   }
 * The room (spec 07) is written the same way, as the file holds it (docs/dev/file-format.md#room):
 *   { "action": "setRoom", "args": [{ "elements": [...] }] }, "setRoomElement" for one element by its id,
 *   "removeRoomElement" with an id; a description the app would read differently is refused.
 * The result is one JSON object on stdout. Exit code 0: written (or, with --dry-run, would be written);
 * 1: refused, the file is byte-identical; 2: wrong use of the command.
 *
 * As a module: import { editProject, ACTIONS } from './scripts/edit-project.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const src = (p) => new URL(`../src/${p}`, import.meta.url).href
const { useProjectStore } = await import(src('renderer/src/store/useProjectStore.ts'))
const { lockedNoticeText, setDesignLockSource, setDesignLockedNotice } = await import(src('renderer/src/store/designLock.ts'))
const { validateProject } = await import(src('renderer/src/utils/validateProject.ts'))
const { describeDifferences, describeLoadChanges, formatLoadChange } = await import(src('renderer/src/utils/loadChanges.ts'))
const { MAX_FILE_CHARS, refusalOf, conflictOf, isRepair } = await import(src('renderer/src/utils/changedFile.ts'))
const { isParamName } = await import(src('renderer/src/utils/formulaEval.ts'))
const { FORMULA_FIELDS } = await import(src('renderer/src/utils/boardFormulas.ts'))
const { partLabels } = await import(src('renderer/src/utils/partLabel.ts'))
const { roomReadingChanges } = await import(src('renderer/src/utils/roomImport.ts'))
const { projectFileContent } = await import(src('shared/projectFile.ts'))
const { contentHash, writeProjectFile, writeTarget } = await import(src('main/safeWrite.ts'))
const { default: i18next } = await import('i18next')

const store = () => useProjectStore.getState()
const resources = {}
for (const lang of ['de', 'en']) {
  resources[lang] = { translation: JSON.parse(await readFile(new URL(`../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')) }
}
/** The app's own texts, so a refusal reads as it does in the window */
async function translator(lang) {
  const i18n = i18next.createInstance()
  await i18n.init({ resources, lng: lang, fallbackLng: 'de', showSupportNotice: false, interpolation: { escapeValue: false } })
  return i18n.t.bind(i18n)
}

// ── The fixed list of actions a script may call ─────────────────────────────
// The project store's editing actions (store/useProjectStore.ts), with the kinds of their arguments.
// Not on the list: loading, resetting and marking as saved, which are about the file, not the design.
// Kinds: 'asm' an assembly of the project, 'board' a board of the assembly before it (or of the project),
// 'id' any id, 'str', 'num', 'obj', 'objs', 'ids', 'vec', 'range', a list of words; '?' optional, '|null'.
export const ACTIONS = Object.freeze({
  setProjectName: ['str'],
  setDisplayUnit: [['mm', 'cm', 'm']],
  setLanguage: [['de', 'en']],
  addAssembly: ['str', 'asm?'],
  removeAssembly: ['asm'],
  renameAssembly: ['asm', 'str'],
  setAssemblyShortName: ['asm', 'str'],
  // where the front of the assembly's parts faces (decision 0131); null: as its parent says
  setAssemblyFront: ['asm', ['+z', '-z', '+x', '-x', null]],
  renumberParts: [],
  moveAssembly: ['asm', 'asm|null', ['before', 'after', 'inside']],
  toggleAssemblyVisibility: ['asm'],
  addBoard: ['asm', 'obj'],
  updateBoard: ['asm', 'board', 'obj'],
  removeBoard: ['asm', 'board'],
  duplicateBoard: ['asm', 'board'],
  removeBoards: ['asm', 'ids'],
  duplicateBoards: ['asm', 'ids'],
  nudgeBoards: ['asm', 'ids', 'vec'],
  setBoardsRole: ['asm', 'ids', 'str?'],
  moveBoardToAssembly: ['asm', 'board', 'asm'],
  moveBoardsToAssembly: ['asm', 'ids', 'asm'],
  addJoint: ['asm', 'obj'],
  updateJoint: ['asm', 'id', 'obj'],
  removeJoint: ['asm', 'id'],
  addBoardsBatch: ['asm', 'objs'],
  addAssemblyWithBoards: ['str', 'objs'],
  setParameter: ['str', 'num'],
  removeParameter: ['str'],
  renameParameter: ['str', 'str'],
  setMaterialPrice: ['str', 'num'],
  // how a material is bought (decision 0134): [{ kind: 'sheet' | 'bar' | 'piece' | 'area' | 'supplierCut', lengthMm, widthMm, supplier }]; null: by category
  setMaterialStock: ['str', 'objs|null'],
  // the surface finish of every part of a role (decision 0136): { kind, sealedEdges?, note? }; null: none
  setRoleFinish: [['visible', 'carcass', 'back', 'substructure', 'drawer', 'worktop', 'plinth', 'appliance', 'bought'], 'obj|null'],
  addCustomMaterial: ['obj'],
  removeCustomMaterial: ['id'],
  updateCustomMaterial: ['id', 'obj'],
  addCustomHardware: ['obj'],
  removeCustomHardware: ['id'],
  updateCustomHardware: ['id', 'obj'],
  setHardwareBridges: ['str', 'range?'],
  setLaborDetails: ['num', 'num', 'num'],
  addHardwareToBoard: ['asm', 'board', 'str', 'num'],
  setAssemblySteps: ['objs'],
  addAssemblyStep: ['str', 'num?'],
  updateAssemblyStep: ['id', 'obj'],
  removeAssemblyStep: ['id'],
  moveAssemblyStep: ['id', 'num'],
  assignBoardsToStep: ['ids', 'id|null'],
  // the room as reference geometry (spec 07): a description { elements: [...] } as the file holds it
  setRoom: ['obj|null'],
  setRoomElement: ['obj'],
  removeRoomElement: ['id'],
  // the release for cutting (decision 0080): true releases the parts as they are, false takes it back
  setReleased: [[true, false]],
  // key dimensions between faces of parts (utils/keyDims): { name, a: { boardId, face }, b, target, minus, plus, … }
  setKeyDimension: ['obj'],
  removeKeyDimension: ['id'],
  // a printed plan set: a new revision in the change list (utils/planSetLog), about the documents, not the design
  recordPlanSet: []
})

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v) => typeof v === 'string'
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** A refused run: `code` says which rule, `message` says it in the app's words, `details` lists lines */
class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** The kind of one argument, or a sentence why not */
function checkArg(kind, value, project, previousAsm) {
  if (Array.isArray(kind)) return kind.includes(value) ? null : `one of ${kind.join(', ')}`
  let k = kind
  if (k.endsWith('?')) { if (value === undefined) return null; k = k.slice(0, -1) }
  if (k.endsWith('|null')) { if (value === null) return null; k = k.slice(0, -5) }
  switch (k) {
    case 'str': return isStr(value) ? null : 'a text'
    case 'id': return isStr(value) && value !== '' ? null : 'an id'
    case 'num': return isNum(value) ? null : 'a finite number'
    case 'obj': return isObj(value) ? null : 'an object'
    case 'objs': return Array.isArray(value) && value.every(isObj) ? null : 'a list of objects'
    case 'ids': return Array.isArray(value) && value.length > 0 && value.every((v) => isStr(v) && v) ? null : 'a list of ids'
    case 'vec': return isObj(value) && ['x', 'y', 'z'].every((a) => isNum(value[a])) ? null : 'a vector {x, y, z}'
    case 'range': return Array.isArray(value) && value.length === 2 && value.every(isNum) ? null : 'a range [from, to]'
    case 'asm': return isStr(value) && project.assemblies.some((a) => a.id === value) ? null : `an assembly of the project (not „${value}“)`
    case 'board': {
      const where = previousAsm ? project.assemblies.filter((a) => a.id === previousAsm) : project.assemblies
      return isStr(value) && where.some((a) => a.boards.some((b) => b.id === value)) ? null : `a board of the assembly (not „${value}“)`
    }
  }
  return 'unknown kind'
}

/** The request as the fixed list allows it, or a refusal */
function checkRequest(request) {
  if (!isObj(request)) throw new Refusal('invalid-request', 'The request is not a JSON object.')
  const extra = Object.keys(request).filter((k) => !['expectedSha256', 'workspace', 'actions'].includes(k))
  if (extra.length) throw new Refusal('invalid-request', `Unknown fields in the request: ${extra.join(', ')}.`)
  if (!isStr(request.expectedSha256) || !/^[0-9a-f]{64}$/.test(request.expectedSha256)) {
    throw new Refusal('invalid-request', 'The request must name the SHA-256 of the file it was written against (expectedSha256, 64 hex digits).')
  }
  if (request.workspace !== undefined && request.workspace !== 'design' && request.workspace !== 'assembly') {
    throw new Refusal('invalid-request', 'workspace is "design" or "assembly".')
  }
  if (!Array.isArray(request.actions) || request.actions.length === 0) throw new Refusal('invalid-request', 'The request needs a non-empty list of actions.')
  request.actions.forEach((a, i) => {
    if (!isObj(a) || !isStr(a.action)) throw new Refusal('invalid-request', `Action ${i + 1}: { "action": name, "args": [...] } expected.`)
    if (!Object.hasOwn(ACTIONS, a.action)) throw new Refusal('unknown-action', `Action ${i + 1}: „${a.action}“ is not on the list of actions a script may call.`, Object.keys(ACTIONS))
    const extraKeys = Object.keys(a).filter((k) => k !== 'action' && k !== 'args')
    if (extraKeys.length) throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): unknown fields ${extraKeys.join(', ')}.`)
    const args = a.args ?? []
    const kinds = ACTIONS[a.action]
    const required = kinds.filter((k) => !(typeof k === 'string' && k.endsWith('?'))).length
    if (!Array.isArray(args) || args.length < required || args.length > kinds.length) {
      throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): ${kinds.length === required ? required : `${required} to ${kinds.length}`} arguments expected.`)
    }
  })
}

/**
 * The checks the window makes before it calls the store, with the window's own messages (the store
 * itself then refuses silently): parameter names (components/panels/ParametersPanel.tsx), a short word
 * that another assembly already uses (components/layout/AssemblyDrawer.tsx). What the store refuses and
 * says itself (the design lock, a part beyond the bounds a file may hold) comes through its notice, in
 * the window's sentence (store/designLock.ts lockedNoticeText), and is not checked here a second time.
 */
function uiCheck(name, args, t) {
  const params = store().project.parameters ?? {}
  if (name === 'setParameter' && !isParamName(args[0])) return t('store.paramInvalidName')
  if (name === 'renameParameter') {
    if (!isParamName(args[1])) return t('store.paramInvalidName')
    if (Object.hasOwn(params, args[1])) return t('store.paramExists', { name: args[1] })
  }
  return null
}

/**
 * A room description (setRoom, setRoomElement) that reading would change is refused, with each change in the
 * load report's words: a value without a known status or with an unusable number would become open, an
 * unknown kind a box. The store reads it as a file is read (utils/roomModel), so nothing would be said there.
 * An element without an id gets one (and the result lists it among `added`); unknown fields are kept.
 */
function roomRepairs(name, args, lang) {
  if (name !== 'setRoom' && name !== 'setRoomElement') return []
  if (name === 'setRoom' && args[0] === null) return []
  // the one rule, shared with the window's room import (utils/roomImport)
  return roomReadingChanges(name === 'setRoom' ? args[0] : { elements: [args[0]] }, lang)
}

/** After the action: a refusal the store signals by its return value, in the window's words */
function uiResult(name, args, returned, t) {
  if (name === 'setAssemblyShortName' && returned === false) return t('partLabel.taken', { word: args[1].trim() })
  return null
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

const packageVersion = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version

/**
 * Open `file`, apply `request.actions` through the project store, and write the result through the
 * window's guarded write (src/main/safeWrite.ts writeProjectFile), or with `dryRun` only report it.
 * Never throws for a refused run: the result says { ok: false, error: { code, message, details } }, and
 * the file is byte-identical. `lang`: the language of the messages (the app's texts), default German.
 */
export async function editProject(file, request, { dryRun = false, lang = 'de' } = {}) {
  const t = await translator(lang)
  const path = resolve(file)
  const result = { ok: false, dryRun, file: path, version: packageVersion }
  const locked = request?.workspace === 'assembly'
  // what the store refuses and says (the assembly workspace's lock; a part beyond 100 m in size or from
  // the origin, or not above 0): the window's own sentence, as App.tsx shows it
  const notices = []
  setDesignLockSource(() => locked)
  setDesignLockedNotice((kind) => notices.push(lockedNoticeText(t, kind, process.platform === 'darwin')))
  try {
    checkRequest(request)
    // the file the request was written against, and nothing else
    const target = await writeTarget(path)
    result.target = target
    const bytes = await readFile(target).catch((err) => { throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.code ?? err.message })) })
    result.sha256Before = contentHash(bytes)
    if (result.sha256Before !== request.expectedSha256) {
      throw new Refusal('changed', t('fileChanged.conflict_changed', { name: target.split(/[\\/]/).pop() }))
    }
    let raw
    try {
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      if (content.length > MAX_FILE_CHARS) throw new Error('file too large')
      raw = JSON.parse(content)
    } catch (err) {
      throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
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

    // the actions, one after the other, each through the store, each one a change
    result.actions = []
    for (const [i, { action, args = [] }] of request.actions.entries()) {
      const kinds = ACTIONS[action]
      const project = store().project
      kinds.forEach((kind, k) => {
        const why = checkArg(kind, args[k], project, kind === 'board' ? args[k - 1] : undefined)
        if (why) throw new Refusal('invalid-request', `Action ${i + 1} (${action}), argument ${k + 1}: ${why} expected.`)
      })
      const before = store().project
      const ui = uiCheck(action, args, t)
      if (ui) throw new Refusal('rule', ui, [`${i + 1}: ${action}`])
      const roomLines = roomRepairs(action, args, lang)
      if (roomLines.length) {
        throw new Refusal('rule', lang === 'de' ? `Aktion ${i + 1} (${action}): der Raum würde beim Lesen geändert:` : `Action ${i + 1} (${action}): reading the room would change it:`, roomLines)
      }
      notices.length = 0
      const returned = store()[action](...args)
      const refused = notices[0] ?? uiResult(action, args, returned, t)
      if (refused) throw new Refusal('rule', refused, [`${i + 1}: ${action}`])
      if (store().project === before) {
        throw new Refusal('no-op', lang === 'de' ? `Aktion ${i + 1} (${action}) ändert nichts.` : `Action ${i + 1} (${action}) changes nothing.`)
      }
      result.actions.push({ action, ...(returned !== undefined ? { returned } : {}) })
    }

    // the file content, by the window's own serialisation; it must open as it is: the same check as
    // opening it in the window (a size out of range, a joint to a board that is gone)
    const edited = store().project
    const content = projectFileContent(edited)
    let check
    try {
      const written = JSON.parse(content)
      check = describeLoadChanges(written, validateProject(structuredClone(written))).filter(isRepair)
    } catch (err) {
      throw new Refusal('rule', t('actions.invalidProjectFile', { reason: err.message }))
    }
    if (check.length) throw new Refusal('rule', lang === 'de' ? 'Das Ergebnis würde beim Öffnen geändert:' : 'Opening the result would change it:', check.map((c) => formatLoadChange(c, lang)))
    // what changed, in the words of the load report (entries by id, as an edit may add and remove them);
    // the time of the last change is left out
    result.changes = describeDifferences(loaded, edited).filter((c) => c.field !== 'updatedAt')
      .map((c) => ({ ...c, text: formatLoadChange(c, lang) }))
    result.added = describeDifferences(edited, loaded).filter((c) => c.kind === 'removed').map(({ where, field, before }) => ({ where, field, value: before }))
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
    setDesignLockSource(() => false)
    setDesignLockedNotice(() => {})
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/edit-project.mjs [--dry-run] [--lang de|en] FILE REQUEST.json|-'

async function main(argv) {
  const flags = { dryRun: false, lang: 'de' }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') flags.dryRun = true
    else if (argv[i] === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (argv[i].startsWith('--')) return usage(`unknown option ${argv[i]}`)
    else rest.push(argv[i])
  }
  if (rest.length !== 2) return usage()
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
