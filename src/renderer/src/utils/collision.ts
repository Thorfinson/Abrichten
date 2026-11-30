import type { Assembly, Board, Joint, Project } from '../types/furniture'
import { boardCorners3D, projectAABB, type Rect2D } from './projection'
import { insideCutout } from './cutoutPlace'
import { isBuilt, jointGroove } from './machining'
import { squareToRoom } from './machiningFace'
import { assemblyCounts, countingJoints } from './activeParts'
import { hasEndCuts } from './endCuts'
import { bodiesOverlap, bodyBounds, boxBody, partBody, type PartBody } from './partBody'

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
  /** a part whose ends are sawn at an angle (decision 0379): its real body, which is less than its box */
  body?: PartBody
}

/** The box of the room's axes around a part's real body */
function bodyAABB(body: PartBody): AABB3D {
  const { min, max } = bodyBounds(body)
  return { minX: min[0], maxX: max[0], minY: min[1], maxY: max[1], minZ: min[2], maxZ: max[2] }
}

/**
 * Build sorted board entries for sweep-and-prune.
 * Sorted by AABB minX so the inner loop can break early. A part with cut ends is taken with its real body
 * (utils/partBody): the corners of its box that the cuts take away are not part of it, here or in the box around it.
 */
function buildSorted(boards: Board[]): BoardEntry[] {
  return boards
    .map((board) => {
      const body = hasEndCuts(board) ? partBody(board) : undefined
      return { board, aabb: body ? bodyAABB(body) : board3DAABB(board), obb: boardToOBB(board), ...(body ? { body } : {}) }
    })
    .sort((a, b) => a.aabb.minX - b.aabb.minX)
}

/** Whether two parts reach into each other by more than touching: their boxes as turned, or — where an end of one
 *  of them is cut at an angle — their real bodies, so a cut face lying on a neighbour is no collision */
function partsOverlap(a: BoardEntry, b: BoardEntry): boolean {
  if (!a.body && !b.body) return satOBBOverlap(a.obb, b.obb)
  return bodiesOverlap(a.body ?? partBody(a.board), b.body ?? partBody(b.board), TOUCH_MM)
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

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** The dado and rabbet joints by the pair of parts they join (the first one where a pair has several). */
function groovedPairs(joints: Joint[]): Map<string, Joint> {
  const out = new Map<string, Joint>()
  for (const j of joints) if (GROOVE_JOINT_TYPES.has(j.type) && !out.has(pairKey(j.boardA, j.boardB))) out.set(pairKey(j.boardA, j.boardB), j)
  return out
}

/**
 * Why the overlap of two parts joined by a dado or rabbet can be called neither a collision nor clear
 * (decision 0100): 'turned', a part is turned at an angle, so the groove along its faces is not known;
 * 'otherHost', the overlap is a groove only in the part the joint lets in (boardB), and the outputs cut a
 * joint's groove into its host (boardA, utils/machining jointGroove), so no output makes room for it.
 */
export type GrooveUnknown = 'turned' | 'otherHost'

/** A pair whose overlap is not judged: said apart from the collisions, never counted as clear. */
export interface CollisionUnknown {
  boardIdA: string
  boardIdB: string
  jointId: string
  /** the part the joint cuts its groove into (its boardA) */
  hostId: string
  reason: GrooveUnknown
  overlapAABB: AABB3D
}

/**
 * What the overlap of a dado or rabbet pair is, by the one groove the outputs cut (utils/machining jointGroove,
 * decision 0033): the groove in the joint's host where the let-in part reaches in, as deep as it reaches in. Built
 * there (it reaches one face and not through), the overlap is that groove; only touching ('noDepth'), there is
 * nothing to excuse; otherwise the parts collide, unless the depth is not known (a part turned at an angle) or the
 * groove would fit only in the other part: then the answer is unknown, neither a collision nor clear.
 */
function grooveVerdict(a: Board, b: Board, joint: Joint): 'groove' | 'collision' | GrooveUnknown {
  const host = joint.boardA === a.id ? a : b
  const letIn = host === a ? b : a
  if (!squareToRoom(host) || !squareToRoom(letIn)) return 'turned'
  const g = jointGroove(host, letIn, joint, 0)
  if (isBuilt(g) || g.problems.includes('noDepth')) return 'groove'
  return isBuilt(jointGroove(letIn, host, joint, 0)) ? 'otherHost' : 'collision'
}

function overlapBox(a: BoardEntry, b: BoardEntry): AABB3D {
  return {
    minX: Math.max(a.aabb.minX, b.aabb.minX), maxX: Math.min(a.aabb.maxX, b.aabb.maxX),
    minY: Math.max(a.aabb.minY, b.aabb.minY), maxY: Math.min(a.aabb.maxY, b.aabb.maxY),
    minZ: Math.max(a.aabb.minZ, b.aabb.minZ), maxZ: Math.min(a.aabb.maxZ, b.aabb.maxZ)
  }
}

/** Overlap that is meant to be there (inside a cutout, or the groove of a dado/rabbet joint), a collision, or
 *  an overlap whose groove is not known (GrooveUnknown). */
function overlapVerdict(a: BoardEntry, b: BoardEntry, grooved: Map<string, Joint>): 'intended' | 'collision' | { unknown: GrooveUnknown; joint: Joint } {
  if (overlapsOnlyInCutout(a, b)) return 'intended'
  const joint = grooved.get(pairKey(a.board.id, b.board.id))
  if (!joint) return 'collision'
  const v = grooveVerdict(a.board, b.board, joint)
  return v === 'groove' ? 'intended' : v === 'collision' ? 'collision' : { unknown: v, joint }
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
      if (!partsOverlap(a, b)) continue
      // only a certain collision; a groove not known is left to detectCollisionsAndUnknowns
      if (overlapVerdict(a, b, grooved) !== 'collision') continue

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
  return detectCollisionsAndUnknowns(boards, joints).collisions
}

/**
 * The collisions, and the overlaps that are neither a collision nor clear because the groove of their dado or
 * rabbet joint is not known (CollisionUnknown, decision 0100): one pass, the one rule for both.
 */
export function detectCollisionsAndUnknowns(
  boards: Board[],
  joints: Joint[] = []
): { collisions: Collision3D[]; unknowns: CollisionUnknown[] } {
  if (boards.length < 2) return { collisions: [], unknowns: [] }

  const sorted = buildSorted(boards)
  const grooved = groovedPairs(joints)
  const collisions: Collision3D[] = []
  const unknowns: CollisionUnknown[] = []

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]

      if (b.aabb.minX >= a.aabb.maxX) break

      if (b.aabb.minY >= a.aabb.maxY || b.aabb.maxY <= a.aabb.minY) continue
      if (b.aabb.minZ >= a.aabb.maxZ || b.aabb.maxZ <= a.aabb.minZ) continue

      if (!partsOverlap(a, b)) continue
      const verdict = overlapVerdict(a, b, grooved)
      if (verdict === 'intended') continue

      // AABB intersection as visual overlap box approximation
      if (verdict === 'collision') collisions.push({ boardIdA: a.board.id, boardIdB: b.board.id, overlapAABB: overlapBox(a, b) })
      else unknowns.push({ boardIdA: a.board.id, boardIdB: b.board.id, jointId: verdict.joint.id, hostId: verdict.joint.boardA, reason: verdict.unknown, overlapAABB: overlapBox(a, b) })
    }
  }

  return { collisions, unknowns }
}

