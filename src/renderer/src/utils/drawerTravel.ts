import type { Board, Project, Vec3 } from '../types/furniture'
import { detectCollisions3D, board3DAABB, overlapDepth, type Collision3D } from './collision'
import { assemblyCounts, countingJoints } from './activeParts'
import { boardCorners3D } from './projection'
import { stepIndexOf } from './assemblySteps'
import { runnerOn, hardwareName } from '../data/hardware'
import type { CustomHardwareItem } from '../types/furniture'

/**
 * The pulled-out check (spec 04): a drawer moved along its travel, and what it hits. The collision rule itself is
 * the one of utils/collision (detectCollisions3D: overlap beyond touching, minus cutouts and grooves); this file
 * only moves the drawer's parts and asks it, so at 0 travel the answer is today's collisions (shiftedCollisions).
 *
 * Direction of travel (decision 0051): taken from the drawer, not stored. The part that carries the runner (else
 * the first part with the role drawer box, else the first part) pulls out along its own depth axis towards its
 * far end, turned with the part: on an unturned box that is +z, the room's front, where the generator puts the
 * box's front (utils/drawerBox). A part turned so that this axis is not level and along x or z gives no direction,
 * and the check says it is not done.
 *
 * Two checks, because they meet different obstacles: in use the drawer, with everything in the model, moves from
 * pushed in (by its push-to-open gap) to pulled out by its travel; during assembly only what is installed up to its
 * step is there, and only its parts installed by then move (insertionCheck).
 */

/** The room axes a drawer may run along */
export type TravelAxis = '+x' | '-x' | '+z' | '-z'

export interface DrawerMotion {
  /** The parts that move, in the order given (only parts that count, utils/activeParts assemblyCounts) */
  boardIds: string[]
  /** Pulling out runs along this room axis; null: it cannot be told (a part turned at an angle) */
  axis: TravelAxis | null
  /** The runner found on the moving parts, with what the check reads of it */
  runner?: { id: string; name: string; nameEn: string; nominalLengthMm?: number; pushGapMm?: number }
  /** How long the moving parts are along the axis, mm (0 without an axis) */
  lengthMm: number
}

const AXES: Record<TravelAxis, Vec3> = { '+x': { x: 1, y: 0, z: 0 }, '-x': { x: -1, y: 0, z: 0 }, '+z': { x: 0, y: 0, z: 1 }, '-z': { x: 0, y: 0, z: -1 } }
export const axisVector = (axis: TravelAxis): Vec3 => AXES[axis]

/** The part's own depth axis (local +z) in the room, as a room axis when it is level and along x or z */
export function depthAxisOf(board: Board): TravelAxis | null {
  const c = boardCorners3D(board)
  const v = { x: c[4].x - c[0].x, y: c[4].y - c[0].y, z: c[4].z - c[0].z }
  const len = Math.hypot(v.x, v.y, v.z)
  if (!(len > 0)) return null
  const [x, y, z] = [v.x / len, v.y / len, v.z / len]
  const ALONG = 1 - 1e-6
  if (Math.abs(y) > 1e-6) return null
  if (x > ALONG) return '+x'
  if (x < -ALONG) return '-x'
  if (z > ALONG) return '+z'
  if (z < -ALONG) return '-z'
  return null
}

const countingBoards = (project: Pick<Project, 'assemblies'>): Board[] => project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)

/** Extent of these boards along a room axis (their rotated boxes) */
function extentAlong(boards: Board[], axis: TravelAxis): number {
  if (boards.length === 0) return 0
  const k = axis.endsWith('x') ? 'X' : 'Z'
  const boxes = boards.map(board3DAABB)
  return Math.max(...boxes.map((b) => b[`max${k}`])) - Math.min(...boxes.map((b) => b[`min${k}`]))
}

