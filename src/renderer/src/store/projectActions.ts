import type { Lang, Project } from '../types/furniture'
import { isParamName } from '../utils/formulaEval'
import { roomReadingChanges } from '../utils/roomImport'
import { describeDifferences, describeEdit, describeLoadChanges, formatLoadChange, type LoadChange } from '../utils/loadChanges'
import { isRepair } from '../utils/changedFile'
import { sameAssemblyOrder } from '../utils/assemblyOrderState'
import { assistantMarks, type EstimatedMark } from '../utils/estimatedValues'
import { validateProject } from '../utils/validateProject'
import { projectFileContent } from '../../../shared/projectFile'
import { lockedNoticeText, withLockedNotices, type LockedKind } from './designLock'
import { randomId, setIdSource } from './idSource'
import { withTextSource } from './textSource'
import { cleanTranslations, isLang, type TextOwner } from '../utils/texts'
import {
  baseRefusal, confirmRefusal, marksRefusal, statedLanguage, tableRefusal, textsHangOnLanguage, textsRefusal, unreadByRun, unreadMarks,
  wordAcceptRefusal, type TableRowDone, type TextMark, type TextRefusal
} from './textActions'

/*
 * The door through which a script and the assistant change the design (docs/specs/01-headless-editing.md, spec 11
 * part 2): one list of the project store's editing actions with the kinds of their arguments, the checks the window
 * makes before it calls the store, what only a person may do, the ids a request names for what it makes, and the run
 * itself — one action after the other through a project store, each one a change. scripts/edit-project.mjs runs it on
 * the store it loaded a file into; the assistant runs it on a store beside the window's for a proposal (a dry run) and,
 * once the person accepts, on the window's own (assistant/proposals.ts). Nothing here reads or writes a file.
 */

/**
 * The fixed list of actions a script may call and the assistant may propose: the project store's editing actions
 * (store/useProjectStore.ts), with the kinds of their arguments. Not on the list: loading, resetting and marking as
 * saved, which are about the file, not the design.
 * Kinds: 'asm' an assembly of the project, 'board' a board of the assembly before it (or of the project),
 * 'id' any id, 'str', 'num', 'obj', 'objs', 'ids', 'vec', 'range', a list of words; '?' optional, '|null'.
 */
export const PROJECT_ACTIONS = Object.freeze({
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
  // the step is built on the bench and goes in as one piece (utils/stepPieces, decision 0457)
  setAssemblyStepBench: ['id', [true, false]],
  removeAssemblyStep: ['id'],
  moveAssemblyStep: ['id', 'num'],
  assignBoardsToStep: ['ids', 'id|null'],
  // a suggested order: the steps as setAssemblySteps takes them, and the order marked as a suggestion (decision 0338)
  applySuggestedSteps: ['objs'],
  // where the order of the steps comes from: 'suggested', or null: nothing said. 'confirmed' is for a person in the
  // window (personOnly below); a script or a proposal that changes the order of a confirmed plan makes it a suggestion again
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
  // values marked as estimated (decision 0364, utils/estimatedValues): [{ kind: 'installation' | 'weight' | 'hardware', id, source? }]
  // — the part's id, or the id of a hardware item of the project's own
  markEstimated: ['objs'],
  // an estimated value confirmed: only a person does that, in the window (personOnly below)
  confirmEstimated: [['installation', 'weight', 'hardware'], 'id'],
  // every user of a material or hardware item moved to another (null: hardware taken off); true: the project's own item deleted
  replaceMaterial: ['str', 'str', [true, false]],
  replaceHardware: ['str', 'str|null', [true, false]],
  // a cutout's place, size or reference edges { x?, z?, width?, depth?, uFrom?, vFrom? }
  updateCutout: ['asm', 'board', 'id', 'obj'],
  // every text in German and English (spec 13; store/textActions). A translation a script or the assistant writes, by any
  // action, reads "not read by a person" until a person confirms it in the window (decision 0422; translationsAfterRun).
  // The language the texts are written in; null: not stated. Refused while a translation reads by it
  setTextLanguage: [['de', 'en', null]],
  // texts of one object in a language: the object ({ board: id } | { assembly } | { joint } | { step } | { roomElement } |
  // { keyDimension } | { hardware } | { project: true }), the language, { path: text | null | { same: true } } by the paths
  // of utils/texts TEXT_PATHS, and { of?: { path: hash }, quoteIn?: { path: 'de' | 'en' } }: in the object's own language
  // its fields, in the other their translations, made against the field as it is or the hash `of` names
  setTexts: ['obj', ['de', 'en'], 'obj', 'obj?'],
  // the language an object's own fields are written in, where it is not the project's; null: the project's
  setTextBase: ['obj', ['de', 'en', null]],
  // a person read an object's texts in a language (the paths, else all) and says both say the same: only a person, in
  // the window (personOnly below)
  confirmTexts: ['obj', ['de', 'en'], 'ids?'],
  // a table of texts written elsewhere (design section 6): the language of its `old` texts, its rows
  // { old, new, oldLang?, kind?, id?, path? }; what each row did is the action's result
  takeTextTable: [['de', 'en'], 'objs'],
  // translations marked as written by a door and not read by a person, in the door's own name: [{ target, lang, path }]
  markTextsUnread: [['script', 'assistant'], 'objs'],
  // translations accepted on a person's word given outside the window (decision 0444): "all" or the ids of the objects
  // (the project by its own id), and the word { by, at: "YYYY-MM-DD", wording } with the words as said; a script's
  // only (personOnly below): what it accepts reads "accepted on the word of …, not read in the window"
  acceptByWord: ['scope', 'obj']
}) as Readonly<Record<string, readonly ArgKind[]>>

