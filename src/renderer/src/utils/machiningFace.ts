import type { Board, Vec3 } from '../types/furniture'
import { boardFace, type BoardAxis } from './boardFace'
import { dimDirection } from './projection'
import { faceAxesInRoom, type EdgeName, type RoomAxis } from './cutoutPlace'
import { faceDrawing } from './faceDrawing'
import { isLowEnd, partFront, roomEnds } from './partFront'

/**
 * A part's own frame for what is cut into it (machining steps, drillings): u and v on its face from the face's
 * min corner (utils/boardFace, as cutouts are given), t through its thickness from the face at the start of the
 * thickness axis (the 'min' face). Points of the room are read into it through the part's position and rotation,
 * and back, here and nowhere else; exact for any rotation.
 */
export interface FacePoint { u: number; v: number; t: number }

const ROOM_AXES: RoomAxis[] = ['x', 'y', 'z']
const centreOf = (b: Board): Vec3 => ({ x: b.position.x + b.width / 2, y: b.position.y + b.height / 2, z: b.position.z + b.depth / 2 })

/** A point of the room in the part's face frame. */
export function toFace(board: Board, p: Vec3): FacePoint {
  const f = boardFace(board)
  const c = centreOf(board)
  const local = (dim: BoardAxis): number => {
    const d = dimDirection(board, dim)
    return (p.x - c.x) * d.x + (p.y - c.y) * d.y + (p.z - c.z) * d.z + board[dim] / 2
  }
  return { u: local(f.uAxis), v: local(f.vAxis), t: local(f.thicknessAxis) }
}

/** A point of the part's face frame in the room. */
export function fromFace(board: Board, p: FacePoint): Vec3 {
  const f = boardFace(board)
  const c = centreOf(board)
  const out = { ...c }
  const add = (dim: BoardAxis, along: number): void => {
    const d = dimDirection(board, dim)
    const k = along - board[dim] / 2
    out.x += d.x * k; out.y += d.y * k; out.z += d.z * k
  }
  add(f.uAxis, p.u); add(f.vAxis, p.v); add(f.thicknessAxis, p.t)
  return out
}

/** A box of the room (min/max per axis) in the part's face frame: the box around its corners. */
export function boxToFace(board: Board, min: Vec3, max: Vec3): { u: [number, number]; v: [number, number]; t: [number, number] } {
  const out = { u: [Infinity, -Infinity] as [number, number], v: [Infinity, -Infinity] as [number, number], t: [Infinity, -Infinity] as [number, number] }
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const p = toFace(board, { x, y, z })
    for (const k of ['u', 'v', 't'] as const) out[k] = [Math.min(out[k][0], p[k]), Math.max(out[k][1], p[k])]
  }
  return out
}

/** The room axis (and its sign) a board dimension runs along (boards turned in 90° steps). */
export function roomAxisOfDim(board: Board, dim: BoardAxis): { room: RoomAxis; sign: 1 | -1 } {
  const d = dimDirection(board, dim)
  const room = ROOM_AXES.reduce((a, k) => (Math.abs(d[k]) > Math.abs(d[a]) ? k : a), 'x' as RoomAxis)
  return { room, sign: d[room] < 0 ? -1 : 1 }
}

/** True when every axis of the part runs along a room axis (turned in 90° steps, or not at all). */
export function squareToRoom(board: Board): boolean {
  return (['width', 'height', 'depth'] as BoardAxis[]).every((dim) => {
    const d = dimDirection(board, dim)
    return ROOM_AXES.filter((k) => Math.abs(d[k]) > 1e-6).length === 1
  })
}

/** The name of a face of the part ('min': at the start of its thickness axis), from where its front faces
 *  (utils/partFront): "unten", "links" … */
export function faceRoomName(board: Board, face: 'min' | 'max'): EdgeName {
  const { room, sign } = roomAxisOfDim(board, boardFace(board).thicknessAxis)
  const plus = (face === 'max') === (sign > 0)
  return roomEnds(partFront(board))[room][plus ? 1 : 0]
}

/**
 * The face the part's drawing shows (utils/faceDrawing): a lying part seen from above, a standing one from the
 * front, or from the left when it runs front to back. The drawing, the drilling diagram and the DXF show this
 * face; what is on the other one is seen through it (dashed, and on the DXF's REVERSE layers).
 */
export function shownFace(board: Board): 'min' | 'max' {
  const d = faceDrawing(board)
  const { u, v } = faceAxesInRoom(board)
  const lying = u.room !== 'y' && v.room !== 'y'
  const acrossRoom = d.sheetAxis.u === 'x' ? u.room : v.room
  const upRoom = d.sheetAxis.u === 'y' ? u.room : v.room
  // the viewer looks along -(x × up): x the room direction to the right of the sheet (the part's left end at
  // its left), up +y for a standing part, toward the part's back for a lying one (the back at the top)
  const ends = roomEnds(partFront(board))
  const unit = (k: RoomAxis, s = 1): Vec3 => ({ x: k === 'x' ? s : 0, y: k === 'y' ? s : 0, z: k === 'z' ? s : 0 })
  const x = unit(acrossRoom, isLowEnd(ends[acrossRoom][0]) ? 1 : -1)
  const up = lying ? unit(upRoom, ends[upRoom][0] === 'back' ? -1 : 1) : unit('y')
  const towardViewer = { x: x.y * up.z - x.z * up.y, y: x.z * up.x - x.x * up.z, z: x.x * up.y - x.y * up.x }
  const t = dimDirection(board, boardFace(board).thicknessAxis)
  return t.x * towardViewer.x + t.y * towardViewer.y + t.z * towardViewer.z >= 0 ? 'max' : 'min'
}

/** A region of the face (u0..u1 × v0..v1) on the part as drawn: x from its left side, y from its bottom side,
 *  as the drilling list and the shop drawing measure (mm). */
export function faceToDrawn(board: Board, u0: number, u1: number, v0: number, v1: number): { x: number; y: number; w: number; h: number } {
  const d = faceDrawing(board)
  const r = d.rect(u0, v0, u1 - u0, v1 - v0)
  return { x: r.x, y: d.height - r.y - r.h, w: r.w, h: r.h }
}
