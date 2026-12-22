import { createContext, useContext } from 'react'
import { create } from 'zustand'
import type { ToolMode, ViewMode, Measurement } from '../types/measurement'
import { useProjectStore } from './useProjectStore'
import { isInputDevice, type InputDevice } from '../utils/canvasInput'
import type { ChangedProjectFile, ProjectFileRef } from '../utils/changedFile'
import { stepHiddenIds } from '../utils/assemblySteps'
import type { OverviewFilter } from '../utils/assemblyLevels'
import type { Board, Project } from '../types/furniture'
import { lockedIn, setDesignLockSource } from './designLock'
import { assemblyCounts } from '../utils/activeParts'
import { isDragActive } from '../utils/transformLock'
import { DEFAULT_OUTSIDE_LOAD, type OutsideLoad } from '../utils/stability'
import { DEFAULT_PAYLOAD_KG } from '../services/static-calc'
import { DEFAULT_KEY_DIMS_SHOWN, isKeyDimsShown, type KeyDimsShown } from '../utils/keyDimView'
import { DEFAULT_LIGHT, isLightSetting, isViewLook, type LightSetting, type ViewLook } from '../utils/viewLook'

export type TransformMode = 'translate' | 'rotate' | 'scale'

interface ContextMenuState {
  x: number
  y: number
  boardId: string
  assemblyId: string
}

export interface UIState {
  activeView: ViewMode
  activeTool: ToolMode
  selectedBoardIds: string[]
  selectedAssemblyId: string | null
  zoom: number
  panX: number
  panY: number
  measurements: Measurement[]
  showStaticOverlay: boolean
  /** The 3D view colours every part by its role instead of its own colour (utils/boardGroups roleColorOf, decision
   *  0208): a view of the model for the workshop, it changes nothing in the project */
  colorByRole: boolean
  showJointMarkers: boolean
  showCollisionOverlay: boolean
  settingsOpen: boolean
  transformMode: TransformMode
  showCuttingList: boolean
  /** The bar plan, a workshop output of its own (components/panels/BarPlanPanel.tsx, decision 0383) */
  showBarPlanPanel: boolean
  showChatPanel: boolean
  snapEnabled: boolean
  snapSize: number
  contextMenu: ContextMenuState | null
  staticLoadKg: number
  /** The outside load of the stability check (utils/stability): someone leaning on the piece and a push at a height.
   *  Like the payload, a setting of the window, not saved in the project; starts at DEFAULT_OUTSIDE_LOAD */
  staticOutsideLoad: OutsideLoad
  fitViewTrigger: number
  showParametersPanel: boolean
  showHardwarePanel: boolean
  showNestingPanel: boolean
  showCostPanel: boolean
  /** The order list (components/panels/OrderListPanel.tsx) */
  showOrderListPanel: boolean
  showBoringPanel: boolean
  showTolerancePanel: boolean
  showShopDrawingsPanel: boolean
  /** The workshop documents: the binder, the plan set, the key dimensions (components/panels/BinderPanel, PlanSetPanel, KeyDimensionsPanel) */
  showBinderPanel: boolean
  showPlanSetPanel: boolean
  showKeyDimensionsPanel: boolean
  showKorpusPanel: boolean
  showDrawerCalcPanel: boolean
  showHingeCalcPanel: boolean
  showCommandPalette: boolean
  saveStatus: 'idle' | 'saved' | 'error'
  setSaveStatus: (s: 'idle' | 'saved' | 'error') => void
  hoveredWorldPos: { x: number; y: number; z: number } | null
  setHoveredWorldPos: (pos: { x: number; y: number; z: number } | null) => void
  // New panel flags
  showPanelHub: boolean
  showStaticSummary: boolean
  showMeasurementPanel: boolean
  /** The Texts panel: every text of the project and its entries in both languages (spec 13 part P4, decision 0442) */
  showTextsPanel: boolean
  showBoringOverlay: boolean
  showMaterialsPanel: boolean
  // View layout
  viewLayout: 'single' | 'quad'
  // Static warnings
  // Onboarding
  hasSeenWelcome: boolean
  // Export status
  exportStatus: string | null
  /** Startup question: the last opened/saved file changed outside the app (services/projectFile.ts) */
  changedFile: ChangedProjectFile | null
  // Joint creation dialog
  showJointDialog: boolean
  // Assembly bounding dimensions overlay
  showAssemblyDims: boolean
  /** The room (spec 07) is drawn: its own switch, a view only — it is checked whether shown or not, never counted */
  showRoom: boolean
  toggleRoom: () => void
  /** The room list: the room as measured, and what the check finds against it */
  showRoomPanel: boolean
  setShowRoomPanel: (show: boolean) => void
  /** The room element whose row the room list has open: its label on the model says its open values in full (decision 0295) */
  roomFocus: string | null
  setRoomFocus: (id: string | null) => void
  /** The release gate of the workshop outputs (components/release/ReleasePanel.tsx, decision 0080) */
  showReleasePanel: boolean
  setShowReleasePanel: (show: boolean) => void
  // Snap indicator position (world coords, set during snap-active drags)
  snapIndicatorPos: { x: number; y: number; z: number } | null

