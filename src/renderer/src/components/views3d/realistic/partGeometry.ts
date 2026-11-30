import * as THREE from 'three'
import type { Board } from '../../../types/furniture'
import { boardFace, type BoardAxis } from '../../../utils/boardFace'
import { buildBoardGeometry } from '../../../utils/boardGeometry'
import { partFront } from '../../../utils/partFront'
import { PART_PLACES, type PartPlace, type PlaceLook } from '../../../utils/realisticLooks'

/**
 * A part's shape for the realistic look: the working view's geometry (utils/boardGeometry: a box, or the outline with
 * its cut-outs), cut into the places that can look different — its two faces, its four outer edges, the rims of its
 * cut-outs, an appliance's front — and with a pattern coordinate in millimetres on every corner, laid so that a
 * pattern's u runs along the part's grain (PlaceLook.along) or its v across the thickness (PlaceLook.across, the plies
 * of a core).
 *
 * three.js without a canvas: the unit tests run this in Node.
 */
const AXIS: Record<BoardAxis, 0 | 1 | 2> = { width: 0, height: 1, depth: 2 }

/** How near a face must lie to the part's outside to be its outside, mm */
const ON_OUTSIDE_MM = 0.01

export interface PartGeometry {
  geometry: THREE.BufferGeometry
  /** The place each of the geometry's groups is, by the group's material index */
  places: PartPlace[]
}

export interface LocalFace { axis: 0 | 1 | 2; sign: 1 | -1 }

/** The face of the part's own box that looks toward its front in the room (Board.front through utils/partFront;
 *  the part turned as it stands) */
export function localFront(b: Pick<Board, 'rotation' | 'front'>): LocalFace {
  const front = partFront(b)
  const dir = new THREE.Vector3(front === '+x' ? 1 : front === '-x' ? -1 : 0, 0, front === '+z' ? 1 : front === '-z' ? -1 : 0)
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler((b.rotation.x * Math.PI) / 180, (b.rotation.y * Math.PI) / 180, (b.rotation.z * Math.PI) / 180))
  dir.applyQuaternion(turn.invert())
  const c = [dir.x, dir.y, dir.z]
  const axis = (Math.abs(c[0]) >= Math.abs(c[1]) && Math.abs(c[0]) >= Math.abs(c[2]) ? 0 : Math.abs(c[1]) >= Math.abs(c[2]) ? 1 : 2) as 0 | 1 | 2
  return { axis, sign: c[axis] < 0 ? -1 : 1 }
}

/** Where on the pattern a part starts, mm, from its id: two parts of one material do not show the same piece of wood */
export function patternOffset(id: string): [number, number] {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h >>>= 0
  return [(h % 1601), ((h >>> 11) % 479)]
}

export function buildPartGeometry(
  board: Board,
  looks: Record<PartPlace, PlaceLook>,
  opts: { front?: LocalFace | null; offset?: readonly [number, number] } = {}
): PartGeometry {
  const source = buildBoardGeometry(board)
  const flat = source.index ? source.toNonIndexed() : source
  const pos = flat.getAttribute('position') as THREE.BufferAttribute
  const nor = flat.getAttribute('normal') as THREE.BufferAttribute
  const half = [board.width / 2, board.height / 2, board.depth / 2]
  const face = boardFace(board)
  const t = AXIS[face.thicknessAxis], u = AXIS[face.uAxis], v = AXIS[face.vAxis]
  const [offU, offV] = opts.offset ?? [0, 0]
  const front = opts.front ?? null

  const chunks = new Map<PartPlace, { p: number[]; n: number[]; uv: number[] }>()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3()
  const corners = [a, b, c]
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2)
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a))
    if (n.lengthSq() === 0) continue
    n.normalize()
    const comp = [n.x, n.y, n.z]
    const axis = (Math.abs(comp[0]) >= Math.abs(comp[1]) && Math.abs(comp[0]) >= Math.abs(comp[2]) ? 0 : Math.abs(comp[1]) >= Math.abs(comp[2]) ? 1 : 2) as 0 | 1 | 2
    const sign = comp[axis] < 0 ? -1 : 1
    const straight = Math.abs(comp[axis]) > 0.9999
    const at = (a.getComponent(axis) + b.getComponent(axis) + c.getComponent(axis)) / 3
    const outside = straight && Math.abs(Math.abs(at) - half[axis]) < ON_OUTSIDE_MM && Math.sign(at) === sign
    let place: PartPlace = 'rim'
    if (outside && front && front.axis === axis && front.sign === sign) place = 'front'
    else if (outside && axis === t) place = sign < 0 ? 'min' : 'max'
    // E1 at v = 0, E2 at v = V (they run along u); E3 at u = 0, E4 at u = U (types EdgeBanding)
    else if (outside && axis === v) place = sign < 0 ? 'e1' : 'e2'
    else if (outside && axis === u) place = sign < 0 ? 'e3' : 'e4'

    // the pattern's u and v among the two axes this side lies in
    const inPlane = ([0, 1, 2] as const).filter((k) => k !== axis)
    const look = looks[place]
    let uAxis: number = inPlane[0], vAxis: number = inPlane[1]
    let across = false
    if (look.along !== undefined && inPlane.includes(AXIS[look.along])) { uAxis = AXIS[look.along]; vAxis = inPlane.find((k) => k !== uAxis)! }
    else if (look.across !== undefined && inPlane.includes(AXIS[look.across])) { vAxis = AXIS[look.across]; uAxis = inPlane.find((k) => k !== vAxis)!; across = true }

    let chunk = chunks.get(place)
    if (!chunk) chunks.set(place, (chunk = { p: [], n: [], uv: [] }))
    for (let k = 0; k < 3; k++) {
      const p = corners[k]
      chunk.p.push(p.x, p.y, p.z)
      chunk.n.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k))
      // a core's layers start at the part's face: no offset through the thickness
      chunk.uv.push(p.getComponent(uAxis) + half[uAxis] + offU, p.getComponent(vAxis) + half[vAxis] + (across ? 0 : offV))
    }
  }
  if (flat !== source) flat.dispose()
  source.dispose()

  const places = PART_PLACES.filter((p) => chunks.has(p))
  const count = places.reduce((sum, p) => sum + chunks.get(p)!.p.length / 3, 0)
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  const geometry = new THREE.BufferGeometry()
  let start = 0
  places.forEach((place, index) => {
    const chunk = chunks.get(place)!
    const corners = chunk.p.length / 3
    position.set(chunk.p, start * 3); normal.set(chunk.n, start * 3); uv.set(chunk.uv, start * 2)
    geometry.addGroup(start, corners, index)
    start += corners
  })
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return { geometry, places }
}
