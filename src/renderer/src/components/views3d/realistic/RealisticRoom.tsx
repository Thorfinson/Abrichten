import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Room, RoomElementKind } from '../../../types/furniture'
import type { AABB3D } from '../../../utils/collision'
import { facingAxis, facingOf, isSurface } from '../../../utils/roomModel'
import { roomDrawing, seenFromBehind, type RoomDrawn } from '../../../utils/roomDrawing'
import { PLAIN_FLOOR_RADII, sceneRadius, type LightRig } from './lightRigs'
import { plainMaterial } from './surfaces'
import { useRealisticStatus } from './status'

/**
 * The room as a room (spec 12, part 3; decision 0372): its walls and floor as closed, matt surfaces, each in one
 * colour, where the working look draws see-through planning planes with their open values; sockets, switches, valves
 * and pipes as simple bodies; an opening as a plain panel in its wall. Without a floor in the model the piece stands on
 * a plain floor.
 *
 * - **What is drawn** is what the working look draws (utils/roomDrawing, decision 0255): an element whose box is known,
 *   and a wall or floor whose finished surface is known, past the model where an extent is open. An element drawn only
 *   as a flat marker there, or not at all, has an open value: it is left out here and counted, and the view says so.
 * - **A wall, floor or ceiling seen from behind is not drawn** (utils/roomDrawing seenFromBehind, the rule of the
 *   working look), so the piece is never hidden by the room it stands in.
 * - **Walls and ceilings cast no shadow**: the main light is daylight through a window the model does not hold; a wall
 *   on its side would put the whole piece in the dark.
 * - The room is reference geometry here too: never a part, never picked.
 *
 * A room element names no colour of its own yet (the file has no field for it): each wall takes the look's wall
 * colour, each floor its floor colour.
 */
const noPick = (): void => {}

/** The fittings on a wall: one plain colour and sheen per kind; no brand, no detail the model does not hold */
const BODY: Record<Exclude<RoomElementKind, 'wall' | 'floor'>, { color: string | null; roughness: number; metalness: number }> = {
  skirting: { color: '#f0eee9', roughness: 0.6, metalness: 0 },
  socket: { color: '#f3f3f1', roughness: 0.45, metalness: 0 },
  switch: { color: '#f3f3f1', roughness: 0.45, metalness: 0 },
  valve: { color: '#c3c6ca', roughness: 0.3, metalness: 1 },
  pipe: { color: '#a8a9ac', roughness: 0.5, metalness: 0 },
  // a boxed-in run looks like the wall it stands on
  box: { color: null, roughness: 0.95, metalness: 0 },
  opening: { color: '#d3d6d8', roughness: 0.9, metalness: 0 }
}

const sizeOf = (b: AABB3D): [number, number, number] => [Math.max(b.maxX - b.minX, 0.01), Math.max(b.maxY - b.minY, 0.01), Math.max(b.maxZ - b.minZ, 0.01)]
const centreOf = (b: AABB3D): [number, number, number] => [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2]

/** A wall, a floor or a ceiling: its box, closed and matt; gone while the camera stands behind it */
function Surface({ drawn, color, onChange }: { drawn: RoomDrawn; color: string; onChange: () => void }) {
  const mesh = useRef<THREE.Mesh>(null)
  const floor = drawn.element.kind === 'floor'
  useFrame(({ camera }) => {
    const m = mesh.current
    if (!m) return
    const shown = !seenFromBehind(drawn, camera.position)
    const was = m.visible
    if (was !== shown) { m.visible = shown; onChange() }
  })
  return (
    <mesh ref={mesh} name={`realistic-room:${drawn.element.id}`} position={centreOf(drawn.box)} raycast={noPick} receiveShadow
      userData={{ room: drawn.element.id, roomKind: drawn.element.kind, closed: true }} material={plainMaterial(color, floor ? 0.85 : 0.95)}>
      <boxGeometry args={sizeOf(drawn.box)} />
    </mesh>
  )
}