  setActiveView: (view: ViewMode) => void
  setActiveTool: (tool: ToolMode) => void
  selectBoard: (assemblyId: string | null, boardId: string | null) => void
  toggleBoardSelection: (assemblyId: string, boardId: string) => void
  selectAllBoards: (assemblyId: string) => void
  deselectAll: () => void
  setZoom: (zoom: number) => void
  setPan: (x: number, y: number) => void
  addMeasurement: (m: Measurement) => void
  clearMeasurements: () => void
  removeMeasurement: (idx: number) => void
  toggleStaticOverlay: () => void
  toggleColorByRole: () => void
  toggleJointMarkers: () => void
  toggleCollisionOverlay: () => void
  setSettingsOpen: (open: boolean) => void
  setTransformMode: (mode: TransformMode) => void
  setShowCuttingList: (show: boolean) => void
  setShowBarPlanPanel: (show: boolean) => void
  setShowChatPanel: (show: boolean) => void
  toggleSnap: () => void
  setSnapSize: (size: number) => void
  setContextMenu: (menu: ContextMenuState | null) => void
  setStaticLoadKg: (kg: number) => void
  /** Changes the given values of the outside load; a value below 0 counts as 0 */
  setStaticOutsideLoad: (load: Partial<OutsideLoad>) => void
  triggerFitView: () => void
  setShowParametersPanel: (show: boolean) => void
  setShowHardwarePanel: (show: boolean) => void
  setShowNestingPanel: (show: boolean) => void
  setShowCostPanel: (show: boolean) => void
  setShowOrderListPanel: (show: boolean) => void
  setShowBoringPanel: (show: boolean) => void
  setShowTolerancePanel: (show: boolean) => void
  setShowShopDrawingsPanel: (show: boolean) => void
  setShowBinderPanel: (show: boolean) => void
  setShowPlanSetPanel: (show: boolean) => void
  setShowKeyDimensionsPanel: (show: boolean) => void
  setShowKorpusPanel: (show: boolean) => void
  setShowDrawerCalcPanel: (show: boolean) => void
  setShowHingeCalcPanel: (show: boolean) => void
  setShowCommandPalette: (show: boolean) => void
  setShowPanelHub: (show: boolean) => void
  setShowStaticSummary: (show: boolean) => void
  setShowMeasurementPanel: (show: boolean) => void
  setShowTextsPanel: (show: boolean) => void
  toggleBoringOverlay: () => void
  setShowMaterialsPanel: (show: boolean) => void
  setViewLayout: (layout: 'single' | 'quad') => void
  setHasSeenWelcome: () => void
  setExportStatus: (msg: string | null) => void
  setChangedFile: (file: ChangedProjectFile | null) => void
  /** The file the project was last opened from or saved to: ⌘S suggests it,
   *  the window title names it. Holds for that project only (utils/changedFile.ts currentFileOf). */
  projectFile: ProjectFileRef | null
  setProjectFile: (file: ProjectFileRef | null) => void
  setShowJointDialog: (show: boolean) => void
  toggleAssemblyDims: () => void
  setSnapIndicatorPos: (pos: { x: number; y: number; z: number } | null) => void
  showAssemblyDrawer: boolean
  setShowAssemblyDrawer: (show: boolean) => void
  showShortcutsOverlay: boolean
  setShowShortcutsOverlay: (show: boolean) => void
  showGrid: boolean
  toggleGrid: () => void
  /** The look of the 3D view (utils/viewLook, decision 0369): the working view, or the piece as it will look. A setting
   *  of the window, not saved in the project. The realistic look holds no selection: choosing it lets go of the parts,
   *  and whatever selects a part goes back to the working look */
  viewLook: ViewLook
  setViewLook: (look: ViewLook) => void
  /** The light of the realistic look (utils/viewLook LIGHT_SETTINGS) */
  realisticLight: LightSetting
  setRealisticLight: (light: LightSetting) => void
  /** The shortcut HUD is folded to its overlay row — the user's choice, remembered; folded until a choice is made
   *  (decision 0284) */
  hudCollapsed: boolean
  setHudCollapsed: (collapsed: boolean) => void
  /** The static legend is folded to its head line — remembered like hudCollapsed, folded until a choice is made
   *  (decision 0285) */
  staticLegendCollapsed: boolean
  setStaticLegendCollapsed: (collapsed: boolean) => void
  /** How wheel and ⌥-drag move the camera: mouse, trackpad or decided per gesture (utils/canvasInput) — remembered */
  inputDevice: InputDevice
  setInputDevice: (device: InputDevice) => void
  /** Which key dimensions the views draw in the design and manufacturing workspaces: none, only those not within their
   *  limits (the default), or all (utils/keyDimView, decision 0250) — remembered like hudCollapsed */
  keyDimsShown: KeyDimsShown
  setKeyDimsShown: (shown: KeyDimsShown) => void
  /** Close the topmost open modal (see topModal) */
  closeTopModal: () => void
  /** Step shown in the assembly workspace (index into project.assemblySteps); see shownStep */
  assemblyStep: number
  /** The assembly workspace on or off (same as setWorkspace) */
  setAssemblyMode: (on: boolean) => void
  setAssemblyStep: (index: number) => void
  /** Workspace: design (the model) or assembly (steps). Assembly mode is the assembly workspace. */
  workspace: Workspace
  setWorkspace: (workspace: Workspace) => void
  /** How the parts column groups the parts (the assembly workspace shows its steps instead) */
  drawerGroupBy: DrawerGroupBy
  setDrawerGroupBy: (groupBy: DrawerGroupBy) => void
  /** Parts the eye hides in the design workspace: a view only — they still count in every
   *  list and total (that is the assembly's tick, Assembly.visible). Not saved in the file. */
  hiddenParts: string[]
  /** The eye of a part or a group: hides them all when all are shown, else shows them all */
  togglePartsInView: (ids: string[]) => void
  /** Hide (or show) these parts, whatever they were before — the menu's "hide assembly" */
  setPartsHidden: (ids: string[], hidden: boolean) => void
  /** Parts the X-ray picks out in the design workspace (others are ghosted): a view, not saved */
  highlightedParts: string[]
  /** The X-ray of a part or a group: same rule as the eye */
  togglePartsHighlight: (ids: string[]) => void
  /**
   * The level of the statics view (components/panels/StaticSummaryPanel.tsx): 1 does the piece hold (the
   * summary), 2 where the load path of `boardId` breaks (its chain to the floor, highlighted on the model),
   * 3 why at that part and what to do. Esc goes back one level. Opening the summary starts at 1.
   */
  staticFocus: StaticFocus
  setStaticFocus: (level: StaticLevel, boardId?: string | null) => void
  /** A request to frame these parts in every view (CameraController); `n` counts the requests */
  frameRequest: { ids: string[]; n: number }
  frameParts: (ids: string[]) => void
  /** The one list of findings of every check (components/findings/FindingsPanel.tsx, decision 0180): docked beside the
   *  model, not a modal, so a finding can be followed to its part while the list stays open */
  showFindingsPanel: boolean
  /** The list shows only the findings about this part (the properties card's way to the list); null: all */
  findingsPart: string | null
  setShowFindingsPanel: (show: boolean, partId?: string | null) => void
  /**
   * The level of the assembly workspace's step panel (components/panels/AssemblyModePanel.tsx, decision 0183): 1 the
   * overview of every step with its marks, 2 the shown step, 3 a hand move of it — one fastener line or one part. A step
   * shown otherwise goes back from a hand move to its step. Esc goes back one level. Starts at 2.
   */
  assemblyLevel: AssemblyLevel
  assemblyFocus: AssemblyFocus | null
  setAssemblyLevel: (level: AssemblyLevel, focus?: AssemblyFocus | null) => void
  /**
   * The step panel's planning tools are shown (decision 0324): the step's title and note as fields, moving, adding,
   * splitting, merging and deleting it, a row's "move to step", the step's picture view. Off as the workspace starts:
   * a step is read first. A step without parts shows them whatever this says. Not saved.
   */
  assemblyEdit: boolean
  setAssemblyEdit: (on: boolean) => void
  /** Which steps the overview (level 1) shows (utils/assemblyLevels OverviewFilter, decision 0324): it starts on those
   *  that need attention. Not saved. */
  assemblyOverview: OverviewFilter
  setAssemblyOverview: (filter: OverviewFilter) => void
  /** The runs of the step list folded to their header (components/panels/AssemblyWorkspace.tsx, decision 0326), each by
   *  the id of its first step: a view preference of this session, not saved in the project */
  foldedStepRuns: string[]
  setStepRunFolded: (firstStepId: string, folded: boolean) => void
  /** The step view draws what the shown step does not show yet — the parts of later steps and those in no step — as a
   *  faint outline of the finished piece (components/views3d/StepOutline3D.tsx, decision 0327): a view only, these
   *  parts stay hidden (viewHiddenIds). Remembered like hudCollapsed; on until the person chooses */
  showFinishedOutline: boolean
  setShowFinishedOutline: (show: boolean) => void
  /** The step view writes the number of each part of the shown step on the model (components/views3d/StepPicture3D.tsx,
   *  decision 0350): a view only. Remembered like hudCollapsed; on until the person chooses */
  showStepNumbers: boolean
  setShowStepNumbers: (show: boolean) => void
  /** The step view draws the way each part of the shown step comes in as an arrow, and marks a part without a free way
   *  and a fastener out of the tool's reach (decision 0350): a view only. Remembered; on until the person chooses */
  showStepWays: boolean
  setShowStepWays: (show: boolean) => void
  /** The fasteners of one kind and size the pointer is on, in the assembly workspace: their key (utils/stepFasteners
   *  fastenerKey: type, diameter, length, head) and the joints of the shown step that take them. The step view lights
   *  these joints (decision 0350); whatever lists the step's fasteners may set it for its own row and read it to mark
   *  that row. Null: none. Not saved, and gone with the step. */
  hoveredFasteners: HoveredFasteners | null
  setHoveredFasteners: (group: HoveredFasteners | null) => void
  /** When a step is shown after an earlier one, its parts move into place along the way they come in by
   *  (components/views3d/StepMotion3D.tsx, decision 0351): a view only. Remembered once the person chooses; until
   *  then on, or off where the system asks for less motion (prefers-reduced-motion) */
  showStepMotion: boolean
  setShowStepMotion: (show: boolean) => void
  /** Counts the requests to play the shown step's motion again (the timeline's replay button): the step view plays
   *  the step once per request, whatever showStepMotion says */
  stepReplay: number
  replayStep: () => void
  /** The share of the main area the docked output takes beside the model in the manufacturing workspace (0–1; the rule
   *  that bounds it is components/manufacturing/outputLayout, decision 0328) — a view preference, remembered like
   *  hudCollapsed, never in the project */
  outputShare: number
  /** `remember` false while the divider is dragged: the share shows at once and is kept when the drag ends */
  setOutputShare: (share: number, remember?: boolean) => void
  /** The model beside the docked output is shown or hidden — the person's choice, remembered; null until they chose:
   *  shown in a window of 1280 px or more, hidden in a narrower one (outputLayout modelShownIn) */
  outputModelShown: boolean | null
  setOutputModelShown: (shown: boolean) => void
}

