import * as THREE from 'three'
import type { Board } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { clampCutouts, cutoutLayout, notchedOutline } from './geometry'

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
 * and standing boards.
 */
export function buildBoardGeometry(board: Board): THREE.BufferGeometry {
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
