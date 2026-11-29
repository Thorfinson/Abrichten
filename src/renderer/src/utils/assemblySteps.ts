import type {
  Assembly, AssemblyStep, Board, BoardRole, CustomHardwareItem, FastenerType, HeadType, Joint, JointType, Project
} from '../types/furniture'
import { hardwareById } from '../data/hardware'
import { activeAssemblies, activeJoints } from './activeParts'
import { assemblyPath } from './assemblyTree'
import { boardFace } from './boardFace'
import { cuttingDims } from './cuttingDims'
import { worldAligned } from './projection'

/**
 * Assembly instruction (Montage): ordered steps, each installing some boards.
 * Only the boards are stored per step; everything else is derived here, so it
 * can never go stale — a joint belongs to the step in which the second of its
 * two boards is installed (that is when it can be made), and the fasteners of a
 * step are those of its joints. Like every list, only visible assemblies count.
 */

const NO_STEPS = new Map<string, number>()
const indexCache = new WeakMap<AssemblyStep[], Map<string, number>>()

/** Step index of every planned board (a board counts in its first step); cached per steps array. */
export function stepIndexOf(steps: AssemblyStep[] | undefined): Map<string, number> {
  if (!steps || steps.length === 0) return NO_STEPS
  let index = indexCache.get(steps)
  if (!index) {
    index = new Map()
    steps.forEach((s, i) => { for (const id of s.boardIds) if (!index!.has(id)) index!.set(id, i) })
    indexCache.set(steps, index)
  }
  return index
}

/** How a board shows in the step view: as usual (no steps), installed earlier, installed now, or not yet. */
export type StepState = 'normal' | 'earlier' | 'current' | 'hidden'

/** The state of a board while step `current` is shown (current < 0: no step view). Unplanned boards are hidden. */
export function boardStepState(steps: AssemblyStep[] | undefined, current: number, boardId: string): StepState {
  if (!steps || steps.length === 0 || current < 0) return 'normal'
  const i = stepIndexOf(steps).get(boardId)
  if (i === undefined || i > current) return 'hidden'
  return i === current ? 'current' : 'earlier'
}

/**
 * The boards the step view hides while step `current` is shown (current < 0: no step
 * view, nothing hidden): parts of later steps and parts in no step. One rule for
 * everything that shows or picks parts in the assembly workspace — the 3D boards
 * (boardStepState), the layers drawn over them, ⌘A and the marquee.
 */
export function stepHiddenIds(project: Pick<Project, 'assemblies' | 'assemblySteps'>, current: number): Set<string> {
  const hidden = new Set<string>()
  const steps = project.assemblySteps
  if (!steps || steps.length === 0 || current < 0) return hidden
  const at = stepIndexOf(steps)
  for (const a of project.assemblies) {
    for (const b of a.boards) {
      const i = at.get(b.id)
      if (i === undefined || i > current) hidden.add(b.id)
    }
  }
  return hidden
}

/**
 * Steps checked against the project's boards: unknown ids go, and a board stays only
 * in the first step that lists it. The same array when nothing had to change.
 */
export function cleanSteps(steps: AssemblyStep[], boardIds: ReadonlySet<string>): AssemblyStep[] {
  const seen = new Set<string>()
  let changed = false
  const out = steps.map((s) => {
    const ids = s.boardIds.filter((id) => {
      const ok = boardIds.has(id) && !seen.has(id)
      seen.add(id)
      return ok
    })
    if (ids.length === s.boardIds.length) return s
    changed = true
    return { ...s, boardIds: ids }
  })
  return changed ? out : steps
}

export interface PlacedBoard {
  board: Board
  assemblyId: string
}

export interface PlannedStep {
  step: AssemblyStep
  index: number
  /** Boards of the step in visible assemblies, in the step's order */
  boards: PlacedBoard[]
  /** Joints made in this step: the later of their two boards is installed here */
  joints: Joint[]
}

export interface AssemblyPlan {
  steps: PlannedStep[]
  /** Boards in visible assemblies that are in no step */
  unplanned: PlacedBoard[]
  /** Joints with a board that is in no step */
  unplannedJoints: Joint[]
}

