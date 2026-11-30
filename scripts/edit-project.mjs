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
const { lockedNoticeText, setDesignLockSource, setDesignLockedNotice } = await app('renderer/src/store/designLock.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeDifferences, describeEdit, describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, refusalOf, conflictOf, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { isParamName } = await app('renderer/src/utils/formulaEval.ts')
const { FORMULA_FIELDS } = await app('renderer/src/utils/boardFormulas.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { roomReadingChanges } = await app('renderer/src/utils/roomImport.ts')
const { FORMAT_VERSION, formatState, isReadOnlyFormat, projectFileContent } = await app('shared/projectFile.ts')
const { contentHash, writeProjectFile, writeTarget } = await app('main/safeWrite.ts')
const { setClock, setIdSource } = await app('renderer/src/store/idSource.ts')
const { sameAssemblyOrder } = await app('renderer/src/utils/assemblyOrderState.ts')

const store = () => useProjectStore.getState()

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
  // what of the materials is on hand (decision 0203): [{ kind: 'sheet' | 'bar' | 'area', materialId, thicknessMm, widthMm?, qty }]; null: nothing stated
  setStockOnHand: ['objs|null'],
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
  // a step's own picture view (utils/stepView, decision 0184): { from: { x, y, z }, frame?: 'model' | 'step' }, null: the fixed view
  setAssemblyStepView: ['id', 'obj|null'],
  removeAssemblyStep: ['id'],
  moveAssemblyStep: ['id', 'num'],
  assignBoardsToStep: ['ids', 'id|null'],
  // a suggested order: the steps as setAssemblySteps takes them, and the order marked as a suggestion (decision 0338)
  applySuggestedSteps: ['objs'],
  // where the order of the steps comes from: 'suggested', or null: nothing said. 'confirmed' is for a person in the
  // window (personOnly below); a script that changes the order of a confirmed plan makes it a suggestion again
  setAssemblyOrderState: [['suggested', 'confirmed', null]],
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
  recordPlanSet: [],
  // a note on a finding that an earlier version kept in the project file, by the finding's key (utils/findingNotes,
  // decisions 0211, 0234): null takes it away, and nothing else is written — an accepted finding is an entry of the
  // design module (scripts/edit-design.mjs), seen is the window's (decision 0233; personOnly below)
  setFindingNote: ['str', 'obj|null'],
  // modelling tools (decisions 0150–0158), each one change:
  // a bulk edit by a plane { axis: 'x' | 'y' | 'z', at, by, side?: '+' | '-', boardIds? } (utils/bulkEdit)
  editByPlane: ['obj'],
  // a part split across an axis { axis, at, gap?, joinWith? } (utils/splitPart); "id" names the new piece
  splitBoard: ['asm', 'board', 'obj'],
  // a notch in a part around another one { clearance, openTo?: 'e1'…'e4' | 'nearest' | 'closed', purpose? }; "id" names the cutout
  notchAround: ['asm', 'board', 'id', 'obj'],
  // several joints at once (joints from contacts), each as addJoint takes it, its "id" named in it
  addJoints: ['objs'],
  // why parts differ from the material of their role (utils/sameMaterial); null removes it
  setMaterialReason: ['asm', 'ids', 'str|null'],
  // a material's grade { strengthClass: 'C24' | … | 'unknown', source? } (utils/materialGrades); null removes it
  setMaterialGrade: ['str', 'obj|null'],
  // how consumables are estimated { glueKgPerSqm?, finishLPerSqm?, finishCoats?, beadMlPerM?, piecesPerBox? }; null: guide values
  setConsumables: ['obj|null'],
  // the tolerance a part takes up { kind: 'shim' | 'foot' | 'strip' | 'other', axis, minusMm?, plusMm?, note? }; null removes it
  setCompensation: ['asm', 'board', 'obj|null'],
  // how exactly the workshop holds a size { cutMm?, thicknessMm?, positionMm? } (utils/toleranceChains); null: not stated
  setTolerances: ['obj|null'],
  // the sheet layout's and the bar plan's settings for every output { sheetWidthMm?, sheetHeightMm?, sheetKerfMm?, allowRotation?,
  // sheetGrain?: 'width' | 'height', barStockMm?, barKerfMm?, barTrimMm? } (utils/workshopSettings, decision 0265); null: the start values
  setWorkshopSettings: ['obj|null'],
  // a part's sizes as measured after machining { width?, height?, depth? }; null removes its record
  setMeasured: ['board', 'obj|null'],
  // exactly these assemblies count (the design variant chosen)
  setCountingAssemblies: ['ids'],
  // every user of a material or hardware item moved to another (null: hardware taken off); true: the project's own item deleted
  replaceMaterial: ['str', 'str', [true, false]],
  replaceHardware: ['str', 'str|null', [true, false]],
  // a cutout's place, size or reference edges { x?, z?, width?, depth?, uFrom?, vFrom? }
  updateCutout: ['asm', 'board', 'id', 'obj']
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
  const extra = Object.keys(request).filter((k) => !['expectedSha256', 'workspace', 'at', 'actions'].includes(k))
  if (extra.length) throw new Refusal('invalid-request', `Unknown fields in the request: ${extra.join(', ')}.`)
  if (!isStr(request.expectedSha256) || !/^[0-9a-f]{64}$/.test(request.expectedSha256)) {
    throw new Refusal('invalid-request', 'The request must name the SHA-256 of the file it was written against (expectedSha256, 64 hex digits).')
  }
  if (request.workspace !== undefined && request.workspace !== 'design' && request.workspace !== 'assembly') {
    throw new Refusal('invalid-request', 'workspace is "design" or "assembly".')
  }
  if (request.at !== undefined && !(isStr(request.at) && AT_RE.test(request.at) && Number.isFinite(Date.parse(request.at)))) {
    throw new Refusal('invalid-request', 'at is a time in UTC, as the file holds it ("2026-01-01T12:00:00.000Z").')
  }
  if (!Array.isArray(request.actions) || request.actions.length === 0) throw new Refusal('invalid-request', 'The request needs a non-empty list of actions.')
  request.actions.forEach((a, i) => {
    if (!isObj(a) || !isStr(a.action)) throw new Refusal('invalid-request', `Action ${i + 1}: { "action": name, "args": [...] } expected.`)
    if (!Object.hasOwn(ACTIONS, a.action)) throw new Refusal('unknown-action', `Action ${i + 1}: „${a.action}“ is not on the list of actions a script may call.`, Object.keys(ACTIONS))
    const named = ACTION_ID.has(a.action) ? 'id' : ACTION_IDS.has(a.action) ? 'ids' : null
    const extraKeys = Object.keys(a).filter((k) => k !== 'action' && k !== 'args' && k !== named)
    if (extraKeys.length) throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): unknown fields ${extraKeys.join(', ')}.`)
    if (named === 'id' && a.id !== undefined && !isStr(a.id)) throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): id is a text.`)
    if (named === 'ids' && a.ids !== undefined && !(Array.isArray(a.ids) && a.ids.every(isStr) && a.ids.length === (Array.isArray(a.args?.[1]) ? a.args[1].length : -1))) {
      throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): ids is a list of texts, one for each part to duplicate.`)
    }
    const args = a.args ?? []
    const kinds = ACTIONS[a.action]
    const required = kinds.filter((k) => !(typeof k === 'string' && k.endsWith('?'))).length
    if (!Array.isArray(args) || args.length < required || args.length > kinds.length) {
      throw new Refusal('invalid-request', `Action ${i + 1} (${a.action}): ${kinds.length === required ? required : `${required} to ${kinds.length}`} arguments expected.`)
    }
  })
}

// ── Ids a request names ─────────────────────────────────────────────────────
/** A time as the file holds it, in UTC */
const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/
/** What a script may name an id: letters, digits, "-" and "_", 1 to 64 of them (safe in every output and file name) */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
/** Actions whose new thing has no object of its own in the request: its id is named on the action ("id") */
const ACTION_ID = new Set(['addAssembly', 'addAssemblyWithBoards', 'addAssemblyStep', 'duplicateBoard', 'splitBoard', 'notchAround'])
/** duplicateBoards: one id per part to duplicate ("ids"), in the order the request lists the parts */
const ACTION_IDS = new Set(['duplicateBoards'])

/** Every id the project holds, of any kind (assemblies, parts, joints, fasteners, cutouts, steps, room, …) */
function allIds(project) {
  const ids = new Set()
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return }
    if (!isObj(v)) return
    if (isStr(v.id)) ids.add(v.id)
    for (const x of Object.values(v)) if (typeof x === 'object' && x !== null) walk(x)
  }
  walk(project)
  return ids
}

const idOf = (o) => (isObj(o) ? o.id : undefined)
const cutoutIds = (board) => (Array.isArray(board?.cutouts) ? board.cutouts.map(idOf).filter((id) => id !== undefined) : [])

/**
 * The ids an action names for new things: `queue` the ids the store asks for, in its order (store/idSource;
 * undefined: a random one), `named` those given with their kind, to check first, and `check(returned, project)`
 * whether the store made them so (a sentence why not, else null).
 */
function namedIds(a, project) {
  const { action, args = [] } = a
  const named = []
  const name = (kind, id) => { if (id !== undefined) named.push({ kind, id }) }
  const parts = (list) => (Array.isArray(list) ? list : []).forEach((b) => { name('part', idOf(b)); cutoutIds(b).forEach((c) => name('cutout', c)) })
  const same = (want, got) => (want === undefined || want === got ? null : `made ${got}`)
  const each = (want, got) => want.map((id, i) => same(id, Array.isArray(got) ? got[i] : undefined)).find(Boolean) ?? null
  let queue = []
  let check = () => null
  switch (action) {
    case 'addAssembly':
    case 'addAssemblyStep':
    case 'duplicateBoard':
    case 'splitBoard':
    case 'notchAround':
      name(action === 'addAssemblyStep' ? 'step' : action === 'duplicateBoard' || action === 'splitBoard' ? 'part' : action === 'notchAround' ? 'cutout' : 'assembly', a.id)
      queue = [a.id]
      check = (got) => same(a.id, got)
      break
    case 'addJoints': {
      // each joint's id, in the order of the list
      const list = Array.isArray(args[0]) ? args[0] : []
      list.forEach((j) => name('joint', idOf(j)))
      queue = list.map(idOf)
      check = (got) => each(queue, got)
      break
    }
    case 'addAssemblyWithBoards': {
      name('assembly', a.id)
      parts(args[1])
      const boards = Array.isArray(args[1]) ? args[1].map(idOf) : []
      queue = [a.id, ...boards]
      check = (got, p) => same(a.id, got) ?? boards.map((id) =>
        id === undefined || p.assemblies.find((x) => x.id === got)?.boards.some((b) => b.id === id) ? null : `no part ${id}`).find(Boolean) ?? null
      break
    }
    case 'duplicateBoards': {
      const asm = project.assemblies.find((x) => x.id === args[0])
      const list = Array.isArray(args[1]) ? args[1] : []
      ;(a.ids ?? []).forEach((id) => name('part', id))
      // the store duplicates in the order the parts stand in the assembly
      queue = (asm?.boards ?? []).filter((b) => list.includes(b.id)).map((b) => a.ids?.[list.indexOf(b.id)])
      check = (got) => each(queue, got)
      break
    }
    case 'addBoard':
      parts([args[1]])
      queue = [idOf(args[1])]
      check = (got) => same(queue[0], got)
      break
    case 'addBoardsBatch':
      parts(args[1])
      queue = Array.isArray(args[1]) ? args[1].map(idOf) : []
      check = (got) => each(queue, got)
      break
    case 'addJoint':
    case 'addCustomMaterial':
    case 'addCustomHardware': {
      const obj = action === 'addJoint' ? args[1] : args[0]
      name(action === 'addJoint' ? 'joint' : action === 'addCustomMaterial' ? 'material' : 'hardware', idOf(obj))
      queue = [idOf(obj)]
      check = (got) => same(queue[0], got)
      break
    }
    case 'updateBoard': {
      // a cutout new to the part: one with an id the part has not yet
      const board = project.assemblies.find((x) => x.id === args[0])?.boards.find((b) => b.id === args[1])
      const old = new Set(cutoutIds(board))
      if (isObj(args[2])) cutoutIds(args[2]).filter((id) => !old.has(id)).forEach((id) => name('cutout', id))
      break
    }
    case 'setRoomElement': {
      const old = new Set((project.room?.elements ?? []).map(idOf))
      if (!old.has(idOf(args[0]))) name('room element', idOf(args[0]))
      break
    }
    case 'setRoom': {
      const old = new Set((project.room?.elements ?? []).map(idOf))
      for (const e of Array.isArray(args[0]?.elements) ? args[0].elements : []) if (!old.has(idOf(e))) name('room element', idOf(e))
      break
    }
    case 'setKeyDimension': {
      const old = new Set((project.keyDimensions ?? []).map(idOf))
      if (!old.has(idOf(args[0]))) name('key dimension', idOf(args[0]))
      break
    }
  }
  return { queue, named, check }
}

/** The named ids as allowed: letters, digits, "-" and "_", used by nothing in the project, none twice */
function checkNamedIds(named, project, i, action, lang) {
  const taken = allIds(project)
  const seen = new Set()
  const de = lang === 'de'
  for (const { kind, id } of named) {
    const where = `${de ? 'Aktion' : 'Action'} ${i + 1} (${action}), ${kind}`
    if (!isStr(id) || !ID_RE.test(id)) {
      throw new Refusal('id', de
        ? `${where}: „${id}“ ist keine Kennung; erlaubt sind 1 bis 64 Buchstaben, Ziffern, - und _.`
        : `${where}: „${id}“ is no id; 1 to 64 letters, digits, - and _ are allowed.`)
    }
    if (taken.has(id) || seen.has(id)) {
      throw new Refusal('id', de ? `${where}: die Kennung „${id}“ ist schon vergeben.` : `${where}: the id „${id}“ is taken.`)
    }
    seen.add(id)
  }
}

/** The project's file content but for the time of the change: what decides whether anything changed */
const contentBesidesTime = (project, updatedAt) => projectFileContent({ ...project, updatedAt })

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
 * No note on a finding is written into the project file (decisions 0213, 0233). "Accepted, because …" is a decision
 * about the piece with its reason: it is an entry of the design module beside the project file, and a person decides
 * (docs/intent.md) — a script writes such an entry with scripts/edit-design.mjs, where it reads "entered by a script,
 * not confirmed in the window" until a person confirms it there. "Seen" is a mark of the window and is kept in no
 * file. What is left for a script here is to take a note of an earlier version away (null).
 */
function personOnly(name, args, lang) {
  // an assembly order is confirmed by a person in the window (decision 0338): a script suggests
  if (name === 'setAssemblyOrderState' && args[0] === 'confirmed') {
    return lang === 'de'
      ? 'Ein Skript kann die Montagereihenfolge nicht bestätigen: Bestätigen heißt, dass eine Person die Reihenfolge geprüft hat, und das geschieht im Fenster („Reihenfolge bestätigen“). Ein Skript kann sie als Vorschlag kennzeichnen ("suggested") oder die Angabe entfernen (null).'
      : 'A script cannot confirm the assembly order: confirming says that a person has checked the order, and that is done in the window ("Confirm the order"). A script can mark it as a suggestion ("suggested") or take the statement away (null).'
  }
  if (name !== 'setFindingNote' || args[1] == null) return null
  if (args[1]?.state === 'accepted') {
    return lang === 'de'
      ? 'Ein Skript kann einen Befund nicht in der Projektdatei als akzeptiert markieren: Eine Annahme ist eine Entscheidung mit Begründung, und eine Person entscheidet. Sie steht als Eintrag in der Eintragsdatei neben der Projektdatei. Ein Skript schreibt so einen Eintrag mit scripts/edit-design.mjs (addEntry, Art „decision“, mit „reason“ und einem Bezug { "kind": "finding", "id": <Kennung des Befunds> }); er liest sich als „per Skript eingetragen, im Fenster nicht bestätigt“, bis ihn eine Person im Fenster bestätigt.'
      : 'A script cannot mark a finding as accepted in the project file: an acceptance is a decision with its reason, and a person decides. It is an entry in the entries file beside the project file. A script writes such an entry with scripts/edit-design.mjs (addEntry, kind "decision", with "reason" and a link { "kind": "finding", "id": <the finding\'s key> }); it reads "entered by a script, not confirmed in the window" until a person confirms it in the window.'
  }
  return lang === 'de'
    ? 'In die Projektdatei wird kein Vermerk zu einem Befund mehr geschrieben: „gesehen“ merkt sich das Fenster, und angenommen wird ein Befund von einer Person, mit einem Eintrag in der Eintragsdatei. Ein Skript kann hier nur einen Vermerk einer früheren Version entfernen (null).'
    : 'No note on a finding is written into the project file any more: "seen" is remembered by the window, and a finding is accepted by a person, with an entry in the entries file. A script can only take a note of an earlier version away here (null).'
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
  // the origin, or not above 0): the window's own sentence, as App.tsx shows it
  const notices = []
  setDesignLockSource(() => workspace)
  setDesignLockedNotice((kind) => notices.push(lockedNoticeText(t, kind, process.platform === 'darwin')))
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

    // the actions, one after the other, each through the store, each one a change
    result.actions = []
    for (const [i, a] of request.actions.entries()) {
      const { action, args = [] } = a
      const kinds = ACTIONS[action]
      const project = store().project
      kinds.forEach((kind, k) => {
        const why = checkArg(kind, args[k], project, kind === 'board' ? args[k - 1] : undefined)
        if (why) throw new Refusal('invalid-request', `Action ${i + 1} (${action}), argument ${k + 1}: ${why} expected.`)
      })
      const before = store().project
      const ui = uiCheck(action, args, t) ?? personOnly(action, args, lang)
      if (ui) throw new Refusal('rule', ui, [`${i + 1}: ${action}`])
      const roomLines = roomRepairs(action, args, lang)
      if (roomLines.length) {
        throw new Refusal('rule', lang === 'de' ? `Aktion ${i + 1} (${action}): der Raum würde beim Lesen geändert:` : `Action ${i + 1} (${action}): reading the room would change it:`, roomLines)
      }
      // the ids it names for what it makes: checked, then handed to the store in the order it asks for them
      const ids = namedIds(a, before)
      checkNamedIds(ids.named, before, i, action, lang)
      const queue = [...ids.queue]
      setIdSource(() => queue.shift())
      notices.length = 0
      let returned
      try {
        returned = store()[action](...args)
      } finally {
        setIdSource(null)
      }
      const refused = notices[0] ?? uiResult(action, args, returned, t)
      if (refused) throw new Refusal('rule', refused, [`${i + 1}: ${action}`])
      // a new time alone is no change (some of the store's actions stamp a call that changes nothing)
      if (store().project === before || contentBesidesTime(store().project, before.updatedAt) === projectFileContent(before)) {
        throw new Refusal('no-op', lang === 'de' ? `Aktion ${i + 1} (${action}) ändert nichts.` : `Action ${i + 1} (${action}) changes nothing.`)
      }
      const unmade = ids.named.length ? ids.check(returned, store().project) : null
      if (unmade) throw new Refusal('internal', `Action ${i + 1} (${action}): the store did not make the ids named (${unmade}).`)
      result.actions.push({ action, ...(returned !== undefined ? { returned } : {}) })
    }

    // an order a person confirmed that this run changed is a suggestion again (decision 0338): what a script put in
    // order was not checked by anyone. A step's title, note or view is no part of the order
    if (loaded.assemblyOrderState === 'confirmed' && store().project.assemblyOrderState === 'confirmed' && !sameAssemblyOrder(loaded.assemblySteps, store().project.assemblySteps)) {
      store().setAssemblyOrderState('suggested')
      result.assemblyOrder = { was: 'confirmed', now: 'suggested', text: lang === 'de'
        ? 'Die Montagereihenfolge war von einer Person bestätigt; dieses Skript hat sie geändert, sie gilt wieder als Vorschlag, bis eine Person sie im Fenster bestätigt.'
        : 'The assembly order was confirmed by a person; this script changed it, so it is a suggestion again until a person confirms it in the window.' }
    }
    // the file content, by the window's own serialisation; it must open as it is: the same check as
    // opening it in the window (a size out of range, a joint to a board that is gone)
    const edited = store().project
    const content = projectFileContent(edited)
    // actions that together change nothing (changed and changed back) would write the file for its time alone
    if (contentBesidesTime(edited, loaded.updatedAt) === projectFileContent(loaded)) {
      throw new Refusal('no-op', lang === 'de' ? 'Die Aktionen ändern zusammen nichts an der Datei.' : 'Together the actions change nothing in the file.')
    }
    let check
    try {
      const written = JSON.parse(content)
      check = describeLoadChanges(written, validateProject(structuredClone(written))).filter(isRepair)
    } catch (err) {
      throw new Refusal('rule', t('actions.invalidProjectFile', { reason: err.message }))
    }
    if (check.length) throw new Refusal('rule', lang === 'de' ? 'Das Ergebnis würde beim Öffnen geändert:' : 'Opening the result would change it:', check.map((c) => formatLoadChange(c, lang)))
    // what changed, in the words of the load report (entries by id, as an edit may add and remove them): changed,
    // removed and added — a field set for the first time is a change like any other (utils/loadChanges describeEdit);
    // the time of the last change is left out. The file is written with a change here (a run that changes nothing was
    // refused above), so the list is never empty: what the report cannot describe is said as such, never as nothing
    result.changes = describeEdit(loaded, edited).filter((c) => c.field !== 'updatedAt')
      .map((c) => ({ ...c, text: formatLoadChange(c, lang) }))
    if (result.changes.length === 0) {
      result.changes.push({ kind: 'changed', where: lang === 'de' ? 'Projekt' : 'project', field: '',
        text: lang === 'de' ? 'Projekt: geändert; die Änderung ist hier nicht beschrieben' : 'project: changed; the change is not described here' })
    }
    // the additions on their own, as before: the entries and fields of `changes` that are of kind "added"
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
    setDesignLockSource(() => 'design')
    setDesignLockedNotice(() => {})
    setIdSource(null)
    setClock(null)
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/edit-project.mjs [--dry-run] [--lang de|en] [--even-if-unsaved] [--app-state DIR] FILE REQUEST.json|-'

async function main(argv) {
  const flags = { dryRun: false, lang: 'de' }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') flags.dryRun = true
    else if (argv[i] === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (argv[i] === '--even-if-unsaved') flags.ignoreAppState = true
    else if (argv[i] === '--app-state' && argv[i + 1]) flags.appStateDir = resolve(argv[++i])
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
