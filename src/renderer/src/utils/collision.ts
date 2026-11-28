import type { Assembly, Board, Joint, Project } from '../types/furniture'
import { boardCorners3D, projectAABB, type Rect2D } from './projection'
import { insideCutout } from './cutoutPlace'
import { boardFace } from './boardFace'
import { assemblyCounts, countingJoints } from './activeParts'

export interface CollisionPair {
  boardIdA: string
  boardIdB: string
  overlapRect: Rect2D
}

export interface AABB3D {
  minX: number; maxX: number
  minY: number; maxY: number
  minZ: number; maxZ: number
}

type Vec3 = { x: number; y: number; z: number }

// ---------------------------------------------------------------------------
// Oriented Bounding Box (OBB)
// ---------------------------------------------------------------------------

interface OBB {
  center: Vec3
  halfExtents: Vec3                      // half-widths along each local axis
  axes: [Vec3, Vec3, Vec3]               // local X/Y/Z axes in world space
}

/**
 * Build an OBB from a board.
 * Derives the local world-space axes from the rotated corner differences so
 * no separate rotation-matrix export is needed.
 */
function boardToOBB(board: Board): OBB {
  const hw = board.width / 2
  const hh = board.height / 2
  const hd = board.depth / 2

  const corners = boardCorners3D(board)
  const c0 = corners[0]

  // corners[1] - corners[0] = rotated local-X scaled by 2*hw → divide to normalise
  // corners[3] - corners[0] = rotated local-Y scaled by 2*hh
  // corners[4] - corners[0] = rotated local-Z scaled by 2*hd
  const axisX: Vec3 = {
    x: (corners[1].x - c0.x) / (2 * hw),
    y: (corners[1].y - c0.y) / (2 * hw),
    z: (corners[1].z - c0.z) / (2 * hw)
  }
  const axisY: Vec3 = {
    x: (corners[3].x - c0.x) / (2 * hh),
    y: (corners[3].y - c0.y) / (2 * hh),
    z: (corners[3].z - c0.z) / (2 * hh)
  }
  const axisZ: Vec3 = {
    x: (corners[4].x - c0.x) / (2 * hd),
    y: (corners[4].y - c0.y) / (2 * hd),
    z: (corners[4].z - c0.z) / (2 * hd)
  }

  return {
    center: {
      x: board.position.x + hw,
      y: board.position.y + hh,
      z: board.position.z + hd
    },
    halfExtents: { x: hw, y: hh, z: hd },
    axes: [axisX, axisY, axisZ]
  }
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  }
}

/** Project an OBB's support radius onto a (unit) axis. */
function obbSupportRadius(obb: OBB, axis: Vec3): number {
  return (
    obb.halfExtents.x * Math.abs(dot3(obb.axes[0], axis)) +
    obb.halfExtents.y * Math.abs(dot3(obb.axes[1], axis)) +
    obb.halfExtents.z * Math.abs(dot3(obb.axes[2], axis))
  )
}

/**
 * Separating Axis Theorem (SAT) OBB–OBB overlap test.
 * Tests 15 potential separating axes:
 *   – 3 face normals of A
 *   – 3 face normals of B
 *   – 9 cross-products of edge pairs (A.xi × B.xj)
 * Returns true when the boxes overlap, false when a separating axis exists.
 */
/** Overlap below this is touching, not a collision: float dust (1169.7 + 504.6 ≠ 1674.3), sin/cos of rotations.
 *  The room check (utils/roomChecks) touches by the same measure. */
export const TOUCH_MM = 0.01