export type StaticLevel = 1 | 2 | 3
export type AssemblyLevel = 1 | 2 | 3
/** A hand move: a part of the shown step by id, or a line of its fasteners by its place in the step's list */
export type AssemblyFocus = { kind: 'part'; id: string } | { kind: 'fastener'; index: number }
/** Fasteners of one kind and size under the pointer, and the joints of the shown step that take them (hoveredFasteners) */
export interface HoveredFasteners { key: string; jointIds: string[] }
export interface StaticFocus { level: StaticLevel; boardId: string | null }

/** design changes the model; assembly plans the steps; manufacturing gathers the workshop outputs, the release and the
 *  cross-checks (components/manufacturing, decision 0182). Both of the others read the design only. */
export type Workspace = 'design' | 'assembly' | 'manufacturing'
export const WORKSPACES: readonly Workspace[] = ['design', 'assembly', 'manufacturing']
export type DrawerGroupBy = 'assembly' | 'role' | 'material'

/** Modal panel flags, topmost first (z-index order) so Esc closes the one on top. */
const MODAL_FLAGS = [
  'showShortcutsOverlay', 'showCommandPalette', 'showJointDialog', 'settingsOpen',
  // the release gate opens over the output it was asked from
  'showReleasePanel',
  'showCuttingList', 'showBarPlanPanel', 'showParametersPanel', 'showHardwarePanel', 'showNestingPanel',
  'showCostPanel', 'showBoringPanel', 'showTolerancePanel', 'showShopDrawingsPanel',
  'showBinderPanel', 'showPlanSetPanel', 'showKeyDimensionsPanel',
  'showOrderListPanel',
  'showKorpusPanel', 'showDrawerCalcPanel', 'showHingeCalcPanel', 'showStaticSummary',
  'showMeasurementPanel', 'showTextsPanel', 'showMaterialsPanel', 'showRoomPanel', 'showPanelHub'
] as const satisfies readonly (keyof UIState)[]

