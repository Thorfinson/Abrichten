import type { Assembly, Room, RoomElement } from '../types/furniture'
import { assemblyCounts } from './activeParts'
import { board3DAABB, type AABB3D } from './collision'
import { ROOM_AXES, elementBox, facingAxis, facingOf, isSurface, knownBox, openOf, valueOf, type RoomAxis } from './roomModel'

/**
 * What the views draw of the room (spec 07, decision 0255), apart from what the checks read: the checks take an
 * element's values as they are known (utils/roomModel elementBox), never what is drawn here.
 *
 * - **box**: an element whose box is known, as it is.
 * - **surface**: a wall or a floor (also a ceiling) whose finished surface is known — the side it faces and the
 *   plane of that side — while its length, height or thickness is open. It is the plane a piece is put against,
 *   so it is drawn: an open extent runs past the model (the parts that count and every known room value along that
 *   axis) by ROOM_DRAW_MARGIN_MM, an open thickness is drawn ROOM_DRAW_THICKNESS_MM behind the surface. The open
 *   values are named, so the view can say so.
 * - **marker**: any other element whose position is known on all three axes while a size is open: drawn where it
 *   is known, flat along each axis whose size is open (a valve's rosette on its wall while how far it stands out is
 *   open), never at a stand-in size.
 * - Anything else with an open value is not drawn, as before (the room list says what is open).
 */

/** How far a wall or floor whose extent is open is drawn past the model, mm */
export const ROOM_DRAW_MARGIN_MM = 500
/** How thick a wall or floor is drawn behind its finished surface while its thickness is open, mm */
export const ROOM_DRAW_THICKNESS_MM = 50
/** Without a part that counts: the span an open extent covers along each axis (with the known room values), mm */
export const ROOM_DRAW_EMPTY_SPAN: readonly [number, number] = [0, 2000]

export type RoomDrawnShape = 'box' | 'surface' | 'marker'

export interface RoomDrawn {
  element: RoomElement
  shape: RoomDrawnShape
  /** What is drawn: for a surface its open extents past the model, for a marker flat where a size is open */
  box: AABB3D
  /** The open values the drawing stands in for, by the name the file uses ("width", "position.x"); none for a box */
  open: string[]
}

/** Where the parts that count lie: the union of their rotated boxes; null without a part */
export function partsExtent(assemblies: readonly Assembly[]): AABB3D | null {
  let box: AABB3D | null = null
  for (const b of assemblies.filter(assemblyCounts).flatMap((a) => a.boards)) {
    const k = board3DAABB(b)
    box = box ? {
      minX: Math.min(box.minX, k.minX), maxX: Math.max(box.maxX, k.maxX),
      minY: Math.min(box.minY, k.minY), maxY: Math.max(box.maxY, k.maxY),
      minZ: Math.min(box.minZ, k.minZ), maxZ: Math.max(box.maxZ, k.maxZ)
    } : k
  }
  return box
}

const LO = { x: 'minX', y: 'minY', z: 'minZ' } as const
const HI = { x: 'maxX', y: 'maxY', z: 'maxZ' } as const

/** Along each axis, the span of the model: the parts that count (without any: EMPTY_SPAN) and every known side
 *  of a room element */
function modelSpans(room: Room, parts: AABB3D | null): Record<RoomAxis, [number, number]> {
  const out = {} as Record<RoomAxis, [number, number]>
  const boxes = room.elements.map(elementBox)
  for (const a of ROOM_AXES) {
    const known = [
      ...(parts ? [parts[LO[a]], parts[HI[a]]] : ROOM_DRAW_EMPTY_SPAN),
      ...boxes.flatMap((b) => [b[a].lo, b[a].hi].filter((n): n is number => n !== null))
    ]
    out[a] = [Math.min(...known), Math.max(...known)]
  }
  return out
}

/** One element as the views draw it, or null when it is not drawn. `spans`: modelSpans of its room. */
function drawnOf(e: RoomElement, spans: Record<RoomAxis, [number, number]>): RoomDrawn | null {
  const b = elementBox(e)
  const known = knownBox(b)
  if (known) return { element: e, shape: 'box', box: known, open: [] }
  const out = {} as AABB3D
  const f = facingOf(e)
  if (isSurface(e.kind) && f) {
    const { axis, sign } = facingAxis(f)
    // the finished surface: the side that faces the room (decision 0040)
    const surface = sign > 0 ? b[axis].hi : b[axis].lo
    if (surface === null) return null
    const back = sign > 0 ? b[axis].lo : b[axis].hi
    const behind = back ?? surface - sign * ROOM_DRAW_THICKNESS_MM
    out[LO[axis]] = Math.min(surface, behind)
    out[HI[axis]] = Math.max(surface, behind)
    for (const a of ROOM_AXES) {
      if (a === axis) continue
      const [from, to] = spans[a]
      const lo0 = b[a].lo, hi0 = b[a].hi
      let lo = lo0 ?? from - ROOM_DRAW_MARGIN_MM
      let hi = hi0 ?? to + ROOM_DRAW_MARGIN_MM
      // a known side beyond the model: the open one still runs past it by the margin
      if (lo0 === null) lo = Math.min(lo, hi - ROOM_DRAW_MARGIN_MM)
      if (hi0 === null) hi = Math.max(hi, lo + ROOM_DRAW_MARGIN_MM)
      out[LO[a]] = lo
      out[HI[a]] = hi
    }
    return { element: e, shape: 'surface', box: out, open: openOf(b) }
  }
  if (isSurface(e.kind)) return null
  // a marker: every position known, only sizes open — flat at the known position along an axis whose size is open
  if (ROOM_AXES.some((a) => valueOf(e.position[a]) === null)) return null
  for (const a of ROOM_AXES) {
    const { lo, hi } = b[a]
    const p = valueOf(e.position[a]) as number
    out[LO[a]] = lo ?? hi ?? p
    out[HI[a]] = hi ?? lo ?? p
  }
  return { element: e, shape: 'marker', box: out, open: openOf(b) }
}

/** Every element of the room the views draw, in the room's order (decision 0255) */
export function roomDrawing(room: Room | undefined, parts: AABB3D | null): RoomDrawn[] {
  if (!room) return []
  const spans = modelSpans(room, parts)
  return room.elements.flatMap((e) => { const d = drawnOf(e, spans); return d ? [d] : [] })
}

type Xyz = { x: number; y: number; z: number }

/**
 * Whether a camera looks at a wall or floor from behind, so the element lies between it and the room. Such an
 * element is faded in the views (the "back walls only" rule): a wall in front of the kitchen never hides it.
 * A camera at `eye` (3D) sees it from behind when it stands on the side of the finished surface where the body
 * is; a camera that looks along `look` from far away (the 2D views) when it looks the way the surface faces, so a
 * wall seen edge-on is not faded. False for an element that is no wall or floor, or without a known facing.
 */
export function seenFromBehind(d: Pick<RoomDrawn, 'element' | 'box'>, eye: Xyz, look?: Xyz): boolean {
  if (!isSurface(d.element.kind)) return false
  const f = facingOf(d.element)
  if (!f) return false
  const { axis, sign } = facingAxis(f)
  if (look) return look[axis] * sign > 1e-9
  const surface = sign > 0 ? d.box[HI[axis]] : d.box[LO[axis]]
  return (eye[axis] - surface) * sign < 0
}