function satOBBOverlap(a: OBB, b: OBB): boolean {
  const d: Vec3 = {
    x: b.center.x - a.center.x,
    y: b.center.y - a.center.y,
    z: b.center.z - a.center.z
  }

  const axes: Vec3[] = [
    a.axes[0], a.axes[1], a.axes[2],
    b.axes[0], b.axes[1], b.axes[2],
    cross3(a.axes[0], b.axes[0]),
    cross3(a.axes[0], b.axes[1]),
    cross3(a.axes[0], b.axes[2]),
    cross3(a.axes[1], b.axes[0]),
    cross3(a.axes[1], b.axes[1]),
    cross3(a.axes[1], b.axes[2]),
    cross3(a.axes[2], b.axes[0]),
    cross3(a.axes[2], b.axes[1]),
    cross3(a.axes[2], b.axes[2])
  ]

  for (const axis of axes) {
    const lenSq = axis.x * axis.x + axis.y * axis.y + axis.z * axis.z
    if (lenSq < 1e-10) continue // degenerate cross-product (parallel edges) — skip

    const len = Math.sqrt(lenSq)
    const norm: Vec3 = { x: axis.x / len, y: axis.y / len, z: axis.z / len }

    const dist = Math.abs(dot3(d, norm))
    const rA = obbSupportRadius(a, norm)
    const rB = obbSupportRadius(b, norm)

    if (dist > rA + rB - TOUCH_MM) return false // separating axis found (or they only touch)
  }

  return true // no separating axis — boxes overlap
}

// ---------------------------------------------------------------------------
// AABB helpers (kept for broad-phase and visual display)
// ---------------------------------------------------------------------------

/**
 * Compute the 3D axis-aligned bounding box from a board's rotated corners.
 * Exported so CollisionOverlay3D can reuse it for the visual overlap box.
 */
export function board3DAABB(board: Board): AABB3D {
  const corners = boardCorners3D(board)
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity
  for (const c of corners) {
    if (c.x < minX) minX = c.x
    if (c.x > maxX) maxX = c.x
    if (c.y < minY) minY = c.y
    if (c.y > maxY) maxY = c.y
    if (c.z < minZ) minZ = c.z
    if (c.z > maxZ) maxZ = c.z
  }
  return { minX, maxX, minY, maxY, minZ, maxZ }
}

/** Where a board lies along one world axis, rotation included: [min, max] of its rotated box. Every
 *  rule that asks "where is this part on screen" (the marquee) reads this, not position + size. */
export function boardSpan(board: Board, axis: 'x' | 'y' | 'z'): [number, number] {
  const box = board3DAABB(board)
  return axis === 'x' ? [box.minX, box.maxX] : axis === 'y' ? [box.minY, box.maxY] : [box.minZ, box.maxZ]
}

/**
 * Test if two axis-aligned 2D rectangles overlap.
 * Returns the intersection rectangle or null.
 */
export function rectsOverlap(a: Rect2D, b: Rect2D): Rect2D | null {
  const ax2 = a.x + a.width
  const ay2 = a.y + a.height
  const bx2 = b.x + b.width
  const by2 = b.y + b.height

  const overlapX = Math.max(a.x, b.x)
  const overlapY = Math.max(a.y, b.y)
  const overlapX2 = Math.min(ax2, bx2)
  const overlapY2 = Math.min(ay2, by2)

  if (overlapX >= overlapX2 || overlapY >= overlapY2) return null

  return {
    x: overlapX,
    y: overlapY,
    width: overlapX2 - overlapX,
    height: overlapY2 - overlapY,
    rotation: 0
  }
}

// ---------------------------------------------------------------------------
// Collision detection (shared algorithm)
// ---------------------------------------------------------------------------

type PlaneGetter = (p: Vec3) => number

/** Pre-computed per-board data for the detection loop. */
interface BoardEntry {
  board: Board
  aabb: AABB3D
  obb: OBB
}

/**
 * Build sorted board entries for sweep-and-prune.
 * Sorted by AABB minX so the inner loop can break early.
 */
function buildSorted(boards: Board[]): BoardEntry[] {
  return boards
    .map((board) => ({
      board,
      aabb: board3DAABB(board),
      obb: boardToOBB(board)
    }))
    .sort((a, b) => a.aabb.minX - b.aabb.minX)
}

