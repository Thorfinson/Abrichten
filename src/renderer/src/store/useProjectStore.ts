import { create } from 'zustand'
import { temporal } from 'zundo'
import type { Project, Assembly, AssemblyStep, Board, BoardRole, Joint, Unit, Vec3, Material, CustomHardwareItem, PartFront, StockForm, SurfaceFinish } from '../types/furniture'
import type { AssemblyOrderState, BoardCutout, Compensation, ConsumableSettings, MaterialGrade, MeasuredSizes, StockOnHand, WorkshopSettings, WorkshopTolerances } from '../types/furniture'
import { applyPlaneEdit, planChangesNothing, planeEditPlan, type PlaneEditOptions } from '../utils/bulkEdit'
import { applySplit, splitPlan, type SplitOptions } from '../utils/splitPart'
import { notchAroundPlan, type NotchOptions } from '../utils/notchAround'
import { cleanMaterialGrade } from '../utils/materialGrades'
import { cleanConsumables } from '../utils/consumables'
import { notesWithout } from '../utils/findingNotes'
import { cleanCompensation } from '../utils/compensation'
import { cleanEstimatedMark, withConfirmed, withEstimated, type EstimatedKind, type EstimatedMark } from '../utils/estimatedValues'
import { withHardwareReplaced, withMaterialReplaced } from '../utils/replaceItem'
import { isPartFront } from '../utils/partFront'
import { cleanStockForm, cleanStockOnHand } from '../utils/stockForms'
import { cleanFinish } from '../utils/surfaceFinish'
import { validateProject, cleanName, MAX_QUANTITY, MAX_MM, boardProblem, cleanHardwareData, isHardwareDataKey } from '../utils/validateProject'
import { isBoardRole } from '../utils/boardRole'
import { cleanSteps } from '../utils/assemblySteps'
import { cleanAssemblyOrderState, sameAssemblyOrder } from '../utils/assemblyOrderState'
import { subtreeIds } from '../utils/assemblyTree'
import { cleanShortName, defaultShortName, numberParts, renumberParts, shortNameOf } from '../utils/partLabel'
import { isParamName, formulaParams, renameFormulaParam } from '../utils/formulaEval'
import { evaluateFormulas, mapFormulas, withSizeRule } from '../utils/boardFormulas'
import { refusesChange, tellDesignLocked } from './designLock'
import { assemblyCounts } from '../utils/activeParts'
import { cleanBridgesMm } from '../data/hardware'
import { describeLoadChanges, isLoadChange, isStandingNote, type LoadChange } from '../utils/loadChanges'
import { roomElementsById, validateRoom, validateRoomElement, withHistory } from '../utils/roomModel'
import { canonical, releaseSnapshot, releaseTexts, releaseTextsHold, type EntriesTexts } from '../utils/release'
import { validateKeyDimension } from '../utils/keyDims'
import { cleanMeasured, cleanTolerances } from '../utils/toleranceChains'
import { storedWorkshopSettings } from '../utils/workshopSettings'
import { withPrintedSet } from '../utils/planSetLog'
import { cleanStepView } from '../utils/stepView'
import { endCutsProblem, type EndCutProblem } from '../utils/endCuts'
import { newId, nowIso } from './idSource'
import { TEXT_DOORS, type Lang, type TextDoor } from '../types/furniture'
import { baseOf, defaultText, isLang, LOADER_DEFAULTS, NEW_PROJECT_NAME, pairNames, textAt, withAppText, writeText, type AppText, type DefaultedOwner, type TextHolder, type TextOwner } from '../utils/texts'
import { textWriter, writingLanguage } from './textSource'
import {
  baseRefusal, confirmRefusal, copiedTexts, copyName, keptTranslations, madeIn, marksRefusal, statedLanguage, tableRefusal, textsHangOnLanguage, translationsLast,
  textsRefusal, withBase, withTextLanguage, withTextsConfirmed, withTextTable, withTexts, withUnreadMarks,
  withAcceptedByWord, withManyTextsConfirmed, withoutGoneTexts, wordAcceptRefusal,
  type ConfirmItem, type TableRowDone, type TextMark, type TextTableRow, type TextTarget, type TextValue, type TextsOptions
} from './textActions'
import type { PersonWord, WordScope } from '../utils/byWord'

/** The same content (a room as the check gives it, in the check's key order) */
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** A new id: random, or the one a script names (store/idSource) */
function uid(): string {
  return newId()
}

/** The time of a change: now, or the one a script names (store/idSource) */
function now(): string {
  return nowIso()
}

/** Drop joints referencing any of the given boards (joints may span assemblies). */
function pruneJoints(a: Assembly, ids: Set<string>): Assembly {
  return a.joints.some((j) => ids.has(j.boardA) || ids.has(j.boardB))
    ? { ...a, joints: a.joints.filter((j) => !ids.has(j.boardA) && !ids.has(j.boardB)) }
    : a
}

/** Remove boards from an assembly together with any joint that referenced them. */
function withoutBoards(a: Assembly, ids: Set<string>): Assembly {
  return pruneJoints({ ...a, boards: a.boards.filter((b) => !ids.has(b.id)) }, ids)
}

// No-op guard: these helpers hand back the very same objects when nothing changes,
// so an action can return the unchanged state and no undo step is recorded.

/** The state with new assemblies, or the same state when the list is unchanged. */
function withAssemblies(s: ProjectState, assemblies: Assembly[]): ProjectState | Pick<ProjectState, 'project'> {
  return assemblies === s.project.assemblies ? s : { project: { ...s.project, updatedAt: now(), assemblies } }
}

/** `fn` applied to the assembly with `id`; the same list when it is missing or unchanged. */
function mapAssembly(list: Assembly[], id: string, fn: (a: Assembly) => Assembly): Assembly[] {
  const i = list.findIndex((a) => a.id === id)
  if (i < 0) return list
  const next = fn(list[i])
  return next === list[i] ? list : list.map((a, k) => (k === i ? next : a))
}

/** `fn` applied to every board (or only those in `ids`); the same assembly when none changed. */
function mapBoards(a: Assembly, fn: (b: Board) => Board, ids?: Set<string>): Assembly {
  const boards = a.boards.map((b) => (!ids || ids.has(b.id) ? fn(b) : b))
  return boards.every((b, i) => b === a.boards[i]) ? a : { ...a, boards }
}

/** `fn` applied to every board in the project; the same list when none changed. */
function mapAllBoards(list: Assembly[], fn: (b: Board) => Board): Assembly[] {
  const next = list.map((a) => mapBoards(a, fn))
  return next.every((a, i) => a === list[i]) ? list : next
}

/** The board with `updates` merged in, or the same board when every field already has that value. */
function patch(b: Board, updates: Partial<Board>): Board {
  return Object.entries(updates).every(([k, v]) => b[k as keyof Board] === v) ? b : { ...b, ...updates }
}

/** The state with these boards taken out of the assembly steps (a removed board leaves its step). */
function withoutStepBoards<T extends Pick<ProjectState, 'project'>>(next: T, ids: Set<string>): T {
  const steps = next.project.assemblySteps
  if (!steps?.some((st) => st.boardIds.some((id) => ids.has(id)))) return next
  const assemblySteps = steps.map((st) => (st.boardIds.some((id) => ids.has(id)) ? { ...st, boardIds: st.boardIds.filter((id) => !ids.has(id)) } : st))
  return { ...next, project: { ...next.project, assemblySteps } }
}

/** The state with new assembly steps, or the same state when the list is unchanged. When the last step goes, so does
 *  what was said about their order (Project.assemblyOrderState): without steps there is no order. */
function withSteps(s: ProjectState, assemblySteps: AssemblyStep[]): ProjectState | Pick<ProjectState, 'project'> {
  if (assemblySteps === (s.project.assemblySteps ?? EMPTY_STEPS)) return s
  const project = { ...s.project, updatedAt: now(), assemblySteps }
  if (assemblySteps.length === 0) delete project.assemblyOrderState
  return { project }
}
const EMPTY_STEPS: AssemblyStep[] = []

/** Steps new to the project (an id it has not) made while texts are written in another language than the project's
 *  say so (store/textActions madeIn); the same list when none is. */
function newStepsMadeIn(steps: AssemblyStep[], project: Project): AssemblyStep[] {
  const writing = writingLanguage()
  if (!writing || !isLang(project.textLanguage) || writing === project.textLanguage) return steps
  const old = new Set((project.assemblySteps ?? []).map((st) => st.id))
  const next = steps.map((st) => (old.has(st.id) ? st : madeIn(st, project.textLanguage, writing)))
  return next.every((st, i) => st === steps[i]) ? steps : next
}

/**
 * A new object of the store whose text at `path` is the app's own words where `words` are given: written in both
 * languages at once (utils/texts withAppText, decision 0427), in the project's text language, or in the writing
 * language where the project states none; else made in the writing language as any new object (madeIn).
 */
function madeWith<T extends TextHolder & object>(kind: TextOwner, owner: T, path: string, words: AppText | undefined, project: Pick<Project, 'textLanguage'>): T {
  if (!words) return madeIn(owner, project.textLanguage, writingLanguage())
  return withAppText(kind, owner, path, words, statedLanguage(project), writingLanguage() ?? 'de')
}

/**
 * An object written through the store (a room element, a key dimension) whose name the description left without one,
 * in a project that states its text language: the word loading fills in (utils/texts LOADER_DEFAULTS), in both
 * languages (withAppText, decision 0427), so a name the app gave reads in either; a translation of the name it replaces
 * goes with that name. Without a stated language the German word stays, as loading gives it.
 */
function defaultNamed<T extends TextHolder & object>(kind: DefaultedOwner, owner: T, given: unknown, project: Pick<Project, 'textLanguage'>): T {
  const tl = statedLanguage(project)
  if (!tl || cleanName(given, '')) return owner
  return withAppText(kind, owner, LOADER_DEFAULTS[kind].path, { de: defaultText(kind, 'de'), en: defaultText(kind, 'en') }, tl, tl)
}

/**
 * A new part as the store takes it: in the language it is written in (madeIn), and — where it comes without a name (a
 * model's board, a script's) — named by the word loading fills in, in both languages where the project states the
 * language of its texts (defaultNamed, decision 0427; E90), else the German word, as loading gives it.
 */