/**
 * Does the part reach into a box along the axes by more than touching? The same test as between two parts
 * (SAT on the part's oriented box, so a rotated part counts by its real shape; a part with cut ends by its real
 * body), for the room's elements (utils/roomChecks), which are boxes along the axes. Cutouts are not looked at here.
 */
export function boardHitsBox(board: Board, box: AABB3D): boolean {
  if (hasEndCuts(board)) return bodiesOverlap(partBody(board), boxBody([box.minX, box.minY, box.minZ], [box.maxX, box.maxY, box.maxZ]), TOUCH_MM)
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

const scanOf = new WeakMap<Assembly[], { collisions: Collision3D[]; unknowns: CollisionUnknown[] }>()

function projectScan(project: Pick<Project, 'assemblies'>): { collisions: Collision3D[]; unknowns: CollisionUnknown[] } {
  const known = scanOf.get(project.assemblies)
  if (known) return known
  const boards = project.assemblies.filter(assemblyCounts).flatMap((a) => a.boards)
  const found = detectCollisionsAndUnknowns(boards, countingJoints(project.assemblies))
  scanOf.set(project.assemblies, found)
  return found
}

/**
 * The collisions of a project, the one rule for the overlay, the light in the HUD and anything else that
 * asks: every pair of parts that count (the tick, utils/activeParts assemblyCounts) and overlap by more than
 * touching, unless the overlap is meant (inside a cutout, or the groove the outputs cut for a dado or rabbet
 * joint between them, utils/machining jointGroove). The eye and the assembly step view only hide (decision
 * 0004): a hidden part still collides. Found whether the overlay is on or not; computed once per change of the
 * parts (the same list is handed back while `project.assemblies` is the same).
 */
export function projectCollisions(project: Pick<Project, 'assemblies'>): Collision3D[] {
  return projectScan(project).collisions
}

/** The overlaps of a project that are neither a collision nor clear (CollisionUnknown): said in the collision
 *  light apart from the collisions, never counted as clear (decision 0100). */
export function projectCollisionUnknowns(project: Pick<Project, 'assemblies'>): CollisionUnknown[] {
  return projectScan(project).unknowns
}