/** The overlap lies in a notch or hole of one of the boards (e.g. a shelf notched around a post). */
function overlapsOnlyInCutout(a: { board: Board; aabb: AABB3D }, b: { board: Board; aabb: AABB3D }): boolean {
  const box = {
    minX: Math.max(a.aabb.minX, b.aabb.minX), maxX: Math.min(a.aabb.maxX, b.aabb.maxX),
    minY: Math.max(a.aabb.minY, b.aabb.minY), maxY: Math.min(a.aabb.maxY, b.aabb.maxY),
    minZ: Math.max(a.aabb.minZ, b.aabb.minZ), maxZ: Math.min(a.aabb.maxZ, b.aabb.maxZ)
  }
  return insideCutout(a.board, box) || insideCutout(b.board, box)
}

// ── Grooves: dado/rabbet joints overlap by design ─────────────────────────

const GROOVE_JOINT_TYPES: ReadonlySet<Joint['type']> = new Set(['dado', 'rabbet'])
const LOCAL_AXIS_INDEX = { width: 0, height: 1, depth: 2 } as const

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** Board pairs joined by a dado or rabbet joint. */
function groovedPairs(joints: Joint[]): Set<string> {
  return new Set(joints.filter((j) => GROOVE_JOINT_TYPES.has(j.type)).map((j) => pairKey(j.boardA, j.boardB)))
}

/** The overlap reaches no deeper into the board than half its thickness — a groove,
 *  not a cut through. Depth is measured along the world axis closest to the board's
 *  thickness axis (exact for boards rotated in 90° steps). */
function withinGroove(e: BoardEntry, box: AABB3D): boolean {
  const face = boardFace(e.board)
  const axis = e.obb.axes[LOCAL_AXIS_INDEX[face.thicknessAxis]]
  const comps = [Math.abs(axis.x), Math.abs(axis.y), Math.abs(axis.z)]
  const extents = [box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ]
  const k = comps.indexOf(Math.max(...comps))
  return extents[k] <= face.thickness / 2 + 1e-6
}

function overlapBox(a: BoardEntry, b: BoardEntry): AABB3D {
  return {
    minX: Math.max(a.aabb.minX, b.aabb.minX), maxX: Math.min(a.aabb.maxX, b.aabb.maxX),
    minY: Math.max(a.aabb.minY, b.aabb.minY), maxY: Math.min(a.aabb.maxY, b.aabb.maxY),
    minZ: Math.max(a.aabb.minZ, b.aabb.minZ), maxZ: Math.min(a.aabb.maxZ, b.aabb.maxZ)
  }
}

/** Overlap that is meant to be there: inside a cutout, or a groove of a dado/rabbet joint. */
function intendedOverlap(a: BoardEntry, b: BoardEntry, grooved: Set<string>): boolean {
  if (overlapsOnlyInCutout(a, b)) return true
  if (!grooved.has(pairKey(a.board.id, b.board.id))) return false
  const box = overlapBox(a, b)
  return withinGroove(a, box) || withinGroove(b, box)
}

/**
 * Detect all colliding board pairs using sweep-and-prune + SAT OBB.
 *
 * Algorithm:
 *   1. Sort boards by AABB minX — O(n log n).
 *   2. For each board i, advance j only while j.minX < i.maxX (sweep prune on X).
 *   3. Quick Y/Z AABB reject for remaining candidates.
 *   4. SAT narrow phase on Oriented Bounding Boxes — eliminates rotation false positives.
 *
 * Complexity: O(n log n + k) average, O(n²) worst case (all overlapping in X).
 *
 * @param boards  Boards with their pre-projected 2D rect (rect unused internally now)
 * @param getU    Maps a 3D point to the view's horizontal screen coordinate
 * @param getV    Maps a 3D point to the view's vertical screen coordinate
 * @param joints  Project joints: dado/rabbet pairs may overlap by their groove
 */