export type ModalId = (typeof MODAL_FLAGS)[number] | 'contextMenu' | 'welcome' | 'changedFile'

/**
 * The workshop outputs that have a panel of their own: a dialog in the design and assembly workspaces, docked beside
 * the model in the manufacturing workspace, one at a time (components/manufacturing/OutputFrame, decision 0328). Their
 * show-flags stay the one source of what is open. In the order Esc closes them as dialogs (MODAL_FLAGS).
 */
export const OUTPUT_FLAGS = ['showCuttingList', 'showBarPlanPanel', 'showNestingPanel', 'showBoringPanel', 'showShopDrawingsPanel',
  'showBinderPanel', 'showPlanSetPanel', 'showKeyDimensionsPanel', 'showOrderListPanel'] as const satisfies readonly (typeof MODAL_FLAGS)[number][]
export type OutputFlag = (typeof OUTPUT_FLAGS)[number]
const isOutputFlag = (flag: string): flag is OutputFlag => (OUTPUT_FLAGS as readonly string[]).includes(flag)
const NO_OUTPUT = Object.freeze(Object.fromEntries(OUTPUT_FLAGS.map((flag) => [flag, false]))) as Readonly<Record<OutputFlag, false>>

/** The output the manufacturing workspace shows docked beside the model; null in the other workspaces, where an open
 *  output is a dialog, and while none is open */
export function dockedOutput(s: Pick<UIState, 'workspace' | OutputFlag>): OutputFlag | null {
  return s.workspace === 'manufacturing' ? OUTPUT_FLAGS.find((flag) => s[flag]) ?? null : null
}

/** An output shown or closed: in the manufacturing workspace opening one replaces the one shown, wherever it is opened
 *  from (the column, the command palette, the Panels menu, a finding, a "change" link) */
function outputShown(s: Pick<UIState, 'workspace'>, flag: OutputFlag, show: boolean): Partial<UIState> {
  return show && s.workspace === 'manufacturing' ? { ...NO_OUTPUT, [flag]: true } : { [flag]: show }
}

/**
 * The outputs across a change of workspace (decision 0328). Leaving the manufacturing workspace closes the docked
 * output: it belongs to that workspace's layout as the step panel belongs to the assembly workspace's, and a dialog
 * laid over the model nobody asked for would be in the way of the design the person went to. Entering it keeps one
 * open output, the one Esc would have closed first, and shows it docked.
 */
function outputsAcross(s: UIState, next: Workspace): Partial<UIState> {
  if (s.workspace === 'manufacturing') return NO_OUTPUT
  if (next !== 'manufacturing') return {}
  const kept = OUTPUT_FLAGS.find((flag) => s[flag])
  return kept ? { ...NO_OUTPUT, [kept]: true } : {}
}

/** The design is read-only outside the design workspace: the assembly workspace changes only the assembly plan, the
 *  manufacturing workspace reads it like the assembly workspace does (store/designLock.ts, decisions 0005, 0182).
 *  `field`: whether that field of the project is read only there — the workshop settings change in the manufacturing
 *  workspace (decision 0320). The answer of store/designLock.ts `lockedIn`, the store's own. */
export const designLockedIn = (s: Pick<UIState, 'workspace'>, field?: keyof Project): boolean => lockedIn(s.workspace, field)

/** Tools that only change the design: closed when the assembly or the manufacturing workspace opens. */
const DESIGN_TOOLS = ['showKorpusPanel', 'showDrawerCalcPanel', 'showHingeCalcPanel', 'showTolerancePanel',
  'showParametersPanel', 'showMaterialsPanel', 'showChatPanel', 'showJointDialog'] as const

/** Of the given parts: none in the list (shown, not picked out), all of them, or some. */
export type ViewState = 'shown' | 'hidden' | 'mixed'
export function viewStateOf(ids: readonly string[], list: readonly string[]): ViewState {
  if (ids.length === 0) return 'shown'
  const inList = new Set(list)
  const n = ids.filter((id) => inList.has(id)).length
  return n === 0 ? 'shown' : n === ids.length ? 'hidden' : 'mixed'
}

/** One click rule for the eye and the X-ray of a part or a group: none of them in the
 *  list → all go in; some or all → all come out. Returns the new list. */
export function toggleAll(list: readonly string[], ids: readonly string[]): string[] {
  const these = new Set(ids)
  return viewStateOf(ids, list) === 'shown' ? [...new Set([...list, ...ids])] : list.filter((id) => !these.has(id))
}

/**
 * The parts the view hides right now — one rule for the boards, every layer drawn over
 * them, ⌘A and the marquee: in the assembly workspace what the step view hides (later
 * steps, parts in no step), in the design workspace what the eye hides.
 */
export function viewHiddenIds(
  project: Pick<Project, 'assemblies' | 'assemblySteps'>,
  s: Pick<UIState, 'workspace' | 'assemblyStep' | 'hiddenParts'>
): Set<string> {
  return s.workspace === 'assembly' ? stepHiddenIds(project, s.assemblyStep) : new Set(s.hiddenParts)
}

/** The boards a drag can snap to: those that count (the tick) and are seen (viewHiddenIds:
 *  the eye, or the step view), not the ones being moved. A hidden part is no target. */
export function snapTargets(project: Pick<Project, 'assemblies' | 'assemblySteps'>, s: Pick<UIState, 'workspace' | 'assemblyStep' | 'hiddenParts'>, moving: Iterable<string>): Board[] {
  const skip = new Set(moving)
  const hidden = viewHiddenIds(project, s)
  return project.assemblies
    .filter(assemblyCounts)
    .flatMap((a) => a.boards.filter((b) => !skip.has(b.id) && !hidden.has(b.id)))
}