/** The drawer made of these parts: which of them count, the way it pulls out, its runner and its length */
export function drawerMotion(project: Pick<Project, 'assemblies' | 'customHardware'>, boardIds: string[]): DrawerMotion {
  const all = new Map(countingBoards(project).map((b) => [b.id, b]))
  const boards = boardIds.flatMap((id) => (all.has(id) ? [all.get(id)!] : []))
  const found = runnerOn(boards, project.customHardware)
  const lead = (found && boards.find((b) => b.id === found.boardId)) ?? boards.find((b) => b.role === 'drawer') ?? boards[0]
  const axis = lead ? depthAxisOf(lead) : null
  const item = found?.item as (CustomHardwareItem | undefined)
  return {
    boardIds: boards.map((b) => b.id),
    axis,
    ...(item ? { runner: { id: item.id, name: item.name, nameEn: item.nameEn, nominalLengthMm: item.nominalLengthMm, pushGapMm: item.drawerBox?.pushGapMm } } : {}),
    lengthMm: axis ? extentAlong(boards, axis) : 0
  }
}

/** A board moved by `offset` (its rotation stays) */
const moved = (b: Board, offset: Vec3): Board => ({ ...b, position: { x: b.position.x + offset.x, y: b.position.y + offset.y, z: b.position.z + offset.z } })

/**
 * The collisions of the project with these parts moved by `offset`, by the one collision rule (detectCollisions3D
 * over the parts that count and the joints that count, as utils/collision projectCollisions asks it). At offset 0
 * it is exactly today's list.
 */
export function shiftedCollisions(project: Pick<Project, 'assemblies'>, boardIds: string[], offset: Vec3): Collision3D[] {
  const ids = new Set(boardIds)
  const boards = countingBoards(project).map((b) => (ids.has(b.id) ? moved(b, offset) : b))
  return detectCollisions3D(boards, countingJoints(project.assemblies))
}

/** A part the drawer hits: the moving part, the part it meets, the first travel (mm) at which they overlap, how deep */
export interface TravelHit {
  movingId: string
  otherId: string
  atMm: number
  depthMm: number
}

export interface TravelCheck {
  /** Collisions between a moving and a standing part already when closed (today's collisions) */
  closed: TravelHit[]
  /** What the drawer meets on its way, beyond those: pulled out (atMm > 0) and pushed in (atMm < 0) */
  hits: TravelHit[]
  fromMm: number
  toMm: number
  /** The largest step between two positions looked at (below the thinnest moving part, so nothing is passed over) */
  stepMm: number
}

/** Most positions one check looks at */
const MAX_SAMPLES = 4000

/**
 * Moves the drawer from `fromMm` (negative: pushed in) to `toMm` along its axis and collects every standing part a
 * moving part overlaps, with the first travel at which it does. `obstacles`: only these standing parts count
 * (undefined: every part that counts). The positions are closer together than the thinnest moving part is long along
 * the axis, so no part is passed over between two of them. Without an axis there is nothing to move: null.
 */