/** The steps with what each one installs and joins (visible assemblies only). */
export function planAssembly(project: Project): AssemblyPlan {
  const steps = project.assemblySteps ?? []
  const placed = new Map<string, PlacedBoard>()
  for (const a of treeOrder(activeAssemblies(project))) for (const b of a.boards) placed.set(b.id, { board: b, assemblyId: a.id })
  const index = stepIndexOf(steps)
  const planned: PlannedStep[] = steps.map((step, i) => ({
    step,
    index: i,
    boards: step.boardIds.flatMap((id) => {
      const p = placed.get(id)
      return p && index.get(id) === i ? [p] : []
    }),
    joints: []
  }))
  const unplannedJoints: Joint[] = []
  for (const { joint } of activeJoints(project)) {
    const a = index.get(joint.boardA)
    const b = index.get(joint.boardB)
    if (a === undefined || b === undefined) unplannedJoints.push(joint)
    else planned[Math.max(a, b)].joints.push(joint)
  }
  return {
    steps: planned,
    unplanned: [...placed.values()].filter((p) => !index.has(p.board.id)),
    unplannedJoints
  }
}

export type FastenerLine =
  | { kind: 'fastener'; type: FastenerType; diameter: number; length: number; headType: HeadType; qty: number; note?: string }
  /** A joint without fasteners (glued, a groove …), counted by joint type */
  | { kind: 'joint'; jointType: JointType; qty: number; note?: string }

/**
 * Fasteners of the joints, summed by type, size and head — per joint note too with
 * `withNotes` ("26 × wood screw 4 × 40, pre-drilled"). Joints without fasteners
 * count by joint type. Sorted: fasteners by type and size, then the joints.
 */
export function fastenerLines(joints: Joint[], withNotes = true): FastenerLine[] {
  const lines = new Map<string, FastenerLine>()
  for (const j of joints) {
    const note = (withNotes && j.note?.trim()) || undefined
    const fasteners = j.fasteners.filter((f) => f.quantity > 0)
    if (fasteners.length === 0) {
      const key = `j|${j.type}|${note ?? ''}`
      const prev = lines.get(key)
      lines.set(key, prev ? { ...prev, qty: prev.qty + 1 } : { kind: 'joint', jointType: j.type, qty: 1, note })
      continue
    }
    for (const f of fasteners) {
      const key = `f|${f.type}|${f.diameter}|${f.length}|${f.headType}|${note ?? ''}`
      const prev = lines.get(key)
      lines.set(key, prev
        ? { ...prev, qty: prev.qty + f.quantity }
        : { kind: 'fastener', type: f.type, diameter: f.diameter, length: f.length, headType: f.headType, qty: f.quantity, note })
    }
  }
  const rank = (l: FastenerLine): string => l.kind === 'fastener'
    ? `0|${l.type}|${String(l.diameter).padStart(8, '0')}|${String(l.length).padStart(8, '0')}|${l.headType}|${l.note ?? ''}`
    : `1|${l.jointType}|${l.note ?? ''}`
  return [...lines.values()].sort((a, b) => rank(a).localeCompare(rank(b)))
}

export interface PartLine {
  name: string
  materialId: string
  role?: BoardRole
  /** Cut size: longer face side, shorter face side, thickness (utils/cuttingDims) */
  length: number
  width: number
  thickness: number
  qty: number
  boardIds: string[]
}

/** Boards summed by name, material, role and cut size, in first-seen order. */
export function partLines(boards: Board[]): PartLine[] {
  const lines = new Map<string, PartLine>()
  for (const b of boards) {
    const d = cuttingDims(b)
    // part-name-ok: the name is the grouping key; the print puts the labels in front (joinLabels)
    const key = `${b.name}|${b.materialId}|${b.role ?? ''}|${d.length}|${d.width}|${d.thickness}`
    const prev = lines.get(key)
    if (prev) { prev.qty++; prev.boardIds.push(b.id); continue }
    // part-name-ok: as above
    lines.set(key, { name: b.name, materialId: b.materialId, role: b.role, length: d.length, width: d.width, thickness: d.thickness, qty: 1, boardIds: [b.id] })
  }
  return [...lines.values()]
}

/** Assemblies depth-first in tree order (siblings in array order), as the assembly drawer lists them. */
export function treeOrder(assemblies: Assembly[]): Assembly[] {
  const ids = new Set(assemblies.map((a) => a.id))
  const children = new Map<string | undefined, Assembly[]>()
  for (const a of assemblies) {
    const parent = a.parentId && ids.has(a.parentId) ? a.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), a])
  }
  const out: Assembly[] = []
  const seen = new Set<string>()
  const visit = (parent: string | undefined): void => {
    for (const a of children.get(parent) ?? []) {
      if (seen.has(a.id)) continue
      seen.add(a.id)
      out.push(a)
      visit(a.id)
    }
  }
  visit(undefined)
  return [...out, ...assemblies.filter((a) => !seen.has(a.id))]   // a cycle would be cut off: keep those too
}