/** The step the 3D view shows: in the assembly workspace its current step, else -1 (no step view). */
export const shownStep = (s: Pick<UIState, 'workspace' | 'assemblyStep'>): number => (s.workspace === 'assembly' ? s.assemblyStep : -1)

/** The topmost open modal — context menu, dialog, panel, the startup question or the welcome screen — or null. */
export function topModal(s: UIState): ModalId | null {
  if (s.contextMenu) return 'contextMenu'
  if (s.changedFile) return 'changedFile'
  // an output docked in the manufacturing workspace is no modal (decision 0328): Esc and the shortcuts stay the model's
  const docked = s.workspace === 'manufacturing'
  const flag = MODAL_FLAGS.find((f) => s[f] && !(docked && isOutputFlag(f)))
  if (flag) return flag
  return s.hasSeenWelcome ? null : 'welcome'
}

const HUD_COLLAPSED_KEY = 'abrichten-hud-collapsed'
const LEGEND_COLLAPSED_KEY = 'abrichten-static-legend-collapsed'
const INPUT_DEVICE_KEY = 'abrichten-input-device'
const KEY_DIMS_SHOWN_KEY = 'abrichten-key-dims-shown'
const FINISHED_OUTLINE_KEY = 'abrichten-finished-outline'
const STEP_NUMBERS_KEY = 'abrichten-step-numbers'
const STEP_WAYS_KEY = 'abrichten-step-ways'
const STEP_MOTION_KEY = 'abrichten-step-motion'
const OUTPUT_SHARE_KEY = 'abrichten-output-share'
const OUTPUT_MODEL_KEY = 'abrichten-output-model'
/** The docked output's share of the main area until the person drags the divider: two thirds, the model a third */
export const DEFAULT_OUTPUT_SHARE = 2 / 3
const shareOk = (v: number): boolean => Number.isFinite(v) && v > 0 && v < 1

function storedOutputShare(): number {
  try {
    const v = typeof localStorage !== 'undefined' ? Number(localStorage.getItem(OUTPUT_SHARE_KEY) ?? NaN) : NaN
    return shareOk(v) ? v : DEFAULT_OUTPUT_SHARE
  } catch { return DEFAULT_OUTPUT_SHARE }
}

/** A remembered choice ('1' / '0'); null until the person chose */
function storedChoice(key: string): boolean | null {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    return v === '1' ? true : v === '0' ? false : null
  } catch { return null }
}

function storedInputDevice(): InputDevice {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(INPUT_DEVICE_KEY) : null
    return isInputDevice(v) ? v : 'auto'
  } catch { return 'auto' }
}

function storedKeyDimsShown(): KeyDimsShown {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_DIMS_SHOWN_KEY) : null
    return isKeyDimsShown(v) ? v : DEFAULT_KEY_DIMS_SHOWN
  } catch { return DEFAULT_KEY_DIMS_SHOWN }
}

/** The system asks for less motion (the reduced-motion setting of the system or the browser), read when the window
 *  starts */
function prefersReducedMotion(): boolean {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** A remembered on/off ('1' / '0'); `fallback` until the person chose */
function storedFlag(key: string, fallback = false): boolean {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    return v === '1' ? true : v === '0' ? false : fallback
  } catch { return fallback }
}