export function detectCollisions(
  boards: { board: Board; rect: Rect2D }[],
  getU: PlaneGetter,
  getV: PlaneGetter,
  joints: Joint[] = []
): CollisionPair[] {
  if (boards.length < 2) return []

  const sorted = buildSorted(boards.map((b) => b.board))
  const grooved = groovedPairs(joints)
  const collisions: CollisionPair[] = []

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]

      // Sweep-and-prune: once b starts past a on X, no further overlaps possible
      if (b.aabb.minX >= a.aabb.maxX) break

      // AABB pre-filter on Y and Z
      if (b.aabb.minY >= a.aabb.maxY || b.aabb.maxY <= a.aabb.minY) continue
      if (b.aabb.minZ >= a.aabb.maxZ || b.aabb.maxZ <= a.aabb.minZ) continue

      // SAT narrow phase — accurate for rotated boards
      if (!satOBBOverlap(a.obb, b.obb)) continue
      if (intendedOverlap(a, b, grooved)) continue

      // 2D overlap rect for visual display
      const rectA = projectAABB(a.board, getU, getV)
      const rectB = projectAABB(b.board, getU, getV)
      const overlap = rectsOverlap(rectA, rectB)
      if (overlap) {
        collisions.push({ boardIdA: a.board.id, boardIdB: b.board.id, overlapRect: overlap })
      }
    }
  }

  return collisions
}

/** Two parts that overlap, and the box where they do (axis-aligned). */
export interface Collision3D {
  boardIdA: string
  boardIdB: string
  overlapAABB: AABB3D
}

/**
 * Detect 3D collisions and return AABB overlap volumes for visual rendering.
 * The app asks projectCollisions (below), which calls this with the parts that count.
 *
 * Same sweep-and-prune + SAT algorithm as detectCollisions().
 * @param joints  Project joints: dado/rabbet pairs may overlap by their groove
 */
export function detectCollisions3D(
  boards: Board[],
  joints: Joint[] = []
): Collision3D[] {
  if (boards.length < 2) return []

  const sorted = buildSorted(boards)
  const grooved = groovedPairs(joints)
  const results: Collision3D[] = []

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]

      if (b.aabb.minX >= a.aabb.maxX) break

      if (b.aabb.minY >= a.aabb.maxY || b.aabb.maxY <= a.aabb.minY) continue
      if (b.aabb.minZ >= a.aabb.maxZ || b.aabb.maxZ <= a.aabb.minZ) continue

      if (!satOBBOverlap(a.obb, b.obb)) continue
      if (intendedOverlap(a, b, grooved)) continue

      // AABB intersection as visual overlap box approximation
      results.push({ boardIdA: a.board.id, boardIdB: b.board.id, overlapAABB: overlapBox(a, b) })
    }
  }

  return results
}

/**
 * Does the part reach into a box along the axes by more than touching? The same test as between two parts
 * (SAT on the part's oriented box, so a rotated part counts by its real shape), for the room's elements
 * (utils/roomChecks), which are boxes along the axes. Cutouts are not looked at here.
 */
export function boardHitsBox(board: Board, box: AABB3D): boolean {
  const half = { x: (box.maxX - box.minX) / 2, y: (box.maxY - box.minY) / 2, z: (box.maxZ - box.minZ) / 2 }
  const obb: OBB = {
    center: { x: box.minX + half.x, y: box.minY + half.y, z: box.minZ + half.z },
    halfExtents: half,
    axes: [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }]
  }
  return satOBBOverlap(boardToOBB(board), obb)
}

/** How far two parts reach into each other: the smallest side of their overlap box (exact for parts turned in 90° steps). */
export const overlapDepth = (box: AABB3D): number =>
  Math.min(box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ)

const collisionsOf = new WeakMap<Assembly[], Collision3D[]>()

/**
 * The collisions of a project, the one rule for the overlay, the light in the HUD and anything else that
 * asks: every pair of parts that count (the tick, utils/activeParts assemblyCounts) and overlap by more than
 * touching, unless the overlap is meant (inside a cutout, or the groove of a dado or rabbet joint between
 * them). The eye and the assembly step view only hide (decision 0004): a hidden part still collides. Found
 * whether the overlay is on or not; computed once per change of the parts (the same list is handed back
 * while `project.assemblies` is the same).
 */
export function projectCollisions(project: Pick<Project, 'assemblies'>): Collision3D[] {
  const known = collisionsOf.get(project.assemblies)
  if (known) return known
  const boards = project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
  const found = detectCollisions3D(boards, countingJoints(project.assemblies))
  collisionsOf.set(project.assemblies, found)
  return found
}