/**
 * What a suggested step is about; the caller turns it into a title in the UI language. substructureOf: the substructure
 * of one assembly; substructureBay: one bay of a large substructure (with `bay`, from 1).
 */
export type SuggestedStepKind =
  | 'back' | 'substructure' | 'substructureOf' | 'substructureBay' | 'carcass' | 'endPanels' | 'worktop' | 'appliance' | 'drawer' | 'fronts' | 'plinth' | 'other'

/** A substructure of more parts than this, in one assembly, is suggested bay by bay (substructureBays) */
export const SPLIT_SUBSTRUCTURE_PARTS = 6
/** Posts whose middles lie this close along the frame make one frame line (a front and a back post), mm */
export const FRAME_LINE_MM = 50

/**
 * A large substructure split into bays, the way a frame goes up: the posts (standing parts) are grouped into frame
 * lines along the frame's longer horizontal axis; the first bay is the first two frame lines with what lies between
 * them, every further bay the next frame line with what lies between it and the one before. A rail or batten goes into
 * the bay where its far end lies, so it is put in once every post it spans stands. Fewer than three frame lines: one
 * step. Returns the parts per bay, in order.
 */
export function substructureBays(boards: Board[]): string[][] {
  const box = boards.map((b) => ({ b, w: worldAligned(b) }))
  const span = (k: 'x' | 'z'): number => Math.max(...box.map(({ w }) => (k === 'x' ? w.position.x + w.width : w.position.z + w.depth))) -
    Math.min(...box.map(({ w }) => (k === 'x' ? w.position.x : w.position.z)))
  const axis: 'x' | 'z' = span('x') >= span('z') ? 'x' : 'z'
  const lo = (w: Board): number => (axis === 'x' ? w.position.x : w.position.z)
  const hi = (w: Board): number => lo(w) + (axis === 'x' ? w.width : w.depth)
  const posts = box.filter(({ w }) => w.height >= Math.max(w.width, w.depth))
  // frame lines: posts whose middles lie within FRAME_LINE_MM of the line's first post
  const lines: { at: number; ids: string[] }[] = []
  for (const { b, w } of [...posts].sort((p, q) => (lo(p.w) + hi(p.w)) - (lo(q.w) + hi(q.w)) || (p.b.id < q.b.id ? -1 : 1))) {
    const mid = (lo(w) + hi(w)) / 2
    const last = lines[lines.length - 1]
    if (last && mid - last.at <= FRAME_LINE_MM) last.ids.push(b.id)
    else lines.push({ at: mid, ids: [b.id] })
  }
  if (boards.length <= SPLIT_SUBSTRUCTURE_PARTS || lines.length < 3) return [boards.map((b) => b.id)]
  const bays: string[][] = lines.slice(1).map((l, k) => (k === 0 ? [...lines[0].ids, ...l.ids] : [...l.ids]))
  const postIds = new Set(posts.map(({ b }) => b.id))
  for (const { b, w } of box) {
    if (postIds.has(b.id)) continue
    // the bay its far end lies in: the first frame line at or beyond it closes that bay
    const end = hi(w) - FRAME_LINE_MM
    const k = lines.findIndex((l, i) => i > 0 && l.at >= end)
    bays[k < 0 ? bays.length - 1 : k - 1].push(b.id)
  }
  return bays
}

/**
 * A first order of steps from the part roles, the way a kitchen goes up. A back panel
 * is always fixed to something already built: with a substructure (frame construction)
 * it is substructure, back panels, then the carcass of each assembly (in tree order);
 * without one, the carcasses first and the back panels onto them. Then end panels and
 * covers, worktop, appliances, drawer boxes, fronts, plinth. A visible part facing forward
 * (thin along the depth) counts as a front, any other as an end panel or cover.
 * Parts without a role follow at the end, one step per assembly. Empty steps are left out.
 * The substructure is one step while it is small and in one assembly; else one step per assembly, and a large one
 * bay by bay (substructureBays), so a frame goes up in the order it can stand.
 */