export const useUIStore = create<UIState>((set, get) => ({
  activeView: 'front',
  activeTool: 'select',
  selectedBoardIds: [],
  selectedAssemblyId: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  measurements: [],
  showStaticOverlay: false,
  colorByRole: false,
  // Off by default: in real projects the joint badges cover the model
  showJointMarkers: false,
  showCollisionOverlay: false,
  settingsOpen: false,
  transformMode: 'translate',
  showCuttingList: false,
  showBarPlanPanel: false,
  showChatPanel: false,
  // Snap default OFF: snap-quantized translate-drag with TC felt like the
  // gizmo was "breaking" between snap-grid steps. User can re-enable via `S`.
  snapEnabled: false,
  snapSize: 10,
  contextMenu: null,
  staticLoadKg: DEFAULT_PAYLOAD_KG,
  staticOutsideLoad: DEFAULT_OUTSIDE_LOAD,
  fitViewTrigger: 0,
  showParametersPanel: false,
  showHardwarePanel: false,
  showNestingPanel: false,
  showCostPanel: false,
  showOrderListPanel: false,
  showBoringPanel: false,
  showTolerancePanel: false,
  showShopDrawingsPanel: false,
  showBinderPanel: false,
  showPlanSetPanel: false,
  showKeyDimensionsPanel: false,
  showKorpusPanel: false,
  showDrawerCalcPanel: false,
  showHingeCalcPanel: false,
  showCommandPalette: false,
  saveStatus: 'idle',
  setSaveStatus: (s) => set({ saveStatus: s }),
  hoveredWorldPos: null,
  setHoveredWorldPos: (pos) => set({ hoveredWorldPos: pos }),
  showPanelHub: false,
  showStaticSummary: false,
  showMeasurementPanel: false,
  showTextsPanel: false,
  showBoringOverlay: false,
  showMaterialsPanel: false,
  viewLayout: 'single',
  hasSeenWelcome: typeof localStorage !== 'undefined' && !!localStorage.getItem('abrichten-welcomed'),
  exportStatus: null,
  changedFile: null,
  projectFile: null,
  showJointDialog: false,
  showAssemblyDims: false,
  showRoom: true,
  toggleRoom: () => set((s) => ({ showRoom: !s.showRoom })),
  showRoomPanel: false,
  setShowRoomPanel: (show) => set({ showRoomPanel: show }),
  roomFocus: null,
  setRoomFocus: (id) => set({ roomFocus: id }),
  showReleasePanel: false,
  setShowReleasePanel: (show) => set({ showReleasePanel: show }),
  snapIndicatorPos: null,
  showAssemblyDrawer: false,
  showShortcutsOverlay: false,
  showGrid: true,
  viewLook: 'working',
  realisticLight: DEFAULT_LIGHT,
  hudCollapsed: storedFlag(HUD_COLLAPSED_KEY, true),
  staticLegendCollapsed: storedFlag(LEGEND_COLLAPSED_KEY, true),
  inputDevice: storedInputDevice(),
  keyDimsShown: storedKeyDimsShown(),
  outputShare: storedOutputShare(),
  outputModelShown: storedChoice(OUTPUT_MODEL_KEY),
  assemblyStep: 0,
  setAssemblyMode: (on) => get().setWorkspace(on ? 'assembly' : 'design'),
  workspace: 'design',
  setWorkspace: (workspace) => {
    if (!WORKSPACES.includes(workspace) || workspace === get().workspace) return
    // not in the middle of a drag: the drag belongs to the design, and Esc would put the design back
    // while the assembly workspace is shown (its lock would not hold)
    if (isDragActive()) return
    // entering assembly clears the selection (it may sit on parts the step view hides)
    // and closes the design tools and the context menu (they would change the design)
    // back in design, parts the eye hides leave the selection (Del never hits a hidden part);
    // manufacturing keeps the selection like design (no step view) and closes the design tools like assembly
    if (workspace !== 'assembly') {
      const closed = workspace === 'manufacturing'
        ? { contextMenu: null, ...(Object.fromEntries(DESIGN_TOOLS.map((flag) => [flag, false])) as Partial<UIState>) } : {}
      set((s) => {
        const hidden = new Set(s.hiddenParts)
        const kept = s.selectedBoardIds.filter((id) => !hidden.has(id))
        // the docked output goes with the manufacturing workspace, and one open output comes into it (outputsAcross)
        const outputs = outputsAcross(s, workspace)
        return kept.length === s.selectedBoardIds.length ? { workspace, ...closed, ...outputs } : { workspace, selectedBoardIds: kept, ...closed, ...outputs }
      })
      return
    }
    set((s) => ({ workspace, selectedBoardIds: [], contextMenu: null, ...(Object.fromEntries(DESIGN_TOOLS.map((flag) => [flag, false])) as Partial<UIState>), ...outputsAcross(s, workspace) }))
  },
  drawerGroupBy: 'assembly',
  setDrawerGroupBy: (groupBy) => set({ drawerGroupBy: groupBy }),
  hiddenParts: [],
  // hidden parts leave the selection, so Del never hits a part you cannot see
  togglePartsInView: (ids) => set((s) => {
    if (ids.length === 0) return {}
    const hiddenParts = toggleAll(s.hiddenParts, ids)
    const hidden = new Set(hiddenParts)
    return { hiddenParts, selectedBoardIds: s.selectedBoardIds.filter((id) => !hidden.has(id)) }
  }),
  setPartsHidden: (ids, hidden) => set((s) => {
    if (ids.length === 0) return {}
    const drop = new Set(ids)
    const hiddenParts = hidden ? [...new Set([...s.hiddenParts, ...ids])] : s.hiddenParts.filter((id) => !drop.has(id))
    return hidden ? { hiddenParts, selectedBoardIds: s.selectedBoardIds.filter((id) => !drop.has(id)) } : { hiddenParts }
  }),
  highlightedParts: [],
  togglePartsHighlight: (ids) => set((s) => (ids.length === 0 ? {} : { highlightedParts: toggleAll(s.highlightedParts, ids) })),
  staticFocus: { level: 1, boardId: null },
  // a level beyond 1 needs a part; without one it is the summary
  setStaticFocus: (level, boardId = null) => set({ staticFocus: level > 1 && boardId ? { level, boardId } : { level: 1, boardId: null } }),
  frameRequest: { ids: [], n: 0 },
  frameParts: (ids) => set((s) => ({ frameRequest: { ids: [...ids], n: s.frameRequest.n + 1 } })),
  showFindingsPanel: false,
  findingsPart: null,
  setShowFindingsPanel: (show, partId = null) => set({ showFindingsPanel: show, findingsPart: show ? partId : null }),
  assemblyLevel: 2,
  assemblyFocus: null,
  // a hand move needs what it is about; without one it is the step
  setAssemblyLevel: (level, focus = null) => set(level === 3 && focus ? { assemblyLevel: 3, assemblyFocus: focus } : { assemblyLevel: level === 3 ? 2 : level, assemblyFocus: null }),
  assemblyEdit: false,
  setAssemblyEdit: (on) => set({ assemblyEdit: on }),
  assemblyOverview: 'attention',
  setAssemblyOverview: (filter) => set({ assemblyOverview: filter }),
  // another step may hide selected parts: they leave the selection, so Del never hits a part you cannot see
  setAssemblyStep: (index) => set((s) => {
    const assemblyStep = Number.isFinite(index) ? Math.max(0, Math.round(index)) : 0
    const hidden = viewHiddenIds(useProjectStore.getState().project, { ...s, assemblyStep })
    const kept = s.selectedBoardIds.filter((id) => !hidden.has(id))
    // another step: a hand move of the one before goes back to the step (decision 0183)
    const level = assemblyStep !== s.assemblyStep && s.assemblyLevel === 3 ? { assemblyLevel: 2 as const, assemblyFocus: null } : {}
    return kept.length === s.selectedBoardIds.length ? { assemblyStep, ...level } : { assemblyStep, selectedBoardIds: kept, ...level }
  }),
  foldedStepRuns: [],
  setStepRunFolded: (firstStepId, folded) => set((s) => {
    if (s.foldedStepRuns.includes(firstStepId) === folded) return {}
    return { foldedStepRuns: folded ? [...s.foldedStepRuns, firstStepId] : s.foldedStepRuns.filter((id) => id !== firstStepId) }
  }),
  showFinishedOutline: storedFlag(FINISHED_OUTLINE_KEY, true),
  setShowFinishedOutline: (show) => {
    try { localStorage.setItem(FINISHED_OUTLINE_KEY, show ? '1' : '0') } catch { /* session only */ }
    set({ showFinishedOutline: show })
  },
  showStepNumbers: storedFlag(STEP_NUMBERS_KEY, true),
  setShowStepNumbers: (show) => {
    try { localStorage.setItem(STEP_NUMBERS_KEY, show ? '1' : '0') } catch { /* session only */ }
    set({ showStepNumbers: show })
  },
  showStepMotion: storedChoice(STEP_MOTION_KEY) ?? !prefersReducedMotion(),
  setShowStepMotion: (show) => {
    try { localStorage.setItem(STEP_MOTION_KEY, show ? '1' : '0') } catch { /* session only */ }
    set({ showStepMotion: show })
  },
  stepReplay: 0,
  replayStep: () => set((s) => ({ stepReplay: s.stepReplay + 1 })),
  hoveredFasteners: null,
  setHoveredFasteners: (group) => set((s) => (s.hoveredFasteners === group || (!s.hoveredFasteners && !group) ? {} : { hoveredFasteners: group })),
  showStepWays: storedFlag(STEP_WAYS_KEY, true),
  setShowStepWays: (show) => {
    try { localStorage.setItem(STEP_WAYS_KEY, show ? '1' : '0') } catch { /* session only */ }
    set({ showStepWays: show })
  },

  setActiveView: (view) => set({ activeView: view }),
  setActiveTool: (tool) => set({ activeTool: tool }),

  selectBoard: (assemblyId, boardId) =>
    set({ selectedAssemblyId: assemblyId, selectedBoardIds: boardId ? [boardId] : [] }),

  toggleBoardSelection: (assemblyId, boardId) =>
    set((s) => {
      if (s.selectedAssemblyId !== assemblyId) {
        return { selectedAssemblyId: assemblyId, selectedBoardIds: [boardId] }
      }
      const exists = s.selectedBoardIds.includes(boardId)
      return {
        selectedBoardIds: exists
          ? s.selectedBoardIds.filter((id) => id !== boardId)
          : [...s.selectedBoardIds, boardId]
      }
    }),

  // ⌘A: the parts you can see — not those the step view or the eye hides
  selectAllBoards: (assemblyId) =>
    set((s) => {
      const proj = useProjectStore.getState().project
      const assembly = proj.assemblies.find((a) => a.id === assemblyId)
      if (!assembly) return {}
      const hidden = viewHiddenIds(proj, s)
      return {
        selectedAssemblyId: assemblyId,
        selectedBoardIds: assembly.boards.filter((b) => !hidden.has(b.id)).map((b) => b.id)
      }
    }),

  deselectAll: () => set({ selectedBoardIds: [] }),

  setZoom: (zoom) => set({ zoom: Math.max(0.1, Math.min(10, zoom)) }),
  setPan: (panX, panY) => set({ panX, panY }),
  addMeasurement: (m) => set((s) => ({ measurements: [...s.measurements, m] })),
  clearMeasurements: () => set({ measurements: [] }),
  removeMeasurement: (idx) => set((s) => ({
    measurements: s.measurements.filter((_, i) => i !== idx)
  })),
  toggleStaticOverlay: () => set((s) => ({ showStaticOverlay: !s.showStaticOverlay })),
  toggleColorByRole: () => set((s) => ({ colorByRole: !s.colorByRole })),
  toggleJointMarkers: () => set((s) => ({ showJointMarkers: !s.showJointMarkers })),
  toggleCollisionOverlay: () => set((s) => ({ showCollisionOverlay: !s.showCollisionOverlay })),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  setTransformMode: (mode) => set({ transformMode: mode }),
  setShowCuttingList: (show) => set((s) => outputShown(s, 'showCuttingList', show)),
  setShowBarPlanPanel: (show) => set((s) => outputShown(s, 'showBarPlanPanel', show)),
  setShowChatPanel: (show) => set({ showChatPanel: show }),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  setSnapSize: (size) => set({ snapSize: Math.max(1, size) }),
  setContextMenu: (menu) => set({ contextMenu: menu }),
  setStaticLoadKg: (kg) => set({ staticLoadKg: Math.max(0, kg) }),
  setStaticOutsideLoad: (load) => set((s) => {
    const next = { ...s.staticOutsideLoad }
    for (const k of ['verticalKg', 'horizontalKg', 'heightMm'] as const) {
      const v = load[k]
      if (typeof v === 'number' && Number.isFinite(v)) next[k] = Math.max(0, v)
    }
    return next.verticalKg === s.staticOutsideLoad.verticalKg && next.horizontalKg === s.staticOutsideLoad.horizontalKg && next.heightMm === s.staticOutsideLoad.heightMm
      ? s : { staticOutsideLoad: next }
  }),
  triggerFitView: () => set((s) => ({ fitViewTrigger: s.fitViewTrigger + 1 })),
  setShowParametersPanel: (show) => set({ showParametersPanel: show }),
  setShowHardwarePanel: (show) => set({ showHardwarePanel: show }),
  setShowNestingPanel: (show) => set((s) => outputShown(s, 'showNestingPanel', show)),
  setShowCostPanel: (show) => set({ showCostPanel: show }),
  setShowOrderListPanel: (show) => set((s) => outputShown(s, 'showOrderListPanel', show)),
  setShowBoringPanel: (show) => set((s) => outputShown(s, 'showBoringPanel', show)),
  setShowTolerancePanel: (show) => set({ showTolerancePanel: show }),
  setShowShopDrawingsPanel: (show) => set((s) => outputShown(s, 'showShopDrawingsPanel', show)),
  setShowBinderPanel: (show) => set((s) => outputShown(s, 'showBinderPanel', show)),
  setShowPlanSetPanel: (show) => set((s) => outputShown(s, 'showPlanSetPanel', show)),
  setShowKeyDimensionsPanel: (show) => set((s) => outputShown(s, 'showKeyDimensionsPanel', show)),
  setShowKorpusPanel: (show) => set({ showKorpusPanel: show }),
  setShowDrawerCalcPanel: (show) => set({ showDrawerCalcPanel: show }),
  setShowHingeCalcPanel: (show) => set({ showHingeCalcPanel: show }),
  setShowCommandPalette: (show) => set({ showCommandPalette: show }),
  setShowPanelHub: (show) => set({ showPanelHub: show }),
  // the statics view opens at its first level ("does it hold?")
  setShowStaticSummary: (show) => set(show ? { showStaticSummary: true, staticFocus: { level: 1, boardId: null } } : { showStaticSummary: false }),
  setShowMeasurementPanel: (show) => set({ showMeasurementPanel: show }),
  setShowTextsPanel: (show) => set({ showTextsPanel: show }),
  toggleBoringOverlay: () => set((s) => ({ showBoringOverlay: !s.showBoringOverlay })),
  setShowMaterialsPanel: (show) => set({ showMaterialsPanel: show }),
  setViewLayout: (layout) => set({ viewLayout: layout }),
  setHasSeenWelcome: () => {
    localStorage.setItem('abrichten-welcomed', '1')
    set({ hasSeenWelcome: true })
  },
  setExportStatus: (msg) => {
    set({ exportStatus: msg })
    // long messages (e.g. a failed auto-save restore) stay readable; a newer toast is never cut short
    if (msg) setTimeout(() => { if (get().exportStatus === msg) set({ exportStatus: null }) }, Math.max(3000, msg.length * 60))
  },
  setChangedFile: (file) => set({ changedFile: file }),
  setProjectFile: (file) => set({ projectFile: file }),
  setShowJointDialog: (show) => set({ showJointDialog: show }),
  toggleAssemblyDims: () => set((s) => ({ showAssemblyDims: !s.showAssemblyDims })),
  setSnapIndicatorPos: (pos) => set({ snapIndicatorPos: pos }),
  setShowAssemblyDrawer: (show) => set({ showAssemblyDrawer: show }),
  setShowShortcutsOverlay: (show) => set({ showShortcutsOverlay: show }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  // the realistic look draws no glow, so it holds no selection: no key hits a part that does not show as selected
  setViewLook: (look) => {
    if (!isViewLook(look) || isDragActive()) return
    // nor does it say where the pointer is on the floor: that is the working view's
    set(look === 'realistic' ? { viewLook: look, selectedBoardIds: [], contextMenu: null, hoveredWorldPos: null } : { viewLook: look })
  },
  setRealisticLight: (light) => { if (isLightSetting(light)) set({ realisticLight: light }) },
  setHudCollapsed: (collapsed) => {
    try { localStorage.setItem(HUD_COLLAPSED_KEY, collapsed ? '1' : '0') } catch { /* session only */ }
    set({ hudCollapsed: collapsed })
  },
  setStaticLegendCollapsed: (collapsed) => {
    try { localStorage.setItem(LEGEND_COLLAPSED_KEY, collapsed ? '1' : '0') } catch { /* session only */ }
    set({ staticLegendCollapsed: collapsed })
  },
  setInputDevice: (device) => {
    try { localStorage.setItem(INPUT_DEVICE_KEY, device) } catch { /* session only */ }
    set({ inputDevice: device })
  },
  setKeyDimsShown: (shown) => {
    if (!isKeyDimsShown(shown)) return
    try { localStorage.setItem(KEY_DIMS_SHOWN_KEY, shown) } catch { /* session only */ }
    set({ keyDimsShown: shown })
  },
  setOutputShare: (share, remember = true) => {
    if (!shareOk(share)) return
    if (remember) { try { localStorage.setItem(OUTPUT_SHARE_KEY, String(Math.round(share * 1000) / 1000)) } catch { /* session only */ } }
    set({ outputShare: share })
  },
  setOutputModelShown: (shown) => {
    try { localStorage.setItem(OUTPUT_MODEL_KEY, shown ? '1' : '0') } catch { /* session only */ }
    set({ outputModelShown: shown })
  },
  closeTopModal: () => {
    const top = topModal(get())
    if (top === 'contextMenu') set({ contextMenu: null })
    // Esc on the startup question: undecided, so the next start asks again
    else if (top === 'changedFile') set({ changedFile: null })
    else if (top === 'welcome') get().setHasSeenWelcome()
    else if (top) set({ [top]: false })
  },
}))

// The workspace is the one source of the design lock the project store applies
setDesignLockSource(() => useUIStore.getState().workspace)

// Whatever selects a part goes back to the working look: selecting and editing happen there (decision 0369)
useUIStore.subscribe((s) => {
  if (s.viewLook === 'realistic' && s.selectedBoardIds.length > 0) useUIStore.setState({ viewLook: 'working' })
})

// Another project brings its own parts: what the eye hid and the X-ray picked out belongs to the one before
useProjectStore.subscribe((state, prev) => {
  if (state.project.id === prev.project.id) return
  const ui = useUIStore.getState()
  if (ui.hiddenParts.length || ui.highlightedParts.length) useUIStore.setState({ hiddenParts: [], highlightedParts: [] })
  if (ui.roomFocus) useUIStore.setState({ roomFocus: null })
  // its steps are other steps: what was folded in the step list belongs to the project before
  if (ui.foldedStepRuns.length) useUIStore.setState({ foldedStepRuns: [] })
})

/**
 * View of the canvas a component renders in. QuadLayout gives every quadrant
 * its own view; null means "follow the store" (single layout).
 */
export const CanvasViewContext = createContext<ViewMode | null>(null)

/** View of the enclosing canvas — the quadrant's view in quad layout, else the store's activeView. */
export function useCanvasView(): ViewMode {
  const forced = useContext(CanvasViewContext)
  const storeView = useUIStore((s) => s.activeView)
  return forced ?? storeView
}


declare global { interface Window { __uiStore?: unknown } }
if (typeof window !== 'undefined') {
  window.__uiStore = useUIStore
}