/** Something on or in a wall: a box, or a round body for a valve (along the way it faces) and a pipe (along its length) */
function Body({ drawn, wall }: { drawn: RoomDrawn; wall: string }) {
  const kind = drawn.element.kind as Exclude<RoomElementKind, 'wall' | 'floor'>
  const look = BODY[kind]
  const size = sizeOf(drawn.box)
  const material = useMemo(() => {
    const m = plainMaterial(look.color ?? wall, look.roughness, look.metalness)
    if (kind !== 'opening') return m
    // an opening lies in its wall's surface: drawn over it, not fought with
    const over = m.clone()
    over.polygonOffset = true; over.polygonOffsetFactor = -2; over.polygonOffsetUnits = -2
    return over
  }, [look, wall, kind])
  useEffect(() => () => { if (kind === 'opening') material.dispose() }, [material, kind])
  const facing = facingOf(drawn.element)
  // the axis a round body runs along: a valve the way it faces, a pipe its longest side
  const along = kind === 'valve' && facing ? facingAxis(facing).axis
    : kind === 'pipe' ? (['x', 'y', 'z'] as const)[size.indexOf(Math.max(...size))] : null
  const index = along ? { x: 0, y: 1, z: 2 }[along] : -1
  const across = along ? size.filter((_, i) => i !== index) : []
  return (
    <mesh name={`realistic-room:${drawn.element.id}`} position={centreOf(drawn.box)} raycast={noPick} castShadow={kind !== 'opening'} receiveShadow
      rotation={along === 'x' ? [0, 0, Math.PI / 2] : along === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
      userData={{ room: drawn.element.id, roomKind: kind }} material={material}>
      {along
        ? <cylinderGeometry args={[Math.min(...across) / 2, Math.min(...across) / 2, size[index], 24]} />
        : <boxGeometry args={size} />}
    </mesh>
  )
}

/** What the realistic look draws of a room: its elements whose place is known (not the flat markers of an open size) */
export const roomDrawn = (room: Room | undefined, extent: AABB3D | null): RoomDrawn[] => roomDrawing(room, extent).filter((d) => d.shape !== 'marker')

export function RealisticRoom({ room, extent, rig, onChange }: {
  /** The model's room, when it has one and it is shown */
  room: Room | undefined
  /** Where the parts that count lie */
  extent: AABB3D | null
  rig: LightRig
  /** Something drawn changed: draw again */
  onChange: () => void
}) {
  const drawn = useMemo(() => roomDrawn(room, extent), [room, extent])
  const notDrawn = (room?.elements.length ?? 0) - drawn.length
  useEffect(() => {
    useRealisticStatus.setState({ roomNotDrawn: notDrawn })
    return () => useRealisticStatus.setState({ roomNotDrawn: 0 })
  }, [notDrawn])
  useLayoutEffect(() => { onChange() })
  const hasFloor = drawn.some((d) => d.element.kind === 'floor')
  // the plain floor lies where the piece stands: at the room's zero, or under the lowest part
  const floorY = Math.min(0, extent?.minY ?? 0)
  // it reaches past the haze (lightRigs.ts), so its edge is never seen
  const reach = sceneRadius(extent) * PLAIN_FLOOR_RADII * 2
  const middle: [number, number, number] = extent ? [(extent.minX + extent.maxX) / 2, floorY, (extent.minZ + extent.maxZ) / 2] : [0, floorY, 0]
  return (
    <group name="realistic-room">
      {drawn.map((d) => (isSurface(d.element.kind)
        ? <Surface key={d.element.id} drawn={d} color={d.element.kind === 'floor' ? rig.floor : rig.wall} onChange={onChange} />
        : <Body key={d.element.id} drawn={d} wall={rig.wall} />))}
      {!hasFloor && (
        <mesh name="realistic-floor" rotation={[-Math.PI / 2, 0, 0]} position={middle} raycast={noPick} receiveShadow
          userData={{ floor: 'plain', closed: true }} material={plainMaterial(rig.floor, 0.85)}>
          <planeGeometry args={[reach, reach]} />
        </mesh>
      )}
    </group>
  )
}