function newBoard(board: Board, project: Pick<Project, 'textLanguage'>): Board {
  const made = madeIn(board, project.textLanguage, writingLanguage())
  // text-ok: whether the new part brings a name at all, as its field holds it
  if (cleanName(made.name, '')) return made
  return statedLanguage(project) ? defaultNamed('board', { ...made, name: '' }, '', project) : { ...made, name: defaultText('board', 'de') }
}

/** `fn` applied to the step with `id`; the same list when it is missing or unchanged. */
function mapStep(list: AssemblyStep[], id: string, fn: (st: AssemblyStep) => AssemblyStep): AssemblyStep[] {
  const i = list.findIndex((st) => st.id === id)
  if (i < 0) return list
  const next = fn(list[i])
  return next === list[i] ? list : list.map((st, k) => (k === i ? next : st))
}

/** Where the app remembers which unknown fields it has listed, per project id (localStorage). */
const UNKNOWN_SEEN_KEY = 'abrichten-unknown-fields-seen'

/**
 * An unknown field kept as it is (utils/loadChanges 'unknown') is listed the first time a project shows
 * it, not again: the auto-save keeps the field too, and every start of the app would list it once more.
 * The same for what an earlier version wrote and this one keeps without applying it ('retired': the notes on
 * findings, which the list of findings goes on showing). Remembered per project id; without storage (a test, a
 * locked-down browser) it is listed every time.
 */
function unknownOnce(projectId: string, changes: LoadChange[]): LoadChange[] {
  if (!changes.some(isStandingNote)) return changes
  let seen: Record<string, string[]> = {}
  try { seen = JSON.parse(localStorage.getItem(UNKNOWN_SEEN_KEY) ?? '{}') ?? {} } catch { /* none remembered */ }
  const said = new Set(Array.isArray(seen[projectId]) ? seen[projectId] : [])
  const key = (c: LoadChange): string => `${c.where}|${c.field}`
  const fresh = changes.filter((c) => !isStandingNote(c) || !said.has(key(c)))
  try {
    seen[projectId] = [...new Set([...said, ...changes.filter(isStandingNote).map(key)])]
    localStorage.setItem(UNKNOWN_SEEN_KEY, JSON.stringify(seen))
  } catch { /* listed again next time */ }
  return fresh
}

/**
 * The first board in `after` that is new or changed against `before` and that a file could not hold
 * (utils/validateProject boardProblem: a size or position beyond 100 m), or undefined. Only changed boards
 * are looked at, so a drag costs a check of the dragged board.
 */
function unloadableBoard(before: Assembly[], after: Assembly[]): Board | undefined {
  const old = new Set<Assembly | Board>(before)
  for (const a of before) for (const b of a.boards) old.add(b)
  for (const a of after) {
    if (old.has(a)) continue
    for (const b of a.boards) if (!old.has(b) && boardProblem(b, b.id) !== null) return b
  }
  return undefined
}

/**
 * Why a change cannot be taken for the cuts of a part's ends (utils/endCuts endCutsProblem, decision 0379), or null:
 * asked of every part that is new or whose statement changed — a statement that does not read, or one that does not
 * fit the part as it then is. A part that only changes size keeps its statement, and every output says when it no
 * longer fits: resizing is never refused for it.
 */
function refusedEndCut(before: Assembly[], after: Assembly[]): EndCutProblem | null {
  const old = new Set<Assembly | Board>(before)
  for (const a of before) for (const b of a.boards) old.add(b)
  // a statement the project held already (a part resized, copied or split with it) is not set again
  let held: Set<unknown> | undefined
  for (const a of after) {
    if (old.has(a)) continue
    for (const b of a.boards) {
      if (old.has(b) || b.endCuts == null) continue
      held ??= new Set(before.flatMap((x) => x.boards.map((p) => p.endCuts)))
      if (held.has(b.endCuts)) continue
      const bad = endCutsProblem(b)
      if (bad) return bad.problem
    }
  }
  return null
}

const allBoardIds = (p: Project): Set<string> => new Set(p.assemblies.flatMap((a) => a.boards.map((b) => b.id)))

// ── What the modelling tools take (decisions 0150–0158): anything else is refused before it reaches the rules ──
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isAxis = (v: unknown): boolean => v === 'x' || v === 'y' || v === 'z'
const isPlaneOptions = (o: PlaneEditOptions): boolean => !!o && isAxis(o.axis) && finite(o.at) && Math.abs(o.at) <= MAX_MM && finite(o.by) && Math.abs(o.by) <= MAX_MM &&
  (o.side === undefined || o.side === '+' || o.side === '-') && (o.boardIds === undefined || (Array.isArray(o.boardIds) && o.boardIds.every((id) => typeof id === 'string')))
const isSplitOptions = (o: SplitOptions): boolean => !!o && isAxis(o.axis) && finite(o.at) && Math.abs(o.at) <= MAX_MM &&
  (o.gap === undefined || (finite(o.gap) && o.gap >= 0 && o.gap <= 1000)) && (o.joinWith === undefined || typeof o.joinWith === 'string')
const isNotchOptions = (o: NotchOptions): boolean => !!o && finite(o.clearance) && o.clearance >= 0 && o.clearance <= 1000 &&
  (o.openTo === undefined || ['e1', 'e2', 'e3', 'e4', 'nearest', 'closed'].includes(o.openTo)) && (o.purpose === undefined || typeof o.purpose === 'string')
const isJointInput = (j: Omit<Joint, 'id'>): boolean => !!j && typeof j.type === 'string' && typeof j.boardA === 'string' && typeof j.boardB === 'string' &&
  !!j.position && finite(j.position.x) && finite(j.position.y) && finite(j.position.z) && Array.isArray(j.fasteners)
/** A cutout's place and size as a file holds them: within ±MAX_MM, sizes above 0, reference edges 'min' or 'max'; the rest left out */
function cleanCutoutUpdates(u: Partial<Pick<BoardCutout, 'x' | 'z' | 'width' | 'depth' | 'uFrom' | 'vFrom'>>): Partial<BoardCutout> {
  const out: Partial<BoardCutout> = {}
  for (const k of ['x', 'z'] as const) if (finite(u?.[k]) && Math.abs(u[k]!) <= MAX_MM) out[k] = Math.round(u[k]! * 1000) / 1000
  for (const k of ['width', 'depth'] as const) if (finite(u?.[k]) && u[k]! > 0 && u[k]! <= MAX_MM) out[k] = Math.round(u[k]! * 1000) / 1000
  for (const k of ['uFrom', 'vFrom'] as const) if (u?.[k] === 'min' || u?.[k] === 'max') out[k] = u[k]
  return out
}

/** Joint with `updates` merged in, or the same joint when every field already has that value. */
function patchJoint(j: Joint, updates: Partial<Omit<Joint, 'id'>>): Joint {
  const same = Object.entries(updates).every(([k, v]) => JSON.stringify(j[k as keyof Joint]) === JSON.stringify(v))
  return same ? j : { ...j, ...updates }
}

interface ProjectState {
  project: Project
  /** The project as last loaded or saved; `project !== savedProject` means unsaved changes.
   *  Undo restores the very same object, so undoing back to it counts as clean. */
  savedProject: Project | null
  /** Marks the project as saved (after a successful file save): the given one, else the
   *  current one. Not an undo step. */
  markSaved: (project?: Project) => void

  // Project
  setProjectName: (name: string) => void
  setDisplayUnit: (unit: Unit) => void
  setLanguage: (lang: 'de' | 'en') => void
  /** Loads a project; returns what the validator changed in it (utils/loadChanges), empty when nothing */
  loadProject: (project: unknown) => LoadChange[]
  resetProject: () => void

  // Assembly
  /** A new assembly; `words`: its name is the app's words, written in both languages (decision 0427; the window's only) */
  addAssembly: (name: string, parentId?: string, words?: AppText) => string
  /** Removes the assembly with everything nested below it. */
  removeAssembly: (id: string) => void
  renameAssembly: (id: string, name: string) => void
  /** Short word for the part labels ("Regal" → "Regal 2"); '' goes back to the first word of the name.
   *  False (and nothing changes) when another assembly with parts already uses it. */
  setAssemblyShortName: (id: string, shortName: string) => boolean
  /** Where the front of the assembly's parts faces (decision 0131), for its parts and sub-assemblies that state none;
   *  undefined: as its parent says, else +z. Anything but the four directions is ignored. */
  setAssemblyFront: (id: string, front: PartFront | undefined) => void
  /** Every assembly's parts numbered 1, 2, 3 … in list order, without gaps (one undo step) */
  renumberParts: () => void
  /** Places an assembly before/after a sibling or inside a group (targetId null + inside = top level). */
  moveAssembly: (id: string, targetId: string | null, where: AssemblyDrop) => void
  /** Visibility and X-ray apply to the whole subtree. */
  toggleAssemblyVisibility: (id: string) => void

  // Board (single)
  addBoard: (assemblyId: string, board: Omit<Board, 'id'>) => string
  /** A size changed without its formula drops that formula (utils/boardFormulas withSizeRule). */
  updateBoard: (assemblyId: string, boardId: string, updates: Partial<Board>) => void
  removeBoard: (assemblyId: string, boardId: string) => void
  duplicateBoard: (assemblyId: string, boardId: string) => string | null

  // Board (batch)
  removeBoards: (assemblyId: string, boardIds: string[]) => void
  duplicateBoards: (assemblyId: string, boardIds: string[]) => string[]
  nudgeBoards: (assemblyId: string, boardIds: string[], delta: Vec3) => void
  /** Part role of the given boards in one undo step; undefined clears it. Unknown roles are refused. */
  setBoardsRole: (assemblyId: string, boardIds: string[], role: BoardRole | undefined) => void

  // Board (move between assemblies)
  moveBoardToAssembly: (fromAssemblyId: string, boardId: string, toAssemblyId: string) => void
  moveBoardsToAssembly: (fromAssemblyId: string, boardIds: string[], toAssemblyId: string) => void

  // Joint
  addJoint: (assemblyId: string, joint: Omit<Joint, 'id'>) => string
  /** One undo step; no-op when every patched field already has that value. */
  updateJoint: (assemblyId: string, jointId: string, updates: Partial<Omit<Joint, 'id'>>) => void
  removeJoint: (assemblyId: string, jointId: string) => void

