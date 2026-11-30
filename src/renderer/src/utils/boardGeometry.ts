import * as THREE from 'three'
import type { Board } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { clampCutouts, cutoutLayout, notchedOutline } from './geometry'
import { builtCutPlanes, type CutPlane } from './endCuts'
import { localBody } from './partBody'

const AXIS_DIR: Record<BoardAxis, THREE.Vector3> = {
  width: new THREE.Vector3(1, 0, 0),
  height: new THREE.Vector3(0, 1, 0),
  depth: new THREE.Vector3(0, 0, 1)
}

/**
 * Board mesh geometry, centred like BoxGeometry: a plain box, or an extruded outline
 * when the board has cutouts (holes inside, notches at the edge, round holes). The
 * outline is drawn on the board's face (utils/boardFace, u × v, as the cutouts are
 * given), extruded through the thickness and turned into place — the same for lying
 * and standing boards. A part whose ends are sawn at an angle (Board.endCuts, decision
 * 0378) is its real body (utils/partBody): what the cuts take away is not drawn, so the
 * outline, the selection and every picture made from this geometry follow the cut.
 */
export function buildBoardGeometry(board: Board): THREE.BufferGeometry {
  const planes = builtCutPlanes(board)
  if (planes.length === 0) return uncutGeometry(board)
  if (clampCutouts(board).length === 0) return bodyGeometry(board)
  // cut-outs and cuts: the outline with its cut-outs, less what lies beyond each cut, closed by the cut faces
  const source = uncutGeometry(board)
  const cut = clipGeometry(source, planes, board)
  source.dispose()
  return cut
}

/** Flat triangles as a geometry with a normal per face */
function fromTriangles(triangles: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3))
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/** The faces of the part's body (utils/partBody localBody) as triangles, each face a fan from its first corner */
function bodyTriangles(board: Board, only?: 'cut'): number[] {
  const body = localBody(board)
  const out: number[] = []
  for (const f of body.faces) {
    if (only === 'cut' && !f.cut) continue
    for (let i = 1; i + 1 < f.loop.length; i++) out.push(...body.points[f.loop[0]], ...body.points[f.loop[i]], ...body.points[f.loop[i + 1]])
  }
  return out
}

/** A part with cut ends and no cut-outs: its body, face for face */
function bodyGeometry(board: Board): THREE.BufferGeometry {
  return fromTriangles(bodyTriangles(board))
}

/**
 * A geometry less what lies beyond the planes (kept: n · p ≤ d), triangle for triangle, closed by the body's cut faces.
 * A cut-out that the plane of a cut runs through keeps its walls up to the cut; the cut face itself is drawn closed
 * over it (docs/known-defects.md).
 */
function clipGeometry(source: THREE.BufferGeometry, planes: CutPlane[], board: Board): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source
  const pos = flat.getAttribute('position') as THREE.BufferAttribute
  type P = [number, number, number]
  let polys: P[][] = []
  for (let i = 0; i < pos.count; i += 3) polys.push([0, 1, 2].map((k): P => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]))
  if (flat !== source) flat.dispose()
  for (const { n, d } of planes) {
    const side = (p: P): number => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - d
    polys = polys.flatMap((poly) => {
      const kept: P[] = []
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length]
        const sp = side(p), sq = side(q)
        if (sp <= 0) kept.push(p)
        if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
          const s = sp / (sp - sq)
          kept.push([p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1]), p[2] + s * (q[2] - p[2])])
        }
      }
      return kept.length >= 3 ? [kept] : []
    })
  }
  const triangles: number[] = []
  for (const poly of polys) for (let i = 1; i + 1 < poly.length; i++) triangles.push(...poly[0], ...poly[i], ...poly[i + 1])
  triangles.push(...bodyTriangles(board, 'cut'))
  return fromTriangles(triangles)
}

/** The part without its end cuts: a plain box, or the outline with its cut-outs */
function uncutGeometry(board: Board): THREE.BufferGeometry {
  if (clampCutouts(board).length === 0) return new THREE.BoxGeometry(board.width, board.height, board.depth)
  const face = boardFace(board)
  // notches (and holes joined to them) in the outline, joined holes as one contour (utils/geometry cutoutLayout)
  const layout = cutoutLayout(board)
  const outline = notchedOutline(face.u, face.v, layout.outline)
  const shape = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v)))
  for (const c of layout.circles) {
    const r = c.width / 2
    shape.holes.push(new THREE.Path().absarc(c.x + r, c.z + r, r, 0, Math.PI * 2, true))
  }
  for (const { cuts, loop } of layout.holes) {
    if (cuts.length === 1) {
      const c = cuts[0]
      const u0 = c.x, v0 = c.z, u1 = c.x + c.width, v1 = c.z + c.depth
      shape.holes.push(new THREE.Path().moveTo(u0, v0).lineTo(u0, v1).lineTo(u1, v1).lineTo(u1, v0).closePath())
      continue
    }
    // a stepped pocket: its outline, clockwise as a hole
    const [first, ...rest] = [...loop].reverse()
    const path = new THREE.Path().moveTo(first[0], first[1])
    for (const [u, v] of rest) path.lineTo(u, v)
    shape.holes.push(path.closePath())
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: face.thickness, bevelEnabled: false, curveSegments: 24 })
  // shape x → face u, shape y → face v, extrusion → thickness; a proper rotation (the
  // extrusion runs the other way where the three axes would mirror), then centred
  const u = AXIS_DIR[face.uAxis], v = AXIS_DIR[face.vAxis], t = AXIS_DIR[face.thicknessAxis].clone()
  const basis = new THREE.Matrix4().makeBasis(u, v, t)
  if (basis.determinant() < 0) basis.makeBasis(u, v, t.negate())
  geo.applyMatrix4(basis)
  // centred on the whole board (as BoxGeometry), whatever the cutouts take away
  const centre = u.clone().multiplyScalar(face.u / 2).add(v.clone().multiplyScalar(face.v / 2)).add(t.clone().multiplyScalar(face.thickness / 2))
  geo.translate(-centre.x, -centre.y, -centre.z)
  return geo
}