export function travelCheck(
  project: Pick<Project, 'assemblies' | 'customHardware'>,
  motion: DrawerMotion,
  toMm: number,
  { fromMm = 0, obstacles }: { fromMm?: number; obstacles?: Set<string> } = {}
): TravelCheck | null {
  if (!motion.axis) return null
  const dir = axisVector(motion.axis)
  const movingIds = new Set(motion.boardIds)
  const all = countingBoards(project)
  const moving = all.filter((b) => movingIds.has(b.id))
  const standing = all.filter((b) => !movingIds.has(b.id) && (!obstacles || obstacles.has(b.id)))
  const joints = countingJoints(project.assemblies)
  const thinnest = Math.min(...moving.map((b) => extentAlong([b], motion.axis!)))
  const span = Math.max(0, toMm) - Math.min(0, fromMm)
  let step = Math.max(0.5, thinnest * 0.9)
  if (span / step > MAX_SAMPLES) step = span / MAX_SAMPLES
  // positions outward from 0, both ways, ends included
  const run = (end: number): number[] => {
    if (end === 0) return []
    const n = Math.ceil(Math.abs(end) / step)
    return Array.from({ length: n }, (_, i) => (i + 1 === n ? end : Math.sign(end) * (i + 1) * step))
  }
  // only standing parts near the path can be met
  const at = (p: number): Board[] => moving.map((b) => moved(b, { x: dir.x * p, y: 0, z: dir.z * p }))
  const path = [...at(Math.min(0, fromMm)), ...at(Math.max(0, toMm))].map(board3DAABB)
  const box = {
    minX: Math.min(...path.map((b) => b.minX)), maxX: Math.max(...path.map((b) => b.maxX)),
    minY: Math.min(...path.map((b) => b.minY)), maxY: Math.max(...path.map((b) => b.maxY)),
    minZ: Math.min(...path.map((b) => b.minZ)), maxZ: Math.max(...path.map((b) => b.maxZ))
  }
  const near = standing.filter((b) => {
    const a = board3DAABB(b)
    return a.maxX > box.minX && a.minX < box.maxX && a.maxY > box.minY && a.minY < box.maxY && a.maxZ > box.minZ && a.minZ < box.maxZ
  })
  const meets = (p: number): TravelHit[] => detectCollisions3D([...at(p), ...near], joints).flatMap((c) => {
    const aMoves = movingIds.has(c.boardIdA), bMoves = movingIds.has(c.boardIdB)
    if (aMoves === bMoves) return []
    return [{ movingId: aMoves ? c.boardIdA : c.boardIdB, otherId: aMoves ? c.boardIdB : c.boardIdA, atMm: Math.round(p * 10) / 10, depthMm: Math.round(overlapDepth(c.overlapAABB) * 10) / 10 }]
  })
  const key = (h: TravelHit): string => `${h.movingId}|${h.otherId}`
  const closed = meets(0)
  const seen = new Set(closed.map(key))
  const hits: TravelHit[] = []
  for (const p of [...run(toMm), ...run(fromMm)]) {
    for (const h of meets(p)) {
      if (seen.has(key(h))) continue
      seen.add(key(h))
      hits.push(h)
    }
  }
  return { closed, hits, fromMm: Math.min(0, fromMm), toMm: Math.max(0, toMm), stepMm: Math.round(step * 10) / 10 }
}

/** The check in use: every part there is, from pushed in by the runner's push-to-open gap to pulled out by `travelMm` */
export function pulledOutCheck(project: Pick<Project, 'assemblies' | 'customHardware'>, motion: DrawerMotion, travelMm: number): TravelCheck | null {
  return travelCheck(project, motion, travelMm, { fromMm: -(motion.runner?.pushGapMm ?? 0) })
}

/**
 * The check during assembly (putting the drawer in): only the parts installed up to the drawer's step stand in the
 * way, and only its parts installed by then move (Project.assemblySteps; the drawer's step is the first that holds
 * one of its parts). Without steps, or with none of its parts in one, there is no assembly order to check against:
 * null, and the panel says so.
 */
export function insertionCheck(project: Pick<Project, 'assemblies' | 'customHardware' | 'assemblySteps'>, motion: DrawerMotion, travelMm: number):
  { check: TravelCheck | null; step: number; moving: string[] } | null {
  const index = stepIndexOf(project.assemblySteps)
  const own = motion.boardIds.map((id) => index.get(id)).filter((i): i is number => i !== undefined)
  if (own.length === 0) return null
  const step = Math.min(...own)
  const present = new Set(countingBoards(project).filter((b) => (index.get(b.id) ?? Infinity) <= step).map((b) => b.id))
  const moving = motion.boardIds.filter((id) => present.has(id))
  const check = travelCheck(project, { ...motion, boardIds: moving }, travelMm, { obstacles: present })
  return { check, step, moving }
}

/** The runner's name in the language, for the panel */
export const runnerName = (motion: DrawerMotion, lang: string): string | undefined => (motion.runner ? hardwareName(motion.runner, lang) : undefined)