  // Board batch (atomic)
  addBoardsBatch: (assemblyId: string, boards: Omit<Board, 'id'>[]) => string[]
  /** A new top-level assembly with these boards, in one undo step (the AI import); its id, '' when refused. */
  addAssemblyWithBoards: (name: string, boards: Omit<Board, 'id'>[], words?: AppText) => string

  // Parameters (each change re-evaluates every board formula in the same undo step)
  setParameter: (name: string, value: number) => void
  /** Formulas that used the parameter are cleared; the boards keep their current size. */
  removeParameter: (name: string) => void
  /** Refused when `newName` already exists or is not a valid identifier. */
  renameParameter: (oldName: string, newName: string) => void

  // Material prices
  setMaterialPrice: (materialId: string, pricePerSqm: number) => void
  /** How a material is bought (decision 0134): its stock forms in order, cleaned as on loading
   *  (utils/stockForms cleanStockForm); none or undefined: by its category again. */
  setMaterialStock: (materialId: string, forms: StockForm[] | undefined | null) => void
  /** What of the materials is on hand, as quantities the order list sets against the need (decision 0203): the whole
   *  list, cleaned as on loading (utils/stockForms cleanStockOnHand); none, undefined or null: nothing stated. */
  setStockOnHand: (entries: StockOnHand[] | undefined | null) => void
  /** The finish of every part of a role that states none (decision 0136), cleaned as on loading; undefined or null: none */
  setRoleFinish: (role: BoardRole, finish: SurfaceFinish | undefined | null) => void

  // Custom materials
  addCustomMaterial: (mat: Omit<Material, 'id'>) => string
  removeCustomMaterial: (id: string) => void
  updateCustomMaterial: (id: string, updates: Partial<Material>) => void

  // Custom hardware
  addCustomHardware: (item: Omit<CustomHardwareItem, 'id'>) => string
  removeCustomHardware: (id: string) => void
  /** Changes a project hardware item (e.g. the gap it bridges, bridgesMm: undefined removes it) */
  updateCustomHardware: (id: string, updates: Partial<Omit<CustomHardwareItem, 'id'>>) => void
  /** Sets the gap a catalogue hardware item bridges in this project (undefined removes it) */
  setHardwareBridges: (hardwareId: string, range: [number, number] | undefined) => void

  // Labor & overhead
  setLaborDetails: (hours: number, rate: number, overheadPct: number) => void

  // Hardware on boards
  addHardwareToBoard: (assemblyId: string, boardId: string, hardwareId: string, quantity: number) => void

  // Assembly steps (Montage): one undo step each, no-op when nothing changes
  /** Replaces all steps (e.g. by the suggested order); unknown and repeated boards are dropped. */
  setAssemblySteps: (steps: AssemblyStep[]) => void
  /** A new, empty step at `atIndex` (default: the end); returns its id. `words`: its title is the app's words, written
   *  in both languages (decision 0427; the window's only, a door names a title of its own) */
  addAssemblyStep: (title: string, atIndex?: number, words?: AppText) => string
  /** Title (single line, never empty) and note (empty = none). */
  updateAssemblyStep: (id: string, updates: Partial<Pick<AssemblyStep, 'title' | 'note'>>) => void
  /** The step's own picture view for the instruction and the binder (utils/stepView, decision 0184); null: the fixed view
   *  again. A view that does not read (no direction, a zero one) changes nothing. Part of the plan: allowed in the assembly
   *  workspace. */
  setAssemblyStepView: (id: string, view: unknown) => void
  /** Whether the step is built on the bench: its joined parts go in as one piece (utils/stepPieces, decision 0457) */
  setAssemblyStepBench: (id: string, bench: boolean) => void
  /** Its boards become unplanned. */
  removeAssemblyStep: (id: string) => void
  moveAssemblyStep: (id: string, toIndex: number) => void
  /** Puts the boards into the step, out of any other; null = not planned. Unknown boards are ignored. */
  assignBoardsToStep: (boardIds: string[], stepId: string | null) => void
  /** Replaces all steps by a suggested order and says that the order is a suggestion (assemblyOrderState 'suggested',
   *  decision 0338): one undo step for both. Steps as for setAssemblySteps. */
  applySuggestedSteps: (steps: AssemblyStep[]) => void
  /** Where the order of the steps comes from (utils/assemblyOrderState): 'suggested', 'confirmed' — a person confirms
   *  it in the window; a script may not (scripts/edit-project.mjs) —, or null: nothing is said. Without steps there is
   *  no order to say it of: no-op. Part of the plan: allowed in the assembly workspace. */
  setAssemblyOrderState: (state: AssemblyOrderState | null) => void

  // Room (spec 07): reference geometry, shown and checked, never counted. Design: the lock applies.
  /** The whole room from a description ({ elements: [...] }, read as a file is: utils/roomModel validateRoom);
   *  null removes it. A value that changes keeps the one it replaces in its history (withHistory).
   *  One undo step; no-op when nothing changes, or when `room` is no object. */
  setRoom: (room: unknown) => void
  /** Adds a room element, or replaces the one with its id, keeping replaced values in their history;
   *  returns the id ('' when refused or no object). */
  setRoomElement: (element: unknown) => string
  /** Removes a room element. A cutout that names it keeps the id, and the room check says it is missing. */
  removeRoomElement: (id: string) => void

  // Release for cutting (decision 0080): a statement about the design, so the lock applies.
  /** true: releases the workshop outputs for cutting as the parts that count are now (utils/release
   *  releaseSnapshot), also anew after a change voided the release; false: takes the release back (a draft).
   *  The release keeps the translations apart (utils/release releaseTexts, decision 0428): of the entries file too where
   *  the window hands it in (`entries`); releasing again while the parts are the same takes in the translations of now.
   *  One undo step; no-op when it already is so. */
  setReleased: (released: boolean, entries?: EntriesTexts | null) => void
  // ── Key dimensions (utils/keyDims) ──
  /** Adds a key dimension, or replaces the one with its id; returns the id ('' when refused or none). */
  setKeyDimension: (dim: unknown) => string
  /** Removes a key dimension. */
  removeKeyDimension: (id: string) => void

  // ── Plan sets (utils/planSetLog) ──
  /** Records a printed plan set: a new revision with the date, the model's fingerprint and what changed since the
   *  last; returns its number (0 when refused). Allowed in both workspaces: it is about the documents. */
  recordPlanSet: () => number

  // ── Notes on findings of an earlier version (utils/findingNotes, decisions 0211, 0234) ──
  /** Takes a note of an earlier version away, by its finding's key (`note` is null: the app writes no note any more —
   *  an accepted finding is an entry of the design module, seen is a mark of the window, decision 0233; anything else
   *  changes nothing). Allowed in every workspace: a note changes no part and no output. */
  setFindingNote: (key: string, note: null) => void

  // ── Modelling tools (decisions 0150–0158): each one change, one undo step; design, so the lock applies ──
  /** Bulk edit by a plane (utils/bulkEdit): the parts beyond it move, those across it stretch, their joints follow;
   *  returns how many parts changed (0: nothing to change, or refused) */
  editByPlane: (options: PlaneEditOptions) => number
  /** Splits a part across a room axis into two (utils/splitPart); returns the new piece's id ('' when refused) */
  splitBoard: (assemblyId: string, boardId: string, options: SplitOptions) => string
  /** A notch (or a hole) in a part around another one, with a clearance (utils/notchAround); returns the cutout's id ('' when refused) */
  notchAround: (assemblyId: string, boardId: string, otherId: string, options: NotchOptions) => string
  /** Several joints at once (joints from contacts, utils/jointsFromContacts), each stored in the assembly of its part A;
   *  joints whose parts are not in the project are left out; returns the ids of those added ([] when refused) */
  addJoints: (joints: (Omit<Joint, 'id'> & { id?: string })[]) => string[]
  /** The reason the parts' material differs from the others of their role (utils/sameMaterial); '' or null removes it */
  setMaterialReason: (assemblyId: string, boardIds: string[], reason: string | null) => void
  /** A material's grade (utils/materialGrades): { strengthClass, source? }, cleaned as on loading; null removes it */
  setMaterialGrade: (materialId: string, grade: MaterialGrade | null | undefined) => void
  /** How the order list estimates the consumables (utils/consumables), cleaned as on loading; null: the guide values */
  setConsumables: (settings: ConsumableSettings | null | undefined) => void
  /** The tolerance a part takes up (utils/compensation), cleaned as on loading; null removes it */
  setCompensation: (assemblyId: string, boardId: string, compensation: Compensation | null | undefined) => void
  /** How exactly the workshop holds a cut size, a thickness and a position (utils/toleranceChains), cleaned as on loading;
   *  null: not stated */
  setTolerances: (tolerances: WorkshopTolerances | null | undefined) => void
  /** The sheet layout's and the bar plan's settings for every output (utils/workshopSettings, decision 0265): the whole
   *  set, cleaned as on loading, a value at its start value left out; null: the start values. A design change: a release
   *  holds them, and the design lock applies. */
  setWorkshopSettings: (settings: WorkshopSettings | null | undefined) => void
  /** A part's sizes as measured after machining (utils/toleranceChains), cleaned as on loading; null removes its record.
   *  A part that is not in the project changes nothing. */
  setMeasured: (boardId: string, sizes: MeasuredSizes | null | undefined) => void
  /** Exactly these assemblies count, the others not (the variant chosen, utils/variants); unknown ids are ignored */
  setCountingAssemblies: (ids: string[]) => void
  /** Marks values of the model as estimated (decision 0364, utils/estimatedValues): an appliance's installation
   *  requirements or a part's weight by the part's id, a hardware item of the project's own by its id; a source given
   *  becomes the value's source line. A mark for a value that is not there is passed over. One undo step. */
  markEstimated: (marks: EstimatedMark[]) => void
  /** A person confirms an estimated value: its mark goes and it reads as known; its source line stays. Only a person
   *  does this, in the window (store/projectActions personOnly). */
  confirmEstimated: (kind: EstimatedKind, id: string) => void
  /** Every part of material `fromId` made of `toId`; `remove`: the project's own material deleted with what is kept by its id (utils/replaceItem) */
  replaceMaterial: (fromId: string, toId: string, remove?: boolean) => void
  /** Hardware item `fromId` replaced by `toId` on every part, or taken off (null); `remove`: the project's own item deleted */
  replaceHardware: (fromId: string, toId: string | null, remove?: boolean) => void
  /** A cutout's place, size, reference edges or purpose (the part drawing's editor); values a file would refuse are ignored */
  updateCutout: (assemblyId: string, boardId: string, cutoutId: string, updates: Partial<Pick<BoardCutout, 'x' | 'z' | 'width' | 'depth' | 'uFrom' | 'vFrom'>>) => void