/** The kind of one argument: a word of the list above, or the values it may take */
export type ArgKind = string | readonly (string | boolean | null)[]

/** One action of a request: its name, its arguments, and the ids it names for what it makes */
export interface ActionCall {
  action: string
  args?: unknown[]
  id?: string
  ids?: string[]
}

/** Who comes through the door: a script (scripts/edit-project.mjs), or the assistant in the window (a proposal) */
export type Door = 'script' | 'assistant'

/** The app's words for a refusal: the i18n runtime's `t` (the window's, or a script's translator) */
export type DoorWords = (key: string, values?: Record<string, unknown>) => string

/** A refused run: `code` says which rule, the message says it in the app's words, `details` lists lines */
export class ActionRefusal extends Error {
  readonly code: string
  readonly details: string[]
  constructor(code: string, message: string, details: string[] = []) {
    super(message)
    this.name = 'ActionRefusal'
    this.code = code
    this.details = details
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The kind of one argument, or a sentence why not */
function checkArg(kind: ArgKind, value: unknown, project: Project, previousAsm: unknown): string | null {
  if (typeof kind !== 'string') return (kind as readonly unknown[]).includes(value) ? null : `one of ${kind.join(', ')}`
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
    case 'scope': return value === 'all' || (Array.isArray(value) && value.length > 0 && value.every((v) => isStr(v) && v)) ? null : '"all" or a list of ids'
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

// ── Ids a request names ─────────────────────────────────────────────────────
/** What a script may name an id: letters, digits, "-" and "_", 1 to 64 of them (safe in every output and file name) */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
/** Actions whose new thing has no object of its own in the request: its id is named on the action ("id") */
const ACTION_ID = new Set(['addAssembly', 'addAssemblyWithBoards', 'addAssemblyStep', 'duplicateBoard', 'splitBoard', 'notchAround'])
/** duplicateBoards: one id per part to duplicate ("ids"), in the order the request lists the parts */
const ACTION_IDS = new Set(['duplicateBoards'])

/**
 * The actions of a request as the fixed list allows them, or a refusal: each a name of the list with its arguments in
 * number, and no field but the ids it may name. The kinds of the arguments are checked when the action runs, against
 * the project as it is then (runActions).
 */
export function checkActionCalls(actions: unknown, door: Door = 'script'): asserts actions is ActionCall[] {
  if (!Array.isArray(actions) || actions.length === 0) throw new ActionRefusal('invalid-request', 'The request needs a non-empty list of actions.')
  actions.forEach((a: unknown, i) => {
    if (!isObj(a) || !isStr(a.action)) throw new ActionRefusal('invalid-request', `Action ${i + 1}: { "action": name, "args": [...] } expected.`)
    if (!Object.hasOwn(PROJECT_ACTIONS, a.action)) {
      throw new ActionRefusal('unknown-action', `Action ${i + 1}: „${a.action}“ is not on the list of actions ${door === 'script' ? 'a script may call' : 'the assistant may propose'}.`, Object.keys(PROJECT_ACTIONS))
    }
    const named = ACTION_ID.has(a.action) ? 'id' : ACTION_IDS.has(a.action) ? 'ids' : null
    const extraKeys = Object.keys(a).filter((k) => k !== 'action' && k !== 'args' && k !== named)
    if (extraKeys.length) throw new ActionRefusal('invalid-request', `Action ${i + 1} (${a.action}): unknown fields ${extraKeys.join(', ')}.`)
    if (named === 'id' && a.id !== undefined && !isStr(a.id)) throw new ActionRefusal('invalid-request', `Action ${i + 1} (${a.action}): id is a text.`)
    const list = Array.isArray(a.args) ? a.args[1] : undefined
    if (named === 'ids' && a.ids !== undefined && !(Array.isArray(a.ids) && a.ids.every(isStr) && a.ids.length === (Array.isArray(list) ? list.length : -1))) {
      throw new ActionRefusal('invalid-request', `Action ${i + 1} (${a.action}): ids is a list of texts, one for each part to duplicate.`)
    }
    const args = a.args ?? []
    const kinds = PROJECT_ACTIONS[a.action]
    const required = kinds.filter((k) => !(typeof k === 'string' && k.endsWith('?'))).length
    if (!Array.isArray(args) || args.length < required || args.length > kinds.length) {
      throw new ActionRefusal('invalid-request', `Action ${i + 1} (${a.action}): ${kinds.length === required ? required : `${required} to ${kinds.length}`} arguments expected.`)
    }
  })
}

/** Every id the project holds, of any kind (assemblies, parts, joints, fasteners, cutouts, steps, room, …) */
function allIds(project: Project): Set<string> {
  const ids = new Set<string>()
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) { v.forEach(walk); return }
    if (!isObj(v)) return
    if (isStr(v.id)) ids.add(v.id)
    for (const x of Object.values(v)) if (typeof x === 'object' && x !== null) walk(x)
  }
  walk(project)
  return ids
}

const idOf = (o: unknown): string | undefined => (isObj(o) ? (o.id as string | undefined) : undefined)
const cutoutIds = (board: unknown): string[] => (isObj(board) && Array.isArray(board.cutouts) ? board.cutouts.map(idOf).filter((id): id is string => id !== undefined) : [])

interface NamedIds {
  /** the ids the store asks for, in its order (store/idSource; undefined: a random one) */
  queue: (string | undefined)[]
  /** those given, with their kind, to check first */
  named: { kind: string; id: unknown }[]
  /** whether the store made them so: a sentence why not, else null */
  check: (returned: unknown, project: Project) => string | null
}

/** The ids an action names for new things */
function namedIds(a: ActionCall, project: Project): NamedIds {
  const { action, args = [] } = a
  const named: NamedIds['named'] = []
  const name = (kind: string, id: unknown): void => { if (id !== undefined) named.push({ kind, id }) }
  const parts = (list: unknown): void => (Array.isArray(list) ? list : []).forEach((b) => { name('part', idOf(b)); cutoutIds(b).forEach((c) => name('cutout', c)) })
  const same = (want: unknown, got: unknown): string | null => (want === undefined || want === got ? null : `made ${got}`)
  const each = (want: unknown[], got: unknown): string | null => want.map((id, i) => same(id, Array.isArray(got) ? got[i] : undefined)).find(Boolean) ?? null
  let queue: (string | undefined)[] = []
  let check: NamedIds['check'] = () => null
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
      const list: unknown[] = Array.isArray(args[1]) ? args[1] : []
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
      const room = args[0]
      for (const e of isObj(room) && Array.isArray(room.elements) ? room.elements : []) if (!old.has(idOf(e))) name('room element', idOf(e))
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
function checkNamedIds(named: NamedIds['named'], project: Project, i: number, action: string, t: DoorWords): void {
  const taken = allIds(project)
  const seen = new Set<string>()
  for (const { kind, id } of named) {
    const where = t('door.where', { n: i + 1, action, kind })
    if (!isStr(id) || !ID_RE.test(id)) throw new ActionRefusal('id', t('door.noId', { where, id: String(id) }))
    if (taken.has(id) || seen.has(id)) throw new ActionRefusal('id', t('door.idTaken', { where, id }))
    seen.add(id)
  }
}

/** The project's file content but for the time of the change: what decides whether anything changed */
const contentBesidesTime = (project: Project, updatedAt: string): string => projectFileContent({ ...project, updatedAt })

/**
 * The checks the window makes before it calls the store, with the window's own messages (the store
 * itself then refuses silently): parameter names (components/panels/ParametersPanel.tsx), a short word
 * that another assembly already uses (components/layout/AssemblyDrawer.tsx). What the store refuses and
 * says itself (the design lock, a part beyond the bounds a file may hold) comes through its notice, in
 * the window's sentence (store/designLock.ts lockedNoticeText), and is not checked here a second time.
 */
function uiCheck(name: string, args: unknown[], project: Project, t: DoorWords): string | null {
  const params = project.parameters ?? {}
  if (name === 'setParameter' && !isParamName(args[0] as string)) return t('store.paramInvalidName')
  if (name === 'renameParameter') {
    if (!isParamName(args[1] as string)) return t('store.paramInvalidName')
    if (Object.hasOwn(params, args[1] as string)) return t('store.paramExists', { name: args[1] })
  }
  return null
}

/**
 * What only a person may do, in words; null: the action may come through this door.
 *
 * No note on a finding is written into the project file (decisions 0213, 0233). "Accepted, because …" is a decision
 * about the piece with its reason: it is an entry of the design module beside the project file, and a person decides
 * (docs/intent.md) — a script writes such an entry with scripts/edit-design.mjs, where it reads "entered by a script,
 * not confirmed in the window" until a person confirms it there. "Seen" is a mark of the window and is kept in no
 * file. What is left for a script here is to take a note of an earlier version away (null).
 *
 * The assistant besides releases nothing and takes no release back, and records no printed plan set (spec 11 part 3:
 * it prepares and checks; the person decides and releases). A script may do both, as before (decision 0081).
 *
 * Neither confirms the assembly order (decision 0338): confirming says that a person has checked it, in the window.
 * Neither confirms an estimated value (decision 0364): confirming says that a person compared it with its source.
 * Neither confirms a text in two languages (decision 0422): confirming says that a person read both in the window.
 */
export function personOnly(name: string, args: unknown[], t: DoorWords, door: Door = 'script'): string | null {
  // an assembly order is confirmed by a person in the window (decision 0338): a script and the assistant suggest
  if (name === 'setAssemblyOrderState' && args[0] === 'confirmed') return t('door.confirmOrderByPerson')
  // an estimated value is confirmed by a person who compared it with its source, in the window (decision 0364)
  if (name === 'confirmEstimated') return t('door.confirmValueByPerson')
  // a text in two languages is confirmed by a person who read both, in the window (decision 0422)
  if (name === 'confirmTexts') return t('texts.door.confirmByPerson')
  // a person's word given outside the window is entered by a script, never by the assistant (decision 0444)
  if (name === 'acceptByWord' && door === 'assistant') return t('texts.door.byWordNotAssistant')
  if (door === 'assistant') {
    if (name === 'setReleased') return t('door.releaseByPerson')
    if (name === 'recordPlanSet') return t('door.planSetByPerson')
  }
  if (name !== 'setFindingNote' || args[1] == null) return null
  return t((args[1] as { state?: unknown })?.state === 'accepted' ? 'door.acceptIsDecision' : 'door.noNote')
}

/**
 * A room description (setRoom, setRoomElement) that reading would change is refused, with each change in the
 * load report's words: a value without a known status or with an unusable number would become open, an
 * unknown kind a box. The store reads it as a file is read (utils/roomModel), so nothing would be said there.
 * An element without an id gets one (and the result lists it among `added`); unknown fields are kept.
 */
function roomRepairs(name: string, args: unknown[], lang: 'de' | 'en'): string[] {
  if (name !== 'setRoom' && name !== 'setRoomElement') return []
  if (name === 'setRoom' && args[0] === null) return []
  // the one rule, shared with the window's room import (utils/roomImport)
  return roomReadingChanges(name === 'setRoom' ? args[0] : { elements: [args[0]] }, lang)
}

/** A text action's refusal (store/textActions) in the door's words */
function textRefusalText(r: TextRefusal, where: string, t: DoorWords): string {
  switch (r.why) {
    case 'wordTaken': return t('partLabel.taken', { word: r.word })
    case 'baseTaken': return t('texts.door.baseTaken', { where, lang: r.lang })
    case 'unstated': return t('texts.door.unstated')
    case 'target': case 'lang': case 'empty': return t(`texts.door.${r.why}`, { where })
    default: return t(`texts.door.${r.why}`, { where, path: r.path })
  }
}

/** The room elements and the key dimension an action writes whole, with the kind of their texts */
function describedOwners(name: string, args: unknown[]): { kind: TextOwner; raw: Record<string, unknown> }[] {
  const obj = (v: unknown): v is Record<string, unknown> => isObj(v)
  if (name === 'setRoomElement' && obj(args[0])) return [{ kind: 'roomElement', raw: args[0] }]
  if (name === 'setKeyDimension' && obj(args[0])) return [{ kind: 'keyDimension', raw: args[0] }]
  if (name === 'setRoom' && obj(args[0]) && Array.isArray(args[0].elements)) return args[0].elements.filter(obj).map((raw) => ({ kind: 'roomElement' as const, raw }))
  return []
}

/**
 * The door's checks of the text actions (store/textActions, decision 0422), with what each refuses in words: the store
 * itself then refuses silently. A door marks with its own name only. And a room element or a key dimension written whole
 * whose translations the store would read otherwise than given (one in the object's own language, one that does not
 * read): said, not dropped.
 */
function textCheck(name: string, args: unknown[], project: Project, t: DoorWords, door: Door, n: number): ActionRefusal | null {
  const where = t('texts.door.where', { n, action: name })
  const refuse = (r: TextRefusal | null): ActionRefusal | null => (r ? new ActionRefusal('rule', textRefusalText(r, where, t), [`${n}: ${name}`]) : null)
  switch (name) {
    case 'setTextLanguage':
      return (statedLanguage(project) ?? null) !== args[0] && textsHangOnLanguage(project) ? new ActionRefusal('rule', t('texts.door.languageTaken'), [`${n}: ${name}`]) : null
    case 'setTexts': {
      const opts = args[3] ?? {}
      const bad = Object.keys(opts as object).filter((k) => k !== 'of' && k !== 'quoteIn')
      if (!isObj(opts) || bad.length || (opts.of !== undefined && !isObj(opts.of)) || (opts.quoteIn !== undefined && !isObj(opts.quoteIn))) {
        return new ActionRefusal('invalid-request', t('texts.door.options', { where }))
      }
      return refuse(textsRefusal(project, args[0], args[1], args[2], opts as never))
    }
    case 'setTextBase': return refuse(baseRefusal(project, args[0], args[1]))
    case 'confirmTexts': return refuse(confirmRefusal(project, args[0], args[1], args[2]))
    case 'takeTextTable': {
      const r = tableRefusal(project, args[0], args[1])
      if (!r) return null
      if (r.why === 'rows') return new ActionRefusal('invalid-request', t('texts.door.rows', { where, rows: r.rows.join(', ') }))
      return refuse({ why: r.why })
    }
    case 'markTextsUnread':
      if (args[0] !== door) return new ActionRefusal('rule', t('texts.door.ownDoor', { where, door }), [`${n}: ${name}`])
      return refuse(marksRefusal(project, args[1]))
    case 'acceptByWord': {
      const r = wordAcceptRefusal(project, args[0], args[1])
      if (!r) return null
      if (r.why === 'scopeIds') return new ActionRefusal('rule', t('texts.door.byWordIds', { where, ids: r.ids.join(', ') }), [`${n}: ${name}`])
      return new ActionRefusal('invalid-request', t('texts.door.byWordWords', { where }), [`${n}: ${name}`])
    }
  }
  const tl = statedLanguage(project)
  const lines = describedOwners(name, args).flatMap(({ kind, raw }) => {
    if (raw.translations === undefined) return []
    const read = cleanTranslations(raw.translations, kind, raw, tl).translations as Record<string, unknown> | undefined
    const given = isObj(raw.translations) ? raw.translations : {}
    const changed = Object.keys(given).flatMap((k) => (isObj(given[k]) && isLang(k)
      ? Object.keys(given[k] as object).filter((p) => JSON.stringify((given[k] as Record<string, unknown>)[p]) !== JSON.stringify((read?.[k] as Record<string, unknown> | undefined)?.[p])).map((p) => `${k}.${p}`)
      : JSON.stringify(given[k]) !== JSON.stringify(read?.[k]) ? [k] : []))
    return (isObj(raw.translations) ? changed : ['translations']).map((f) => `${typeof raw.id === 'string' ? raw.id : kind}: translations.${f}`.replace('translations.translations', 'translations'))
  })
  return lines.length ? new ActionRefusal('rule', t('texts.door.wouldChange', { where }), lines) : null
}

/** What each row of a table did, one line each, in words (a table that changes nothing says so) */
function tableLines(rows: unknown, t: DoorWords): string[] {
  return (Array.isArray(rows) ? rows as TableRowDone[] : []).map((r) => t('texts.door.row', { row: r.row, did: t(`texts.door.did.${r.did}`) }))
}

/** After the action: a refusal the store signals by its return value, in the window's words */
function uiResult(name: string, args: unknown[], returned: unknown, t: DoorWords): string | null {
  if (name === 'setAssemblyShortName' && returned === false) return t('partLabel.taken', { word: String(args[1]).trim() })
  return null
}

/** A project store as the run needs it: the window's, a script's, or one beside them (scratchProjectStore) */
export interface ProjectStoreLike {
  getState: () => { project: Project }
}

export interface RunContext {
  /** the app's words, with plurals */
  t: DoorWords
  lang: 'de' | 'en'
  /** who comes through the door; decides what only a person may do (personOnly) */
  door: Door
  /** name ⌘ instead of Ctrl in the store's own sentences (default: the platform the code runs on) */
  mac?: boolean
  /**
   * The ids each action's new things take, in the order the store asks for them: what an earlier run of the same
   * actions on the same project gave (ActionRun.ids). So a proposal that is accepted makes the parts it showed.
   * Missing: the ids the request names, else random ones.
   */
  ids?: readonly (readonly string[])[]
  /** told each action as it has run: a caller that reports a refused run names the actions before it */
  onRun?: (run: ActionRun) => void
  /**
   * The language the texts of the objects the run makes are written in (a script's request `writtenIn`): where it is not
   * the project's text language, each says so (store/textSource, textActions madeIn). Missing: the project's.
   */
  writtenIn?: Lang
  /** told, after the run, how many translations it made or changed, each reading "not read by a person" (decision 0422) */
  onTexts?: (texts: TranslationsAfterRun) => void
}

/** One action as it ran: what it returned, and every id the store took for what it made */
export interface ActionRun {
  action: string
  returned?: unknown
  ids: string[]
}

/**
 * The actions, one after the other, each through the store, each one a change, each written by the door
 * (store/textSource: what it writes in a text reads "not read by a person"). Refused (ActionRefusal) at the first
 * that is not: an argument of another kind, a rule of the window, what only a person may do, an id that is taken, what
 * the store refuses and says (the design lock, the bounds a file may hold), an action that changes nothing. The store
 * then holds what the actions before it made: the caller runs on a store it can drop, or puts the project back.
 * After the last action every translation the run made or changed is marked as the door's (translationsAfterRun): no
 * caller can leave one that reads as read by a person.
 */
export function runActions(store: ProjectStoreLike, actions: readonly ActionCall[], ctx: RunContext): ActionRun[] {
  const { t, lang, door } = ctx
  const state = (): { project: Project } & Record<string, (...args: unknown[]) => unknown> => store.getState() as never
  const runs: ActionRun[] = []
  const start = state().project
  for (const [i, a] of actions.entries()) {
    const { action, args = [] } = a
    const kinds = PROJECT_ACTIONS[action]
    const before = state().project
    kinds.forEach((kind, k) => {
      const why = checkArg(kind, args[k], before, kind === 'board' ? args[k - 1] : undefined)
      if (why) throw new ActionRefusal('invalid-request', `Action ${i + 1} (${action}), argument ${k + 1}: ${why} expected.`)
    })
    const ui = uiCheck(action, args, before, t) ?? personOnly(action, args, t, door)
    if (ui) throw new ActionRefusal('rule', ui, [`${i + 1}: ${action}`])
    const texts = textCheck(action, args, before, t, door, i + 1)
    if (texts) throw texts
    const roomLines = roomRepairs(action, args, lang)
    if (roomLines.length) throw new ActionRefusal('rule', t('door.roomWouldChange', { n: i + 1, action }), roomLines)
    // the ids it names for what it makes: checked, then handed to the store in the order it asks for them
    const ids = namedIds(a, before)
    checkNamedIds(ids.named, before, i, action, t)
    const queue = [...ids.queue]
    const given = ctx.ids?.[i]
    const taken: string[] = []
    setIdSource(() => {
      const id = (given ? given[taken.length] : queue.shift()) ?? randomId()
      taken.push(id)
      return id
    })
    const notices: LockedKind[] = []
    let returned: unknown
    try {
      // written by the door, in the language its request names (store/textSource)
      returned = withTextSource({ writer: door, writtenIn: ctx.writtenIn }, () => withLockedNotices((kind) => { notices.push(kind) }, () => state()[action](...args)))
    } finally {
      setIdSource(null)
    }
    const refused = notices.length ? lockedNoticeText(t as never, notices[0], ctx.mac) : uiResult(action, args, returned, t)
    if (refused) throw new ActionRefusal('rule', refused, [`${i + 1}: ${action}`])
    const after = state().project
    // a new time alone is no change (some of the store's actions stamp a call that changes nothing); a table that changes
    // nothing says what each row did
    if (after === before || contentBesidesTime(after, before.updatedAt) === projectFileContent(before)) {
      throw new ActionRefusal('no-op', t('door.actionNoOp', { n: i + 1, action }), action === 'takeTextTable' ? tableLines(returned, t) : [])
    }
    const unmade = ids.named.length ? ids.check(returned, after) : null
    if (unmade) throw new ActionRefusal('internal', `Action ${i + 1} (${action}): the store did not make the ids named (${unmade}).`)
    const run: ActionRun = { action, ...(returned !== undefined ? { returned } : {}), ids: taken }
    runs.push(run)
    ctx.onRun?.(run)
  }
  const marked = translationsAfterRun(store, start, door, t)
  if (marked) ctx.onTexts?.(marked)
  return runs
}

/** What a run did to the statement about the assembly order, in words */
export interface OrderAfterRun {
  was: 'confirmed'
  now: 'suggested'
  text: string
}

/**
 * An order a person confirmed that a run changed is a suggestion again (decision 0338): what a script or the assistant
 * put in order was not checked by anyone. A step's title, note or view is no part of the order. Asked after the
 * actions of a run, with the project they started from; it sets the state through the store and says so, or does
 * nothing and returns null.
 */
export function orderAfterRun(store: ProjectStoreLike, loaded: Project, t: DoorWords, door: Door = 'script'): OrderAfterRun | null {
  const now = store.getState().project
  if (loaded.assemblyOrderState !== 'confirmed' || now.assemblyOrderState !== 'confirmed' || sameAssemblyOrder(loaded.assemblySteps, now.assemblySteps)) return null
  ;(store.getState() as unknown as { setAssemblyOrderState: (state: 'suggested') => void }).setAssemblyOrderState('suggested')
  return { was: 'confirmed', now: 'suggested', text: t(`door.orderAgain.${door}`) }
}

/** What a run of the assistant left to be marked, and that it was marked */
export interface EstimatedAfterRun {
  marks: EstimatedMark[]
  text: string
}

/**
 * A value the assistant filled in is estimated until a person confirms it (decision 0364): after the actions of a run
 * of the assistant, the installation requirements, weights and hardware items it made or changed, and those whose
 * mark it took off, are marked through the store (utils/estimatedValues assistantMarks). So the assistant never makes
 * such a value that reads as known, whichever action it used. Asked with the project the run started from, in the dry
 * run and again when the proposal is accepted; it says what it marked, or does nothing and returns null. A script's
 * run is not held to this: it writes values as given, as before, and may mark them itself (markEstimated).
 */
export function estimatedAfterRun(store: ProjectStoreLike, loaded: Project, t: DoorWords): EstimatedAfterRun | null {
  const marks = assistantMarks(loaded, store.getState().project)
  if (!marks.length) return null
  ;(store.getState() as unknown as { markEstimated: (marks: EstimatedMark[]) => void }).markEstimated(marks)
  return { marks, text: t('door.markedEstimated', { count: marks.length }) }
}

/** What a run of a door made or changed of the translations, and that each reads "not read by a person" */
export interface TranslationsAfterRun {
  /** how many translations the run made or changed: each marked as its door's */
  count: number
  text: string
}

/**
 * A translation a script or the assistant writes reads "not read by a person" until a person confirms it in the window
 * (decision 0422): after the actions of a run, every translation it made or changed — by setTexts, by a table, by any
 * action that carries translations (a part, a room element, a copy) — that does not say its door is marked through the
 * store (markTextsUnread), and so is one whose mark the run took off. runActions asks it after its last action, so every
 * door has it; asked with the project the run started from. Says how many the run made or changed, or null for none.
 */
export function translationsAfterRun(store: ProjectStoreLike, loaded: Project, door: Door, t: DoorWords): TranslationsAfterRun | null {
  const marks: TextMark[] = unreadMarks(loaded, store.getState().project, door)
  if (marks.length) {
    ;(store.getState() as unknown as { markTextsUnread: (door: Door, marks: TextMark[]) => boolean }).markTextsUnread(door, marks)
    if (unreadMarks(loaded, store.getState().project, door).length) throw new ActionRefusal('internal', 'The translations this run wrote could not be marked as not read by a person.')
  }
  const count = unreadByRun(loaded, store.getState().project)
  return count ? { count, text: t('texts.door.unread', { count }) } : null
}

/** One change of an edit, in the words of the load report */
export type EditChange = LoadChange & { text: string }

export interface EditOutcome {
  /** the file content, by the window's own serialisation */
  content: string
  /** what changed, by id: changed, removed and added; the time of the last change is left out. Never empty */
  changes: EditChange[]
  /** the additions on their own */
  added: { where: string; field: string; value: unknown }[]
}

/**
 * What a run made of `loaded`, or a refusal: actions that together change nothing (changed and changed back) would
 * write the file for its time alone; and the result must open as it is — the same check as opening it in the window
 * (a size out of range, a joint to a board that is gone).
 */
export function editOutcome(loaded: Project, edited: Project, t: DoorWords, lang: 'de' | 'en'): EditOutcome {
  const content = projectFileContent(edited)
  if (contentBesidesTime(edited, loaded.updatedAt) === projectFileContent(loaded)) throw new ActionRefusal('no-op', t('door.togetherNoOp'))
  let check: LoadChange[]
  try {
    const written: unknown = JSON.parse(content)
    check = describeLoadChanges(written, validateProject(structuredClone(written))).filter(isRepair)
  } catch (err) {
    throw new ActionRefusal('rule', t('actions.invalidProjectFile', { reason: err instanceof Error ? err.message : String(err) }))
  }
  if (check.length) throw new ActionRefusal('rule', t('door.resultWouldChange'), check.map((c) => formatLoadChange(c, lang)))
  // what changed, in the words of the load report (entries by id, as an edit may add and remove them): changed,
  // removed and added — a field set for the first time is a change like any other (utils/loadChanges describeEdit);
  // the time of the last change is left out. A run that changes nothing was refused above, so the list is never
  // empty: what the report cannot describe is said as such, never as nothing
  const changes: EditChange[] = describeEdit(loaded, edited).filter((c) => c.field !== 'updatedAt').map((c) => ({ ...c, text: formatLoadChange(c, lang) }))
  if (changes.length === 0) changes.push({ kind: 'changed', where: t('door.project'), field: '', text: t('door.changedUndescribed') } as unknown as EditChange)
  // the additions on their own, as before: the entries and fields of `changes` that are of kind "added"
  const added = describeDifferences(edited, loaded).filter((c) => c.kind === 'removed').map(({ where, field, before }) => ({ where, field, value: before }))
  return { content, changes, added }
}