export function suggestSteps(
  project: Project,
  title: (kind: SuggestedStepKind, assemblyPath?: string, bay?: number) => string,
  newId: () => string = () => crypto.randomUUID()
): AssemblyStep[] {
  const assemblies = treeOrder(activeAssemblies(project))
  const single = new Map<SuggestedStepKind, string[]>()
  const perAssembly = { carcass: new Map<string, string[]>(), other: new Map<string, string[]>(), substructure: new Map<string, Board[]>() }
  const add = (map: Map<string, string[]>, key: string, id: string): void => { map.set(key, [...(map.get(key) ?? []), id]) }
  for (const a of assemblies) {
    for (const b of a.boards) {
      const kind = kindOf(b)
      if (kind === 'carcass' || kind === 'other') add(perAssembly[kind], a.id, b.id)
      else if (kind === 'substructure') perAssembly.substructure.set(a.id, [...(perAssembly.substructure.get(a.id) ?? []), b])
      else add(single as Map<string, string[]>, kind, b.id)
    }
  }
  const step = (kind: SuggestedStepKind, boardIds: string[], path?: string, bay?: number): AssemblyStep =>
    ({ id: newId(), title: title(kind, path, bay), boardIds })
  const singles = (kinds: SuggestedStepKind[]): AssemblyStep[] =>
    kinds.flatMap((k) => (single.get(k)?.length ? [step(k, single.get(k)!)] : []))
  const grouped = (kind: 'carcass' | 'other'): AssemblyStep[] =>
    [...perAssembly[kind]].map(([id, boardIds]) => step(kind, boardIds, assemblyPath(project.assemblies, id)))
  // the substructure: one step while it is small and in one assembly; else per assembly, a large one bay by bay
  const frames = [...perAssembly.substructure].map(([id, boards]) => ({ path: assemblyPath(project.assemblies, id), bays: substructureBays(boards) }))
  const substructure: AssemblyStep[] = frames.length === 1 && frames[0].bays.length === 1
    ? [step('substructure', frames[0].bays[0])]
    : frames.flatMap((f) => (f.bays.length === 1 ? [step('substructureOf', f.bays[0], f.path)] : f.bays.map((ids, k) => step('substructureBay', ids, f.path, k + 1))))
  const frame = substructure.length > 0
  return [
    ...(frame
      ? [...substructure, ...singles(['back']), ...grouped('carcass')]
      : [...grouped('carcass'), ...singles(['back'])]),
    ...singles(['endPanels', 'worktop', 'appliance', 'drawer', 'fronts', 'plinth']),
    ...grouped('other')
  ]
}

function kindOf(b: Board): SuggestedStepKind {
  switch (b.role) {
    case 'back': case 'substructure': case 'carcass': case 'worktop': case 'appliance': case 'drawer': case 'plinth':
      return b.role
    case 'visible':
      return boardFace(worldAligned(b)).thicknessAxis === 'depth' ? 'fronts' : 'endPanels'
    default:
      return 'other'
  }
}

// ── Hardware of a step (spec 04) ──────────────────────────────────────────────

/** One hardware item of a step (or of the whole plan): how many, its article number, and what is bought with it */
export interface HardwareLine {
  hardwareId: string
  name: string
  nameEn: string
  articleNo?: string
  qty: number
  /** Neither the project's nor the catalogue's (deleted, an older file): listed under its id */
  missing: boolean
  /** Per accessory: pieces for this many items (quantity per piece × qty), not rounded */
  accessories: { name: string; articleNo?: string; qty: number }[]
}

/**
 * The hardware on these boards, summed per item (the project's own item first, data/hardware hardwareById), with
 * its accessories: what the step that installs the boards fits, a drawer's runner with its couplings. An unknown
 * item stays a line under its id, marked missing. Sorted by name.
 */
export function hardwareLines(boards: Board[], customHardware?: CustomHardwareItem[]): HardwareLine[] {
  const lines = new Map<string, HardwareLine>()
  for (const b of boards) {
    for (const h of b.hardware ?? []) {
      if (!(h.quantity > 0)) continue
      const item = hardwareById(h.hardwareId, customHardware)
      const line = lines.get(h.hardwareId) ?? {
        hardwareId: h.hardwareId, name: item?.name ?? h.hardwareId, nameEn: item?.nameEn ?? h.hardwareId,
        ...(item?.articleNo ? { articleNo: item.articleNo } : {}), qty: 0, missing: !item, accessories: []
      }
      line.qty += h.quantity
      lines.set(h.hardwareId, line)
    }
  }
  for (const line of lines.values()) {
    const item = hardwareById(line.hardwareId, customHardware)
    line.accessories = (item?.accessories ?? []).map((a) => ({ name: a.name, ...(a.articleNo ? { articleNo: a.articleNo } : {}), qty: Math.round(a.quantity * line.qty * 1000) / 1000 }))
  }
  return [...lines.values()].sort((x, y) => x.name.localeCompare(y.name) || x.hardwareId.localeCompare(y.hardwareId))
}