  // ── Every text in German and English (spec 13, decisions 0418, 0422; store/textActions): one undo step each. Who writes is
  // store/textSource's: a person in the window, whose writing is read, or a door, whose reads "not read by a person". A
  // translation follows the design lock of its text (store/designLock). False or [] (nothing changes) when refused ──
  /** The language the project's texts are written in; null: not stated. Refused while a translation reads by it (an
   *  object without a language of its own holds one): which side is the original would swap. About the file: allowed in
   *  every workspace. */
  setTextLanguage: (lang: Lang | null) => boolean
  /** Texts of one object written in a language, by their paths (utils/texts TEXT_PATHS): in the object's own language
   *  its fields, in the other their translations; null or blank takes one away, { same: true } says the other language
   *  reads the same. A door's translation is made against the field as it is, or the hash `of` names. */
  setTexts: (target: TextTarget, lang: Lang, texts: Record<string, TextValue>, opts?: TextsOptions) => boolean
  /** The language an object's own fields are written in, where it is not the project's; null: the project's. Refused
   *  where the object holds translations in that language. */
  setTextBase: (target: TextTarget, lang: Lang | null) => boolean
  /** A person read an object's texts (`paths`, else all) in `lang` and says the two languages say the same: each in step
   *  and read. Only a person, in the window: refused to a script and the assistant (store/projectActions personOnly). */
  confirmTexts: (target: TextTarget, lang: Lang, paths?: string[]) => boolean
  /** A table of texts written elsewhere (store/textActions withTextTable): each row's `old` as the other language of the
   *  texts whose field holds `new`, or of the one text it names; what each row did, in order ([] when refused) */
  takeTextTable: (lang: Lang, rows: TextTableRow[]) => TableRowDone[]
  /** Translations a door wrote, marked as not read by a person, in its name (the door's run marks what it made or
   *  changed, store/projectActions translationsAfterRun) */
  markTextsUnread: (door: TextDoor, marks: TextMark[]) => boolean
  /** "Confirm all shown" of the Texts panel (decision 0442): a person read the texts of several objects and says each
   *  pair says the same — confirmTexts for each, in one undo step. A person's in the window only: no door has it. */
  confirmManyTexts: (items: ConfirmItem[]) => boolean
  /** Translations accepted on a person's word given outside the window (decision 0444, utils/byWord): of every object
   *  ('all') or of those whose ids are named; `word` { by, at: YYYY-MM-DD, wording } verbatim. A script's only: the
   *  store refuses the window and the assistant. How many texts the acceptance holds (0 when refused or none) */
  acceptByWord: (scope: WordScope, word: PersonWord) => number
}

export type AssemblyDrop = 'before' | 'after' | 'inside'

/** A new project: named in the window's language, one text (a new project states no language for its texts, decision 0427) */
function createEmptyProject(): Project {
  return {
    id: uid(),
    name: NEW_PROJECT_NAME[writingLanguage() ?? 'de'],
    assemblies: [],
    displayUnit: 'mm',
    language: 'de',
    createdAt: now(),
    updatedAt: now()
  }
}

// Test/debug helper: expose store on window so Playwright (and devtools) can
// inspect/manipulate state without going through the React tree.
declare global {
  interface Window { __projectStore?: unknown }
}

/** True when the project differs from the last loaded or saved one. */
export const isProjectDirty = (s: Pick<ProjectState, 'project' | 'savedProject'>): boolean => s.project !== s.savedProject

const initialProject = createEmptyProject()

/** A project store: the window's one (useProjectStore), or one beside it for a dry run (scratchProjectStore) */
const makeProjectStore = () => create<ProjectState>()(
  temporal(
    (rawSet, get) => {
      // Every change goes through here. In the assembly workspace only the assembly plan
      // may change, in the manufacturing workspace the plan and the workshop settings
      // (store/designLock.ts): any other change is refused, whichever button,
      // key, panel or AI answer asked for it, and the user is told where it belongs.
      // Loading or starting a project (`load`) is not a change of the design.
      // Every change that touches the parts numbers new ones (Board.partNo): the next
      // free number of their assembly, in the same set — so in the same undo step.
      // A change that would give a part a size or position the file check refuses (beyond 100 m) is
      // refused too, and said: such a state could not be opened again, nor its auto-save.
      // (No action replaces the whole state, so `set` takes partial updates only.)
      // `refused` tells an action that returns a new id that nothing was made (the id
      // would point at nothing): it then returns '', null, [] or false instead.
      let refused = false
      const set = (partial: Partial<ProjectState> | ((s: ProjectState) => Partial<ProjectState>), load = false): void => rawSet((s) => {
        refused = false
        const next = typeof partial === 'function' ? partial(s) : partial
        if (!load && next.project && next.project !== s.project && refusesChange(s.project, next.project)) {
          refused = true
          tellDesignLocked('change')
          return s
        }
        const assemblies = next.project?.assemblies
        if (!next.project || !assemblies || assemblies === s.project.assemblies) return next
        if (!load && unloadableBoard(s.project.assemblies, assemblies)) {
          refused = true
          tellDesignLocked('outOfRange')
          return s
        }
        // an end cut that does not read or does not fit its part is refused where it is set, with its rule
        const endCut = load ? null : refusedEndCut(s.project.assemblies, assemblies)
        if (endCut) {
          refused = true
          tellDesignLocked(`endCuts.${endCut}`)
          return s
        }
        const numbered = numberParts(assemblies)
        return numbered === assemblies ? next : { ...next, project: { ...next.project, assemblies: numbered } }
      })
      return ({
      project: initialProject,
      savedProject: initialProject,

      markSaved: (project) => set((s) => {
        const saved = project ?? s.project
        return s.savedProject === saved ? s : { savedProject: saved }
      }),

      // the field in its own language; the window writes either language through setTexts (spec 13)
      setProjectName: (name) =>
        // text-ok: the field this action writes
        set((s) => (s.project.name === name ? s : { project: { ...s.project, name, updatedAt: now() } })),

      setDisplayUnit: (unit) =>
        set((s) => (s.project.displayUnit === unit ? s : { project: { ...s.project, displayUnit: unit, updatedAt: now() } })),

      setLanguage: (lang) =>
        set((s) => (s.project.language === lang ? s : { project: { ...s.project, language: lang, updatedAt: now() } })),

      // a fresh project starts a fresh history: undo must not bring back the previous one
      loadProject: (project) => {
        const loaded = validateProject(project)
        const changes = describeLoadChanges(project, loaded)
        // what loading changed is not what the file says: then it is not "saved" (an unknown field kept
        // as it is changes nothing). A separate copy, not null: the project shows as unsaved, and
        // "discard" on closing still has a version to keep instead of deleting the auto-save
        set({ project: loaded, savedProject: changes.some(isLoadChange) ? structuredClone(loaded) : loaded }, true)
        useProjectStore.temporal.getState().clear()
        return unknownOnce(loaded.id, changes)
      },

      resetProject: () => {
        const fresh = createEmptyProject()
        set({ project: fresh, savedProject: fresh }, true)
        useProjectStore.temporal.getState().clear()
      },

      addAssembly: (name, parentId, words) => {
        const id = uid()
        set((s) => {
          // a subgroup takes the parent's tick (counts or not); an unknown parent means top level
          const parent = parentId ? s.project.assemblies.find((a) => a.id === parentId) : undefined
          const added: Assembly = madeWith('assembly', parent
            ? { id, name, parentId: parent.id, visible: parent.visible, boards: [], joints: [] }
            : { id, name, visible: true, boards: [], joints: [] }, 'name', words, s.project)
          return { project: { ...s.project, updatedAt: now(), assemblies: [...s.project.assemblies, added] } }
        })
        return refused ? '' : id
      },

      removeAssembly: (id) =>
        set((s) => {
          if (!s.project.assemblies.some((a) => a.id === id)) return s
          const gone = subtreeIds(s.project.assemblies, id)
          const goneBoards = new Set(s.project.assemblies.filter((a) => gone.has(a.id)).flatMap((a) => a.boards.map((b) => b.id)))
          // a joint belongs to its two boards: one merely stored in a
          // deleted assembly whose boards both live on moves to the assembly of board A
          const boardHome = new Map(s.project.assemblies.filter((a) => !gone.has(a.id)).flatMap((a) => a.boards.map((b) => [b.id, a.id] as const)))
          const moving = new Map<string, Joint[]>()
          for (const a of s.project.assemblies) {
            if (!gone.has(a.id)) continue
            for (const j of a.joints) {
              const home = boardHome.get(j.boardA)
              if (home && boardHome.has(j.boardB)) moving.set(home, [...(moving.get(home) ?? []), j])
            }
          }
          return withoutStepBoards({
            project: {
              ...s.project,
              updatedAt: now(),
              assemblies: s.project.assemblies.filter((a) => !gone.has(a.id)).map((a) => {
                const kept = pruneJoints(a, goneBoards)
                const arriving = moving.get(a.id)
                return arriving ? { ...kept, joints: [...kept.joints, ...arriving] } : kept
              })
            }
          }, goneBoards)
        }),

      // Renaming keeps the part labels: an assembly with parts and no short word of its own
      // keeps the word it had from its old name ("Regalfach 2" stays, not "Bücherfach 2").
      // (the fields in their own language, as before; in a language stated, the window writes through setTexts, which
      // keeps the labels in each language: store/textActions)
      renameAssembly: (id, name) =>
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, id, (a) => {
          if (a.name === name) return a // text-ok: the field this action writes
          // text-ok: the field's own words: the label word it keeps is the field's
          const keep = a.boards.length > 0 && !cleanShortName(a.shortName) && defaultShortName(name) !== defaultShortName(a.name)
          // text-ok: the field this action writes
          return keep ? { ...a, name, shortName: defaultShortName(a.name) } : { ...a, name }
        }))),

      setAssemblyShortName: (id, shortName) => {
        const list = get().project.assemblies
        const target = list.find((a) => a.id === id)
        if (!target) return false
        const cleaned = cleanShortName(shortName) || undefined
        // text-ok: the word in the fields' language, kept unique there (in a language stated: setTexts, shortWordIn)
        const word = shortNameOf({ name: target.name, shortName: cleaned }).toLocaleLowerCase('de')
        // two assemblies with the same word would give two parts the same label
        // text-ok: the word in the fields' language, kept unique there
        if (list.some((a) => a.id !== id && a.boards.length > 0 && shortNameOf(a).toLocaleLowerCase('de') === word)) return false
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, id, (a) =>
          // text-ok: the field this action writes
          (a.shortName === cleaned ? a : { ...a, shortName: cleaned }))))
        return !refused
      },

      setAssemblyFront: (id, given) => {
        const front = given ?? undefined   // null from a script: as the parent says
        if (front !== undefined && !isPartFront(front)) return
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, id, (a) => {
          if (a.front === front) return a
          const { front: _old, ...rest } = a
          return front ? { ...rest, front } : rest
        })))
      },

      renumberParts: () =>
        set((s) => withAssemblies(s, renumberParts(s.project.assemblies))),

      moveAssembly: (id, targetId, where) => {
        const list = get().project.assemblies
        const moving = list.find((a) => a.id === id)
        const target = targetId === null ? undefined : list.find((a) => a.id === targetId)
        if (!moving || (targetId !== null && !target)) return
        if (target && subtreeIds(list, id).has(target.id)) return   // not into itself or its own subgroups
        const parentId = where === 'inside' ? target?.id : target?.parentId
        if (where === 'inside' && parentId === moving.parentId) return   // already in there: keep its place
        const rest = list.filter((a) => a.id !== id)
        const at = where === 'inside' || !target ? rest.length : rest.indexOf(target) + (where === 'after' ? 1 : 0)
        if (parentId === moving.parentId && at === list.indexOf(moving)) return   // same place, no undo step
        // the moved subtree takes the new parent's tick
        const parent = parentId ? list.find((a) => a.id === parentId) : undefined
        const subtree = subtreeIds(list, id)
        const inherit = (a: Assembly): Assembly =>
          parent && subtree.has(a.id) ? { ...a, visible: parent.visible } : a
        const placed = [...rest.slice(0, at), { ...moving, parentId }, ...rest.slice(at)].map(inherit)
        set((s) => ({ project: { ...s.project, updatedAt: now(), assemblies: placed } }))
      },

      toggleAssemblyVisibility: (id) =>
        set((s) => {
          const self = s.project.assemblies.find((a) => a.id === id)
          if (!self) return s
          const ids = subtreeIds(s.project.assemblies, id)
          // all of it counts: switch it all off; otherwise (none or some): switch it all on
          const value = !s.project.assemblies.filter((a) => ids.has(a.id)).every(assemblyCounts)
          return {
            project: {
              ...s.project,
              updatedAt: now(),
              assemblies: s.project.assemblies.map((a) => (ids.has(a.id) ? { ...a, visible: value } : a))
            }
          }
        }),

      addBoard: (assemblyId, board) => {
        const id = uid()
        // a new part never brings a number: it gets the next free one of its assembly
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => ({ ...a, boards: [...a.boards, newBoard({ ...board, id, partNo: undefined }, s.project)] }))))
        return refused ? '' : id
      },

      // a size set by hand (a handle, the arrow keys, a calculator, a typed number) replaces its formula
      updateBoard: (assemblyId, boardId, updates) =>
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
          // a cut-out, a wall fixing or a connection zone taken away takes its translations with it (E73)
          mapBoards(a, (b) => withoutGoneTexts(b, patch(b, withSizeRule(b, updates))), new Set([boardId]))))),

      removeBoard: (assemblyId, boardId) => get().removeBoards(assemblyId, [boardId]),

      duplicateBoard: (assemblyId, boardId) => {
        const assembly = get().project.assemblies.find((a) => a.id === assemblyId)
        const board = assembly?.boards.find((b) => b.id === boardId)
        if (!board) return null

        const newId = uid()
        // the copy's word in the language of the name; its translations come along, the word in the other language too
        const tl = statedLanguage(get().project)
        const duplicate: Board = copiedTexts('board', board, {
          ...board,
          id: newId,
          partNo: undefined,
          name: copyName(board, tl),
          position: {
            x: board.position.x + 20,
            y: board.position.y + 20,
            z: board.position.z
          }
        }, tl)

        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            assemblies: s.project.assemblies.map((a) =>
              a.id === assemblyId
                ? { ...a, boards: [...a.boards, duplicate] }
                : a
            )
          }
        }))
        return refused ? null : newId
      },

      // Batch operations (single set() for atomic undo/redo)

      removeBoards: (assemblyId, boardIds) =>
        set((s) => {
          // only boards that really are in this assembly go, and only their joints with them
          const from = s.project.assemblies.find((a) => a.id === assemblyId)
          const removed = new Set(from?.boards.filter((b) => boardIds.includes(b.id)).map((b) => b.id))
          if (removed.size === 0) return s
          return withoutStepBoards(withAssemblies(s, s.project.assemblies.map((a) =>
            a.id === assemblyId ? withoutBoards(a, removed) : pruneJoints(a, removed)
          )), removed)
        }),

      duplicateBoards: (assemblyId, boardIds) => {
        const assembly = get().project.assemblies.find((a) => a.id === assemblyId)
        if (!assembly) return []

        const originals = assembly.boards.filter((b) => boardIds.includes(b.id))
        if (originals.length === 0) return []

        const tl = statedLanguage(get().project)
        const duplicates: Board[] = originals.map((b) => copiedTexts('board', b, {
          ...b,
          id: uid(),
          partNo: undefined,
          name: copyName(b, tl),
          position: {
            x: b.position.x + 20,
            y: b.position.y + 20,
            z: b.position.z
          }
        }, tl))

        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            assemblies: s.project.assemblies.map((a) =>
              a.id === assemblyId
                ? { ...a, boards: [...a.boards, ...duplicates] }
                : a
            )
          }
        }))

        return refused ? [] : duplicates.map((d) => d.id)
      },

      nudgeBoards: (assemblyId, boardIds, delta) => {
        if (!delta.x && !delta.y && !delta.z) return
        const idSet = new Set(boardIds)
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => mapBoards(a, (b) => ({
          ...b,
          position: {
            x: b.position.x + delta.x,
            y: b.position.y + delta.y,
            z: b.position.z + delta.z
          }
        }), idSet))))
      },

      setBoardsRole: (assemblyId, boardIds, role) => {
        // the file validator would drop an unknown role on the next load
        if (role !== undefined && !isBoardRole(role)) return
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
          mapBoards(a, (b) => patch(b, { role }), new Set(boardIds)))))
      },

      moveBoardToAssembly: (fromAssemblyId, boardId, toAssemblyId) =>
        get().moveBoardsToAssembly(fromAssemblyId, [boardId], toAssemblyId),

      moveBoardsToAssembly: (fromAssemblyId, boardIds, toAssemblyId) => {
        if (fromAssemblyId === toAssemblyId || boardIds.length === 0) return
        const fromAssembly = get().project.assemblies.find((a) => a.id === fromAssemblyId)
        // an unknown target would swallow the boards
        if (!fromAssembly || !get().project.assemblies.some((a) => a.id === toAssemblyId)) return
        const idSet = new Set(boardIds)
        // in the new assembly the parts take its next numbers ("Regal 7" becomes "Anbau 6")
        const moving = fromAssembly.boards.filter((b) => idSet.has(b.id)).map((b) => ({ ...b, partNo: undefined }))
        if (moving.length === 0) return
        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            assemblies: s.project.assemblies.map((a) => {
              if (a.id === fromAssemblyId) {
                return { ...a, boards: a.boards.filter((b) => !idSet.has(b.id)) }
              }
              if (a.id === toAssemblyId) {
                return { ...a, boards: [...a.boards, ...moving] }
              }
              return a
            })
          }
        }))
      },

      addJoint: (assemblyId, joint) => {
        const id = uid()
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => ({ ...a, joints: [...a.joints, madeIn({ ...joint, id }, s.project.textLanguage, writingLanguage())] }))))
        return refused ? '' : id
      },

      updateJoint: (assemblyId, jointId, updates) =>
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => {
          const joints = a.joints.map((j) => (j.id === jointId ? patchJoint(j, updates) : j))
          return joints.every((j, i) => j === a.joints[i]) ? a : { ...a, joints }
        }))),

      removeJoint: (assemblyId, jointId) =>
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
          a.joints.some((j) => j.id === jointId) ? { ...a, joints: a.joints.filter((j) => j.id !== jointId) } : a))),

      addBoardsBatch: (assemblyId, boards) => {
        const ids = boards.map(() => uid())
        const newBoards: Board[] = boards.map((b, i) => ({ ...b, id: ids[i], partNo: undefined }))
        if (newBoards.length === 0) return ids
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
          ({ ...a, boards: [...a.boards, ...newBoards.map((b) => newBoard(b, s.project))] }))))
        return refused ? [] : ids
      },

      addAssemblyWithBoards: (name, boards, words) => {
        const assemblyId = uid()
        const added: Assembly = {
          id: assemblyId, name, visible: true, joints: [],
          boards: boards.map((b) => ({ ...b, id: uid(), partNo: undefined }))
        }
        set((s) => {
          const made = (o: Board) => newBoard(o, s.project)
          const assembly = madeWith('assembly', { ...added, boards: added.boards.map(made) }, 'name', words, s.project)
          return { project: { ...s.project, updatedAt: now(), assemblies: [...s.project.assemblies, assembly] } }
        })
        return refused ? '' : assemblyId
      },

      setParameter: (name, value) =>
        set((s) => {
          if (!isParamName(name) || !Number.isFinite(value)) return s   // formulas could not reference it
          const parameters = { ...(s.project.parameters ?? {}), [name]: value }
          const assemblies = mapAllBoards(s.project.assemblies, (b) => evaluateFormulas(b, parameters))
          if (s.project.parameters?.[name] === value && assemblies === s.project.assemblies) return s
          return { project: { ...s.project, updatedAt: now(), parameters, assemblies } }
        }),

      removeParameter: (name) =>
        set((s) => {
          const params = s.project.parameters ?? {}
          if (!Object.hasOwn(params, name)) return s
          const parameters = Object.fromEntries(Object.entries(params).filter(([k]) => k !== name))
          // a formula must not point at a parameter that is gone: drop the link, keep the size
          const assemblies = mapAllBoards(s.project.assemblies, (b) =>
            mapFormulas(b, (f) => (formulaParams(f).includes(name) ? undefined : f)))
          return { project: { ...s.project, updatedAt: now(), parameters, assemblies } }
        }),

      renameParameter: (oldName, newName) =>
        set((s) => {
          const params = s.project.parameters ?? {}
          // renaming onto an existing name would overwrite its value and merge the two in every formula
          if (!Object.hasOwn(params, oldName) || Object.hasOwn(params, newName) || !isParamName(newName)) return s
          const parameters = Object.fromEntries(Object.entries(params).map(([k, v]) => [k === oldName ? newName : k, v]))
          const assemblies = mapAllBoards(s.project.assemblies, (b) =>
            evaluateFormulas(mapFormulas(b, (f) => renameFormulaParam(f, oldName, newName)), parameters))
          return { project: { ...s.project, updatedAt: now(), parameters, assemblies } }
        }),

      setMaterialPrice: (materialId, pricePerSqm) =>
        set((s) => (s.project.materialPrices?.[materialId] === pricePerSqm ? s : {
          project: {
            ...s.project,
            updatedAt: now(),
            materialPrices: { ...(s.project.materialPrices ?? {}), [materialId]: pricePerSqm }
          }
        })),

      setMaterialStock: (materialId, forms) => set((s) => {
        if (!materialId) return s
        const kept = (forms ?? []).flatMap(cleanStockForm).slice(0, 10)
        const { [materialId]: _old, ...others } = s.project.materialStock ?? {}
        const next = kept.length ? { ...others, [materialId]: kept } : others
        if (sameJson(next, s.project.materialStock ?? {})) return s
        const { materialStock: _all, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(Object.keys(next).length ? { materialStock: next } : {}) } }
      }),

      setStockOnHand: (entries) => set((s) => {
        const clean = cleanStockOnHand(entries ?? [])
        if (sameJson(clean ?? [], s.project.stockOnHand ?? [])) return s
        const { stockOnHand: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(clean ? { stockOnHand: clean } : {}) } }
      }),

      setRoleFinish: (role, finish) => set((s) => {
        if (!isBoardRole(role)) return s
        const clean = cleanFinish(finish)
        const { [role]: _old, ...others } = s.project.roleFinishes ?? {}
        const next = clean ? { ...others, [role]: clean } : others
        if (sameJson(next, s.project.roleFinishes ?? {})) return s
        const { roleFinishes: _all, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(Object.keys(next).length ? { roleFinishes: next } : {}) } }
      }),

      addCustomMaterial: (mat) => {
        const id = uid()
        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            // both names filled, as loading reads them (utils/texts pairNames, decision 0427)
            customMaterials: [...(s.project.customMaterials ?? []), { ...mat, id, ...pairNames(mat.name, mat.nameEn, id) }]
          }
        }))
        return refused ? '' : id
      },

      removeCustomMaterial: (id) =>
        set((s) => (!s.project.customMaterials?.some((m) => m.id === id) ? s : {
          project: {
            ...s.project,
            updatedAt: now(),
            customMaterials: (s.project.customMaterials ?? []).filter((m) => m.id !== id)
          }
        })),

      updateCustomMaterial: (id, updates) =>
        set((s) => (!s.project.customMaterials?.some((m) => m.id === id) ? s : {
          project: {
            ...s.project,
            updatedAt: now(),
            // both names stay filled (utils/texts pairNames, decision 0427)
            customMaterials: (s.project.customMaterials ?? []).map((m) =>
              m.id === id ? { ...m, ...updates, ...pairNames(updates.name ?? m.name, 'nameEn' in updates ? updates.nameEn : m.nameEn, m.name) } : m
            )
          }
        })),

      addCustomHardware: (item) => {
        const id = uid()
        const { bridgesMm, ...all } = item
        const range = cleanBridgesMm(bridgesMm)
        // article number, nominal length, capacity, accessories, box rules: only what the file check keeps
        const rest = Object.fromEntries(Object.entries(all).filter(([k]) => !isHardwareDataKey(k))) as Omit<CustomHardwareItem, 'id'>
        const data = cleanHardwareData(item as Record<string, unknown>)
        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            // both names filled, as loading reads them (utils/texts pairNames, decision 0427)
            customHardware: [...(s.project.customHardware ?? []), madeIn({ ...rest, ...data, ...(range ? { bridgesMm: range } : {}), id, ...pairNames(item.name, item.nameEn, id) }, s.project.textLanguage, writingLanguage())]
          }
        }))
        return refused ? '' : id
      },

      updateCustomHardware: (id, updates) =>
        set((s) => (!s.project.customHardware?.some((h) => h.id === id) ? s : {
          project: {
            ...s.project,
            updatedAt: now(),
            customHardware: (s.project.customHardware ?? []).map((h) => {
              if (h.id !== id) return h
              const { bridgesMm, ...merged } = { ...h, ...updates, id: h.id }
              // undefined removes the range; an unusable one keeps what was stored
              const range = 'bridgesMm' in updates && updates.bridgesMm !== undefined && !cleanBridgesMm(updates.bridgesMm) ? h.bridgesMm : cleanBridgesMm(bridgesMm)
              // the same for article number, nominal length, capacity, accessories and box rules (cleanHardwareData)
              const rest = Object.fromEntries(Object.entries(merged).filter(([k]) => !isHardwareDataKey(k))) as typeof merged
              const data: Record<string, unknown> = { ...cleanHardwareData(h as unknown as Record<string, unknown>) }
              for (const [k, v] of Object.entries(updates)) {
                if (!isHardwareDataKey(k)) continue
                const next = cleanHardwareData({ [k]: v })[k]
                if (v === undefined) delete data[k]
                else if (next !== undefined) data[k] = next
              }
              // both names stay filled (utils/texts pairNames, decision 0427)
              return { ...rest, ...data, ...(range ? { bridgesMm: range } : {}), ...pairNames(merged.name, merged.nameEn, h.name) }
            })
          }
        })),

      setHardwareBridges: (hardwareId, range) =>
        set((s) => {
          const clean = cleanBridgesMm(range)
          if (range !== undefined && !clean) return s   // an unusable range changes nothing
          const now0 = s.project.hardwareBridges?.[hardwareId]
          if (clean ? now0?.[0] === clean[0] && now0?.[1] === clean[1] : !now0) return s
          const { [hardwareId]: _old, ...rest } = s.project.hardwareBridges ?? {}
          const next = clean ? { ...rest, [hardwareId]: clean } : rest
          return { project: { ...s.project, updatedAt: now(), hardwareBridges: Object.keys(next).length ? next : undefined } }
        }),

      removeCustomHardware: (id) =>
        set((s) => (!s.project.customHardware?.some((h) => h.id === id) ? s : {
          project: {
            ...s.project,
            updatedAt: now(),
            customHardware: (s.project.customHardware ?? []).filter((h) => h.id !== id)
          }
        })),

      setLaborDetails: (hours, rate, overheadPct) =>
        set((s) => ({
          project: {
            ...s.project,
            updatedAt: now(),
            laborHours: hours,
            laborRate: rate,
            overheadPct
          }
        })),

      addHardwareToBoard: (assemblyId, boardId, hardwareId, quantity) =>
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => mapBoards(a, (b) => ({
          ...b,
          hardware: [
            ...(b.hardware ?? []).filter((h) => h.hardwareId !== hardwareId),
            // within the file validator's bounds, so the auto-save always loads again
            { hardwareId, quantity: Math.min(MAX_QUANTITY, Math.max(0, Math.round(quantity) || 0)) }
          ]
        }), new Set([boardId]))))),

      setAssemblySteps: (steps) =>
        set((s) => withSteps(s, newStepsMadeIn(cleanSteps(steps, allBoardIds(s.project)), s.project))),

      applySuggestedSteps: (steps) =>
        set((s) => {
          const next = newStepsMadeIn(cleanSteps(steps, allBoardIds(s.project)), s.project)
          // an empty suggestion leaves no order to call a suggestion
          const state = next.length ? 'suggested' : undefined
          if (sameAssemblyOrder(next, s.project.assemblySteps) && next.every((st, i) => st === s.project.assemblySteps![i]) && s.project.assemblyOrderState === state) return s
          const project = { ...s.project, updatedAt: now(), assemblySteps: next }
          if (state) project.assemblyOrderState = state
          else delete project.assemblyOrderState
          return { project }
        }),

      setAssemblyOrderState: (state) =>
        set((s) => {
          const next = state === null ? undefined : cleanAssemblyOrderState(state)
          if ((state !== null && !next) || (s.project.assemblySteps?.length ?? 0) === 0 || s.project.assemblyOrderState === next) return s
          const project = { ...s.project, updatedAt: now() }
          if (next) project.assemblyOrderState = next
          else delete project.assemblyOrderState
          return { project }
        }),

      addAssemblyStep: (title, atIndex, words) => {
        const id = uid()
        set((s) => {
          const list = s.project.assemblySteps ?? []
          const at = atIndex === undefined ? list.length : Math.max(0, Math.min(list.length, Math.round(atIndex)))
          const step: AssemblyStep = madeWith('step', { id, title: cleanName(title, `${list.length + 1}`), boardIds: [] }, 'title', words, s.project)
          return withSteps(s, [...list.slice(0, at), step, ...list.slice(at)])
        })
        return id
      },

      updateAssemblyStep: (id, updates) =>
        set((s) => withSteps(s, mapStep(s.project.assemblySteps ?? EMPTY_STEPS, id, (st) => {
          // text-ok: the fields this action writes, in their own language (the window's other language: setTexts)
          const title = updates.title === undefined ? st.title : cleanName(updates.title, st.title)
          // text-ok: the field this action writes
          const note = updates.note === undefined ? st.note : updates.note.trim() ? updates.note : undefined
          // text-ok: the fields this action writes
          return title === st.title && note === st.note ? st : { ...st, title, note }
        }))),

      setAssemblyStepView: (id, view) =>
        set((s) => withSteps(s, mapStep(s.project.assemblySteps ?? EMPTY_STEPS, id, (st) => {
          if (view === null) {
            if (!st.view) return st
            const { view: _gone, ...rest } = st
            return rest
          }
          const clean = cleanStepView(view)
          return !clean || sameJson(clean, st.view) ? st : { ...st, view: clean }
        }))),

      setAssemblyStepBench: (id, bench) =>
        set((s) => withSteps(s, mapStep(s.project.assemblySteps ?? EMPTY_STEPS, id, (st) => {
          if ((st.bench === true) === bench) return st
          const { bench: _was, ...rest } = st
          return bench ? { ...rest, bench: true } : rest
        }))),

      removeAssemblyStep: (id) =>
        set((s) => {
          const list = s.project.assemblySteps ?? EMPTY_STEPS
          return list.some((st) => st.id === id) ? withSteps(s, list.filter((st) => st.id !== id)) : s
        }),

      moveAssemblyStep: (id, toIndex) =>
        set((s) => {
          const list = s.project.assemblySteps ?? EMPTY_STEPS
          const from = list.findIndex((st) => st.id === id)
          const to = Math.max(0, Math.min(list.length - 1, Math.round(toIndex)))
          if (from < 0 || from === to || !Number.isFinite(to)) return s
          const rest = list.filter((st) => st.id !== id)
          return withSteps(s, [...rest.slice(0, to), list[from], ...rest.slice(to)])
        }),

      assignBoardsToStep: (boardIds, stepId) =>
        set((s) => {
          const list = s.project.assemblySteps ?? EMPTY_STEPS
          if (stepId !== null && !list.some((st) => st.id === stepId)) return s
          const known = allBoardIds(s.project)
          const ids = [...new Set(boardIds.filter((id) => known.has(id)))]
          if (ids.length === 0) return s
          const moving = new Set(ids)
          const next = list.map((st) => {
            if (st.id === stepId) {
              const add = ids.filter((id) => !st.boardIds.includes(id))
              return add.length ? { ...st, boardIds: [...st.boardIds, ...add] } : st
            }
            return st.boardIds.some((id) => moving.has(id)) ? { ...st, boardIds: st.boardIds.filter((id) => !moving.has(id)) } : st
          })
          return next.every((st, i) => st === list[i]) ? s : withSteps(s, next)
        }),

      setRoom: (raw) =>
        set((s) => {
          if (raw === null || raw === undefined) {
            if (s.project.room === undefined) return s
            const { room: _gone, ...rest } = s.project
            return { project: { ...rest, updatedAt: now() } }
          }
          const tl = statedLanguage(s.project)
          const read = validateRoom(raw, tl)
          if (!read) return s
          // a value replaced keeps the one before it in its history (utils/roomModel withHistory); an element replaced by a
          // description that says nothing of its translations keeps them, a new one says the language it is written in
          const before = roomElementsById(s.project.room)
          const given = (i: number): unknown => (raw as { elements?: unknown[] }).elements?.[i]
          // an element the description names none: the app's word for it in both languages (defaultNamed)
          const room = { ...read, elements: read.elements.map((e, i) => {
            const old = before.get(e.id)
            const made = old ? keptTranslations(old, e, given(i)) : madeIn(e, tl, writingLanguage())
            return withHistory(old, defaultNamed('roomElement', made, (given(i) as { name?: unknown } | undefined)?.name, s.project))
          }) }
          return sameJson(room, s.project.room) ? s : { project: { ...s.project, updatedAt: now(), room } }
        }),

      setRoomElement: (raw) => {
        const tl = statedLanguage(get().project)
        const read = validateRoomElement(raw, tl)
        if (!read) return ''
        set((s) => {
          const list = s.project.room?.elements ?? []
          const i = list.findIndex((e) => e.id === read.id)
          // replaced: its translations stay unless the description gives its own; new: the language it is written in
          // without a name of its own: the app's word for it in both languages (defaultNamed)
          const made = i >= 0 ? keptTranslations(list[i], read, raw) : madeIn(read, tl, writingLanguage())
          const element = withHistory(list[i], defaultNamed('roomElement', made, (raw as { name?: unknown }).name, s.project))
          if (i >= 0 && sameJson(list[i], element)) return s
          const elements = i >= 0 ? list.map((e, k) => (k === i ? element : e)) : [...list, element]
          return { project: { ...s.project, updatedAt: now(), room: { ...(s.project.room ?? {}), elements } } }
        })
        return refused ? '' : read.id
      },

      removeRoomElement: (id) =>
        set((s) => {
          const room = s.project.room
          if (!room?.elements.some((e) => e.id === id)) return s
          return { project: { ...s.project, updatedAt: now(), room: { ...room, elements: room.elements.filter((e) => e.id !== id) } } }
        }),

      setReleased: (released, entries) =>
        set((s) => {
          if (!released) {
            if (s.project.release === undefined) return s
            const { release: _gone, ...rest } = s.project
            return { project: { ...rest, updatedAt: now() } }
          }
          // the parts that count as they are now (utils/release): the outputs read as released while they stay so
          const snapshot = releaseSnapshot(s.project)
          // and the translations, apart from it (decision 0428): releasing again takes in those of now
          const texts = releaseTexts(s.project, entries)
          if (s.project.release?.fingerprint === snapshot.fingerprint && releaseTextsHold(s.project.release, texts)) return s
          const at = now()
          return { project: { ...s.project, updatedAt: at, release: { at, ...snapshot, texts } } }
        }),

      // a key dimension is an annotation of the design: read as a file reads it (utils/keyDims validateKeyDimension)
      setKeyDimension: (raw) => {
        const tl = statedLanguage(get().project)
        const checked = validateKeyDimension(raw, tl)
        if (!checked) return ''
        set((s) => {
          const list = s.project.keyDimensions ?? []
          const i = list.findIndex((d) => d.id === checked.id)
          // replaced: its translations stay unless the description gives its own; new: the language it is written in
          // without a name of its own: the app's word for it in both languages (defaultNamed)
          const made = i >= 0 ? keptTranslations(list[i], checked, raw) : madeIn(checked, tl, writingLanguage())
          const read = defaultNamed('keyDimension', made, (raw as { name?: unknown }).name, s.project)
          if (i >= 0 && sameJson(list[i], read)) return s
          const keyDimensions = i >= 0 ? list.map((d, k) => (k === i ? read : d)) : [...list, read]
          return { project: { ...s.project, updatedAt: now(), keyDimensions } }
        })
        return refused ? '' : checked.id
      },

      removeKeyDimension: (id) =>
        set((s) => {
          const list = s.project.keyDimensions
          if (!list?.some((d) => d.id === id)) return s
          return { project: { ...s.project, updatedAt: now(), keyDimensions: list.filter((d) => d.id !== id) } }
        }),

      recordPlanSet: () => {
        set((s) => ({ project: { ...s.project, updatedAt: now(), planSets: withPrintedSet(s.project, now()) } }))
        return refused ? 0 : (get().project.planSets?.revisions.at(-1)?.n ?? 0)
      },

      setFindingNote: (key, note) => set((s) => {
        // only taking away: a note is written nowhere any more (decision 0233)
        if (note != null || !s.project.findingNotes?.some((n) => n.key === key)) return s
        const next = notesWithout(s.project.findingNotes, key)
        const { findingNotes: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(next ? { findingNotes: next } : {}) } }
      }),

      // ── Modelling tools (decisions 0150–0158) ──
      editByPlane: (options) => {
        if (!isPlaneOptions(options)) return 0
        let changed = 0
        set((s) => {
          const plan = planeEditPlan(s.project, options)
          if (planChangesNothing(plan)) return s
          changed = plan.parts.filter((p) => p.kind !== 'blocked').length
          return withAssemblies(s, applyPlaneEdit(s.project, plan))
        })
        return refused ? 0 : changed
      },

      splitBoard: (assemblyId, boardId, options) => {
        if (!isSplitOptions(options)) return ''
        const id = uid()
        let made = false
        set((s) => {
          if (!s.project.assemblies.find((a) => a.id === assemblyId)?.boards.some((b) => b.id === boardId)) return s
          const plan = splitPlan(s.project, boardId, options)
          if ('problem' in plan) return s
          // the joints it copies or adds get ids of the new piece's (the same request gives the same file)
          let n = 0
          const out = applySplit(s.project, plan, options, () => `${id}-j${++n}`, id)
          made = true
          // both pieces keep the translations of the texts they hold: the new one's name with its " (2)" in both
          // languages, a cut-out cut in two under its new id ("c1-2") on the new piece
          const tl = statedLanguage(s.project)
          const original = s.project.assemblies.find((a) => a.id === assemblyId)!.boards.find((b) => b.id === boardId)!
          const second = (b: Board) => (path: string): string => {
            const split = path.replace(/^cutouts\[id:([^\]]+)\]/, 'cutouts[id:$1-2]')
            return textAt(b, path).holds || !textAt(b, split).holds ? path : split
          }
          const assemblies = out.assemblies.map((a) => mapBoards(a, (b) => (b.id === boardId || b.id === id
            ? copiedTexts('board', original, b, tl, b.id === id ? second(b) : undefined) : b)))
          return { project: { ...s.project, updatedAt: now(), assemblies,
            ...(out.assemblySteps ? { assemblySteps: out.assemblySteps } : {}), ...(out.keyDimensions ? { keyDimensions: out.keyDimensions } : {}) } }
        })
        return refused || !made ? '' : id
      },

      notchAround: (assemblyId, boardId, otherId, options) => {
        if (!isNotchOptions(options)) return ''
        const id = uid()
        let made = false
        set((s) => {
          const host = s.project.assemblies.find((a) => a.id === assemblyId)?.boards.find((b) => b.id === boardId)
          const other = s.project.assemblies.flatMap((a) => a.boards).find((b) => b.id === otherId)
          if (!host || !other) return s
          const plan = notchAroundPlan(host, other, options)
          if ('problem' in plan) return s
          made = true
          // the purpose is typed in the language the person writes in (store/textSource): where the part's texts are in the
          // other, it stands as the purpose's translation and the field waits for the part's language (decision 0427)
          // text-ok: the purpose as typed, before it is written in the language it was typed in
          const tl = statedLanguage(s.project), writing = writingLanguage(), purpose = plan.cutout.purpose
          const inOther = !!purpose && !!tl && !!writing && writing !== baseOf(host, tl)
          // text-ok: the cut-out without the purpose, which writeText puts where its language says
          const { purpose: _p, ...unnamed } = plan.cutout
          const who = textWriter()
          return withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
            mapBoards(a, (b) => {
              const placed = { ...b, cutouts: [...(b.cutouts ?? []), inOther ? { ...unnamed, id } : { ...plan.cutout, id }] }
              return inOther ? translationsLast(writeText('board', placed, `cutouts[id:${id}].purpose`, writing!, purpose!, who === 'person' ? { by: 'person' } : { by: who }, tl)) : placed
            }, new Set([boardId]))))
        })
        return refused || !made ? '' : id
      },

      addJoints: (list) => {
        const ids = list.map(() => uid())
        const added: string[] = []
        set((s) => {
          added.length = 0
          const home = new Map(s.project.assemblies.flatMap((a) => a.boards.map((b) => [b.id, a.id] as const)))
          const byAssembly = new Map<string, Joint[]>()
          list.forEach((j, i) => {
            if (!isJointInput(j) || !home.has(j.boardA) || !home.has(j.boardB) || j.boardA === j.boardB) return
            const { id: _named, ...rest } = j
            const at = home.get(j.boardA)!
            byAssembly.set(at, [...(byAssembly.get(at) ?? []), madeIn({ ...rest, id: ids[i] }, s.project.textLanguage, writingLanguage())])
            added.push(ids[i])
          })
          if (added.length === 0) return s
          return withAssemblies(s, s.project.assemblies.map((a) => (byAssembly.has(a.id) ? { ...a, joints: [...a.joints, ...byAssembly.get(a.id)!] } : a)))
        })
        return refused ? [] : [...added]
      },

      setMaterialReason: (assemblyId, boardIds, reason) => {
        const materialReason = reason == null ? undefined : cleanName(reason, '') || undefined
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) =>
          mapBoards(a, (b) => patch(b, { materialReason }), new Set(boardIds)))))
      },

      setMaterialGrade: (materialId, grade) => set((s) => {
        if (!materialId) return s
        const clean = grade == null ? undefined : cleanMaterialGrade(grade)
        if (grade != null && !clean) return s   // a grade the file check would drop changes nothing
        const { [materialId]: _old, ...others } = s.project.materialGrades ?? {}
        const next = clean ? { ...others, [materialId]: clean } : others
        if (sameJson(next, s.project.materialGrades ?? {})) return s
        const { materialGrades: _all, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(Object.keys(next).length ? { materialGrades: next } : {}) } }
      }),

      setConsumables: (settings) => set((s) => {
        const clean = settings == null ? undefined : cleanConsumables(settings)
        if (sameJson(clean ?? {}, s.project.consumables ?? {})) return s
        const { consumables: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(clean ? { consumables: clean } : {}) } }
      }),

      setTolerances: (tolerances) => set((s) => {
        const clean = tolerances == null ? undefined : cleanTolerances(tolerances)
        if (sameJson(clean ?? {}, s.project.tolerances ?? {})) return s
        const { tolerances: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(clean ? { tolerances: clean } : {}) } }
      }),

      setWorkshopSettings: (settings) => set((s) => {
        const next = storedWorkshopSettings(settings)
        if (canonical(next ?? {}) === canonical(s.project.workshopSettings ?? {})) return s
        const { workshopSettings: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(next ? { workshopSettings: next } : {}) } }
      }),

      setMeasured: (boardId, sizes) => set((s) => {
        if (!s.project.assemblies.some((a) => a.boards.some((b) => b.id === boardId))) return s
        const clean = sizes == null ? undefined : cleanMeasured(sizes)
        const { [boardId]: old, ...others } = s.project.measured ?? {}
        if (sameJson(clean ?? null, old ?? null)) return s
        const next = clean ? { ...others, [boardId]: clean } : others
        const { measured: _old, ...rest } = s.project
        return { project: { ...rest, updatedAt: now(), ...(Object.keys(next).length ? { measured: next } : {}) } }
      }),

      setCompensation: (assemblyId, boardId, compensation) => {
        const clean = compensation == null ? undefined : cleanCompensation(compensation)
        if (compensation != null && !clean) return
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => mapBoards(a, (b) => {
          if (sameJson(b.compensation, clean)) return b
          const { compensation: _old, ...rest } = b
          return clean ? { ...rest, compensation: clean } : rest
        }, new Set([boardId])))))
      },

      markEstimated: (marks) => set((s) => {
        const clean = (Array.isArray(marks) ? marks : []).flatMap((m) => cleanEstimatedMark(m) ?? [])
        const next = withEstimated(s.project, clean)
        return next === s.project ? s : { project: { ...next, updatedAt: now() } }
      }),

      confirmEstimated: (kind, id) => set((s) => {
        const next = withConfirmed(s.project, kind, id)
        return next === s.project ? s : { project: { ...next, updatedAt: now() } }
      }),

      setCountingAssemblies: (ids) => set((s) => {
        const on = new Set(ids)
        // no known assembly named: nothing changes (never every assembly switched off by a wrong id)
        if (!s.project.assemblies.some((a) => on.has(a.id))) return s
        const assemblies = s.project.assemblies.map((a) => (assemblyCounts(a) === on.has(a.id) ? a : { ...a, visible: on.has(a.id) }))
        return withAssemblies(s, assemblies.every((a, i) => a === s.project.assemblies[i]) ? s.project.assemblies : assemblies)
      }),

      replaceMaterial: (fromId, toId, remove = false) => set((s) => {
        const next = withMaterialReplaced(s.project, fromId, toId, remove)
        return next === s.project ? s : { project: { ...next, updatedAt: now() } }
      }),

      replaceHardware: (fromId, toId, remove = false) => set((s) => {
        const next = withHardwareReplaced(s.project, fromId, toId, remove)
        return next === s.project ? s : { project: { ...next, updatedAt: now() } }
      }),

      updateCutout: (assemblyId, boardId, cutoutId, updates) => {
        const clean = cleanCutoutUpdates(updates)
        if (Object.keys(clean).length === 0) return
        set((s) => withAssemblies(s, mapAssembly(s.project.assemblies, assemblyId, (a) => mapBoards(a, (b) => {
          const list = b.cutouts ?? []
          const i = list.findIndex((c) => c.id === cutoutId)
          if (i < 0) return b
          const merged = { ...list[i], ...clean }
          const next = merged.shape === 'circle' ? { ...merged, depth: merged.width } : merged
          return sameJson(next, list[i]) ? b : { ...b, cutouts: list.map((c, k) => (k === i ? next : c)) }
        }, new Set([boardId])))))
      },

      // ── Every text in German and English (store/textActions; the door asks the same functions why it refuses) ──
      setTextLanguage: (lang) => {
        const project = get().project
        if ((lang !== null && !isLang(lang)) || ((statedLanguage(project) ?? null) !== lang && textsHangOnLanguage(project))) return false
        set((s) => {
          const next = withTextLanguage(s.project, lang)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      setTexts: (target, lang, texts, opts = {}) => {
        if (textsRefusal(get().project, target, lang, texts, opts)) return false
        set((s) => {
          const next = withTexts(s.project, target, lang, texts, textWriter(), opts)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      setTextBase: (target, lang) => {
        if (baseRefusal(get().project, target, lang)) return false
        set((s) => {
          const next = withBase(s.project, target, lang)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      // a person's, in the window: never a door's (store/textSource; the door says so first, store/projectActions personOnly)
      confirmTexts: (target, lang, paths) => {
        if (textWriter() !== 'person' || confirmRefusal(get().project, target, lang, paths)) return false
        set((s) => {
          const next = withTextsConfirmed(s.project, target, paths)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      takeTextTable: (lang, rows) => {
        if (tableRefusal(get().project, lang, rows)) return []
        let done: TableRowDone[] = []
        set((s) => {
          const taken = withTextTable(s.project, lang, rows, textWriter())
          done = taken.rows
          return taken.project === s.project ? s : { project: { ...taken.project, updatedAt: now() } }
        })
        return refused ? [] : done
      },

      markTextsUnread: (door, marks) => {
        if (!TEXT_DOORS.includes(door) || marksRefusal(get().project, marks)) return false
        set((s) => {
          const next = withUnreadMarks(s.project, door, marks)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      // a person's, in the window, several objects in one change (decision 0442)
      confirmManyTexts: (items) => {
        if (textWriter() !== 'person' || !Array.isArray(items) || !items.length) return false
        if (items.some((i) => confirmRefusal(get().project, i.target, 'de', i.paths))) return false
        set((s) => {
          const next = withManyTextsConfirmed(s.project, items)
          return next === s.project ? s : { project: { ...next, updatedAt: now() } }
        })
        return !refused
      },

      // a script's, on a person's word (decision 0444): never the window's, never the assistant's
      acceptByWord: (scope, word) => {
        if (textWriter() !== 'script' || wordAcceptRefusal(get().project, scope, word)) return 0
        let accepted = 0
        set((s) => {
          const done = withAcceptedByWord(s.project, scope, word)
          accepted = done.accepted
          return done.project === s.project ? s : { project: { ...done.project, updatedAt: now() } }
        })
        return refused ? 0 : accepted
      },

    })},
    {
      partialize: (state) => {
        const { project } = state
        return { project } as ProjectState
      },
      // an action that leaves the project untouched records no undo step
      equality: (past, current) => past.project === current.project,
      limit: 200
    }
  )
)

export const useProjectStore = makeProjectStore()

/**
 * The language to offer first where a person states the language of the project's texts (components/ui/TextField): the
 * stated one, else the language the project was last saved with. Only an offer: the person chooses (decision 0421: no word
 * of the window follows Project.language; this guess is the store's, so the guard of window-language.test.mjs holds).
 */
export const useOfferedTextLanguage = (): 'de' | 'en' =>
  useProjectStore((s) => s.project.textLanguage ?? (s.project.language === 'en' ? 'en' : 'de'))

/**
 * A store of its own that starts with `project`: the same actions and the same rules (the design lock, the bounds a
 * file may hold, the part numbers), for a dry run that leaves the window's model alone (store/projectActions.ts
 * runActions for a proposal). Nothing shows it, saves it or keeps it, and its history is its own.
 */
export function scratchProjectStore(project: Project): ReturnType<typeof makeProjectStore> {
  const scratch = makeProjectStore()
  scratch.setState({ project, savedProject: project })
  scratch.temporal.getState().clear()
  return scratch
}

if (typeof window !== 'undefined') {
  window.__projectStore = useProjectStore
}
